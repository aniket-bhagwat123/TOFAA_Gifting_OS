"""The group filter on gift requests lists only that group's people."""

from unittest.mock import MagicMock

from src.modules.gift_requests.service import GiftRequestService


def _service(rows: list[dict]) -> GiftRequestService:
    database = MagicMock()
    database.table.return_value.select.return_value.in_.return_value.eq.return_value.execute.return_value.data = rows
    service = GiftRequestService.__new__(GiftRequestService)
    service.database = database
    return service


def test_the_members_of_the_group() -> None:
    assert _service([{"recipient_id": "a"}, {"recipient_id": "b"}])._group_member_ids("t", "g") == ["a", "b"]


def test_an_empty_group_matches_nothing() -> None:
    assert _service([])._group_member_ids("t", "g") == ["00000000-0000-0000-0000-000000000000"]
