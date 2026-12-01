"""The CRM tells Gifting OS that People changed (server to server, shared key). Gifting OS then fetches the changes."""

import hmac
import os
from typing import Annotated

from fastapi import APIRouter, Header, status

from src.core.config import settings
from src.core.errors import ApiError
from src.modules.connection import service as connection
from src.modules.crm_people.sync import people_mirror

router = APIRouter(tags=["CRM integration"], include_in_schema=False)


def key_matches(sent: str | None) -> bool:
    expected = settings.CRM_API_KEY or ""
    matched = len(expected) >= 32 and bool(sent) and hmac.compare_digest(sent.encode(), expected.encode())
    if sent and not matched:
        connection.rejected()
    return matched


@router.get("/integrations/ping")
def ping(back: bool = False, x_api_key: Annotated[str | None, Header(alias="X-API-Key")] = None) -> dict:
    """The CRM testing the connection. With `back`, we also call it, so one test covers both directions."""
    if not key_matches(x_api_key):
        raise ApiError(401, "A valid API key is required.")
    return {"data": connection.ping_reply(back), "message": "OK"}


@router.post("/integrations/crm/people-changed", status_code=status.HTTP_202_ACCEPTED)
def people_changed(x_api_key: Annotated[str | None, Header(alias="X-API-Key")] = None) -> dict[str, str]:
    if not key_matches(x_api_key):
        raise ApiError(401, "A valid API key is required.")
    if os.environ.get("VERCEL"):
        people_mirror.catch_up_safely()  # serverless: work left running after the reply may never finish
    else:
        people_mirror.catch_up_in_background()
    return {"status": "accepted"}
