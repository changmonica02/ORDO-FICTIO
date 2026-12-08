begin;
drop trigger protect_fictio_drive_binding on public.fictio_drive_connections;
drop function public.protect_fictio_drive_binding();
commit;
