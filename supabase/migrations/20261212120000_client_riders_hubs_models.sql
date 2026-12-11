-- Riders, hubs, vehicle models and vehicles belong to a client.
--
-- A rider may use the rider app only after a client has added their mobile
-- number. Hubs, models and vehicles are stamped with their client.
--
-- This is NOT yet full data separation: bookings, payments and the rest have no
-- tenant_id, so the admin app stays limited to the first client (see
-- 20261212100000).

-- -------------------------------------------------------------------------
-- Which client a person belongs to
-- -------------------------------------------------------------------------

-- Admin and staff. Staff added in the admin app have no membership row; until
-- data is separated they belong to the first client.
create or replace function public.client_of_staff(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(
        (select m.tenant_id
           from public.tenant_memberships m join public.tenants t on t.id = m.tenant_id
          where m.user_id = p_user and m.role in ('client_admin', 'client_staff') and m.status = 'active'
          order by t.created_at, t.id
          limit 1),
        public.first_client_id())
$$;

create or replace function public.client_of_rider(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select m.tenant_id from public.tenant_memberships m
     where m.user_id = p_user and m.role = 'rider' and m.status = 'active'
$$;

-- A project with no clients yet has nothing to register riders against.
create or replace function public.rider_may_sign_in(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.first_client_id() is null or public.client_of_rider(p_user) is not null
$$;

-- -------------------------------------------------------------------------
-- Riders
-- -------------------------------------------------------------------------

-- One number, one client.
create unique index uq_tenant_memberships_one_rider_client
    on public.tenant_memberships (user_id) where role = 'rider';

-- Adds a rider to the client of the person adding them. The client is never
-- passed in.
create or replace function public.add_client_rider(p_actor uuid, p_user uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_client uuid := public.client_of_staff(p_actor);
begin
    if v_client is null then
        return;
    end if;
    if public.client_of_rider(p_user) is distinct from null
       and public.client_of_rider(p_user) <> v_client then
        raise exception 'This number belongs to another rental company.' using errcode = 'check_violation';
    end if;
    insert into public.tenant_memberships (tenant_id, user_id, role, status, invited_email)
    values (v_client, p_user, 'rider', 'active', p_email)
    on conflict (tenant_id, user_id) do nothing;
end $$;

-- Riders who already exist stay able to sign in.
insert into public.tenant_memberships (tenant_id, user_id, role, status, invited_email)
select public.first_client_id(), u.id, 'rider', 'active', u.email
  from public.users u
 where u.role = 'rider' and public.first_client_id() is not null
on conflict do nothing;

-- -------------------------------------------------------------------------
-- Hubs, vehicle models, vehicles
-- -------------------------------------------------------------------------
-- The default covers code that does not name a client yet: everything it
-- writes today belongs to the first one.
alter table public.hubs
    add column tenant_id uuid references public.tenants (id) on delete restrict
    default public.first_client_id();
alter table public.vehicle_models
    add column tenant_id uuid references public.tenants (id) on delete restrict
    default public.first_client_id();
alter table public.vehicles
    add column tenant_id uuid references public.tenants (id) on delete restrict
    default public.first_client_id();

update public.hubs set tenant_id = public.first_client_id() where tenant_id is null;
update public.vehicle_models set tenant_id = public.first_client_id() where tenant_id is null;
update public.vehicles set tenant_id = public.first_client_id() where tenant_id is null;

create index idx_hubs_tenant on public.hubs (tenant_id);
create index idx_vehicle_models_tenant on public.vehicle_models (tenant_id);
create index idx_vehicles_tenant on public.vehicles (tenant_id);

-- Two clients may both have a hub "MAIN".
alter table public.hubs drop constraint hubs_code_key;
create unique index uq_hubs_client_code on public.hubs (tenant_id, code) nulls not distinct;

-- The pickup hubs of the rider's own client.
create or replace function public.rider_hubs(p_user uuid)
returns table (id uuid, name text, code text, address_line text, city text,
               latitude double precision, longitude double precision)
language sql
stable
security definer
set search_path = ''
as $$
    select h.id, h.name, h.code, h.address_line, h.city, h.latitude, h.longitude
      from public.hubs h
     where h.is_active and h.deleted_at is null
       and h.tenant_id is not distinct from public.client_of_rider(p_user)
     order by h.name
$$;

create or replace function public.rider_nearest_hub(p_user uuid, p_lat double precision, p_lng double precision)
returns table (id uuid, name text, code text, latitude double precision,
               longitude double precision, distance_km double precision)
language sql
stable
security definer
set search_path = ''
as $$
    select h.id, h.name, h.code, h.latitude, h.longitude,
           extensions.st_distance(h.location,
               extensions.st_point(p_lng, p_lat)::extensions.geography) / 1000.0
      from public.hubs h
     where h.is_active and h.deleted_at is null
       and h.tenant_id is not distinct from public.client_of_rider(p_user)
     order by h.location operator(extensions.<->) extensions.st_point(p_lng, p_lat)::extensions.geography
     limit 1
$$;

-- Only the backend calls these.
do $$
declare f text;
begin
    foreach f in array array[
        'client_of_staff(uuid)', 'client_of_rider(uuid)', 'rider_may_sign_in(uuid)',
        'add_client_rider(uuid, uuid, text)', 'rider_hubs(uuid)',
        'rider_nearest_hub(uuid, double precision, double precision)'
    ]
    loop
        execute format('revoke all on function public.%s from public, anon, authenticated', f);
        execute format('grant execute on function public.%s to service_role', f);
    end loop;
end $$;
