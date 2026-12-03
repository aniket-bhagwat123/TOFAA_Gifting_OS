"""A repeated occasion name is explained, not just refused."""

from postgrest.exceptions import APIError

from src.modules.occasions.service import OccasionService


def test_a_repeated_name_is_named_in_the_message() -> None:
    refused = OccasionService._refused(APIError({"code": "23505", "message": "duplicate"}), "Diwali", "Occasion could not be created.")
    assert refused.status_code == 409 and refused.detail == "An occasion with this name already exists."


def test_other_failures_keep_the_general_message() -> None:
    assert OccasionService._refused(RuntimeError("down"), "Diwali", "Occasion could not be created.").detail == "Occasion could not be created."
