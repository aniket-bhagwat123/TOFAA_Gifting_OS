"""Several reads in one call: each address is checked and answered as if it had been asked for directly."""

import pytest

from src.core import activity, audit
from src.core.pagination import PaginationMeta
from src.core.ttl_cache import lookups
from src.modules.recipients.schemas import RecipientList
from src.modules.recipients.service import recipient_service


@pytest.fixture
def seen(monkeypatch):
    calls = []

    def list_recipients(tenant_id, actor, **kwargs):
        calls.append((str(tenant_id), kwargs["limit"]))
        return RecipientList(items=[], pagination=PaginationMeta(page=1, limit=kwargs["limit"], total_records=0))

    monkeypatch.setattr(recipient_service, "list_recipients", list_recipients)
    return calls


def batch(*paths):
    return {"requests": [{"path": path} for path in paths]}


@pytest.mark.e2e
@pytest.mark.asyncio
async def test_each_address_is_answered_in_order(e2e_client, tenant_id, seen):
    other = "24d36f4c-ec6a-4211-9f32-79e39c5d54d2"
    response = await e2e_client.post("/api/v1/batch", json=batch(f"/tenants/{tenant_id}/recipients?limit=5", f"/tenants/{other}/recipients?limit=7"))
    assert response.status_code == 200
    results = response.json()["results"]
    assert [result["status"] for result in results] == [200, 200]
    assert [result["body"]["pagination"]["limit"] for result in results] == [5, 7]
    assert sorted(seen) == sorted([(tenant_id, 5), (other, 7)])


@pytest.mark.e2e
@pytest.mark.asyncio
async def test_one_failure_does_not_fail_the_others(e2e_client, tenant_id, seen):
    response = await e2e_client.post("/api/v1/batch", json=batch("/tenants/not-a-client/recipients", f"/tenants/{tenant_id}/recipients?limit=5"))
    statuses = [result["status"] for result in response.json()["results"]]
    assert statuses[0] >= 400 and statuses[1] == 200


@pytest.mark.e2e
@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/auth/me", "/batch", "https://example.com/", "/tenants/../auth/me", "/tenants/%2e%2e/auth/me", "tenants/x"])
async def test_other_addresses_are_refused(e2e_client, seen, path):
    response = await e2e_client.post("/api/v1/batch", json=batch(path))
    assert response.status_code == 422
    assert seen == []


@pytest.mark.e2e
@pytest.mark.asyncio
async def test_a_batch_is_not_treated_as_a_change(e2e_client, tenant_id, seen, monkeypatch):
    cleared, written = [], []
    monkeypatch.setattr(lookups, "clear", lambda: cleared.append(True))
    monkeypatch.setattr(audit, "write", lambda *args: written.append(args))
    monkeypatch.setattr(activity, "pick_details", lambda *_: {})
    await e2e_client.post("/api/v1/batch", json=batch(f"/tenants/{tenant_id}/recipients"))
    assert cleared == [] and written == []


@pytest.mark.e2e
@pytest.mark.asyncio
async def test_signing_in_is_required(async_client, tenant_id, seen):
    response = await async_client.post("/api/v1/batch", json=batch(f"/tenants/{tenant_id}/recipients"))
    assert response.status_code == 401
    assert seen == []
