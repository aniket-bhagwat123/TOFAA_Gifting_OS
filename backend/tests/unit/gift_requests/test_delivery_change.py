"""Changing the delivery date and address after a request is submitted: who, when, and what is written down."""
from datetime import date, timedelta

import pytest
from fastapi import HTTPException

from src.core.config import settings
from src.modules import email_notifications
from src.modules.auth.rbac import Role
from src.modules.gift_requests.schemas import GiftDeliveryUpdate
from src.modules.gift_requests.service import GiftRequestService

SOON = date.today() + timedelta(days=10)
PAST = date.today() - timedelta(days=2)


class _Table:
    def __init__(self, db, name):
        self.db, self.name, self.values, self.filters = db, name, None, {}

    def update(self, values):
        self.values = values
        return self

    def insert(self, values):
        self.db.history.append(values)
        return self

    def eq(self, column, value):
        self.filters[column] = value
        return self

    def execute(self):
        data = []
        if self.values is not None and self.filters["status"] == self.db.row["status"]:
            self.db.row.update(self.values)
            data = [dict(self.db.row)]
        return type("R", (), {"data": data})()


class _Db:
    def __init__(self, status="SUBMITTED", **row):
        self.row = {"id": "r-1", "tenant_id": "t-1", "status": status, "delivery_date": SOON.isoformat(),
                    "delivery_address": "45 MG Road, Pune", **row}
        self.history = []

    def table(self, name):
        return _Table(self, name)


@pytest.fixture(autouse=True)
def _no_email(monkeypatch):
    monkeypatch.setattr(email_notifications, "delivery_changed", lambda *a: None)


def _change(db, *, staff=False, status=None, **payload):  # staff only sets who is acting
    actor = type("A", (), {"id": "u-1", "role": Role.KAM if staff else Role.CLIENT})()
    row = dict(db.row, **({"status": status} if status else {}))
    return GiftRequestService(database=db)._apply_delivery_change(row, GiftDeliveryUpdate(**payload), actor)


@pytest.mark.parametrize("status", ["SUBMITTED", "IN_REVIEW", "NEEDS_INFO", "PROPOSAL_READY"])
def test_a_client_can_change_until_confirmed_and_the_status_stays(status):
    db = _Db(status)
    row = _change(db, delivery_address="  12 FC Road, Pune  ")
    assert row["delivery_address"] == "12 FC Road, Pune" and row["status"] == status
    event = db.history[0]
    assert event["from_status"] == event["to_status"] == status and event["actor_user_id"] == "u-1"
    assert "45 MG Road, Pune → 12 FC Road, Pune" in event["note"]


@pytest.mark.parametrize("status,staff", [
    ("CONFIRMED", False), ("CONFIRMED", True), ("IN_PROGRESS", False), ("IN_PROGRESS", True), ("DRAFT", False), ("DRAFT", True),
    ("DISPATCHED", True), ("DELIVERED", True), ("CANCELLED", True),
])
def test_closed_stages_are_refused_and_nothing_is_written(status, staff):
    db = _Db(status)
    with pytest.raises(HTTPException) as err:
        _change(db, staff=staff, delivery_address="12 FC Road", reason="moved")
    assert err.value.status_code == 409 and not db.history


def test_staff_can_change_with_or_without_a_reason():
    db = _Db("PROPOSAL_READY")
    _change(db, staff=True, delivery_address="12 FC Road", reason="   ")
    assert "Reason:" not in db.history[0]["note"]
    _change(db, staff=True, delivery_address="14 FC Road", reason="Client asked on call")
    assert "Reason: Client asked on call" in db.history[1]["note"]


def test_only_a_changed_date_may_not_be_in_the_past():
    with pytest.raises(HTTPException) as err:
        _change(_Db(), delivery_date=PAST)
    assert err.value.status_code == 422
    late = _Db(delivery_date=PAST.isoformat())  # already late: the address can still be corrected
    assert _change(late, delivery_date=PAST, delivery_address="12 FC Road")["delivery_address"] == "12 FC Road"
    assert "Delivery date" not in late.history[0]["note"]


def test_today_is_allowed():
    assert _change(_Db(), delivery_date=date.today())["delivery_date"] == date.today().isoformat()


def test_no_change_is_refused():
    db = _Db()
    with pytest.raises(HTTPException) as err:
        _change(db, delivery_date=SOON, delivery_address="45 MG Road, Pune")
    assert err.value.status_code == 422 and not db.history


def test_a_request_that_moved_on_meanwhile_is_not_overwritten():
    db = _Db("DISPATCHED")
    with pytest.raises(HTTPException) as err:
        _change(db, status="PROPOSAL_READY", delivery_address="12 FC Road")
    assert err.value.status_code == 409 and db.row["delivery_address"] == "45 MG Road, Pune" and not db.history


def test_the_crm_cannot_change_anything_when_actions_are_off(monkeypatch):
    from src.modules.crm_gifting.service import CrmGiftingService

    monkeypatch.setattr(settings, "CRM_KAM_ACTIONS_ENABLED", False)
    service = CrmGiftingService(requests=object(), actors=object(), tenants=object())  # any use would fail
    with pytest.raises(HTTPException) as err:
        service.change_delivery(["t-1"], "r-1", GiftDeliveryUpdate(delivery_address="x", reason="y"), crm_user_id="u", crm_user_name="Asha")
    assert err.value.status_code == 403


@pytest.mark.parametrize("status,code", [("SUBMITTED", 409), ("CONFIRMED", 409)])
def test_a_crm_proposal_photo_is_only_taken_while_the_proposal_is_prepared(monkeypatch, status, code):
    from src.modules.crm_gifting.service import CrmGiftingService

    monkeypatch.setattr(settings, "CRM_KAM_ACTIONS_ENABLED", True)
    service = CrmGiftingService(requests=object(), actors=object(), tenants=object())
    monkeypatch.setattr(service, "_row", lambda ids, rid: {"status": status, "tenant_id": "t-1"})
    with pytest.raises(HTTPException) as err:
        service.proposal_image(["t-1"], "r-1", b"x", "image/png")
    assert err.value.status_code == code
