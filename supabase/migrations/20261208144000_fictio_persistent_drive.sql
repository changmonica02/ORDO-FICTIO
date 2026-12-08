begin;

alter table public.fictio_drive_connections
  alter column drive_actor drop not null,
  add column binding_id uuid not null default gen_random_uuid(),
  add column profile jsonb,
  add column refresh_cipher text,
  add column access_cipher text,
  add column access_expires_at timestamptz,
  add column needs_authorization boolean not null default false,
  add column refresh_lease uuid,
  add column refresh_until timestamptz;

create table public.fictio_drive_setup (
  drive_actor text primary key,
  lease uuid not null,
  expires_at timestamptz not null
);
alter table public.fictio_drive_setup enable row level security;
revoke all on public.fictio_drive_setup from public, anon, authenticated, service_role;

create function public.manage_fictio_drive(
  action text, central_owner uuid, args jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  current_binding public.fictio_drive_connections%rowtype;
  next_actor text := args->>'actor';
  expected uuid := (args->>'binding')::uuid;
  lease_arg uuid := (args->>'lease')::uuid;
begin
  if action = 'read' then
    return (select to_jsonb(c) from public.fictio_drive_connections c where c.owner_id = central_owner);
  end if;

  -- The same ORDO owner can start multiple callbacks or use multiple devices.
  perform pg_advisory_xact_lock(hashtextextended(central_owner::text, 628116));
  select * into current_binding from public.fictio_drive_connections
    where owner_id = central_owner for update;
  if action = 'release_setup' then
    delete from public.fictio_drive_setup where drive_actor = next_actor and lease = lease_arg;
    return 'true'::jsonb;
  end if;
  if current_binding.binding_id is distinct from expected then
    return '"binding_changed"'::jsonb;
  end if;

  if action in ('prepare','replace','remove') then
    if action = 'remove' or current_binding.drive_actor is distinct from next_actor then
      -- Exclude publication changes while the binding and its publication guard are checked.
      perform 1 from public.public_character_share_lock
        where singleton and (lease is null or expires_at <= clock_timestamp()) for update;
      if not found then return '"publication_busy"'::jsonb; end if;
      if current_binding.drive_actor is not null and (
        exists (select 1 from public.public_character_cards
          where owner_id = central_owner and snapshot is not null)
        or exists (select 1 from public.public_character_image_permissions
          where owner_id = central_owner and origin <> 'external')
      ) then return '"publication_pending"'::jsonb; end if;
    end if;

    if action = 'prepare' then
      if exists (select 1 from public.fictio_drive_connections
        where drive_actor = next_actor and owner_id <> central_owner)
      then return '"account_in_use"'::jsonb; end if;
      insert into public.fictio_drive_setup values (next_actor, lease_arg, clock_timestamp() + interval '3 minutes')
        on conflict (drive_actor) do update set lease = excluded.lease, expires_at = excluded.expires_at
        where public.fictio_drive_setup.expires_at <= clock_timestamp();
      return case when found then 'true'::jsonb else '"setup_busy"'::jsonb end;
    end if;
    if action = 'replace' and current_binding.drive_actor is distinct from next_actor then
      perform 1 from public.fictio_drive_setup
        where drive_actor = next_actor and lease = lease_arg and expires_at > clock_timestamp() for update;
      if not found then return '"setup_busy"'::jsonb; end if;
    end if;
    if action = 'remove' then
      update public.fictio_drive_connections set drive_actor = null, binding_id = gen_random_uuid(),
        profile = null, refresh_cipher = null, access_cipher = null, access_expires_at = null,
        needs_authorization = false, refresh_lease = null, refresh_until = null
      where owner_id = central_owner;
      return 'true'::jsonb;
    end if;

    begin
      insert into public.fictio_drive_connections
        (owner_id, drive_actor, profile, refresh_cipher, access_cipher, access_expires_at)
      values (central_owner, next_actor, args->'profile', args->>'refresh', args->>'access',
        (args->>'expires')::timestamptz)
      on conflict (owner_id) do update set
        drive_actor = excluded.drive_actor, profile = excluded.profile,
        binding_id = gen_random_uuid(), refresh_cipher = excluded.refresh_cipher,
        access_cipher = excluded.access_cipher, access_expires_at = excluded.access_expires_at,
        needs_authorization = false, refresh_lease = null, refresh_until = null;
    exception when unique_violation then
      return '"account_in_use"'::jsonb;
    end;
    return 'true'::jsonb;
  end if;

  if current_binding.binding_id is null then return '"binding_changed"'::jsonb; end if;

  if action = 'claim' then
    if current_binding.needs_authorization or current_binding.refresh_cipher is null then
      return '"reauthorize"'::jsonb;
    end if;
    if current_binding.refresh_until > clock_timestamp() then return '"waiting"'::jsonb; end if;
    if current_binding.access_expires_at > clock_timestamp() + interval '60 seconds'
      and current_binding.access_cipher is distinct from args->>'invalid_access'
    then return to_jsonb(current_binding); end if;
    update public.fictio_drive_connections set refresh_lease = lease_arg,
      refresh_until = clock_timestamp() + interval '20 seconds' where owner_id = central_owner;
    return to_jsonb(current_binding) || jsonb_build_object('claimed',true);
  end if;

  if current_binding.refresh_lease is distinct from lease_arg or current_binding.refresh_until <= clock_timestamp()
    or lease_arg is null then return '"binding_changed"'::jsonb; end if;

  case action
    when 'refresh' then
      update public.fictio_drive_connections set
        refresh_cipher = coalesce(args->>'refresh', refresh_cipher), access_cipher = args->>'access',
        access_expires_at = (args->>'expires')::timestamptz, needs_authorization = false,
        refresh_lease = null, refresh_until = null where owner_id = central_owner;
    when 'invalid' then
      update public.fictio_drive_connections set needs_authorization = true,
        access_cipher = null, access_expires_at = null,
        refresh_lease = null, refresh_until = null where owner_id = central_owner;
    when 'release' then
      update public.fictio_drive_connections set refresh_lease = null, refresh_until = null
        where owner_id = central_owner;
    else
      raise exception 'Unsupported Drive action';
  end case;
  return 'true'::jsonb;
end;
$$;

revoke all on function public.manage_fictio_drive(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.manage_fictio_drive(text,uuid,jsonb) to service_role;

commit;
