"""Build the SQL that copies three clients from the Gifting OS DEV database into PRODUCTION.

    # from TOFAA_Gifting_OS
    uv run --no-project --with httpx --with python-dotenv --with bcrypt python data_migration/dev_to_prod.py
    uv run ... python data_migration/dev_to_prod.py --upload-logos   # writes the logo files to PRODUCTION storage

Reads DEV only (backend/.env.bak). It never writes to a database. In data_migration/out/ (not committed) it writes:
  1_dry_run.sql   run in the PRODUCTION SQL editor: does everything, then undoes it and reports "DRY RUN OK"
  2_apply.sql     the same, and commits. One transaction: all of it is saved, or none of it
  passwords.csv   a temporary password for each user (passwords cannot be read from DEV); they must change it
"""
import csv
import json
import secrets
import sys
from pathlib import Path
from urllib.parse import urlsplit

import bcrypt
import httpx
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parent / "out"
TENANTS = {
    "685d0b6c-21e0-4edd-8615-c3c4ffede55e": "kapil sons group",
    "111afb9e-6e6a-40b8-ae64-dca2680219aa": "Mantra",
    "1e9947a4-a965-4d2a-b8ce-8e564f016e2c": "PRIMUS PARTNERS",
}
# Everything with rows for these clients. Any other table that gains rows stops the build (see check_nothing_left).
COPIED = ["tenants", "tenant_memberships", "tenant_invitations", "import_batches", "recipients", "recipient_addresses", "audit_log"]
PAGE = 1000
ADMIN = "00000000-0000-0000-0000-0000000000ad"  # stands for the production super admin until the SQL runs

env = dotenv_values(ROOT / "backend/.env.bak")
prod = dotenv_values(ROOT / "backend/.env.production")
DEV_URL, PROD_URL = env["SUPABASE_URL"].rstrip("/"), prod["SUPABASE_URL"].rstrip("/")
assert DEV_URL != PROD_URL, ".env.bak and .env.production point at the same database"
dev = httpx.Client(base_url=DEV_URL, timeout=60,
                   headers={"apikey": env["SUPABASE_SERVICE_ROLE_KEY"], "Authorization": "Bearer " + env["SUPABASE_SERVICE_ROLE_KEY"]})


def read(table: str, order: str = "id", **params) -> list[dict]:
    rows: list[dict] = []
    while True:
        res = dev.get(f"/rest/v1/{table}", params={"select": "*", "order": order, "offset": len(rows), "limit": PAGE, **params})
        res.raise_for_status()
        rows += res.json()
        if len(res.json()) < PAGE:
            return rows


def check_nothing_left(schema: dict) -> None:
    ids = f"in.({','.join(TENANTS)})"
    for table, spec in schema.items():
        if "tenant_id" in spec["properties"] and table not in COPIED:
            res = dev.get(f"/rest/v1/{table}", params={"select": "tenant_id", "tenant_id": ids, "limit": 1})
            res.raise_for_status()
            if res.json():
                sys.exit(f"DEV table {table!r} has rows for these clients and this script does not copy it. Add it first.")


def block(table: str, rows: list[dict], skip: tuple = ()) -> str:
    """INSERT of the rows, typed by the PRODUCTION table itself. ADMIN in the data becomes the production super admin."""
    if not rows:
        return ""
    cols = [c for c in rows[0] if c not in skip]
    data = json.dumps([{c: r[c] for c in cols} for r in rows], ensure_ascii=False)
    assert "$mig$" not in data
    names = ", ".join(f'"{c}"' for c in cols)
    source = f"$mig${data}$mig$"
    if ADMIN in data:
        source = f"replace({source}, '{ADMIN}', (select id::text from public.profiles where role = 'SUPER_ADMIN' order by created_at limit 1))"
    return f"""insert into public.{table} ({names})
select {names} from jsonb_populate_recordset(null::public.{table}, {source}::jsonb);
"""


def text(value) -> str:
    return "null" if value is None else "'" + str(value).replace("'", "''") + "'"


def main() -> None:
    schema = dev.get("/rest/v1/").raise_for_status().json()["definitions"]
    check_nothing_left(schema)
    ids = f"in.({','.join(TENANTS)})"
    data = {t: read(t, **({"id": ids} if t == "tenants" else {"tenant_id": ids})) for t in COPIED}
    found = {t["id"]: t["name"] for t in data["tenants"]}
    assert found == TENANTS, f"DEV clients differ from the expected three: {found}"

    user_ids = {m["user_id"] for m in data["tenant_memberships"]}
    users = read("profiles", id=f"in.({','.join(user_ids)})")
    assert len(users) == len(user_ids) and all(u["role"] == "CLIENT" for u in users), "expected client users only"
    invites = {i["user_id"]: i for i in data["tenant_invitations"]}
    assert set(invites) == user_ids and len(data["tenant_invitations"]) == len(users), "expected one invitation per user"

    OUT.mkdir(exist_ok=True)
    logos = []
    for t in data["tenants"]:
        url = t.get("logo_url")
        if url and url.startswith(DEV_URL):
            logos.append(urlsplit(url).path.split("/storage/v1/object/public/", 1)[1])  # bucket/path
            t["logo_url"] = url.replace(DEV_URL, PROD_URL)
    if "--upload-logos" in sys.argv:
        key = prod["SUPABASE_SERVICE_ROLE_KEY"]
        for path in logos:
            img = dev.get(f"/storage/v1/object/public/{path}").raise_for_status()
            httpx.post(f"{PROD_URL}/storage/v1/object/{path}", content=img.content, timeout=60, headers={
                "apikey": key, "Authorization": "Bearer " + key, "x-upsert": "true",
                "content-type": img.headers["content-type"]}).raise_for_status()
            print("uploaded to production:", path)
        return

    # People who only appear as "who did it" (TOFAA staff in DEV) become the PRODUCTION super admin.
    for table, col in (("tenant_invitations", "invited_by_user_id"), ("audit_log", "actor_user_id")):
        for r in data[table]:
            if r[col] and r[col] not in user_ids:
                r[col] = ADMIN

    tenant_list = ",".join(text(t) for t in TENANTS)
    emails = ",".join(text(u["email"].lower()) for u in users)
    sql = [f"""begin;

do $$ begin
  if to_regclass('public.leads') is not null or to_regclass('public.tenants') is null then
    raise exception 'This is not the Gifting OS database. Nothing was changed.';
  end if;
  if exists (select 1 from public.tenants where id in ({tenant_list}) or lower(name) in ({",".join(text(n.lower()) for n in TENANTS.values())})) then
    raise exception 'One of these clients already exists here (already migrated?). Nothing was changed.';
  end if;
  if exists (select 1 from auth.users where lower(email) in ({emails}) or id in ({",".join(text(u["id"]) for u in users)})) then
    raise exception 'One of these users already exists here. Nothing was changed.';
  end if;
  if not exists (select 1 from public.profiles where role = 'SUPER_ADMIN') then
    raise exception 'There is no super admin here to own the invitations. Nothing was changed.';
  end if;
end $$;
""", block("tenants", data["tenants"])]

    # Sign-up needs a pending invitation: the database then creates the profile and membership itself.
    pending = [{**i, "status": "PENDING", "user_id": None, "expires_at": "2999-01-01T00:00:00Z"} for i in data["tenant_invitations"]]
    sql.append(block("tenant_invitations", pending))
    passwords = []
    for u in users:
        password = "Tf@" + secrets.token_urlsafe(9) + "7a"
        passwords.append((u["email"], u["full_name"], password))
        hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(10)).decode()
        uid, email, meta = text(u["id"]), text(u["email"].lower()), text(json.dumps({"full_name": u["full_name"] or ""}))
        sql.append(f"""insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', {uid}, 'authenticated', 'authenticated', {email}, {text(hashed)}, now(),
  '{{"provider":"email","providers":["email"]}}', {meta}, {text(u["created_at"])}, now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
values (gen_random_uuid(), {uid}, {uid}, 'email', jsonb_build_object('sub', {uid}, 'email', {email}, 'email_verified', true), now(), now());
""")
        sets = ", ".join(f'"{c}" = {text(u[c])}' for c in ("full_name", "avatar_url", "is_active", "mobile_number", "created_at"))
        sql.append(f"update public.profiles set {sets}, must_reset_password = true where id = {uid};\n")
    for m in data["tenant_memberships"]:
        sql.append(f"update public.tenant_memberships set status = {text(m['status'])}, created_at = {text(m['created_at'])} "
                   f"where user_id = {text(m['user_id'])} and tenant_id = {text(m['tenant_id'])};\n")
    for i in data["tenant_invitations"]:
        sets = ", ".join(f'"{c}" = {text(i[c])}' for c in ("status", "user_id", "expires_at", "sent_at", "accepted_at"))
        sql.append(f"update public.tenant_invitations set {sets} where id = {text(i['id'])};\n")

    sql.append(block("import_batches", data["import_batches"]))
    sql.append(block("recipients", data["recipients"]))
    sql.append(block("recipient_addresses", data["recipient_addresses"]))
    sql.append(block("audit_log", sorted(data["audit_log"], key=lambda r: r["id"]), skip=("id",)))  # production numbers them

    checks = "\n".join(
        f"""  select count(*) into n from public.{t} where {"id" if t == "tenants" else "tenant_id"} in ({tenant_list});
  if n <> {len(data[t])} then raise exception '{t}: expected {len(data[t])}, found %. Nothing was changed.', n; end if;"""
        for t in COPIED)
    sql.append(f"do $$ declare n int; begin\n{checks}\nend $$;\n")

    body = "".join(sql)

    summary = ", ".join(f"{len(data[t])} {t}" for t in COPIED) + f", {len(users)} users"
    (OUT / "1_dry_run.sql").write_text(
        body + f"do $$ begin raise exception 'DRY RUN OK: {summary}. Nothing was saved.'; end $$;\nrollback;\n", encoding="utf-8")
    (OUT / "2_apply.sql").write_text(body + f"commit;\nselect 'Migrated: {summary}' as result;\n", encoding="utf-8")
    with open(OUT / "passwords.csv", "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows([("email", "name", "temporary_password"), *passwords])
    print("DEV", DEV_URL, "-> PRODUCTION", PROD_URL)
    print(summary, f"| logos: {len(logos)}")
    print("written to", OUT)


if __name__ == "__main__":
    main()
