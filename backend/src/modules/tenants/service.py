"""Tenant management use cases."""

from __future__ import annotations

import logging

from fastapi import HTTPException
from postgrest.exceptions import APIError
from supabase import Client

from src.core import audit, images
from src.core.config import settings
from src.core.pagination import PaginationMeta, next_page_cursor
from src.core.supabase import get_supabase_admin_client
from src.core.ttl_cache import MISSING, lookups
from src.modules.auth.rbac import Permission, Role, require_permission
from src.modules.auth.schemas import UserProfileResponse
from src.modules.tenants.models import TenantStatus, TenantType
from src.modules.tenants.schemas import TenantCreate, TenantList, TenantRead, TenantUpdate

logger = logging.getLogger(__name__)

COLOR_NOT_READY = "The brand colour could not be saved, so nothing was changed. An admin needs to apply the database migration 20261204100000_tenant_brand_color.sql, then try again."

SIDEBAR_NAME_NOT_READY = "The side menu name setting could not be saved, so nothing was changed. An admin needs to apply the database migration 20261206100000_tenant_sidebar_name.sql, then try again."
# Newer tenant columns a database may not have yet, with the migration that adds each.
OPTIONAL_COLUMNS = {"brand_color": "20261204100000_tenant_brand_color.sql", "show_sidebar_name": "20261206100000_tenant_sidebar_name.sql"}


PURGE_REFUSALS = {
    "tenant_has_orders": "This client can't be deleted because it has confirmed gift requests, gifts or credit payments.",
    "internal_tenant": "TOFAA's own organisation can't be deleted.",
    "tenant_has_staff": "This client can't be deleted because a TOFAA team member belongs to it.",
    "PGRST202": "Deleting clients needs a database update first. Apply the migration 20261205100000_purge_tenant.sql.",
}


class TenantService:
    """Create and manage tenants while checking caller scope explicitly."""

    def __init__(self, database: Client | None = None) -> None:
        self.database = database or get_supabase_admin_client()

    def create(self, payload: TenantCreate, actor: UserProfileResponse) -> TenantRead:
        require_permission(actor, Permission.TENANT_CREATE)
        values = payload.model_dump(
            mode="json", exclude_unset=True, exclude={"first_user_email", "first_user_name", "users"}
        )
        if values.get("email_domain"):
            values["email_domain"] = self._normalize_domain(values["email_domain"])
        color = values.pop("brand_color", None)
        if color:
            values["brand_color"] = color.upper()
        if values.get("show_sidebar_name"):
            values.pop("show_sidebar_name")  # shown is the database's default
        # Ready to use straight away: a tenant that stays PENDING_SETUP cannot log anyone in.
        values["status"] = TenantStatus.ACTIVE.value
        try:
            while True:
                try:
                    result = self.database.table("tenants").insert(values).execute()
                    break
                except Exception as exc:
                    column = next((name for name in OPTIONAL_COLUMNS if name in values and name in str(exc)), None)
                    if not column:
                        raise
                    # Before that column's migration the client is still created, without the setting.
                    logger.warning("tenants.%s is missing: apply migration %s", column, OPTIONAL_COLUMNS[column])
                    values.pop(column)
        except Exception as exc:
            logger.exception("Tenant creation failed")
            raise HTTPException(status_code=409, detail="Tenant could not be created.") from exc
        if not result.data:
            raise HTTPException(status_code=500, detail="Tenant could not be created.")
        return TenantRead.model_validate(result.data[0])

    def list(
        self,
        actor: UserProfileResponse,
        *,
        page: int,
        limit: int,
        search: str | None,
    ) -> TenantList:
        require_permission(actor, Permission.TENANT_READ)
        tenant_ids = self.visible_tenant_ids(actor)
        # The internal TOFAA tenant is where staff belong; it is never a client to work on.
        query = (
            self.database.table("tenants")
            .select("*", count="exact")
            .neq("tenant_type", TenantType.INTERNAL.value)
        )
        if tenant_ids is not None:
            if not tenant_ids:
                return TenantList(
                    items=[],
                    pagination=PaginationMeta(page=page, limit=limit, total_records=0),
                    next_cursor=None,
                )
            query = query.in_("id", tenant_ids)
        if search:
            query = query.ilike("name", f"%{search}%")
        offset = (page - 1) * limit
        result = (
            query.order("created_at", desc=True)
            .order("id", desc=True)
            .range(offset, offset + limit - 1)
            .execute()
        )
        rows = result.data or []
        total_records = result.count or 0
        return TenantList(
            items=[TenantRead.model_validate(row) for row in rows],
            pagination=PaginationMeta(page=page, limit=limit, total_records=total_records),
            next_cursor=next_page_cursor(page, limit, total_records),
        )

    def get(self, tenant_id: str, actor: UserProfileResponse) -> TenantRead:
        require_permission(actor, Permission.TENANT_READ)
        self.require_access(tenant_id, actor)
        result = self.database.table("tenants").select("*").eq("id", tenant_id).limit(1).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="Tenant not found.")
        return TenantRead.model_validate(result.data[0])

    def update(
        self,
        tenant_id: str,
        payload: TenantUpdate,
        actor: UserProfileResponse,
    ) -> TenantRead:
        require_permission(actor, Permission.TENANT_UPDATE)
        self.require_access(tenant_id, actor)
        values = payload.model_dump(mode="json", exclude_unset=True, exclude={"users", "deactivate_user_ids"})
        if "email_domain" in values and values["email_domain"]:
            values["email_domain"] = self._normalize_domain(values["email_domain"])
        if values.get("brand_color"):
            values["brand_color"] = values["brand_color"].upper()
        audit.note(actor, tenant_id)
        query = (
            self.database.table("tenants")
            .update(values)
            .eq("id", tenant_id)
            .neq("status", TenantStatus.DEACTIVATED.value)
            .neq("tenant_type", TenantType.INTERNAL.value)
        )
        try:
            result = query.execute()
        except Exception as exc:
            if "brand_color" in values and "brand_color" in str(exc):
                raise HTTPException(status_code=503, detail=COLOR_NOT_READY) from exc
            if "show_sidebar_name" in values and "show_sidebar_name" in str(exc):
                raise HTTPException(status_code=503, detail=SIDEBAR_NAME_NOT_READY) from exc
            raise
        if not result.data:
            raise HTTPException(status_code=404, detail="Tenant not found.")
        return TenantRead.model_validate(result.data[0])

    def set_logo(
        self, tenant_id: str, actor: UserProfileResponse, *, content: bytes | None, content_type: str = ""
    ) -> TenantRead:
        """Save (or, with no content, remove) the client's logo."""
        self.require_access(tenant_id, actor)  # scope first, so another tenant's ID is just "not found"
        require_permission(actor, Permission.TENANT_UPDATE)
        current = self.get(tenant_id, actor)
        url = images.store_image(self.database, f"tenants/{tenant_id}", content, content_type) if content is not None else None
        audit.note(actor, tenant_id)
        result = (
            self.database.table("tenants").update({"logo_url": url}).eq("id", tenant_id)
            .neq("status", TenantStatus.DEACTIVATED.value).neq("tenant_type", TenantType.INTERNAL.value).execute()
        )
        if not result.data:
            images.remove_image(self.database, url)
            raise HTTPException(status_code=404, detail="Tenant not found.")
        images.remove_image(self.database, current.logo_url)
        return TenantRead.model_validate(result.data[0])

    def set_status(
        self,
        tenant_id: str,
        new_status: TenantStatus,
        actor: UserProfileResponse,
    ) -> TenantRead:
        require_permission(actor, Permission.TENANT_MANAGE_STATUS)
        audit.note(actor, tenant_id)
        result = (
            self.database.table("tenants")
            .update({"status": new_status.value})
            .eq("id", tenant_id)
            .neq("tenant_type", TenantType.INTERNAL.value)
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=404, detail="Tenant not found.")
        return TenantRead.model_validate(result.data[0])

    def own_branding(self, actor: UserProfileResponse) -> dict | None:
        """The logo and colour of the signed-in client's own company. None for TOFAA staff, who keep the app's look."""
        if actor.role != Role.CLIENT or not actor.tenant_id:
            return None
        # select("*") also works before the colour column exists.
        rows = self.database.table("tenants").select("*").eq("id", actor.tenant_id).limit(1).execute().data
        if not rows:
            return None
        return {"name": rows[0]["name"], "logoUrl": rows[0].get("logo_url"), "brandColor": rows[0].get("brand_color"),
                "showSidebarName": rows[0].get("show_sidebar_name") is not False}

    def visible_tenant_ids(self, actor: UserProfileResponse) -> list[str] | None:
        """Client tenants the actor may work on; ``None`` means all of them."""
        if actor.role == Role.SUPER_ADMIN or (actor.role == Role.KAM and settings.KAM_ACCESS_ALL_CLIENTS):
            return None
        if actor.role == Role.CLIENT:
            return [actor.tenant_id] if actor.tenant_id else []
        if actor.role == Role.KAM:
            key = ("kam-tenants", actor.id)
            cached = lookups.get(key, settings.AUTH_CACHE_SECONDS)
            if cached is not MISSING:
                return cached
            assignments = (
                self.database.table("team_client_assignments")
                .select("tenant_id")
                .eq("user_id", actor.id)
                .eq("active", True)
                .execute()
            )
            found = list({row["tenant_id"] for row in assignments.data or []})
            lookups.set(key, found)
            return found
        return []

    def require_access(self, tenant_id: str, actor: UserProfileResponse) -> None:
        allowed = self.visible_tenant_ids(actor)
        if allowed is None or tenant_id in allowed:
            return
        raise HTTPException(status_code=404, detail="Tenant not found.")

    def require_context(self, tenant_id: str, actor: UserProfileResponse, *, write: bool = False) -> None:
        """Validate a tenant ID for one transaction: caller scope, tenant existence, and tenant state.

        Scope is checked first so callers cannot probe which tenant IDs exist; every refusal is a 404.
        A deactivated tenant stays readable by staff for offboarding, but its data is frozen.
        The internal TOFAA tenant holds staff accounts only, so it is never a data context.
        """
        self.require_access(tenant_id, actor)
        tenant = self.tenant_state(tenant_id)
        if tenant is None or tenant.get("tenant_type") == TenantType.INTERNAL.value:
            raise HTTPException(status_code=404, detail="Tenant not found.")
        if write and tenant["status"] == TenantStatus.DEACTIVATED.value:
            raise HTTPException(status_code=409, detail="This tenant is deactivated and cannot be changed.")
        audit.note(actor, tenant_id)

    def tenant_state(self, tenant_id: str) -> dict | None:
        """A tenant's status and type (``None`` when it does not exist), remembered for a few seconds."""
        key = ("tenant-state", tenant_id)
        cached = lookups.get(key, settings.AUTH_CACHE_SECONDS)
        if cached is not MISSING:
            return cached
        result = self.database.table("tenants").select("status,tenant_type").eq("id", tenant_id).limit(1).execute()
        tenant = result.data[0] if result.data else None
        if tenant is not None:  # a missing tenant is not remembered, so a new one shows up at once
            lookups.set(key, tenant)
        return tenant

    def internal_tenant_id(self) -> str:
        result = (
            self.database.table("tenants")
            .select("id")
            .eq("tenant_type", TenantType.INTERNAL.value)
            .limit(1)
            .execute()
        )
        if not result.data:
            raise HTTPException(
                status_code=503,
                detail="The TOFAA team tenant is not set up. Apply the latest database migration.",
            )
        return result.data[0]["id"]

    @staticmethod
    def _normalize_domain(value: str) -> str:
        domain = value.strip().lower().removeprefix("@").rstrip(".")
        if not domain or "." not in domain or " " in domain:
            raise HTTPException(status_code=422, detail="Email domain is invalid.")
        return domain

    def purge(self, tenant_id: str) -> bool:
        """Delete a client and everything of theirs for good, their sign-ins too (database function purge_tenant: all or
        nothing). False when there was nothing left to delete. Callers check permission."""
        try:
            result = self.database.rpc("purge_tenant", {"p_tenant_id": tenant_id}).execute().data or {}
        except APIError as exc:
            for code, message in PURGE_REFUSALS.items():
                if code in str(exc.message) or code == exc.code:
                    raise HTTPException(status_code=409, detail=message) from exc
            logger.exception("Could not delete client %s", tenant_id)
            raise HTTPException(status_code=500, detail="The client could not be deleted. Nothing was removed.") from exc
        for url in result.get("files") or []:
            images.remove_image(self.database, url)
        lookups.clear()
        return bool(result.get("found"))


tenant_service = TenantService()
