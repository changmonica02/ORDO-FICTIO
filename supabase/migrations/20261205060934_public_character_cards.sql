begin;

create table public.public_character_cards (
  slug text primary key check (slug ~ '^[a-z0-9-]{12,80}$'),
  owner_id uuid not null,
  snapshot jsonb,
  revision_id uuid,
  generation bigint not null default 0,
  check (snapshot is null or jsonb_typeof(snapshot) = 'object')
);
create table public.public_character_image_permissions (
  file_id text primary key check (file_id ~ '^[A-Za-z0-9_-]+$' and length(file_id) <= 256),
  drive_actor text not null,
  owner_id uuid not null,
  resource_key text,
  permission_id text,
  origin text not null check (origin in ('creating','created','external','uncertain')),
  check (origin <> 'created' or permission_id is not null)
);
create table public.public_character_image_refs (
  slug text references public.public_character_cards on delete cascade,
  file_id text references public.public_character_image_permissions,
  primary key (slug, file_id)
);
create table public.fictio_drive_connections (
  owner_id uuid primary key,
  drive_actor text unique not null,
  check (length(drive_actor) between 1 and 255)
);
create table public.public_character_share_lock (
  singleton boolean primary key default true check (singleton),
  lease uuid,
  expires_at timestamptz
);
insert into public.public_character_share_lock default values;

alter table public.public_character_cards enable row level security;
alter table public.public_character_image_permissions enable row level security;
alter table public.public_character_image_refs enable row level security;
alter table public.public_character_share_lock enable row level security;
alter table public.fictio_drive_connections enable row level security;
revoke all on public.public_character_cards, public.public_character_image_permissions,
  public.public_character_image_refs, public.public_character_share_lock, public.fictio_drive_connections
  from public, anon, authenticated, service_role;

create function public.read_public_character_card(card_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select snapshot from public.public_character_cards where slug = card_slug
$$;
revoke all on function public.read_public_character_card(text) from public, anon, authenticated;
grant execute on function public.read_public_character_card(text) to anon, authenticated;

create function public.manage_public_character_card(
  action text, central_owner uuid, lease_id uuid, args jsonb
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  card public.public_character_cards%rowtype;
  entry public.public_character_image_permissions%rowtype;
  active_lease uuid;
  deadline timestamptz;
  slug_arg text := args->>'slug';
  file_arg text := args->>'file';
begin
  if action = 'acquire' then
    update public.public_character_share_lock set lease = lease_id,
      expires_at = clock_timestamp() + interval '5 minutes'
      where singleton and (lease is null or expires_at < clock_timestamp());
    return to_jsonb(found);
  end if;

  if action = 'status' then
    select * into card from public.public_character_cards
      where slug = slug_arg;
    if found and card.owner_id <> central_owner then
      return jsonb_build_object('ownerConflict',true);
    end if;
    return jsonb_build_object('published', card.snapshot is not null,
      'generation', coalesce(card.generation,0), 'revision', card.revision_id,
      'cleanupPending', exists (
        select 1 from public.public_character_image_permissions p where p.owner_id = central_owner
        and p.origin in ('creating','created','uncertain')
        and not exists (select 1 from public.public_character_image_refs r where r.file_id = p.file_id)
      ));
  end if;

  select lease, expires_at into active_lease, deadline
    from public.public_character_share_lock where singleton for update;
  if active_lease is distinct from lease_id or deadline <= clock_timestamp() then
    raise exception 'Invalid or expired publication lease';
  end if;
  case action
    when 'bind_drive' then
      insert into public.fictio_drive_connections (owner_id,drive_actor)
        values (central_owner,args->>'driveActor') on conflict do nothing;
      return to_jsonb(exists (
        select 1 from public.fictio_drive_connections where owner_id = central_owner and drive_actor = args->>'driveActor'
      ));
    when 'unbind_drive' then
      if exists (select 1 from public.public_character_cards where owner_id = central_owner and snapshot is not null)
        or exists (select 1 from public.public_character_image_permissions where owner_id = central_owner and origin <> 'external') then
        return 'false'::jsonb;
      end if;
      delete from public.fictio_drive_connections where owner_id = central_owner and drive_actor = args->>'driveActor';
      return 'true'::jsonb;
    when 'verify_drive' then
      return to_jsonb(exists (
        select 1 from public.fictio_drive_connections where owner_id = central_owner and drive_actor = args->>'driveActor'
      ));
    when 'release' then
      update public.public_character_share_lock set lease = null, expires_at = null where singleton;
    when 'revoke_notice' then
      return to_jsonb(exists (
        select 1 from public.public_character_cards c
        join public.public_character_image_refs r on r.slug = c.slug
        join public.public_character_image_permissions p on p.file_id = r.file_id
        where c.slug = slug_arg and c.owner_id = central_owner
        and (p.origin <> 'created' or p.owner_id <> central_owner
          or exists (select 1 from public.public_character_image_refs other
            where other.file_id = r.file_id and other.slug <> r.slug))
      ));
    when 'permission' then
      select * into entry from public.public_character_image_permissions where file_id = file_arg;
      return to_jsonb(entry);
    when 'start_image' then
      insert into public.public_character_image_permissions (file_id,drive_actor,owner_id,resource_key,origin)
        values (file_arg,args->>'driveActor',central_owner,args->>'resourceKey',args->>'origin')
        on conflict (file_id) do nothing;
      return to_jsonb(found);
    when 'confirm_image' then
      update public.public_character_image_permissions set origin = args->>'origin',
        permission_id = args->>'permissionId'
        where file_id = file_arg and owner_id = central_owner and origin = 'creating';
      return to_jsonb(found);
    when 'write' then
      insert into public.public_character_cards (slug,owner_id) values (slug_arg,central_owner)
        on conflict (slug) do nothing;
      update public.public_character_cards set snapshot = nullif(args->'snapshot','null'::jsonb),
        revision_id = (args->>'revision')::uuid, generation = generation + 1
        where slug = slug_arg and owner_id = central_owner
          and generation = (args->>'generation')::bigint;
      if not found then return 'false'::jsonb; end if;
      delete from public.public_character_image_refs where slug = slug_arg;
      insert into public.public_character_image_refs (slug,file_id)
        select slug_arg,value from jsonb_array_elements_text(coalesce(args->'files','[]'::jsonb));
    when 'cleanup' then
      return coalesce((
        select jsonb_agg(to_jsonb(p)) from public.public_character_image_permissions p
          where p.owner_id = central_owner and p.drive_actor = args->>'driveActor'
          and p.origin in ('creating','created','uncertain')
          and not exists (select 1 from public.public_character_image_refs r where r.file_id = p.file_id)
      ), '[]'::jsonb);
    when 'forget_image' then
      delete from public.public_character_image_permissions p
        where p.file_id = file_arg and p.owner_id = central_owner
          and not exists (select 1 from public.public_character_image_refs r where r.file_id = p.file_id);
      return to_jsonb(found);
    else
      raise exception 'Unsupported publication action';
  end case;
  return 'true'::jsonb;
end;
$$;
revoke all on function public.manage_public_character_card(text,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.manage_public_character_card(text,uuid,uuid,jsonb) to service_role;

commit;
