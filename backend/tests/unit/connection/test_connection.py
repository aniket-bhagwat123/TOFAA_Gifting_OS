"""The saved connection: safe addresses, plain statuses, and a key that never leaves the server again."""
import base64
import json

import httpx
import pytest

from src.modules.connection import service as connection

KEY = "k" * 48


@pytest.fixture
def rows(monkeypatch):
    store: dict = {}
    monkeypatch.setattr(connection, "_read", lambda row: dict(store.get(row, {})))
    monkeypatch.setattr(connection, "_write", lambda row, value: store.__setitem__(row, value))
    monkeypatch.setattr(connection, "after_apply", lambda: None)
    monkeypatch.setattr(connection, "_ENV", {"key": "", "url": ""})
    monkeypatch.setattr(connection.settings, connection.KEY_ATTR, "")
    monkeypatch.setattr(connection.settings, connection.URL_ATTR, "")
    monkeypatch.setattr(connection.settings, "ENVIRONMENT", "production")  # loopback http is allowed even here
    return store


def answer(monkeypatch, status=200, data=None, error=None):
    def get(url, **kwargs):
        if error:
            raise error
        return httpx.Response(status, json={"data": data}, request=httpx.Request("GET", url))

    monkeypatch.setattr(connection.httpx, "get", get)


def configure(rows):
    rows[connection.SETTINGS_ROW] = {"apiKey": KEY, "peerUrl": "http://localhost:9000"}
    connection.apply()


@pytest.mark.parametrize("url", ["http://example.com", "ftp://localhost", "https://a.com/api/v1", "https://u:p@a.com", "nonsense"])
def test_unsafe_addresses_are_refused(rows, url):
    with pytest.raises(Exception):
        connection.clean_url(url)


def test_safe_addresses_are_tidied(rows):
    assert connection.clean_url(" https://api.example.com/ ") == "https://api.example.com"
    assert connection.clean_url("http://127.0.0.1:8001") == "http://127.0.0.1:8001"


def test_saved_values_win_and_the_environment_is_the_fallback(rows, monkeypatch):
    monkeypatch.setattr(connection, "_ENV", {"key": "e" * 40, "url": "http://localhost:1"})
    connection.apply()
    assert getattr(connection.settings, connection.KEY_ATTR) == "e" * 40
    configure(rows)
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY


def test_unreadable_storage_keeps_what_is_in_use(rows, monkeypatch):
    configure(rows)

    def broken(row):
        raise RuntimeError("no table")

    monkeypatch.setattr(connection, "_read", broken)
    assert connection.apply() is None
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY
    connection.record("error", "still does not raise")


def test_not_configured(rows):
    assert connection.check()["status"] == "not_configured"


def test_connected_both_ways(rows, monkeypatch):
    configure(rows)
    answer(monkeypatch, data={"app": connection.PEER, "back": {"code": "ok"}})
    assert connection.check()["status"] == "connected"


@pytest.mark.parametrize("kwargs,words", [
    ({"status": 401}, "refused the API key"),
    ({"status": 404}, "No connection endpoint"),
    ({"status": 500}, "returned an error"),
    ({"error": httpx.ConnectError("x")}, "could not be reached"),
    ({"error": httpx.ReadTimeout("x")}, "too long"),
    ({"data": {"app": "someone-else"}}, "That address is not"),
    ({"data": None}, "unexpected way"),
])
def test_failures_are_explained_and_logged(rows, monkeypatch, kwargs, words):
    configure(rows)
    answer(monkeypatch, **kwargs)
    result = connection.check()
    assert result["status"] == "error" and words in result["outbound"]["message"]
    assert words in rows[connection.LOG_ROW]["events"][0]["message"]


def test_one_way_connection_is_an_error(rows, monkeypatch):
    configure(rows)
    answer(monkeypatch, data={"app": connection.PEER, "back": {"code": "rejected"}})
    result = connection.check()
    assert result["status"] == "error" and result["outbound"]["ok"] and not result["inbound"]["ok"]


def test_the_key_is_never_in_what_the_screen_gets(rows, monkeypatch):
    configure(rows)
    answer(monkeypatch, status=401)
    connection.check()
    shown = connection.state()
    assert KEY not in str(shown) and shown["keyHint"] == KEY[-4:]


def test_wrong_keys_are_logged_at_most_once_a_minute(rows, monkeypatch):
    monkeypatch.setattr(connection, "_last_rejected", 0.0)
    connection.rejected()
    connection.rejected()
    assert len(rows[connection.LOG_ROW]["events"]) == 1


class Admin:
    id, email = "u1", "admin@x.test"


def code_for(url="http://localhost:8000", key=KEY):
    return "tofaa1." + base64.urlsafe_b64encode(json.dumps({"url": url, "key": key}).encode()).decode()


def accept(code):
    return connection.accept_code(connection.AcceptIn(code=code, selfUrl="http://localhost:8001"), Admin())


def crm(monkeypatch, status):
    sent = []

    def post(url, **kwargs):
        sent.append((url, kwargs["json"]))
        return httpx.Response(status, json={"data": {"app": "crm"}}, request=httpx.Request("POST", url))

    monkeypatch.setattr(connection.httpx, "post", post)
    return sent


def test_accepting_saves_the_key_and_sends_our_address(rows, monkeypatch):
    sent = crm(monkeypatch, 200)
    answer(monkeypatch, data={"app": "crm", "back": {"code": "ok"}})
    reply = accept(code_for()[:20] + "\n" + code_for()[20:])
    assert reply["data"]["lastCheck"]["status"] == "connected"
    assert sent == [("http://localhost:8000/api/v1/integrations/accept", {"peerUrl": "http://localhost:8001"})]
    assert rows[connection.SETTINGS_ROW]["apiKey"] == KEY and KEY not in str(reply)


def test_a_refused_code_changes_nothing(rows, monkeypatch):
    configure(rows)
    crm(monkeypatch, 401)
    with pytest.raises(Exception):
        accept(code_for(key="n" * 48))
    assert rows[connection.SETTINGS_ROW]["apiKey"] == KEY


@pytest.mark.parametrize("code", ["hello", "tofaa1.@@@", "tofaa1." + base64.urlsafe_b64encode(b"{}").decode()])
def test_nonsense_codes_are_refused(rows, code):
    with pytest.raises(Exception):
        accept(code)


def test_a_code_pointing_at_plain_http_elsewhere_is_refused(rows):
    with pytest.raises(Exception):
        accept(code_for(url="http://example.com"))


def test_a_fresh_or_idle_instance_reads_the_saved_key_before_using_it(rows, monkeypatch):
    rows[connection.SETTINGS_ROW] = {"apiKey": KEY, "peerUrl": "http://localhost:9000"}
    monkeypatch.setattr(connection, "_applied_at", float("-inf"))
    connection.refresh_if_stale()
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY
    rows[connection.SETTINGS_ROW]["apiKey"] = "n" * 48
    connection.refresh_if_stale()  # just read: not read again yet
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY
    monkeypatch.setattr(connection, "_applied_at", connection._applied_at - connection.REFRESH_SECONDS)
    connection.refresh_if_stale()
    assert getattr(connection.settings, connection.KEY_ATTR) == "n" * 48
