"""The client's brand colour: picked on Add client, seen by that client's own team."""
import pytest
from pydantic import ValidationError

from src.modules.auth.rbac import Role
from src.modules.auth.schemas import UserProfileResponse
from src.modules.tenants.schemas import TenantCreate, TenantUpdate
from src.modules.tenants.service import TenantService


def test_the_colour_is_optional_and_must_be_a_hex_code():
    assert TenantCreate.model_validate({"tenantType": "ORGANIZATION", "name": "Acme"}).brand_color is None
    assert TenantUpdate.model_validate({"brandColor": "#aa11ff"}).brand_color == "#aa11ff"
    for bad in ("red", "#12345", "#12345G"):
        with pytest.raises(ValidationError):
            TenantUpdate.model_validate({"brandColor": bad})


@pytest.mark.parametrize("role, tenant, sees", [(Role.CLIENT, "t1", True), (Role.CLIENT, None, False), (Role.KAM, "t1", False), (Role.SUPER_ADMIN, None, False)])
def test_only_a_client_gets_branding_and_only_their_own(role, tenant, sees):
    asked = []

    class Query:
        def __getattr__(self, name):
            def call(*args):
                if name == "eq":
                    asked.append(args)
                return self
            return call

        def execute(self):
            return type("R", (), {"data": [{"name": "Acme", "logo_url": "https://x/l.png", "brand_color": "#AA11FF"}]})()

    service = TenantService(database=type("Db", (), {"table": lambda self, n: Query()})())
    found = service.own_branding(UserProfileResponse(id="u", email="a@example.com", role=role, tenant_id=tenant))
    assert found == ({"name": "Acme", "logoUrl": "https://x/l.png", "brandColor": "#AA11FF", "showSidebarName": True} if sees else None)
    assert asked == ([("id", "t1")] if sees else [])
