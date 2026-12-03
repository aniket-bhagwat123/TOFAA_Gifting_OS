"""A new person's first address travels with them, keeping its type."""

from src.modules.crm_people import mapping
from src.modules.recipients.schemas import RecipientCreate

ADDRESS = {"addressLine1": "12 MG Road", "city": "Pune", "postalCode": "411001"}


def _sent(address: dict) -> dict:
    body = RecipientCreate.model_validate({"name": "Raj Patil", "address": address})
    return mapping.address_body(body.address.model_dump(mode="json", exclude_none=True), default=True)


def test_the_type_reaches_the_crm() -> None:
    assert _sent({**ADDRESS, "label": "CURRENT"})["label"] == "CURRENT"


def test_no_type_sends_no_empty_label() -> None:
    assert "label" not in _sent(ADDRESS)
