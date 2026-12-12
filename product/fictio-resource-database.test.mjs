import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const resource='33333333-3333-4333-8333-333333333333';
const request='44444444-4444-4444-8444-444444444444';
const payload={blocks_version:3,sections:[],tabs:[]};
async function database(){
 const db=new PGlite();
 await db.exec('create role anon; create role authenticated; create role service_role;');
 await db.exec(await readFile(new URL('../supabase/migrations/20261206120509_fictio_resource_library.sql',import.meta.url),'utf8'));
 return db;
}
async function rpc(db,who,operation,body={}){
 const result=await db.query('select public.manage_fictio_resource_library($1::uuid,$2::text,$3::jsonb) as value',[who,operation,JSON.stringify(body)]);
 return result.rows[0].value;
}
test('resource publication, immutable history, idempotent private download and withdrawal',async()=>{
 const db=await database();
 try{
  const created=await rpc(db,owner,'publish_new',{id:resource,category:'character',title:'Sample',summary:'A template',author_name:'Writer',remix_allowed:true,payload});
  assert.equal(created.version.version_number,1);
  const listed=await db.query("select public.fictio_resource_public_list('character','submissions','sample',24,0) as value");
  assert.equal(listed.rows[0].value[0].id,resource);
  assert.equal('payload' in listed.rows[0].value[0],false);
  const first=await rpc(db,other,'download',{resource_id:resource,request_id:request});
  const retry=await rpc(db,other,'download',{resource_id:resource,request_id:request});
  assert.equal(first.version_id,retry.version_id);
  assert.deepEqual(first.payload,payload);
  let count=await db.query('select download_count from public.fictio_resources where id=$1::uuid',[resource]);
  assert.equal(Number(count.rows[0].download_count),1);
  const history=await rpc(db,owner,'history',{resource_id:resource});
  assert.equal(history.length,1);
  await assert.rejects(()=>rpc(db,other,'history',{resource_id:resource}));
  await rpc(db,owner,'save_draft',{resource_id:resource,base_version_id:first.version_id,manifest:{category:'character',title:'Sample V2',summary:'Updated',remix_allowed:false,payload:{...payload,revision:2}}});
  const draft=await db.query('select revision from public.fictio_resource_drafts where resource_id=$1::uuid',[resource]);
  const published=await rpc(db,owner,'publish_draft',{resource_id:resource,expected_revision:draft.rows[0].revision});
  assert.equal(published.version.version_number,2);
  assert.equal((await rpc(db,owner,'history',{resource_id:resource})).length,2);
  const retriedAfterPublication=await rpc(db,other,'download',{resource_id:resource,request_id:request});
  assert.equal(retriedAfterPublication.version_id,first.version_id);
  await assert.rejects(()=>db.query('update public.fictio_resource_versions set payload=$1::jsonb where id=$2::uuid',[JSON.stringify(payload),published.version.id]),/immutable/);
  const withdrawn=await rpc(db,owner,'withdraw',{resource_id:resource}); assert.equal(withdrawn.status,'withdrawn');
  const republished=await rpc(db,owner,'republish',{resource_id:resource}); assert.equal(republished.status,'published');
 }finally{await db.close();}
});
test('public posting creates an independent fork only when source version allows remix',async()=>{
 const db=await database();
 try{
  const origin='55555555-5555-4555-8555-555555555555';
  const fork='66666666-6666-4666-8666-666666666666';
  const original=await rpc(db,owner,'publish_new',{id:origin,category:'world',title:'World',summary:'',author_name:'A',remix_allowed:true,payload:{world_data:{sections:[]}}});
  await assert.rejects(()=>rpc(db,other,'publish_new',{id:fork,category:'world',title:'Fork',summary:'',author_name:'B',remix_allowed:false,source_resource_id:origin,source_version_id:'77777777-7777-4777-8777-777777777777',payload:{world_data:{sections:[]}}}),/remix/);
  const created=await rpc(db,other,'publish_new',{id:fork,category:'world',title:'Fork',summary:'',author_name:'B',remix_allowed:false,source_resource_id:origin,source_version_id:original.version.id,payload:{world_data:{sections:[]}}});
  assert.equal(created.resource.source_resource_id,origin);
  assert.equal(created.resource.source_remix_allowed,true);
  assert.equal(created.resource.source_author_name,'A');
  await rpc(db,owner,'set_remix',{resource_id:origin,allowed:false});
  await assert.rejects(()=>rpc(db,other,'publish_new',{category:'world',title:'Fork 2',summary:'',author_name:'B',source_resource_id:origin,source_version_id:original.version.id,payload:{world_data:{sections:[]}}}),/remix not permitted/);
  await rpc(db,owner,'delete',{resource_id:origin,confirmed:true});
  const listed=await db.query("select public.fictio_resource_public_list(p_resource_id=>$1::uuid) as value",[fork]);
  assert.equal(listed.rows[0].value[0].source_author_name,'A');
  assert.equal(listed.rows[0].value[0].latest_version_id,created.version.id);
  await db.exec(await readFile(new URL('../supabase/rollback/20261206120509_fictio_resource_library.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261206120509_fictio_resource_library.sql',import.meta.url),'utf8'));
  assert.equal((await db.query('select count(*) as total from public.fictio_resources')).rows[0].total,0);
 }finally{await db.close();}
});


test('author drafts and administrator moderation keep private records isolated',async()=>{
 const db=await database();
 const admin='aa000000-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 try{
  const {version}=await rpc(db,owner,'publish_new',{id:resource,category:'character',title:'Atlas',
   summary:'',author_name:'Writer',remix_allowed:false,payload:{character_data:{sections:[],tabs:[]}}});
  await db.query('insert into public.fictio_resource_admins(owner_id) values ($1)',[admin]);
  assert.deepEqual(await rpc(db,admin,'admin_status'),{admin:true});
  assert.deepEqual(await rpc(db,other,'admin_status'),{admin:false});
  await assert.rejects(()=>rpc(db,other,'admin_official',{resource_id:resource,official:true}),/forbidden/);
  await rpc(db,other,'report',{resource_id:resource,reason:'other'});
  const [report]=await rpc(db,admin,'admin_reports');
  assert.equal(report.title,'Atlas');
  assert.equal('reporter_id' in report,false);
  await rpc(db,admin,'admin_resolve_report',{report_id:report.id,dismiss:true});
  assert.deepEqual(await rpc(db,admin,'admin_reports'),[]);
  assert.equal((await rpc(db,admin,'admin_official',{resource_id:resource,official:true})).official,true);
  const manifest={category:'character',title:'Draft',payload:{character_data:{sections:[],tabs:[]}}};
  const draft=await rpc(db,owner,'save_draft',{resource_id:resource,base_version_id:version.id,manifest});
  assert.equal((await rpc(db,owner,'my_resources'))[0].draft.manifest.title,'Draft');
  assert.deepEqual(await rpc(db,other,'my_resources'),[]);
  await assert.rejects(()=>rpc(db,owner,'save_draft',{resource_id:resource,manifest}),/draft conflict/);
  await rpc(db,admin,'admin_takedown',{resource_id:resource});
  await assert.rejects(()=>rpc(db,owner,'publish_draft',{resource_id:resource,expected_revision:draft.revision}),/draft conflict/);
  await db.exec('set role anon');
  await assert.rejects(()=>db.query('select * from public.fictio_resources'),/permission denied/);
  await assert.rejects(()=>rpc(db,other,'my_resources'),/permission denied/);
  assert.deepEqual((await db.query('select public.fictio_resource_public_list() as v')).rows[0].v,[]);
 }finally{await db.close();}
});
