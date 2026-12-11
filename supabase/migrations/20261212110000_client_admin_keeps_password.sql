-- A client's administrator chooses their own password when they accept the
-- invitation, so the admin app must not ask them to replace a temporary one.
-- staff_profiles.must_change_password defaults to true, and the record made by
-- 20261212100000 left it that way.

create or replace function public.grant_client_admin_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role = 'client_admin' and new.status = 'active'
       and new.tenant_id = public.first_client_id() then
        -- Someone who is already staff keeps their record as it is.
        insert into public.staff_profiles (user_id, staff_code, must_change_password)
        values (new.user_id, 'ADM-' || upper(substr(replace(new.user_id::text, '-', ''), 1, 8)), false)
        on conflict (user_id) do nothing;

        update public.users set role = 'admin'
         where id = new.user_id and role <> 'admin';
    end if;
    return null;
end $$;

revoke all on function public.grant_client_admin_access() from public, anon, authenticated;

-- Records already made by the function above.
update public.staff_profiles s set must_change_password = false
 where s.must_change_password
   and s.staff_code like 'ADM-%'
   and exists (
        select 1 from public.tenant_memberships m
         where m.user_id = s.user_id and m.role = 'client_admin' and m.status = 'active'
           and m.tenant_id = public.first_client_id()
   );
