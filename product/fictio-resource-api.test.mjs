import test from 'node:test';
import assert from 'node:assert/strict';
import {handleResourceRequest} from '../api/fictio-resources.js';

const owner='11111111-1111-4111-8111-111111111111';
const env={VERCEL_ENV:'preview',FICTIO_SUPABASE_SECRET_KEY:'sb_secret_test',
 FICTIO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_central'};
const response=(status,body)=>({ok:status<400,status,json:async()=>body});
test('public catalog is read-only and validates its filter inputs',async()=>{
 let rpcBody;
 const fetcher=async(url,init)=>{rpcBody=JSON.parse(init.body);return response(200,[{id:'x'}]);};
 const result=await handleResourceRequest({method:'GET',url:'/api/fictio-resources?category=world&filter=official&q=atlas'},
  {env,fetcher,ownerVerifier:async()=>owner});
 assert.equal(result.status,200);
 assert.deepEqual(rpcBody,{p_category:'world',p_filter:'official',p_search:'atlas',p_limit:24,p_offset:0});
 const bad=await handleResourceRequest({method:'GET',url:'/api/fictio-resources?filter=private'},{env,fetcher});
 assert.equal(bad.status,400);
});
test('writes require a verified ORDO session and use server-side owner identity',async()=>{
 let rpcBody;
 const fetcher=async(url,init)=>{rpcBody={url,body:JSON.parse(init.body),headers:init.headers};return response(200,{ok:true});};
 const req={method:'POST',url:'/api/fictio-resources',headers:{authorization:'Bearer valid'},body:{
  operation:'publish_new',payload:{category:'character',title:'Card',summary:'',author_name:'Writer',
   remix_allowed:false,payload:{character_data:{sections:[]}}}}};
 const denied=await handleResourceRequest(req,{env,fetcher,ownerVerifier:async()=>null});
 assert.equal(denied.status,401);
 const accepted=await handleResourceRequest(req,{env,fetcher,ownerVerifier:async()=>owner});
 assert.equal(accepted.status,200);
 assert.equal(rpcBody.body.p_owner,owner);
 assert.equal(rpcBody.body.p_payload.owner_id,undefined);
 assert.equal(rpcBody.headers.apikey,'sb_secret_test');
});
test('resource delete requires explicit confirmation before reaching database',async()=>{
 let called=false;
 const result=await handleResourceRequest({method:'POST',url:'/api/fictio-resources',headers:{authorization:'Bearer valid'},
  body:{operation:'delete',payload:{resource_id:'33333333-3333-4333-8333-333333333333',confirmed:false}}},
  {env,fetcher:async()=>{called=true;return response(200,{ok:true});},ownerVerifier:async()=>owner});
 assert.equal(result.status,409);
 assert.equal(called,false);
});

test('stable links and pagination resolve through the public catalog RPC',async()=>{
 const id='33333333-3333-4333-8333-333333333333';
 const fetcher=async(url,init)=>response(200,JSON.parse(init.body));
 const detail=await handleResourceRequest({method:'GET',url:'/api/fictio-resources?id='+id},{env,fetcher});
 assert.equal(detail.body.p_resource_id,id);
 assert.equal(detail.body.p_limit,1);
 const page=await handleResourceRequest({method:'GET',url:'/api/fictio-resources?offset=24'},{env,fetcher});
 assert.equal(page.body.p_offset,24);
});

test('anonymous preview returns published structure only and can never open drafts',async()=>{
 const id='33333333-3333-4333-8333-333333333333';
 const current='55555555-5555-4555-8555-555555555555';
 const row={id,status:'published',category:'character',title:'Character',latest_version_id:current,
  version:{id:current,resource_id:id,version_number:2,payload:{character_data:{
   sections:[{title:'Group',type:'group',contents:[{title:'Table',type:'statistics',tableColumns:[{label:'Name',type:'text',id:'hidden-column'}],statistics:[{value:'hidden value'}]}]}],
   tabs:[{title:'Page',sections:[]}],fieldValues:{hidden:'private'},
  }}}};
 const request={method:'GET',url:'/api/fictio-resources?id='+id+'&preview=structure'};
 const fetcher=async(url,init)=>{
  const query=new URL(url).searchParams;
  assert.equal(query.get('id'),'eq.'+id);
  assert.equal(query.get('status'),'eq.published');
  assert.match(query.get('select'),/latest_version_fk/);
  assert.equal(init.headers.apikey,'sb_secret_test');
  return response(200,[row]);
 };
 const accepted=await handleResourceRequest(request,{env,fetcher,ownerVerifier:()=>assert.fail('Preview must allow guests')});
 assert.equal(accepted.status,200);
 assert.deepEqual(accepted.body.payload.character_data,{
  sections:[{title:'Group',type:'group',contents:[{title:'Table',type:'statistics',columns:[{label:'Name',type:'text'}]}]}],
  tabs:[{title:'Page',sections:[]}],
 });
 row.status='withdrawn';
 assert.equal((await handleResourceRequest(request,{env,fetcher})).status,404);
 row.status='published';
 row.version.id='outdated';
 assert.equal((await handleResourceRequest(request,{env,fetcher})).status,404);
});

test('檢舉紀錄由已驗證的 ORDO 身分篩選，並保持分頁及伺服器金鑰隔離',async()=>{
 const request={method:'POST',headers:{authorization:'Bearer valid'},
  body:{operation:'my_reports',payload:{offset:24,reporter_id:'55555555-5555-4555-8555-555555555555'}}};
 const fetcher=async(url,init)=>{
  const query=new URL(url).searchParams;
  assert.equal(query.get('reporter_id'),'eq.'+owner);
  assert.equal(query.get('offset'),'24');
  assert.equal(query.get('limit'),'25');
  assert.equal(init.headers.apikey,env.FICTIO_SUPABASE_SECRET_KEY);
  assert.equal(init.cache,'no-store');
  return response(200,Array.from({length:25},(_,i)=>({id:'report-'+i})));
 };
 const result=await handleResourceRequest(request,{env,fetcher,ownerVerifier:async()=>owner});
 assert.equal(result.body.entries.length,24);
 assert.equal(result.body.hasMore,true);
 const denied=await handleResourceRequest(request,{env,fetcher:()=>assert.fail('不可讀取私人紀錄'),ownerVerifier:async()=>null});
 assert.equal(denied.status,401);
});

test('central administrator is checked for every moderation request; payload cannot grant access',async()=>{
 const req={method:'POST',headers:{authorization:'Bearer valid'},body:{operation:'admin_reports',payload:{p_central_admin:true}}};
 for(const [answer,status] of [[false,403],[true,200],['true',503]]){
  let calls=0;
  const fetcher=async(url,init)=>{
   calls++;
   if(calls===1){assert.match(url,/is_ordo_admin$/);assert.equal(init.headers.Authorization,'Bearer valid');return response(200,answer);}
   assert.match(url,/manage_fictio_resource_library_central$/);
   assert.equal(JSON.parse(init.body).p_central_admin,true);
   assert.equal(JSON.parse(init.body).p_owner,owner);
   return response(200,[]);
  };
  const result=await handleResourceRequest(req,{env,fetcher,ownerVerifier:async()=>owner});
  assert.equal(result.status,status);assert.equal(calls,answer===true?2:1);
 }
 const unavailable=await handleResourceRequest(req,{env,fetcher:async()=>{throw new Error('offline')},ownerVerifier:async()=>owner});
 assert.equal(unavailable.status,503);
});
