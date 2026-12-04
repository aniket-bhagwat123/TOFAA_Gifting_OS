"""Automatic emails to client users: a gift request moved on, and occasions coming up.

Off unless EMAIL_NOTIFICATIONS_ENABLED is true. Everything runs in the background: a failed email is only logged and
never fails the action behind it.
shortcut: no stored queue and no retry; add them if lost emails become a problem.
"""

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from typing import Any

from src.core import graph_mail
from src.core.config import settings
from src.core.email_layout import render
from src.core.supabase import get_supabase_admin_client
from src.modules.users.email import user_email_service

log = logging.getLogger(__name__)
_outbox = ThreadPoolExecutor(max_workers=1, thread_name_prefix="email")  # one at a time: providers limit the rate
IST = timezone(timedelta(hours=5, minutes=30))
DAYS_AHEAD = 7
SEND_FROM_HOUR = 8
EVERY_SECONDS = 60 * 60
MAX_LINES = 40
PAGE = 1000
REMINDER_ROW = "occasion_reminders"  # in integration_settings: the last day reminders went out

STATUS_WORDS = {
    "IN_REVIEW": "is being reviewed",
    "NEEDS_INFO": "needs more information from you",
    "PROPOSAL_READY": "has a proposal ready for you",
    "CONFIRMED": "is confirmed",
    "IN_PROGRESS": "is being prepared",
    "DISPATCHED": "has been dispatched",
    "DELIVERED": "has been delivered",
    "REJECTED": "was rejected",
    "CANCELLED": "was cancelled",
}


def enabled() -> bool:
    return settings.EMAIL_NOTIFICATIONS_ENABLED and user_email_service.is_configured()


NEXT_STEPS = {
    "IN_REVIEW": "Our team is reviewing your request. We will email you when there is an update.",
    "NEEDS_INFO": "Open the request, add the missing information and send it again.",
    "PROPOSAL_READY": "Open the request to compare the options, then approve one or ask for changes.",
    "CONFIRMED": "We will start preparing your gift.",
    "IN_PROGRESS": "Your gift is being prepared. We will email you when it is dispatched.",
    "DISPATCHED": "Your gift is on its way. We will email you when it is delivered.",
    "DELIVERED": "No action is needed.",
    "REJECTED": "Open the request for details, or raise a new one.",
    "CANCELLED": "No gift will be sent for this request. You can raise a new one at any time.",
}


def _send(to: str, subject: str, path: str, key: str, *, button: str, **content) -> None:
    site = settings.FRONTEND_URL.rstrip("/")
    body = render(button=(button, site + path), logo_url=f"{site}/icons/icon-192.png",
                  footer="TOFAA Gifting OS · Automatic notification", **content)
    subject = " ".join(subject.split())
    graph = graph_mail.configured()
    try:
        if graph:
            graph_mail.send(to, subject, body)
        else:
            import resend

            resend.api_key = settings.RESEND_API_KEY
            resend.Emails.send(
                {"from": settings.RESEND_FROM_EMAIL, "to": [to], "subject": subject, "html": body},
                {"idempotency_key": key},  # Resend drops a repeat of the same key for 24 hours
            )
    except Exception:  # noqa: BLE001
        log.warning("notification email failed: %s", key, exc_info=True)
    time.sleep(graph_mail.PAUSE_SECONDS if graph else 0.6)


def request_status_changed(row: dict[str, Any], actor_id: str) -> None:
    """Tell the client user who raised the request. Not for their own actions."""
    if not enabled() or str(row.get("created_by_user_id")) == str(actor_id) or row.get("status") not in STATUS_WORDS:
        return
    _outbox.submit(_tell_requester, dict(row))


def delivery_changed(row: dict[str, Any], actor_id: str, changes: list[str]) -> None:
    """Tell the client user who raised the request when someone else changes where or when it is delivered."""
    if not enabled() or str(row.get("created_by_user_id")) == str(actor_id):
        return
    _outbox.submit(_tell_delivery, dict(row), list(changes))


def _tell_delivery(row: dict[str, Any], changes: list[str]) -> None:
    try:
        found = (
            get_supabase_admin_client().table("profiles").select("email,full_name")
            .eq("id", row["created_by_user_id"]).eq("role", "CLIENT").eq("is_active", True).execute().data
        )
        if not found:
            return
        _send(
            found[0]["email"], f'Delivery details changed for "{row["title"]}".', f"/requests/{row['id']}",
            f"request/{row['id']}/delivery/{row.get('updated_at')}",
            button="View request", eyebrow="Gift request update", heading="Delivery details changed",
            name=found[0].get("full_name"), intro=["The delivery details of a gift request you raised were changed.", *changes],
            details=[("Request ID", row.get("request_code")), ("Request", row["title"]), ("Deliver by", _day(row.get("delivery_date")))],
            note="If this is not right, contact your TOFAA account manager.", reason="You get this because you raised this gift request.",
        )
    except Exception:  # noqa: BLE001
        log.warning("delivery change email failed for %s", row.get("id"), exc_info=True)


def _money(value: Any) -> str | None:
    """5,00,000 style, as rupees are written."""
    if value in (None, ""):
        return None
    digits = str(int(round(float(value))))
    head, tail = digits[:-3], digits[-3:]
    groups = []
    while head:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return "₹" + ",".join([*groups, tail])


def _day(value: Any) -> str | None:
    return f"{date.fromisoformat(str(value)[:10]):%d %b %Y}" if value else None


def _tell_requester(row: dict[str, Any]) -> None:
    try:
        db = get_supabase_admin_client()
        found = (
            db.table("profiles").select("email,full_name")
            .eq("id", row["created_by_user_id"]).eq("role", "CLIENT").eq("is_active", True).execute().data
        )
        if not found:  # raised by TOFAA staff or someone who has left
            return
        person = db.table("recipients").select("name").eq("id", row.get("recipient_id")).execute().data if row.get("recipient_id") else []
        status = row["status"]
        words = STATUS_WORDS[status]
        _send(
            found[0]["email"], f'Your gift request "{row["title"]}" {words}.', f"/requests/{row['id']}",
            f"request/{row['id']}/{status}/{row.get('updated_at')}",
            button="Review proposal" if status == "PROPOSAL_READY" else "View request",
            eyebrow="Gift request update", heading=f"Your request {words}", name=found[0].get("full_name"),
            intro=["There is an update on a gift request you raised."],
            details=[
                ("Request ID", row.get("request_code")), ("Request", row["title"]), ("Gift for", person[0]["name"] if person else None),
                ("Status", status.replace("_", " ").capitalize()), ("Deliver by", _day(row.get("delivery_date"))),
                ("Budget", _money(row.get("requested_budget"))),
                ("What we need", row.get("status_note") if status == "NEEDS_INFO" else None),
            ],
            note=NEXT_STEPS[status], reason="You get this because you raised this gift request.",
        )
    except Exception:  # noqa: BLE001
        log.warning("request status email failed for %s", row.get("id"), exc_info=True)


def _all(query) -> list[dict[str, Any]]:
    """Every row of a query, past the database's page limit. `query` builds it afresh, ordered by id."""
    out: list[dict[str, Any]] = []
    while True:
        rows = query().order("id").range(len(out), len(out) + PAGE - 1).execute().data or []
        out += rows
        if len(rows) < PAGE:
            return out


def _falls_on(value: str | None, on: date) -> bool:
    """Whether a yearly date (birthday, anniversary) comes round on `on`. 29 Feb counts as 28 Feb in a common year."""
    if not value:
        return False
    day = date.fromisoformat(str(value)[:10])
    try:
        return day.replace(year=on.year) == on
    except ValueError:
        return on == date(on.year, 2, 28)


def occasion_lines(festivals: list[dict], events: list[dict], people: list[dict], on: date) -> list[str]:
    names = {p["id"]: p["name"] for p in people}
    lines = [f"Festival: {f['occasion_name']}" for f in festivals]
    listed = set()
    for p in people:
        for label, key in (("Birthday", "date_of_birth"), ("Anniversary", "anniversary_date")):
            if _falls_on(p.get(key), on):
                lines.append(f"{label}: {p['name']}")
                listed.add((p["id"], label.lower()))
    for event in events:
        who, title = event.get("recipient_id"), str(event["event_name"])
        if any((who, kind) in listed and kind in title.lower() for kind in ("birthday", "anniversary")):
            continue  # already listed from the person's own date
        lines.append(f"{title}: {names[who]}" if who in names else title)
    if len(lines) > MAX_LINES:
        lines = lines[:MAX_LINES] + [f"and {len(lines) - MAX_LINES} more."]
    return lines


def send_occasion_reminders(today: date) -> None:
    """One email per client user about everything that falls DAYS_AHEAD days from today."""
    db = get_supabase_admin_client()
    on = today + timedelta(days=DAYS_AHEAD)
    tenants = _all(lambda: db.table("tenants").select("id").eq("status", "ACTIVE").neq("tenant_type", "INTERNAL"))
    for tenant in tenants:
        tid = tenant["id"]
        try:
            members = _all(lambda: db.table("tenant_memberships").select("user_id").eq("tenant_id", tid).eq("status", "ACTIVE"))
            ids = [m["user_id"] for m in members]
            if not ids:
                continue
            users = db.table("profiles").select("id,email,full_name").in_("id", ids).eq("role", "CLIENT").eq("is_active", True).execute().data
            if not users:
                continue
            festivals = (
                db.table("occasions").select("occasion_name").eq("is_active", True).eq("occasion_date", on.isoformat())
                .or_(f"tenant_id.is.null,tenant_id.eq.{tid}").execute().data or []
            )
            events = _all(lambda: db.table("events").select("recipient_id,event_name").eq("tenant_id", tid)
                          .eq("is_active", True).eq("event_date", on.isoformat()))
            people = _all(lambda: db.table("recipients").select("id,name,date_of_birth,anniversary_date")
                          .eq("tenant_id", tid).is_("deleted_at", "null"))
            lines = occasion_lines(festivals, events, people, on)
            if not lines:
                continue
            for user in users:
                _send(
                    user["email"], f"Occasions on {on:%d %b}", "/occasions", f"occasions/{tid}/{user['id']}/{on.isoformat()}",
                    button="Plan gifts", eyebrow="Upcoming occasions", heading=f"Occasions on {on:%d %B}",
                    name=user.get("full_name"), intro=[f"These occasions are {DAYS_AHEAD} days away. Now is a good time to plan gifts."],
                    details=[("Date", f"{on:%A, %d %B %Y}"), ("Days to go", DAYS_AHEAD)],
                    sections=[("What's coming up", [(line, None) for line in lines])],
                    note="Open Occasions to set a budget and send a gift request to TOFAA.",
                    reason="You get this because you manage gifting for your organisation.",
                )
        except Exception:  # noqa: BLE001 - one client's failure must not stop the others
            log.warning("occasion reminders failed for tenant %s", tid, exc_info=True)


def send_reminders_once(today: date) -> None:
    """Graph does not drop repeats, so the day is saved in the database: a restart must not email everyone again."""
    table = get_supabase_admin_client().table("integration_settings")
    saved = table.select("value").eq("key", REMINDER_ROW).limit(1).execute().data
    if saved and (saved[0].get("value") or {}).get("sentOn") == today.isoformat():
        return
    # Saved before sending: a run cut short is not repeated.
    get_supabase_admin_client().table("integration_settings").upsert(
        {"key": REMINDER_ROW, "value": {"sentOn": today.isoformat()}}, on_conflict="key").execute()
    send_occasion_reminders(today)


def _loop() -> None:
    # shortcut: a day the server is down all day is missed; add catch-up if that matters.
    sent_on: date | None = None
    while True:
        try:
            now = datetime.now(IST)
            if now.hour >= SEND_FROM_HOUR and sent_on != now.date():
                send_reminders_once(now.date())
                sent_on = now.date()
        except Exception:  # noqa: BLE001
            log.warning("occasion reminder run failed", exc_info=True)
        time.sleep(EVERY_SECONDS)


def start() -> None:
    if enabled():
        threading.Thread(target=_loop, name="occasion-reminders", daemon=True).start()
