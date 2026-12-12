-- An administrator added from Super Admin becomes an admin, whichever client
-- they belong to. Until now only the first client's administrators did
-- (20261212100000, last replaced in 20261215100000), so a second client's
-- administrator stayed a rider and the admin app refused them.
--
-- NOT full data separation. Hubs, vehicle models, vehicles, payment settings,
-- stock and job cards are scoped to the signed-in person's client. Bookings,
-- rentals, invoices, KYC and the rest still have no tenant_id, so every
-- administrator sees the same pool there. See apps/super-admin/README.md.

create or replace function public.grant_client_admin_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role = 'client_admin' and new.status = 'active' then
        -- Someone who is already staff keeps their record as it is.
        insert into public.staff_profiles (user_id, staff_code, must_change_password)
        values (new.user_id, 'ADM-' || upper(substr(replace(new.user_id::text, '-', ''), 1, 8)), true)
        on conflict (user_id) do nothing;

        update public.users set role = 'admin'
         where id = new.user_id and role <> 'admin';
    end if;
    return null;
end $$;

revoke all on function public.grant_client_admin_access() from public, anon, authenticated;

-- The branding shown after sign-in is the person's own client, not the first.
create or replace function public.my_client_branding()
returns table (name text, logo_path text, icon_path text, primary_color text)
language sql
stable
security definer
set search_path = ''
as $$
    select t.name, t.logo_path, t.icon_path, t.primary_color
      from public.tenants t
     where t.id = public.client_of_staff(auth.uid())
       and exists (
            select 1 from public.users u
             where u.id = auth.uid() and u.role in ('admin', 'staff')
       )
$$;

revoke all on function public.my_client_branding() from public, anon;
grant execute on function public.my_client_branding() to authenticated;

-- Administrators of other clients who were already active.
update public.tenant_memberships set status = status
 where role = 'client_admin' and status = 'active';
