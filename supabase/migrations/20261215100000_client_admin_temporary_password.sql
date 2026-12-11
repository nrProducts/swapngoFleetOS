-- A client's administrator no longer gets an email invitation. Super Admin
-- gives them a one-time password; they choose their own at the first sign-in.
--
-- The admin app already forces that change for staff through
-- staff_profiles.must_change_password. 20261212110000 switched it off for client
-- administrators because they used to pick a password when accepting the email.
-- Now they do not, so a new client administrator starts with it switched on.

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
        values (new.user_id, 'ADM-' || upper(substr(replace(new.user_id::text, '-', ''), 1, 8)), true)
        on conflict (user_id) do nothing;

        update public.users set role = 'admin'
         where id = new.user_id and role <> 'admin';
    end if;
    return null;
end $$;

revoke all on function public.grant_client_admin_access() from public, anon, authenticated;

-- Makes one invited administrator of one client active at once. Replaces the
-- email step: there is nothing for the person to confirm.
create or replace function public.platform_activate_admin(p_actor uuid, p_tenant uuid, p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare v_email text;
begin
    if not exists (select 1 from public.platform_users where user_id = p_actor and is_active) then
        raise exception 'Not a platform user.' using errcode = 'insufficient_privilege';
    end if;

    update public.tenant_memberships set status = 'active'
     where tenant_id = p_tenant and user_id = p_user
       and role = 'client_admin' and status = 'invited'
    returning invited_email into v_email;

    if found then
        perform public.platform_audit(p_actor, 'client.admin_activated', p_tenant,
            jsonb_build_object('admin_email', v_email));
    end if;
end $$;

-- Checks that a new password may be issued for this client's administrator and
-- marks the account so the person must choose their own at the next sign-in.
-- Returns the login's email. The password itself is set by the API through
-- Supabase Auth: it never passes through the database.
--
-- Refused for a Super Admin, and for anyone who belongs to another client too:
-- one client's page must not be able to change a login another client relies on.
create or replace function public.platform_reset_admin_password(p_actor uuid, p_tenant uuid, p_user uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare v_email text;
begin
    if not exists (select 1 from public.platform_users where user_id = p_actor and is_active) then
        raise exception 'Not a platform user.' using errcode = 'insufficient_privilege';
    end if;

    if not exists (
        select 1 from public.tenant_memberships
         where tenant_id = p_tenant and user_id = p_user and role = 'client_admin'
    ) then
        raise exception 'That person is not an administrator of this client.' using errcode = 'no_data_found';
    end if;

    if exists (select 1 from public.platform_users where user_id = p_user) then
        raise exception 'That login belongs to the platform team.' using errcode = 'check_violation';
    end if;

    if exists (
        select 1 from public.tenant_memberships
         where user_id = p_user and tenant_id <> p_tenant
    ) then
        raise exception 'That person also belongs to another client. They can use Forgot password instead.'
            using errcode = 'check_violation';
    end if;

    select email into v_email from auth.users where id = p_user;

    update public.staff_profiles set must_change_password = true where user_id = p_user;

    perform public.platform_audit(p_actor, 'client.admin_password_reset', p_tenant,
        jsonb_build_object('admin_email', v_email));
    return v_email;
end $$;

revoke all on function public.platform_activate_admin(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.platform_reset_admin_password(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.platform_activate_admin(uuid, uuid, uuid) to service_role;
grant execute on function public.platform_reset_admin_password(uuid, uuid, uuid) to service_role;
