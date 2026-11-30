"""Delete client: the CRM checks and removes a client it knows; otherwise it is removed here only."""
from uuid import uuid4

import pytest
from fastapi import HTTPException

from src.core.errors import ApiError
from src.modules.crm_people.client import crm_people
from src.modules.tenants import router
from src.modules.tenants.service import tenant_service


def _setup(monkeypatch, crm_error=None):
    purged: list[str] = []

    def call(method, path, tenant_id, actor, **kwargs):
        assert (method, path, kwargs["linked_retry"]) == ("DELETE", "/tenant", False)  # never links a client just to delete it
        if crm_error:
            raise crm_error

    monkeypatch.setattr(crm_people, "configured", lambda: True)
    monkeypatch.setattr(crm_people, "call", call)
    monkeypatch.setattr(tenant_service, "purge", lambda tenant_id: purged.append(tenant_id) or True)
    return purged


def test_a_client_the_crm_knows_is_removed_by_the_crm(monkeypatch):
    purged = _setup(monkeypatch)
    router.delete_tenant(uuid4(), None)
    assert purged == []  # the CRM calls back to remove it


def test_a_client_unknown_to_the_crm_is_removed_here(monkeypatch):
    purged = _setup(monkeypatch, ApiError(404, "not linked", {"code": "TENANT_NOT_LINKED"}))
    tenant = uuid4()
    router.delete_tenant(tenant, None)
    assert purged == [str(tenant)]


def test_a_crm_refusal_keeps_the_client(monkeypatch):
    purged = _setup(monkeypatch, ApiError(409, "It has orders."))
    with pytest.raises(HTTPException) as err:
        router.delete_tenant(uuid4(), None)
    assert err.value.status_code == 409 and purged == []
