-- Stop publication traffic and export the permission ledger, snapshots and references.
-- Resolve or preserve recorded Drive grants before discarding the ledger.
begin;
drop function public.manage_public_character_card(text,uuid,uuid,jsonb);
drop function public.read_public_character_card(text);
drop table public.public_character_image_refs, public.public_character_image_permissions,
  public.public_character_cards, public.public_character_share_lock, public.fictio_drive_connections;
commit;
