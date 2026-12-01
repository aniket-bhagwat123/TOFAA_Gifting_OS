from fastapi import APIRouter, Depends

from src.modules.auth.dependencies import CurrentUserDep
from src.modules.batch.router import router as batch_router
from src.modules.auth.schemas import UserProfileResponse
from src.modules.auth.rbac import Role
from src.modules.auth.router import router as auth_router
from src.modules.connection.service import router as connection_router
from src.modules.crm_banners.router import router as banners_router
from src.modules.crm_gifting.router import clients_router as crm_clients_router
from src.modules.crm_gifting.router import planning_router as crm_planning_router
from src.modules.crm_gifting.router import router as crm_gifting_router
from src.modules.crm_modules.router import router as crm_modules_router
from src.modules.crm_people.account import router as crm_account_router
from src.modules.crm_people.router import router as crm_people_router
from src.modules.gift_ideas.router import router as gift_ideas_router
from src.modules.credits.router import router as credits_router
from src.modules.dashboard.router import router as dashboard_router
from src.modules.contract_workspace.router import router as contract_workspace_router
from src.modules.events.router import router as events_router
from src.modules.gift_requests.router import router as gift_requests_router
from src.modules.gift_spend.router import router as gift_spend_router
from src.modules.imports.router import router as imports_router
from src.modules.occasions.router import router as occasions_router
from src.modules.recipients.profile import router as recipient_profile_router
from src.modules.recipients.router import router as recipients_router
from src.modules.tenants.guard import enforce_tenant_scope
from src.modules.tenants.router import activity_router, router as tenants_router
from src.modules.users.router import invitation_router, router as users_router, team_router

api_router = APIRouter()

# Authentication routes run before a tenant context exists. Tenant management must reach a
# deactivated tenant in order to reactivate it, and its service applies its own role and scope checks.
api_router.include_router(auth_router)
api_router.include_router(invitation_router)
api_router.include_router(tenants_router)
# Banners come from TOFAA CRM and are the same for everyone (not tied to a client), so they sit outside the tenant guard.
api_router.include_router(banners_router)
# The CRM (master copy of People) says People changed: server to server, shared key, no signed-in user.
api_router.include_router(crm_people_router)
# Super admin: the API key and address of TOFAA CRM.
api_router.include_router(connection_router)
# The CRM reads gift requests (shared key; it names the clients its signed-in user may see).
api_router.include_router(crm_gifting_router)
api_router.include_router(crm_planning_router)
api_router.include_router(crm_clients_router)
api_router.include_router(crm_modules_router)
api_router.include_router(gift_ideas_router)
# Several reads in one call ("All clients"). Outside the tenant guard: each read inside it is checked on its own.
api_router.include_router(batch_router)

# Everything else validates the tenant ID on every request.
tenant_scoped = [Depends(enforce_tenant_scope)]
api_router.include_router(crm_account_router, dependencies=tenant_scoped)
api_router.include_router(credits_router, dependencies=tenant_scoped)
api_router.include_router(dashboard_router, dependencies=tenant_scoped)
api_router.include_router(contract_workspace_router, dependencies=tenant_scoped)
api_router.include_router(events_router, dependencies=tenant_scoped)
api_router.include_router(gift_requests_router, dependencies=tenant_scoped)
api_router.include_router(gift_spend_router, dependencies=tenant_scoped)
api_router.include_router(imports_router, dependencies=tenant_scoped)
api_router.include_router(occasions_router, dependencies=tenant_scoped)
api_router.include_router(recipients_router, dependencies=tenant_scoped)
api_router.include_router(recipient_profile_router, dependencies=tenant_scoped)
api_router.include_router(users_router, dependencies=tenant_scoped)
api_router.include_router(activity_router, dependencies=tenant_scoped)

# TOFAA staff accounts live in the internal tenant, which is looked up on the server, not named in the URL.
api_router.include_router(team_router)


@api_router.get("/me", response_model=UserProfileResponse, tags=["Shared API"])
def current_profile(current_user: CurrentUserDep) -> UserProfileResponse:
    """Return the authenticated profile and resolved tenant context."""
    return current_user


@api_router.get("/reference-data", tags=["Shared API"])
def reference_data(current_user: CurrentUserDep) -> dict[str, list[str]]:
    """Return the Phase 1 enums used by client forms."""
    _ = current_user
    return {
        "roles": [role.value for role in Role],
        "slaTiers": ["VVIP", "EXECUTIVE", "STANDARD"],
        "requestStatuses": [
            "DRAFT", "SUBMITTED", "IN_REVIEW", "NEEDS_INFO", "PROPOSAL_READY",
            "CONFIRMED", "IN_PROGRESS", "DISPATCHED", "DELIVERED", "CANCELLED"
        ],
        "giftStatuses": [
            "PLANNED", "IN_PREPARATION", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "ISSUE_REPORTED", "CANCELLED"
        ],
    }
