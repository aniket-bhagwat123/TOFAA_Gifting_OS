from datetime import date

import pytest

from src.modules import email_notifications as mail


@pytest.fixture
def queued(monkeypatch):
    out = []
    monkeypatch.setattr(mail, "enabled", lambda: True)
    monkeypatch.setattr(mail._outbox, "submit", lambda fn, row: out.append(row))
    return out


ROW = {"id": "r", "title": "Diwali gift", "status": "DISPATCHED", "created_by_user_id": "client"}


def test_the_requester_is_told_when_someone_else_moves_it(queued):
    mail.request_status_changed(ROW, "kam")
    assert queued == [ROW]


def test_no_email_for_their_own_action_or_a_submit(queued):
    mail.request_status_changed(ROW, "client")
    mail.request_status_changed({**ROW, "status": "SUBMITTED"}, "kam")
    assert queued == []


def test_occasion_lines_do_not_repeat_a_birthday_event():
    people = [{"id": "p", "name": "Asha", "date_of_birth": "1990-12-10", "anniversary_date": None}]
    events = [{"recipient_id": "p", "event_name": "Asha's Birthday"}, {"recipient_id": "p", "event_name": "Promotion"}]
    lines = mail.occasion_lines([{"occasion_name": "Diwali"}], events, people, date(2026, 12, 10))
    assert lines == ["Festival: Diwali", "Birthday: Asha", "Promotion: Asha"]


def test_leap_day_birthday_counts_on_28_february():
    assert mail._falls_on("1996-02-29", date(2027, 2, 28))
    assert not mail._falls_on("1996-02-29", date(2028, 2, 28))
