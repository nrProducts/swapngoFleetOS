-- =========================================================================
-- Who can become what
--
--   * Public sign-up creates riders, and only riders.
--   * Staff are added by a client's administrator.
--   * Administrators are added only from the Super Admin panel.
--
-- Fixes a privilege escalation: handle_new_auth_user() took the new account's
-- role from raw_user_meta_data, which the person signing up writes. A phone
-- sign-up sent with {"role":"admin"} created an active admin.
-- =========================================================================

-- Every new login starts as a rider. Nothing in its metadata changes that.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
    if new.phone is not null and new.phone <> ''
       and new.phone !~ '^\+?91[6-9][0-9]{9}$' then
        raise exception 'Enter a valid 10-digit Indian mobile number.'
            using errcode = 'check_violation';
    end if;

    insert into public.users (id, full_name, phone, email, role)
    values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.phone, new.email, 'rider')
    on conflict (id) do nothing;

    insert into public.rider_profiles (user_id) values (new.id) on conflict do nothing;
    return new;
end $$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

-- Turns a freshly created login into a staff account, in one transaction so
-- the role and profile check (trg_users_profile_matches_role) holds. It can
-- only make staff: never an administrator.
create or replace function public.make_staff_account(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
    insert into public.staff_profiles (user_id, staff_code)
    values (p_user, 'STF-' || upper(substr(replace(p_user::text, '-', ''), 1, 8)))
    on conflict (user_id) do nothing;

    delete from public.rider_profiles where user_id = p_user;

    update public.users set role = 'staff'
     where id = p_user and role in ('rider', 'staff');
    if not found then
        raise exception 'This account cannot be made staff.' using errcode = 'check_violation';
    end if;
end $$;

revoke all on function public.make_staff_account(uuid) from public, anon, authenticated;
grant execute on function public.make_staff_account(uuid) to service_role;

-- Only riders sign in with a phone number. Stops a staff or admin login from
-- gaining one later, for example through the browser's own auth client.
create or replace function public.guard_phone_login()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
    if coalesce(new.phone, '') <> '' and new.phone is distinct from old.phone
       and exists (select 1 from public.users u where u.id = new.id and u.role <> 'rider') then
        raise exception 'Only riders can sign in with a phone number.'
            using errcode = 'check_violation';
    end if;
    return new;
end $$;

revoke all on function public.guard_phone_login() from public, anon, authenticated;

create trigger trg_auth_users_guard_phone_login
    before update of phone on auth.users
    for each row execute function public.guard_phone_login();

-- The API connects as service_role, so this stops any API route or job from
-- creating an administrator, including one added by mistake later. A database
-- operator, and a future security definer platform function, still can.
create or replace function public.guard_admin_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if new.role = 'admin' and current_user = 'service_role'
       and (tg_op = 'INSERT' or old.role is distinct from 'admin') then
        raise exception 'Administrators are added only from the Super Admin panel.'
            using errcode = 'insufficient_privilege';
    end if;
    return new;
end $$;

revoke all on function public.guard_admin_role() from public, anon, authenticated;

create trigger trg_users_guard_admin_role
    before insert or update of role on public.users
    for each row execute function public.guard_admin_role();
