-- The client's colour, picked on Add client. Their team sees it after signing in. Empty means the app's own colour.
-- Safe to run twice.
alter table public.tenants add column if not exists brand_color text
  check (brand_color is null or brand_color ~ '^#[0-9A-F]{6}$');

notify pgrst, 'reload schema';
