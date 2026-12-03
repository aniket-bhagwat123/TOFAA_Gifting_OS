"""A recipient's own person of contact replaces the shared one on their request only."""

from uuid import uuid4

import pytest
from pydantic import ValidationError

from src.modules.gift_requests.schemas import SendGiftsRequest
from src.modules.gift_requests.service import gift_request_service


def test_own_contact_replaces_the_shared_one() -> None:
    other = uuid4()
    payload = SendGiftsRequest.model_validate({
        "budgetPerRecipient": 500, "deliveryTime": "10:00", "pocName": "Rajat",
        "contacts": {str(other): {"name": "Neha", "mobile": "+919876543210"}},
    })
    assert gift_request_service._contact_notes(payload) == {
        str(other): "Preferred delivery time: 10:00 AM\nContact person: Neha, +919876543210",
    }


def test_a_number_without_a_name_is_refused() -> None:
    with pytest.raises(ValidationError):
        SendGiftsRequest.model_validate({"budgetPerRecipient": 500, "contacts": {str(uuid4()): {"mobile": "+919876543210"}}})
