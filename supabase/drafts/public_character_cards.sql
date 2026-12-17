-- Apply only after isolated validation and explicit remote authorization.
begin;
create table public.public_character_cards (
  slug text primary key check (slug ~ '^[a-z0-9-]{12,80}$'),
  owner_id uuid not null,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  revoked_at timestamptz
);
comment on column public.public_character_cards.owner_id is
  'Verified ORDO Auth subject. This UUID belongs to the central project.';
alter table public.public_character_cards enable row level security;
revoke all on public.public_character_cards from public, anon, authenticated, service_role;

create function public.read_public_character_card(card_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select snapshot from public.public_character_cards
  where slug = card_slug and revoked_at is null
$$;
revoke all on function public.read_public_character_card(text) from public, anon, authenticated;
grant execute on function public.read_public_character_card(text) to anon, authenticated;

-- The server supplies central_owner only after verifying the central session.
create function public.write_public_character_card(
  card_slug text, central_owner uuid, card_snapshot jsonb, operation text
)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  changed integer;
begin
  if operation = 'publish' then
    insert into public.public_character_cards as cards (slug, owner_id, snapshot)
      values (card_slug, central_owner, card_snapshot)
      on conflict (slug) do update
      set snapshot = excluded.snapshot, revoked_at = null
      where cards.owner_id = excluded.owner_id;
  elsif operation = 'update' then
    update public.public_character_cards set snapshot = card_snapshot
      where slug = card_slug and owner_id = central_owner and revoked_at is null;
  elsif operation = 'revoke' then
    update public.public_character_cards
      set snapshot = '{}'::jsonb, revoked_at = coalesce(revoked_at, now())
      where slug = card_slug and owner_id = central_owner;
  else
    raise exception 'Unsupported operation';
  end if;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.write_public_character_card(text, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.write_public_character_card(text, uuid, jsonb, text) to service_role;
commit;

-- Rollback after disabling the Preview write endpoint and backing up published records:
-- begin;
-- drop function public.write_public_character_card(text, uuid, jsonb, text);
-- drop function public.read_public_character_card(text);
-- drop table public.public_character_cards;
-- commit;
