begin;

create function public.protect_fictio_drive_binding()
returns trigger language plpgsql set search_path = ''
as $$
begin
  -- Previous Preview versions still call the publication RPC to disconnect.
  if old.refresh_cipher is not null or old.drive_actor is null then
    raise exception 'Use the current FICTIO Drive connection service';
  end if;
  return old;
end;
$$;
revoke all on function public.protect_fictio_drive_binding() from public, anon, authenticated, service_role;

create trigger protect_fictio_drive_binding
  before delete on public.fictio_drive_connections
  for each row execute function public.protect_fictio_drive_binding();

commit;
