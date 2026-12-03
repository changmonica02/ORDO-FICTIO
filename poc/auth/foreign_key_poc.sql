begin;
create schema ordo_poc_fk_tmp;
create table ordo_poc_fk_tmp.direct_owner(id uuid primary key references auth.users(id));
create table ordo_poc_fk_tmp.central_identity(id uuid primary key);
create table ordo_poc_fk_tmp.mapped_owner(id uuid primary key references ordo_poc_fk_tmp.central_identity(id));
do $$ begin
begin insert into ordo_poc_fk_tmp.direct_owner values ('11111111-1111-4111-8111-111111111111'); raise exception 'unexpected direct FK success'; exception when foreign_key_violation then null; end;
insert into ordo_poc_fk_tmp.central_identity values ('11111111-1111-4111-8111-111111111111');
insert into ordo_poc_fk_tmp.mapped_owner values ('11111111-1111-4111-8111-111111111111');
if not exists (select 1 from ordo_poc_fk_tmp.mapped_owner where id='11111111-1111-4111-8111-111111111111') then raise exception 'mapping failed'; end if;
begin delete from ordo_poc_fk_tmp.central_identity where id='11111111-1111-4111-8111-111111111111'; raise exception 'orphan allowed'; exception when foreign_key_violation then null; end;
end $$;
rollback;
select 'direct auth.users FK rejects absent central UUID; mapped FK accepts registered UUID and rejects orphaning' as result,to_regnamespace('ordo_poc_fk_tmp') is null as rolled_back;