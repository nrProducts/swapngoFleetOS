-- A login token now names the client of the person it belongs to.
--
-- The row-level policies added in 20261216110000 (and the earlier tenancy work)
-- compare a row's tenant_id with current_tenant(), which reads the `tenant_id`
-- claim of the token. No token carried that claim, so the policies did nothing.
-- The access-token hook now adds it, from users.tenant_id, so a direct call
-- to the database with a rider's or an administrator's token reaches only
-- their own client's rows, not just the ones the backend filters.
--
-- A person with no client (the Super Admin team, a login not yet added by any
-- client) gets no claim and is judged by the existing policies alone, as before.
-- Tokens already issued keep working without the claim until they refresh.
--
-- The hook was already registered (it adds user_role), so nothing to enable.

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
    v_role   public.user_role;
    v_tenant uuid;
    v_claims jsonb;
begin
    select u.role, u.tenant_id into v_role, v_tenant
    from public.users u
    where u.id = (event ->> 'user_id')::uuid;

    v_claims := coalesce(event -> 'claims', '{}'::jsonb);
    v_claims := jsonb_set(v_claims, '{user_role}', to_jsonb(coalesce(v_role, 'rider'::public.user_role)));
    if v_tenant is not null then
        v_claims := jsonb_set(v_claims, '{tenant_id}', to_jsonb(v_tenant::text));
    end if;

    return jsonb_set(event, '{claims}', v_claims);
end $$;

revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
