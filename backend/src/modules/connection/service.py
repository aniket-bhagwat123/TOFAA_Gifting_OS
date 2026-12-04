"""The connection between TOFAA CRM and TOFAA Gifting OS: one shared API key plus the other app's address.

One direction only: the CRM super admin generates a connection code (its address and a new key); the Gifting OS super
admin accepts it, which also tells the CRM where Gifting OS is. The old key keeps working until then. Saved values win over the
environment file, which stays the fallback. They are applied to `settings`, so every existing call and key check uses
them, and are re-read every REFRESH_SECONDS so other server processes follow. Problems are logged and the last 50 are
kept for the screen. Both apps share the middle of this file; the "this app" block and the setup routes at the end differ.
"""
import base64
import json
import logging
import threading
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.core.config import settings
from src.core.errors import ApiError
from src.core.supabase import get_supabase_admin_client
from src.modules.auth.dependencies import CurrentUserDep
from src.modules.auth.rbac import Role

# --- this app ---------------------------------------------------------------------------------------------------------
APP, PEER, PEER_NAME = "gifting-os", "crm", "TOFAA CRM"
KEY_ATTR, URL_ATTR = "CRM_API_KEY", "CRM_API_URL"
TABLE = "integration_settings"


def require_admin(user: CurrentUserDep):
    if user.role != Role.SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Only a super admin can manage the CRM connection.")
    return user


def database():
    return get_supabase_admin_client()


def failure(status: int, message: str) -> Exception:
    return ApiError(status, message)


def after_apply() -> None:
    """Nothing to start: every call here reads `settings` when it runs."""


def ok(data, message: str = "OK") -> dict:
    return {"data": data, "message": message}


# --- shared -----------------------------------------------------------------------------------------------------------
log = logging.getLogger("tofaa.connection")
SETTINGS_ROW, LOG_ROW = "integration_connection", "integration_log"
PING = "/api/v1/integrations/ping"
MIN_KEY, MAX_EVENTS, REFRESH_SECONDS, TIMEOUT_SECONDS = 32, 50, 30, 8
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
_ENV = {"key": getattr(settings, KEY_ATTR) or "", "url": getattr(settings, URL_ATTR) or ""}
_log_lock = threading.Lock()
_last_rejected = 0.0
_applied_at = float("-inf")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _read(row: str) -> dict:
    rows = database().table(TABLE).select("value").eq("key", row).limit(1).execute().data
    return (rows[0]["value"] or {}) if rows else {}


def _write(row: str, value: dict) -> None:
    database().table(TABLE).upsert({"key": row, "value": value}, on_conflict="key").execute()


def apply() -> dict | None:
    """Put the saved key and address into `settings`. None = storage unreadable: whatever is in use stays."""
    global _applied_at
    _applied_at = time.monotonic()
    try:
        saved = _read(SETTINGS_ROW)
    except Exception as exc:  # noqa: BLE001 - database down or table not created yet
        log.warning("connection settings could not be read: %s", type(exc).__name__)
        return None
    env_only = settings.CONNECTION_USE_ENV and settings.ENVIRONMENT == "development"
    setattr(settings, KEY_ATTR, (not env_only and saved.get("apiKey")) or _ENV["key"])
    setattr(settings, URL_ATTR, (not env_only and saved.get("peerUrl")) or _ENV["url"])
    try:
        after_apply()
    except Exception:  # noqa: BLE001
        log.exception("could not start work that depends on the connection")
    return saved


def refresh_if_stale() -> None:
    """Run before each request. Serverless hosting may skip start-up or pause the background loop, so a fresh or idle
    instance reads the saved connection here before it uses a key."""
    if time.monotonic() - _applied_at >= REFRESH_SECONDS:
        apply()


def start() -> None:
    """Called once at start-up: apply now, then keep following changes made through other server processes."""
    apply()

    def loop() -> None:
        stop = threading.Event()
        while not stop.wait(REFRESH_SECONDS):
            apply()

    threading.Thread(target=loop, name="connection-refresh", daemon=True).start()


def record(level: str, message: str) -> None:
    """Log it and keep it for the screen. Never raises, and is never given a key."""
    getattr(log, level)(message)
    try:
        with _log_lock:  # shortcut: two server processes writing at once can drop an entry; use a table if that matters
            value = _read(LOG_ROW)
            value["events"] = ([{"at": _now(), "level": level, "message": message}] + value.get("events", []))[:MAX_EVENTS]
            _write(LOG_ROW, value)
    except Exception as exc:  # noqa: BLE001
        log.warning("connection event not saved: %s", type(exc).__name__)


def rejected() -> None:
    """The other side sent a wrong key. Saved at most once a minute: anyone can send a bad request."""
    global _last_rejected
    now = datetime.now(timezone.utc).timestamp()
    if now - _last_rejected >= 60:
        _last_rejected = now
        record("warning", "Refused an incoming call: the API key did not match.")


def clean_url(raw: str) -> str:
    """An app's base address. HTTPS, except on this machine (that traffic never leaves it): the key travels with each call."""
    url = raw.strip().rstrip("/")
    try:
        parts = urlsplit(url)
        _ = parts.port  # raises on a bad port
    except ValueError:
        raise failure(422, "Enter a valid web address.") from None
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        raise failure(422, "Enter a web address such as https://api.example.com.")
    if parts.path or parts.query or parts.fragment:
        raise failure(422, "Enter only the base address, without a path (no /api/v1).")
    if parts.scheme == "http" and parts.hostname not in LOCAL_HOSTS:
        raise failure(422, "Use https. Plain http is allowed only for localhost.")
    return url


PROBLEMS = {
    "not_configured": "{who} is not connected yet: no key or address saved.",
    "unreachable": "{who} could not be reached at the saved address. Check the address and that it is running.",
    "timeout": "{who} took too long to answer.",
    "rejected": "{who} refused the API key. Generate a new code in the CRM and accept it in Gifting OS.",
    "not_found": "No connection endpoint at that address. Check the address, and that the other app is up to date.",
    "wrong_app": "That address is not {who}. Check you did not enter this app's own address.",
    "bad_response": "{who} answered in an unexpected way. Check the address.",
    "error": "{who} returned an error. Check its logs.",
}


def _ping(back: bool) -> tuple[str, str | None]:
    """Call the other app. Returns (result code, and with `back` the code of its call to us)."""
    key, url = getattr(settings, KEY_ATTR) or "", (getattr(settings, URL_ATTR) or "").strip().rstrip("/")
    if len(key) < MIN_KEY or not url:
        return "not_configured", None
    try:
        res = httpx.get(url + PING, params={"back": str(back).lower()}, headers={"X-API-Key": key},
                        timeout=TIMEOUT_SECONDS * (2 if back else 1), follow_redirects=False)
        if res.status_code in (401, 403):
            return "rejected", None
        if res.status_code == 404:
            return "not_found", None
        if res.status_code != 200:
            return ("error" if res.status_code >= 500 else "bad_response"), None
        data = res.json()["data"]
        if data.get("app") != PEER:
            return "wrong_app", None
        returned = (data.get("back") or {}).get("code") if back else None
        return "ok", returned if returned == "ok" or returned in PROBLEMS else ("bad_response" if back else None)
    except httpx.TimeoutException:
        return "timeout", None
    except (httpx.HTTPError, httpx.InvalidURL):
        return "unreachable", None
    except Exception:  # noqa: BLE001 - not JSON, or not the expected shape
        log.warning("unexpected answer from the other app", exc_info=True)
        return "bad_response", None


def check() -> dict:
    """Test both directions: we call the other app, and it calls us back."""
    out, back = _ping(True)
    message = lambda code, who: "Working." if code == "ok" else PROBLEMS[code].format(who=who)  # noqa: E731
    outbound = {"ok": out == "ok", "message": message(out, PEER_NAME)}
    if back is None:
        inbound = {"ok": False, "message": "Not tested: the call to the other app has to work first."}
    elif back == "ok":
        inbound = {"ok": True, "message": "Working."}
    else:
        inbound = {"ok": False, "message": f"{PEER_NAME} could not call this app. " + message(back, "This app")}
    status = "connected" if outbound["ok"] and inbound["ok"] else "not_configured" if out == "not_configured" else "error"
    result = {"status": status, "outbound": outbound, "inbound": inbound, "checkedAt": _now()}
    if status == "connected":
        record("info", f"Connection test passed: connected to {PEER_NAME} in both directions.")
    else:
        record("error", "Connection test failed. " + (outbound["message"] if not outbound["ok"] else inbound["message"]))
    try:
        with _log_lock:
            _write(LOG_ROW, {**_read(LOG_ROW), "lastCheck": result})
    except Exception as exc:  # noqa: BLE001
        log.warning("connection result not saved: %s", type(exc).__name__)
    return result


def _live_pending(saved: dict) -> dict:
    """A generated code that has not been accepted or expired yet."""
    pending = saved.get("pending") or {}
    return pending if pending.get("expiresAt", "") > _now() else {}


def state() -> dict:
    """What the screen shows. The key itself is never sent: only its last four characters."""
    saved = apply()
    try:
        history = _read(LOG_ROW)
    except Exception:  # noqa: BLE001
        history = {}
    key = getattr(settings, KEY_ATTR) or ""
    source = "app" if (saved or {}).get("apiKey") else "env" if key else "none"
    return {
        "peerName": PEER_NAME, "peerUrl": getattr(settings, URL_ATTR) or "", "keyHint": key[-4:] if len(key) >= MIN_KEY else "",
        "keySource": source, "storageReady": saved is not None, "updatedAt": (saved or {}).get("updatedAt"),
        "lastCheck": history.get("lastCheck"), "events": history.get("events", []),
        "pendingUntil": _live_pending(saved or {}).get("expiresAt"),
    }


def _save(changes: dict, who: str, what: str) -> None:
    try:
        _write(SETTINGS_ROW, {**_read(SETTINGS_ROW), **changes, "updatedAt": _now(), "updatedBy": who})
    except Exception:  # noqa: BLE001
        log.exception("connection settings could not be saved")
        raise failure(503, "The connection settings could not be saved. Check the database (is the latest migration applied?).") from None
    apply()
    record("info", f"{what} by {who}.")


router = APIRouter(prefix="/admin/connection", tags=["Connection"])


@router.get("")
def read_connection(user=Depends(require_admin)):
    return ok(state())


@router.post("/test")
def test_connection(user=Depends(require_admin)):
    apply()
    result = check()
    return ok({**state(), "lastCheck": result})


class AddressIn(BaseModel):
    peer_url: str = Field(alias="peerUrl", min_length=1, max_length=300)


@router.put("/address")
def set_address(body: AddressIn, user=Depends(require_admin)):
    """The super admin types the CRM's address. Saved in the database, so no environment change or redeploy is needed."""
    url = clean_url(body.peer_url)
    _save({"peerUrl": url}, user.email or str(user.id), f"The {PEER_NAME} address was set to {url}")
    return ok(state(), "Address saved.")


def ping_reply(back: bool) -> dict:
    """The answer to the other app (its key is checked by the route). With `back`, we call it too and report."""
    return {"app": APP, "back": {"code": _ping(False)[0]} if back else None}


# --- accepting a code (Gifting OS only) -------------------------------------------------------------------------------
CODE_PREFIX = "tofaa1."
ACCEPT = "/api/v1/integrations/accept"
BAD_CODE = "That is not a connection code. Copy the whole code from TOFAA CRM."


class AcceptIn(BaseModel):
    code: str = Field(min_length=1, max_length=1000)
    self_url: str = Field(alias="selfUrl", min_length=1, max_length=300)


def read_code(code: str) -> tuple[str, str]:
    """(CRM address, key) from a pasted code."""
    text = "".join(code.split())  # chat apps and emails wrap long text
    try:
        if not text.startswith(CODE_PREFIX):
            raise ValueError
        body = json.loads(base64.urlsafe_b64decode(text[len(CODE_PREFIX):]))
        url, key = str(body["url"]), str(body["key"])
    except Exception:  # noqa: BLE001
        raise failure(422, BAD_CODE) from None
    if len(key) < MIN_KEY or not key.isascii() or not key.isprintable() or " " in key:
        raise failure(422, BAD_CODE)
    return clean_url(url), key


def _offer(url: str, key: str, self_url: str) -> str | None:
    """Tell the CRM we accept. Returns what went wrong, in words, or None."""
    try:
        res = httpx.post(url + ACCEPT, json={"peerUrl": self_url}, headers={"X-API-Key": key}, timeout=TIMEOUT_SECONDS, follow_redirects=False)
        if res.status_code in (401, 403):
            return "This code has expired or was already used. Generate a new one in TOFAA CRM."
        if res.status_code == 404:
            return PROBLEMS["not_found"]
        if res.status_code == 422:
            return "TOFAA CRM refused this app's address. It must use https (or localhost)."
        if res.status_code != 200 or res.json()["data"]["app"] != PEER:
            return PROBLEMS["error" if res.status_code >= 500 else "bad_response"].format(who=PEER_NAME)
    except httpx.TimeoutException:
        return PROBLEMS["timeout"].format(who=PEER_NAME)
    except (httpx.HTTPError, httpx.InvalidURL):
        return PROBLEMS["unreachable"].format(who=PEER_NAME)
    except Exception:  # noqa: BLE001
        log.warning("unexpected answer while accepting a code", exc_info=True)
        return PROBLEMS["bad_response"].format(who=PEER_NAME)
    return None


@router.post("/accept")
def accept_code(body: AcceptIn, user=Depends(require_admin)):
    url, key = read_code(body.code)
    self_url = clean_url(body.self_url)
    try:
        _read(SETTINGS_ROW)  # do not use up the code if it could not be saved here
    except Exception:  # noqa: BLE001
        log.exception("connection settings could not be read")
        raise failure(503, "The connection settings cannot be saved here. Is the latest migration applied?") from None
    problem = _offer(url, key, self_url)
    if problem:
        record("error", "The connection code was not accepted. " + problem)
        raise failure(502, problem)
    _save({"apiKey": key, "peerUrl": url}, user.email or str(user.id), "A connection code was accepted")
    result = check()
    return ok({**state(), "lastCheck": result}, "Connected." if result["status"] == "connected" else "Saved, but the connection is not working yet.")
