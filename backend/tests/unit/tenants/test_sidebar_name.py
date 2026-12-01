"""The client's name in their team's side menu: shown unless switched off."""

import pytest
from pydantic import ValidationError

from src.modules.auth.rbac import Role
from src.modules.auth.schemas import UserProfileResponse
from src.modules.tenants.schemas import TenantCreate, TenantUpdate
from src.modules.tenants.service import TenantService


def test_a_new_client_shows_its_name_by_default():
    assert TenantCreate.model_validate({"tenantType": "ORGANIZATION", "name": "Acme"}).show_sidebar_name is True


def test_it_can_be_switched_off_on_its_own():
    assert TenantUpdate.model_validate({"showSidebarName": False}).show_sidebar_name is False


def test_it_cannot_be_emptied():
    with pytest.raises(ValidationError):
        TenantUpdate.model_validate({"showSidebarName": None})


@pytest.mark.parametrize(("row", "shown"), [({}, True), ({"show_sidebar_name": True}, True), ({"show_sidebar_name": False}, False)])
def test_the_clients_team_is_told_whether_to_show_it(row, shown):
    class Query:
        def __getattr__(self, name):
            return lambda *args: self

        def execute(self):
            return type("R", (), {"data": [{"name": "Acme", **row}]})()

    service = TenantService(database=type("Db", (), {"table": lambda self, n: Query()})())
    found = service.own_branding(UserProfileResponse(id="u", email="a@example.com", role=Role.CLIENT, tenant_id="t1"))
    assert found["showSidebarName"] is shown
