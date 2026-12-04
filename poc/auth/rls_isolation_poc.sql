-- SQL-level RLS exercise with injected test claims only.
-- This does not verify JWT signature, Auth login, PostgREST/Data API, or RPC trust.
-- Run only inside a transaction; the tested schema/table/policies are rolled back.
begin;
create temporary table ordo_poc_rls(owner_id uuid not null, body text not null);
alter table ordo_poc_rls enable row level security;
alter table ordo_poc_rls force row level security;
create policy ordo_poc_select_own on ordo_poc_rls for select to authenticated using (owner_id = auth.uid());
create policy ordo_poc_insert_own on ordo_poc_rls for insert to authenticated with check (owner_id = auth.uid());
create policy ordo_poc_update_own on ordo_poc_rls for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on ordo_poc_rls to authenticated;
insert into ordo_poc_rls values
  ('11111111-1111-4111-8111-111111111111', 'A record'),
  ('22222222-2222-4222-8222-222222222222', 'B record');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
begin
  if auth.uid() <> '11111111-1111-4111-8111-111111111111'::uuid then
    raise exception 'auth.uid mismatch';
  end if;
  if (select count(*) from ordo_poc_rls) <> 1 then
    raise exception 'cross-account SELECT isolation failed';
  end if;
  if (select count(*) from ordo_poc_rls where owner_id = '22222222-2222-4222-8222-222222222222') <> 0 then
    raise exception 'cross-account row visible';
  end if;
  update ordo_poc_rls set body = 'tampered' where owner_id = '22222222-2222-4222-8222-222222222222';
  if found then raise exception 'cross-account UPDATE succeeded'; end if;
  begin
    insert into ordo_poc_rls values ('22222222-2222-4222-8222-222222222222', 'forged');
    raise exception 'cross-account INSERT succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
