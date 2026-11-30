-- Permanently removes one client organisation and everything that belongs to it ("Delete client", here and in TOFAA CRM).
-- Refused for a client with business history. One call is one transaction: it removes everything or nothing.
-- The client's own sign-ins are deleted too. Returns their ids and the stored pictures, which the server removes.
create or replace function public.purge_tenant(p_tenant_id uuid, p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    v_type text;
    v_users jsonb;
    v_ids uuid[];
    v_files jsonb;
    v_table text;
    v_rows bigint;
    v_progress boolean;
    v_left text[];
begin
    select tenant_type::text into v_type from public.tenants where id = p_tenant_id for update;
    if not found then
        return jsonb_build_object('found', false, 'userIds', '[]'::jsonb, 'files', '[]'::jsonb);
    end if;
    if v_type = 'INTERNAL' then
        raise exception 'internal_tenant' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.gifts where tenant_id = p_tenant_id)
       or exists (select 1 from public.credit_ledger_entries where tenant_id = p_tenant_id)
       or exists (select 1 from public.gift_requests where tenant_id = p_tenant_id
                  and status in ('CONFIRMED', 'IN_PROGRESS', 'DISPATCHED', 'DELIVERED')) then
        raise exception 'tenant_has_orders' using errcode = 'P0001';
    end if;

    if exists (select 1 from public.tenant_memberships where tenant_id = p_tenant_id and membership_type <> 'CLIENT') then
        raise exception 'tenant_has_staff' using errcode = 'P0001';  -- never delete a TOFAA person's sign-in
    end if;
    select coalesce(array_agg(user_id), '{}'), coalesce(jsonb_agg(user_id), '[]'::jsonb) into v_ids, v_users
      from public.tenant_memberships where tenant_id = p_tenant_id;
    select coalesce(jsonb_agg(url), '[]'::jsonb) into v_files from (
        select logo_url as url from public.tenants where id = p_tenant_id
        union all select avatar_url from public.recipients where tenant_id = p_tenant_id
    ) pictures where url is not null;
    if p_dry_run then
        return jsonb_build_object('found', true, 'userIds', v_users, 'files', v_files);
    end if;

    -- History that can otherwise never be changed. The switches are part of this transaction.
    alter table public.credit_request_events disable trigger credit_request_events_immutable;
    alter table public.gift_request_events disable trigger gift_request_events_immutable;
    alter table public.audit_log disable trigger audit_log_append_only;
    alter table public.recipient_audit disable trigger recipient_audit_append_only;

    -- Every table that carries the client's id, repeated until the rows other rows point at can go too.
    loop
        v_progress := false;
        v_left := '{}';
        for v_table in
            select c.table_name from information_schema.columns c
              join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
             where c.table_schema = 'public' and c.column_name = 'tenant_id' and t.table_type = 'BASE TABLE'
             order by c.table_name
        loop
            begin
                execute format('delete from public.%I where tenant_id = $1', v_table) using p_tenant_id;
                get diagnostics v_rows = row_count;
                v_progress := v_progress or v_rows > 0;
            exception when foreign_key_violation or restrict_violation then
                v_left := v_left || v_table;
            end;
        end loop;
        exit when cardinality(v_left) = 0;
        if not v_progress then
            raise exception 'tenant_purge_blocked: %', array_to_string(v_left, ', ') using errcode = 'P0001';
        end if;
    end loop;
    delete from public.tenants where id = p_tenant_id;
    -- Their profiles go with them, so the email addresses can be used again.
    delete from auth.users where id = any(v_ids);

    alter table public.credit_request_events enable trigger credit_request_events_immutable;
    alter table public.gift_request_events enable trigger gift_request_events_immutable;
    alter table public.audit_log enable trigger audit_log_append_only;
    alter table public.recipient_audit enable trigger recipient_audit_append_only;

    return jsonb_build_object('found', true, 'userIds', v_users, 'files', v_files);
end; $$;

revoke all on function public.purge_tenant(uuid, boolean) from public, anon, authenticated;
grant execute on function public.purge_tenant(uuid, boolean) to service_role;
notify pgrst, 'reload schema';
