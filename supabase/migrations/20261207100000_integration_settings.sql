-- GIFTING OS DATABASE ONLY. The TOFAA CRM connection a super admin saves in the app (API key, address) and its log.
-- Server only: row level security is on with no policy, so the browser keys cannot read it. Safe to run twice.

do $$
begin
  if to_regclass('public.leads') is not null or to_regclass('public.tenants') is null then
    raise exception 'This is not the Gifting OS database (it looks like TOFAA CRM). Nothing was changed.';
  end if;
end $$;

create table if not exists public.integration_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.integration_settings enable row level security;
revoke all on public.integration_settings from anon, authenticated;
grant all on public.integration_settings to service_role;

notify pgrst, 'reload schema';
