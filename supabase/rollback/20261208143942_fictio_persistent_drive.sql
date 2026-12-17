begin;
drop function public.manage_fictio_drive(text,uuid,jsonb);
drop table public.fictio_drive_setup;
-- Leave active Drive identities available to the preceding version.
delete from public.fictio_drive_connections where drive_actor is null;
alter table public.fictio_drive_connections
  alter column drive_actor set not null,
  drop column binding_id, drop column profile, drop column refresh_cipher, drop column access_cipher,
  drop column access_expires_at, drop column needs_authorization, drop column refresh_lease,
  drop column refresh_until;
commit;
