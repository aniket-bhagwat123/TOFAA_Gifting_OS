-- Whether a client's name is written in their team's side menu (under the logo). Shown unless switched off on Add / Edit client.
-- Safe to run twice.
alter table public.tenants add column if not exists show_sidebar_name boolean not null default true;

notify pgrst, 'reload schema';
