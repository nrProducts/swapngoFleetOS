-- platform_reset_admin_password (20261215100000) reads the login's email from
-- auth.users. The API role cannot read that table, so the call failed with
-- "permission denied for table users". Like platform_find_login, it has to run
-- as its owner. The checks on who is calling are unchanged and still come first.

create or replace function public.platform_reset_admin_password(p_actor uuid, p_tenant uuid, p_user uuid)
returns text
language plpgsql
security definer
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

revoke all on function public.platform_reset_admin_password(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.platform_reset_admin_password(uuid, uuid, uuid) to service_role;
