begin;
create or replace function public.manage_fictio_resource_library_central(p_owner uuid,p_operation text,p_payload jsonb,p_central_admin boolean)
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
  return jsonb_build_object('admin',p_central_admin is true);
 elsif p_operation='report' then
  if p_payload->>'reason' not in('copyright','safety','spam','other') or length(coalesce(p_payload->>'details',''))>2000 then raise exception 'invalid report'; end if;
  if exists(select 1 from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and owner_id=p_owner) then raise exception 'own resource'; end if;
  insert into public.fictio_resource_reports(resource_id,reporter_id,reason,details)
   select id,p_owner,p_payload->>'reason',coalesce(p_payload->>'details','') from public.fictio_resources where id=(p_payload->>'resource_id')::uuid and status='published'
   on conflict(resource_id,reporter_id) do nothing returning id into new_id;
  if new_id is null then raise exception 'report unavailable or already submitted'; end if;
  return jsonb_build_object('ok',true);
 elsif p_operation in('admin_takedown','admin_official','admin_reports','admin_resolve_report') then
  is_admin := p_central_admin is true;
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
revoke all on function public.manage_fictio_resource_library_central(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.manage_fictio_resource_library_central(uuid,text,jsonb,boolean) to service_role;
commit;
