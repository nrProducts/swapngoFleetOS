-- The admin app follows the client set up in Super Admin: its name, logo and
-- colour, and its administrators can sign in.
--
-- Client data is NOT separated yet: the business tables have no tenant_id, so
-- everything in them is one pool. Until they do, that pool belongs to the FIRST
-- client, and only that client's administrators may use the admin app. Letting
-- a second client's administrator in would show them the first client's riders
-- and payments. Remove this limit in the migration that adds the separation.

create or replace function public.first_client_id()
returns uuid
language sql
stable
set search_path = ''
as $$
    select id from public.tenants order by created_at, id limit 1
$$;

revoke all on function public.first_client_id() from public, anon, authenticated;
grant execute on function public.first_client_id() to service_role;

-- An administrator added from Super Admin becomes an admin once their
-- invitation is accepted. Nothing of theirs is deleted: someone who was a rider
-- keeps their rider records.
create or replace function public.grant_client_admin_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role = 'client_admin' and new.status = 'active'
       and new.tenant_id = public.first_client_id() then
        insert into public.staff_profiles (user_id, staff_code)
        values (new.user_id, 'ADM-' || upper(substr(replace(new.user_id::text, '-', ''), 1, 8)))
        on conflict (user_id) do nothing;

        update public.users set role = 'admin'
         where id = new.user_id and role <> 'admin';
    end if;
    return null;
end $$;

revoke all on function public.grant_client_admin_access() from public, anon, authenticated;

create trigger trg_tenant_memberships_admin_access
    after insert or update of role, status on public.tenant_memberships
    for each row execute function public.grant_client_admin_access();

-- Name, logo and colour for the signed-in admin or staff member. It takes no
-- argument: who is asking comes only from the login token.
create or replace function public.my_client_branding()
returns table (name text, logo_path text, icon_path text, primary_color text)
language sql
stable
security definer
set search_path = ''
as $$
    select t.name, t.logo_path, t.icon_path, t.primary_color
      from public.tenants t
     where t.id = public.first_client_id()
       and exists (
            select 1 from public.users u
             where u.id = auth.uid() and u.role in ('admin', 'staff')
       )
$$;

revoke all on function public.my_client_branding() from public, anon;
grant execute on function public.my_client_branding() to authenticated;

-- Administrators of the first client who had already accepted.
update public.tenant_memberships set status = status
 where role = 'client_admin' and status = 'active';
