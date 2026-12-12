begin;
create table public.fictio_resource_admins(owner_id uuid primary key, created_at timestamptz not null default now());
create table public.fictio_resources(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null,
 category text not null check(category in ('character','world')),
 title text not null check(length(btrim(title)) between 1 and 120),
 summary text not null default '' check(length(summary)<=1000),
 author_name text not null check(length(btrim(author_name)) between 1 and 80),
 official boolean not null default false, remix_allowed boolean not null default false,
 status text not null default 'published' check(status in ('published','withdrawn','takedown')),
 source_resource_id uuid,
 source_version_id uuid, source_remix_allowed boolean, source_author_name text,
 latest_version_id uuid, download_count bigint not null default 0 check(download_count>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(source_resource_id is null or (source_version_id is not null and source_remix_allowed=true))
);
create table public.fictio_resource_versions(
 id uuid primary key default gen_random_uuid(),
 resource_id uuid not null references public.fictio_resources(id) on delete cascade,
 version_number integer not null check(version_number>0),
 based_on_version_id uuid references public.fictio_resource_versions(id) on delete set null,
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 remix_allowed_snapshot boolean not null, author_id uuid not null,
 created_at timestamptz not null default now(), unique(resource_id,version_number)
);
alter table public.fictio_resources add constraint fictio_resources_latest_version_fk
 foreign key(latest_version_id) references public.fictio_resource_versions(id) deferrable initially deferred;
create table public.fictio_resource_drafts(
 resource_id uuid primary key references public.fictio_resources(id) on delete cascade,
 owner_id uuid not null, base_version_id uuid references public.fictio_resource_versions(id) on delete set null,
 manifest jsonb not null check(jsonb_typeof(manifest)='object'),
 revision bigint not null default 1 check(revision>0), updated_at timestamptz not null default now()
);
create table public.fictio_resource_downloads(
 owner_id uuid not null, request_id uuid not null,
 resource_id uuid not null references public.fictio_resources(id) on delete cascade,
 version_id uuid not null references public.fictio_resource_versions(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(owner_id,request_id)
);
create table public.fictio_resource_reports(
 id uuid primary key default gen_random_uuid(), resource_id uuid not null references public.fictio_resources(id) on delete cascade,
 reporter_id uuid not null, reason text not null check(reason in ('copyright','safety','spam','other')),
 details text not null default '' check(length(details)<=2000),
 state text not null default 'open' check(state in ('open','resolved','dismissed')),
 created_at timestamptz not null default now(), resolved_at timestamptz, unique(resource_id,reporter_id)
);
create index fictio_resources_catalog_idx on public.fictio_resources(category,status,official,updated_at desc);
create index fictio_resource_versions_idx on public.fictio_resource_versions(resource_id,version_number desc);
create index fictio_resource_reports_idx on public.fictio_resource_reports(state,created_at);
create or replace function public.fictio_resource_public_list(p_category text default null,p_filter text default 'all',p_search text default '',p_limit integer default 24,p_offset integer default 0,p_resource_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_category is not null and p_category not in('character','world') then raise exception 'invalid category'; end if;
 if p_filter not in('all','official','submissions') then raise exception 'invalid filter'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into result from(
  select r.id,r.category,r.title,r.summary,r.author_name,r.official,r.remix_allowed,
   r.source_resource_id,r.source_version_id,r.source_author_name,r.latest_version_id,
   r.download_count,v.version_number,v.created_at published_at,r.updated_at,
   jsonb_build_object('sections',case when jsonb_typeof(t.layout->'sections')='array' then jsonb_array_length(t.layout->'sections') else 0 end,
    'tabs',case when jsonb_typeof(t.layout->'tabs')='array' then jsonb_array_length(t.layout->'tabs') else 0 end) structure_preview
  from public.fictio_resources r join public.fictio_resource_versions v on v.id=r.latest_version_id
  cross join lateral (select coalesce(v.payload->'character_data',v.payload->'world_data',v.payload) layout)t
  where r.status='published' and (
   (p_resource_id is not null and r.id=p_resource_id)
   or (p_resource_id is null and (p_category is null or r.category=p_category)
    and (p_filter='all' or (p_filter='official' and r.official) or (p_filter='submissions' and not r.official))
    and (coalesce(p_search,'')='' or (r.title||' '||r.summary||' '||r.author_name) ilike '%'||left(p_search,120)||'%'))
  )
  order by r.updated_at desc,r.id limit greatest(1,least(coalesce(p_limit,24),50)) offset greatest(0,least(coalesce(p_offset,0),10000))
 ) x;
 return result;
end $$;
create or replace function public.manage_fictio_resource_library(p_owner uuid,p_operation text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt public.fictio_resource_downloads%rowtype; r public.fictio_resources%rowtype; d public.fictio_resource_drafts%rowtype; v public.fictio_resource_versions%rowtype;
 new_v public.fictio_resource_versions%rowtype; source_r public.fictio_resources%rowtype;
 source_v public.fictio_resource_versions%rowtype; manifest jsonb; out_rows jsonb; new_id uuid; is_admin boolean; report_row public.fictio_resource_reports%rowtype;
begin
 if p_owner is null or jsonb_typeof(coalesce(p_payload,'{}'::jsonb))<>'object' then raise exception 'invalid request'; end if;
 if p_operation='publish_new' then
  new_id:=coalesce((p_payload->>'id')::uuid,gen_random_uuid());
  if p_payload->>'category' not in('character','world') or jsonb_typeof(p_payload->'payload')<>'object' then raise exception 'invalid template'; end if;
  if p_payload->>'source_resource_id' is not null then
   select * into source_r from public.fictio_resources where id=(p_payload->>'source_resource_id')::uuid and status='published' for share;
   if not found or source_r.remix_allowed is not true or source_r.category<>p_payload->>'category' then
    raise exception 'remix not permitted';
   end if;
   if p_payload->>'source_version_id' is null then raise exception 'remix source version required'; end if;
   select * into source_v from public.fictio_resource_versions where id=(p_payload->>'source_version_id')::uuid and resource_id=source_r.id;
   if not found then raise exception 'remix not permitted'; end if;
  elsif p_payload->>'source_version_id' is not null then raise exception 'remix source is incomplete';
  end if;
  insert into public.fictio_resources(id,owner_id,category,title,summary,author_name,remix_allowed,source_resource_id,source_version_id,source_remix_allowed,source_author_name)
  values(new_id,p_owner,p_payload->>'category',btrim(p_payload->>'title'),coalesce(p_payload->>'summary',''),btrim(p_payload->>'author_name'),
    coalesce((p_payload->>'remix_allowed')::boolean,false),
    case when p_payload ? 'source_resource_id' then (p_payload->>'source_resource_id')::uuid end,
    case when p_payload ? 'source_version_id' then (p_payload->>'source_version_id')::uuid end,
    case when p_payload ? 'source_resource_id' then true end,source_r.author_name) returning * into r;
  insert into public.fictio_resource_versions(resource_id,version_number,based_on_version_id,payload,remix_allowed_snapshot,author_id)
  values(r.id,1,null,p_payload->'payload',r.remix_allowed,p_owner) returning * into new_v;
  update public.fictio_resources set latest_version_id=new_v.id where id=r.id returning * into r;
  return jsonb_build_object('resource',to_jsonb(r),'version',to_jsonb(new_v));
 elsif p_operation='save_draft' then
  select * into r from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner for update;
  if not found or r.status='takedown' then raise exception 'not found'; end if;
  manifest:=p_payload->'manifest';
  if jsonb_typeof(manifest)<>'object' or jsonb_typeof(manifest->'payload')<>'object'
   or length(btrim(coalesce(manifest->>'title',''))) not between 1 and 120
   or length(coalesce(manifest->>'summary',''))>1000 or manifest->>'category'<>r.category then raise exception 'invalid draft'; end if;
  if p_payload->>'base_version_id' is not null and not exists(select 1 from public.fictio_resource_versions where id=(p_payload->>'base_version_id')::uuid and resource_id=r.id) then raise exception 'invalid base version'; end if;
  select * into d from public.fictio_resource_drafts where resource_id=r.id for update;
  if coalesce(d.revision,0)<>coalesce((p_payload->>'expected_revision')::bigint,0) then raise exception 'draft conflict'; end if;
  insert into public.fictio_resource_drafts(resource_id,owner_id,base_version_id,manifest,revision)
   values(r.id,p_owner,(p_payload->>'base_version_id')::uuid,manifest,coalesce(d.revision,0)+1)
   on conflict(resource_id) do update set base_version_id=excluded.base_version_id,manifest=excluded.manifest,
    revision=public.fictio_resource_drafts.revision+1,updated_at=now() returning * into d;
  return to_jsonb(d);
 elsif p_operation='discard_draft' then
  delete from public.fictio_resource_drafts where resource_id=(p_payload->>'resource_id')::uuid and owner_id=p_owner
   and revision=(p_payload->>'expected_revision')::bigint;
  if not found then raise exception 'draft conflict'; end if;
  return jsonb_build_object('ok',true);
 elsif p_operation='publish_draft' then
  select * into r from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner for update;
  select * into d from public.fictio_resource_drafts where resource_id=r.id and owner_id=p_owner for update;
  if not found or r.id is null or r.status='takedown' or p_payload->>'expected_revision' is null or d.revision<>(p_payload->>'expected_revision')::bigint then raise exception 'draft conflict'; end if;
  manifest:=d.manifest;
  insert into public.fictio_resource_versions(resource_id,version_number,based_on_version_id,payload,remix_allowed_snapshot,author_id)
   select r.id,coalesce(max(version_number),0)+1,d.base_version_id,manifest->'payload',r.remix_allowed,p_owner
   from public.fictio_resource_versions where resource_id=r.id returning * into new_v;
  update public.fictio_resources set title=btrim(manifest->>'title'),summary=coalesce(manifest->>'summary',''),
   latest_version_id=new_v.id,updated_at=now()
   where id=r.id returning * into r;
  delete from public.fictio_resource_drafts where resource_id=r.id;
  return jsonb_build_object('resource',to_jsonb(r),'version',to_jsonb(new_v));
 elsif p_operation='download' then
  select * into r from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and status='published' for update;
  if not found then raise exception 'resource unavailable'; end if;
  select * into receipt from public.fictio_resource_downloads where owner_id=p_owner and request_id=(p_payload->>'request_id')::uuid;
  if found and receipt.resource_id<>r.id then raise exception 'request conflict'; end if;
  select * into v from public.fictio_resource_versions where id=coalesce(receipt.version_id,r.latest_version_id) and resource_id=r.id;
  if not found then raise exception 'version unavailable'; end if;
  insert into public.fictio_resource_downloads(owner_id,request_id,resource_id,version_id)
   values(p_owner,(p_payload->>'request_id')::uuid,r.id,v.id) on conflict(owner_id,request_id) do nothing;
  if found then update public.fictio_resources set download_count=download_count+1 where id=r.id returning * into r;
  elsif receipt.version_id is null then raise exception 'request conflict'; end if;
  return jsonb_build_object('resource_id',r.id,'version_id',v.id,'version_number',v.version_number,'payload',v.payload,'remix_allowed',v.remix_allowed_snapshot);
 elsif p_operation='my_resources' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc),'[]'::jsonb) into out_rows
   from(select resource_row.id,resource_row.category,resource_row.title,resource_row.summary,resource_row.author_name,resource_row.official,resource_row.remix_allowed,resource_row.status,
     resource_row.latest_version_id,resource_row.download_count,resource_row.updated_at,version_row.version_number,
     case when draft_row.resource_id is null then null else to_jsonb(draft_row) end draft
    from public.fictio_resources resource_row
    left join public.fictio_resource_versions version_row on version_row.id=resource_row.latest_version_id
    left join public.fictio_resource_drafts draft_row on draft_row.resource_id=resource_row.id
    where resource_row.owner_id=p_owner)x;
  return out_rows;
 elsif p_operation='history' then
  if not exists(select 1 from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner) then raise exception 'not found'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.version_number desc),'[]'::jsonb) into out_rows
   from(select id,version_number,based_on_version_id,payload,remix_allowed_snapshot,created_at from public.fictio_resource_versions
    where resource_id=(p_payload->>'resource_id')::uuid)x;
  return out_rows;
 elsif p_operation in('withdraw','republish') then
  update public.fictio_resources set status=case p_operation when 'withdraw' then 'withdrawn' else 'published' end,updated_at=now()
   where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner and status<>'takedown' returning * into r;
  if not found then raise exception 'not found'; end if;
  return to_jsonb(r);
 elsif p_operation='delete' then
  if coalesce((p_payload->>'confirmed')::boolean,false) is not true then raise exception 'confirmation required'; end if;
  select * into r from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner for update;
  if not found then raise exception 'not found'; end if;
  delete from public.fictio_resources where id=r.id;
  return jsonb_build_object('ok',true);
 elsif p_operation='set_remix' then
  update public.fictio_resources set remix_allowed=(p_payload->>'allowed')::boolean,updated_at=now()
   where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner and status<>'takedown' returning * into r;
  if not found then raise exception 'not found'; end if;
  return to_jsonb(r);
 elsif p_operation='admin_status' then
  return jsonb_build_object('admin',exists(select 1 from public.fictio_resource_admins where owner_id=p_owner));
 elsif p_operation='report' then
  if p_payload->>'reason' not in('copyright','safety','spam','other') or length(coalesce(p_payload->>'details',''))>2000 then raise exception 'invalid report'; end if;
  if exists(select 1 from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner) then raise exception 'own resource'; end if;
  insert into public.fictio_resource_reports(resource_id,reporter_id,reason,details)
   select id,p_owner,p_payload->>'reason',coalesce(p_payload->>'details','') from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and status='published'
   on conflict(resource_id,reporter_id) do nothing returning id into new_id;
  if new_id is null then raise exception 'report unavailable or already submitted'; end if;
  return jsonb_build_object('ok',true);
 elsif p_operation in('admin_takedown','admin_official','admin_reports','admin_resolve_report') then
  select exists(select 1 from public.fictio_resource_admins where owner_id=p_owner) into is_admin;
  if not is_admin then raise exception 'forbidden'; end if;
  if p_operation='admin_reports' then
   select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at),'[]'::jsonb) into out_rows
   from(select q.id,q.resource_id,q.reason,q.details,q.state,q.created_at,resource_row.title,resource_row.official
    from public.fictio_resource_reports q join public.fictio_resources resource_row on q.resource_id=resource_row.id
    where q.state='open' order by q.created_at limit 200)x;
   return out_rows;
  elsif p_operation='admin_resolve_report' then
   update public.fictio_resource_reports set state=case when coalesce((p_payload->>'dismiss')::boolean,false) then 'dismissed' else 'resolved' end,
    resolved_at=now() where id=(p_payload->>'report_id')::uuid and state='open' returning * into report_row;
   if not found then raise exception 'not found'; end if;
   return jsonb_build_object('report',to_jsonb(report_row));
  elsif p_operation='admin_takedown' then
   update public.fictio_resources set status='takedown',updated_at=now() where id=(p_payload->>'resource_id')::uuid returning * into r;
   if not found then raise exception 'not found'; end if;
   update public.fictio_resource_reports set state='resolved',resolved_at=now() where resource_id=r.id and state='open';
  else
   update public.fictio_resources set official=coalesce((p_payload->>'official')::boolean,false),updated_at=now()
    where id=(p_payload->>'resource_id')::uuid returning * into r;
   if not found then raise exception 'not found'; end if;
  end if;
  return to_jsonb(r);
 else raise exception 'unknown operation';
 end if;
end $$;
create or replace function public.guard_fictio_resource_version() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then raise exception 'published versions are immutable'; end if;
 if exists(select 1 from public.fictio_resources r where r.id=old.resource_id) then raise exception 'published versions are immutable'; end if;
 return old;
end $$;
create trigger fictio_resource_versions_immutable before update or delete on public.fictio_resource_versions
 for each row execute function public.guard_fictio_resource_version();
alter table public.fictio_resource_admins enable row level security;
alter table public.fictio_resources enable row level security;
alter table public.fictio_resource_versions enable row level security;
alter table public.fictio_resource_drafts enable row level security;
alter table public.fictio_resource_downloads enable row level security;
alter table public.fictio_resource_reports enable row level security;
revoke all on public.fictio_resource_admins,public.fictio_resources,public.fictio_resource_versions,
 public.fictio_resource_drafts,public.fictio_resource_downloads,public.fictio_resource_reports from public,anon,authenticated;
grant select on public.fictio_resources,public.fictio_resource_versions to service_role;
revoke all on function public.manage_fictio_resource_library(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.manage_fictio_resource_library(uuid,text,jsonb) to service_role;
revoke all on function public.fictio_resource_public_list(text,text,text,integer,integer,uuid) from public,anon,authenticated;
grant execute on function public.fictio_resource_public_list(text,text,text,integer,integer,uuid) to anon,authenticated,service_role;
commit;