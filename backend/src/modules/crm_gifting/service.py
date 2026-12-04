"""Gift requests for TOFAA CRM, so a KAM can follow and handle their clients' requests there.

The CRM decides which clients the signed-in person may see and names them in every call; nothing outside that list
is ever returned. Drafts are left out: they are the client's own until submitted.
"""

from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from pydantic import TypeAdapter

from src.core import audit, images
from src.core.concurrency import run_parallel
from src.core.config import settings
from src.modules.crm_gifting.actors import crm_actors
from src.modules.crm_people.groups import _all
from src.modules.gift_requests.schemas import GiftDeliveryUpdate, GiftRequestStatus
from src.modules.gift_requests.service import gift_request_service
from src.modules.tenants.service import tenant_service

STATUSES = [s.value for s in GiftRequestStatus if s != GiftRequestStatus.DRAFT]
# What TOFAA staff may do from each status (the database enforces the same rules). Approval stays with the client.
ACTIONS = {
    "SUBMITTED": ["start_review", "request_info"],
    "IN_REVIEW": ["publish_proposal", "request_info", "reject"],
    "NEEDS_INFO": ["reject"],
    "PROPOSAL_READY": ["request_info"],
    "CONFIRMED": ["start_fulfilment"],
    "IN_PROGRESS": ["dispatch"],
    "DISPATCHED": ["deliver"],
}
NOTE_REQUIRED = {"request_info", "reject"}
CHANGE_DAYS = 3  # how far back client delivery changes are reported to the CRM


def _stamp(value: str) -> str:
    """A database time written the way request times are, so the CRM can compare the two."""
    adapter = TypeAdapter(datetime)
    return adapter.dump_python(adapter.validate_python(value), mode="json")


class CrmGiftingService:
    def __init__(self, requests=None, actors=None, tenants=None) -> None:
        self.requests = requests or gift_request_service
        self.actors = actors or crm_actors
        self.tenants = tenants or tenant_service

    @property
    def db(self):
        return self.requests.database

    def search(
        self, tenant_ids: list[str], *, status: GiftRequestStatus | None, search: str | None, page: int, limit: int,
        group_id: str | None = None, recipient_id: str | None = None,
        date_from: date | None = None, date_to: date | None = None,
    ) -> dict[str, Any]:
        empty = {"items": [], "total": 0, "page": page, "limit": limit, "counts": [], "groups": [], "recipients": []}
        if not tenant_ids:
            return empty
        wanted = [status.value] if status and status.value in STATUSES else ([] if status else STATUSES)
        counts = self._counts(tenant_ids)  # one after the other: both of these use the shared worker pool inside
        groups = self._groups(tenant_ids)
        choices = {"counts": counts, "groups": groups, "recipients": self._recipients(tenant_ids)}
        if not wanted:  # drafts were asked for
            return {**empty, **choices}
        query = self.db.table("gift_requests").select("*", count="exact").in_("tenant_id", tenant_ids).in_("status", wanted)
        if group_id:  # only a group of these clients has members here
            query = query.in_("recipient_id", self.requests._group_member_ids(tenant_ids, group_id))
        if recipient_id:
            query = query.eq("recipient_id", recipient_id)
        if date_from:  # the day the request was created, as in Gifting OS's own list
            query = query.gte("created_at", date_from.isoformat())
        if date_to:
            query = query.lt("created_at", (date_to + timedelta(days=1)).isoformat())
        found = self.requests._page(self.requests._apply_search(query, tenant_ids, search), page, limit)
        items = [item.model_dump(mode="json", by_alias=True) for item in found.items]
        if status == GiftRequestStatus.SUBMITTED:  # the CRM raises one alert per submission
            sent = self.submitted_at([str(item["id"]) for item in items])
            items = [{**item, "submittedAt": sent.get(str(item["id"]))} for item in items]
        return {
            "items": items,
            "total": found.pagination.total_records, "page": page, "limit": limit, **choices,
        }

    def _groups(self, tenant_ids: list[str]) -> list[dict[str, Any]]:
        """These clients' recipient groups, for the CRM's group filter."""
        groups = _all(lambda: self.db.table("spend_recipient_groups").select("id,name,tenant_id")
                      .in_("tenant_id", tenant_ids).order("name").order("id"))
        members = _all(lambda: self.db.table("spend_recipient_group_members").select("group_id,recipient_id")
                       .in_("tenant_id", tenant_ids).order("group_id").order("recipient_id"))
        people = Counter(row["group_id"] for row in members)
        return [{"id": g["id"], "name": g["name"], "tenantId": g["tenant_id"], "people": people[g["id"]]} for g in groups]

    def _recipients(self, tenant_ids: list[str]) -> list[dict[str, Any]]:
        """The people who have a submitted request, for the CRM's recipient filter."""
        # shortcut: read from the requests on every search; keep a summary table if there are many thousands.
        rows = _all(lambda: self.db.table("gift_requests").select("id,recipient_id").in_("tenant_id", tenant_ids)
                    .in_("status", STATUSES).order("id"))
        ids = sorted({row["recipient_id"] for row in rows if row.get("recipient_id")})
        people = [p for start in range(0, len(ids), 150)
                  for p in self.db.table("recipients").select("id,name,tenant_id").in_("tenant_id", tenant_ids)
                  .in_("id", ids[start:start + 150]).execute().data or []]
        return [{"id": p["id"], "name": p["name"], "tenantId": p["tenant_id"]}
                for p in sorted(people, key=lambda p: str(p["name"]).lower())]

    def _counts(self, tenant_ids: list[str]) -> list[dict[str, Any]]:
        """Requests per status across these clients (a list, so status names survive the CRM's camelCase step)."""
        def count(status: str) -> int:
            return (self.db.table("gift_requests").select("id", count="exact").in_("tenant_id", tenant_ids)
                    .eq("status", status).limit(1).execute().count or 0)

        totals = run_parallel(*[lambda s=s: count(s) for s in STATUSES])
        return [{"status": s, "count": n} for s, n in zip(STATUSES, totals)]

    def _row(self, tenant_ids: list[str], request_id: str) -> dict[str, Any]:
        """The request, only if it belongs to one of these clients and has been submitted."""
        rows = []
        if tenant_ids:
            rows = (self.db.table("gift_requests").select("*").eq("id", request_id).in_("tenant_id", tenant_ids)
                    .in_("status", STATUSES).limit(1).execute().data or [])
        if not rows:
            raise HTTPException(status_code=404, detail="Gift request not found.")
        return rows[0]

    def act(
        self, tenant_ids: list[str], request_id: str, action: str, *, crm_user_id: str, crm_user_name: str,
        note: str | None = None, proposal: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if not settings.CRM_KAM_ACTIONS_ENABLED:
            raise HTTPException(status_code=403, detail="Acting from the CRM is switched off in Gifting OS.")
        row = self._row(tenant_ids, request_id)
        # Check everything before an identity is created or anything is written.
        if action not in ACTIONS.get(row["status"], []):
            raise HTTPException(status_code=409, detail="Gift request is not in a valid state for this action.")
        note = (note or "").strip() or None
        if action in NOTE_REQUIRED and not note:
            raise HTTPException(status_code=422, detail="A note is required for this action.")
        if action == "publish_proposal" and not proposal:
            raise HTTPException(status_code=422, detail="A proposal with at least one option is required.")
        tenant = self.tenants.tenant_state(str(row["tenant_id"]))
        if not tenant or tenant["status"] == "DEACTIVATED":
            raise HTTPException(status_code=409, detail="This client is deactivated and cannot be changed.")
        actor = self.actors.get(crm_user_id, crm_user_name)
        audit.note(actor, str(row["tenant_id"]))
        self.requests._transition_rpc(
            str(row["tenant_id"]), request_id, action, actor, note=note,
            proposal=proposal if action == "publish_proposal" else None,
        )
        return self.detail(tenant_ids, request_id)

    def change_delivery(
        self, tenant_ids: list[str], request_id: str, payload: GiftDeliveryUpdate, *, crm_user_id: str, crm_user_name: str,
    ) -> dict[str, Any]:
        """A KAM or admin changes delivery details from the CRM, which has already checked who they are."""
        if not settings.CRM_KAM_ACTIONS_ENABLED:
            raise HTTPException(status_code=403, detail="Acting from the CRM is switched off in Gifting OS.")
        row = self._row(tenant_ids, request_id)
        tenant = self.tenants.tenant_state(str(row["tenant_id"]))
        if not tenant or tenant["status"] == "DEACTIVATED":
            raise HTTPException(status_code=409, detail="This client is deactivated and cannot be changed.")
        actor = self.actors.get(crm_user_id, crm_user_name)
        audit.note(actor, str(row["tenant_id"]))
        self.requests._apply_delivery_change(row, payload, actor)
        return self.detail(tenant_ids, request_id)

    def proposal_image(self, tenant_ids: list[str], request_id: str, content: bytes, content_type: str) -> dict[str, str]:
        """A photo for a proposal option written in the CRM, stored where Gifting OS keeps its own."""
        if not settings.CRM_KAM_ACTIONS_ENABLED:
            raise HTTPException(status_code=403, detail="Acting from the CRM is switched off in Gifting OS.")
        row = self._row(tenant_ids, request_id)
        if row["status"] not in ("IN_REVIEW", "PROPOSAL_READY"):
            raise HTTPException(status_code=409, detail="Photos can only be added while the proposal is being prepared.")
        tenant = self.tenants.tenant_state(str(row["tenant_id"]))
        if not tenant or tenant["status"] == "DEACTIVATED":
            raise HTTPException(status_code=409, detail="This client is deactivated and cannot be changed.")
        url = images.store_image(
            self.db, f"proposals/{row['tenant_id']}/{request_id}", content, content_type, max_bytes=images.PHOTO_MAX_BYTES)
        return {"url": url}

    def delivery_changes(self, tenant_ids: list[str]) -> list[dict[str, Any]]:
        """Recent delivery changes made by client users, for the CRM to alert the KAM about."""
        if not tenant_ids:
            return []
        since = (datetime.now(timezone.utc) - timedelta(days=CHANGE_DAYS)).isoformat()
        events = (self.db.table("gift_request_events").select("*").in_("tenant_id", tenant_ids)
                  .gte("created_at", since).order("created_at", desc=True).limit(200).execute().data or [])
        events = [e for e in events if e.get("from_status") == e.get("to_status")]
        actors = self.requests._profiles([e["actor_user_id"] for e in events if e.get("actor_user_id")])
        events = [e for e in events if actors.get(e.get("actor_user_id"), {}).get("role") == "CLIENT"][:50]
        if not events:
            return []
        rows = (self.db.table("gift_requests").select("id,tenant_id,title,request_code").in_("tenant_id", tenant_ids)
                .in_("id", list({e["gift_request_id"] for e in events})).execute().data or [])
        by_id = {str(r["id"]): r for r in rows}
        return [{
            "eventId": str(e["id"]), "requestId": str(e["gift_request_id"]), "tenantId": str(e["tenant_id"]),
            "title": by_id[str(e["gift_request_id"])]["title"], "requestCode": by_id[str(e["gift_request_id"])].get("request_code"),
            "note": e.get("note"),
        } for e in events if str(e["gift_request_id"]) in by_id]

    def submitted_at(self, request_ids: list[str]) -> dict[str, str]:
        """When each request was last sent to TOFAA. A later delivery change must not look like a new submission."""
        if not request_ids:
            return {}
        events = (self.db.table("gift_request_events").select("gift_request_id,from_status,created_at")
                  .in_("gift_request_id", request_ids).eq("to_status", "SUBMITTED").order("created_at").execute().data or [])
        return {str(e["gift_request_id"]): _stamp(e["created_at"]) for e in events if e.get("from_status") != "SUBMITTED"}

    def detail(self, tenant_ids: list[str], request_id: str) -> dict[str, Any]:
        rows = [self._row(tenant_ids, request_id)]
        events = (self.db.table("gift_request_events").select("*").eq("tenant_id", rows[0]["tenant_id"])
                  .eq("gift_request_id", request_id).order("created_at").order("id").execute().data or [])
        actors = self.requests._profiles([e["actor_user_id"] for e in events if e.get("actor_user_id")])
        history = [{
            "id": str(e["id"]), "fromStatus": e.get("from_status"), "toStatus": e["to_status"], "note": e.get("note"),
            "createdAt": e["created_at"], "actorName": actors.get(e.get("actor_user_id"), {}).get("full_name"),
            "actorRole": actors.get(e.get("actor_user_id"), {}).get("role"),
        } for e in events]
        request = self.requests._enrich([rows[0]])[0].model_dump(mode="json", by_alias=True)
        allowed = ACTIONS.get(rows[0]["status"], []) if settings.CRM_KAM_ACTIONS_ENABLED else []
        return {"request": request, "history": history, "actionsEnabled": settings.CRM_KAM_ACTIONS_ENABLED, "allowedActions": allowed}


crm_gifting_service = CrmGiftingService()
