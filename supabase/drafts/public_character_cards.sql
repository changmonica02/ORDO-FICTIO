-- 待於隔離 FICTIO 驗證。此檔不在自動執行的 migrations 路徑。
begin;
create table public.public_character_cards (
  slug text primary key check (slug ~ '^[a-z0-9-]{12,80}$'),
  owner_id uuid not null references auth.users(id),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  revoked_at timestamptz
);

alter table public.public_character_cards enable row level security;
revoke all on public.public_character_cards from public, anon, authenticated;

create function public.read_public_character_card(card_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select snapshot from public.public_character_cards
  where slug = card_slug and revoked_at is null
$$;
revoke all on function public.read_public_character_card(text) from public;
grant execute on function public.read_public_character_card(text) to anon, authenticated;
commit;
