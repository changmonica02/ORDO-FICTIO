import {verifiedOwner,previewWriterHeaders} from './public-character-card.js';

const centralProject='https://ekwljqtenrmrijlmscnv.supabase.co';
const project='https://nfhhrrszncltxiuwyxty.supabase.co';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const operations=new Set(['publish_new','save_draft','discard_draft','publish_draft','download','history','my_resources','withdraw','republish','delete','report','my_reports','set_remix','admin_status','admin_takedown','admin_official','admin_reports','admin_resolve_report']);
function jsonObject(value){return value&&typeof value==='object'&&!Array.isArray(value);}
function validTemplate(payload,category){
 if(!jsonObject(payload)||Buffer.byteLength(JSON.stringify(payload))>512_000)return false;
 if(category==='character')return jsonObject(payload.character_data)||jsonObject(payload.basic)||jsonObject(payload.sections);
 if(category==='world')return jsonObject(payload.world_data)||jsonObject(payload.basic)||jsonObject(payload.sections);
 return false;
}
function responseError(status,code){return {status,body:{error:code}};}
async function restRpc(name,body,headers,fetcher=fetch){
 const response=await fetcher(project+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
 const result=await response.json().catch(()=>null);
 if(!response.ok)throw Object.assign(new Error(result?.message||'database'),{status:response.status});
 return result;
}
async function publicStructure(id,env,fetcher){
 const headers=previewWriterHeaders(env);
 if(!headers)return responseError(503,'unavailable');
 const url=new URL(project+'/rest/v1/fictio_resources');
 url.searchParams.set('select','id,category,title,status,latest_version_id,version:fictio_resource_versions!fictio_resources_latest_version_fk(resource_id,id,version_number,payload)');
 url.searchParams.set('id','eq.'+id);
 url.searchParams.set('status','eq.published');
 url.searchParams.set('limit','1');
 const response=await fetcher(url.href,{headers,cache:'no-store',signal:AbortSignal.timeout(6000)});
 if(!response.ok)return responseError(503,'unavailable');
 const [row]=await response.json();
 if(row?.id!==id||row.status!=='published'||!row.version||row.version.id!==row.latest_version_id||row.version.resource_id!==id)
  return responseError(404,'not_found');
 const field=row.category==='world'?'world_data':'character_data';
 const data=row.version.payload?.[field]??row.version.payload;
 if(!jsonObject(data)||!Array.isArray(data.sections)||Buffer.byteLength(JSON.stringify(data))>512_000)return responseError(404,'not_found');
 const label=value=>typeof value==='string'?value.slice(0,200):'';
 const list=value=>Array.isArray(value)?value:[];
 const sections=(nodes,depth=0)=>depth>12?[]:list(nodes).filter(jsonObject).map(node=>({
  title:label(node.title),type:label(node.type),
  ...(Array.isArray(node.contents)?{contents:sections(node.contents,depth+1)}:{}),
  ...(node.type==='character_table'&&jsonObject(node.grid)?{grid:{rows:Array.isArray(node.grid.rows)?node.grid.rows.length:0,columns:Array.isArray(node.grid.columns)?node.grid.columns.length:0}}:{}),
 }));
 const structure={sections:sections(data.sections),tabs:list(data.tabs).filter(jsonObject).map(tab=>({
  title:label(tab.title),sections:sections(tab.sections),
 }))};
 return {status:200,body:{category:row.category,title:row.title,version_number:row.version.version_number,payload:{[field]:structure}}};
}

async function readReportHistory(owner,offset,headers,fetcher){
 const url=new URL(project+'/rest/v1/fictio_resource_reports');
 url.searchParams.set('select','id,resource_id,state,reason,details,created_at,resolved_at,resource:fictio_resources(title,status)');
 url.searchParams.set('reporter_id','eq.'+owner);
 url.searchParams.set('order','created_at.desc,id.desc');
 url.searchParams.set('limit','25');
 url.searchParams.set('offset',String(offset));
 const result=await fetcher(url.href,{headers,cache:'no-store',signal:AbortSignal.timeout(6000)});
 if(!result.ok)return responseError(503,'unavailable');
 const entries=await result.json();
 if(!Array.isArray(entries))return responseError(503,'unavailable');
 return {status:200,body:{entries:entries.slice(0,24),hasMore:entries.length>24}};
}

export async function handleResourceRequest(req,{env=process.env,fetcher=fetch,ownerVerifier=verifiedOwner}={}){
 if(req.method==='GET'){
  const params=new URL(req.url,'https://fictio.invalid').searchParams;
  const category=params.get('category')||null,filter=params.get('filter')||'all',search=params.get('q')||'';
  const id=params.get('id'),offset=Number(params.get('offset')??0);
  if(params.has('preview')){
   if(!uuid.test(id??'')||params.get('preview')!=='structure')return responseError(400,'input');
   try{return await publicStructure(id,env,fetcher);}catch{return responseError(503,'unavailable');}
  }
  if((id&&!uuid.test(id))||!Number.isInteger(offset)||offset<0||offset>10000)return responseError(400,'input');
  if((category&&!['character','world'].includes(category))||!['all','official','submissions'].includes(filter)||search.length>120)return responseError(400,'input');
  const key=env.FICTIO_SUPABASE_PUBLISHABLE_KEY;
  if(!key)return responseError(503,'unavailable');
  try{
   const rows=await restRpc('fictio_resource_public_list',{p_category:category,p_filter:filter,p_search:search,p_limit:id?1:24,p_offset:id?0:offset,...(id?{p_resource_id:id}:{})},
    {apikey:key,'Content-Type':'application/json'},fetcher);
   return {status:200,body:rows};
  }catch{return responseError(503,'unavailable');}
 }
 if(req.method!=='POST')return responseError(405,'method');
 const authorization=req.headers?.authorization||'';
 const token=/^Bearer ([^\s]+)$/.exec(authorization)?.[1];
 if(!token)return responseError(401,'session');
 const body=req.body;
 if(!jsonObject(body)||!operations.has(body.operation)||!jsonObject(body.payload))return responseError(400,'input');
 if(body.operation==='publish_new'){
  const p=body.payload;
  if(!['character','world'].includes(p.category)||typeof p.title!=='string'||p.title.trim().length<1||p.title.trim().length>120||
    typeof p.summary!=='string'||p.summary.length>1000||typeof p.author_name!=='string'||p.author_name.trim().length<1||p.author_name.trim().length>80||
    typeof p.remix_allowed!=='boolean'||!validTemplate(p.payload,p.category))return responseError(400,'input');
  if((p.source_resource_id!==undefined&&!uuid.test(p.source_resource_id))||(p.source_version_id!==undefined&&!uuid.test(p.source_version_id))||Boolean(p.source_resource_id)!==Boolean(p.source_version_id))return responseError(400,'input');
 }
 if(['save_draft','discard_draft','publish_draft','download','history','withdraw','republish','delete','report','set_remix','admin_takedown','admin_official'].includes(body.operation)&&
    !uuid.test(body.payload.resource_id??''))return responseError(400,'input');
 if(body.operation==='save_draft'&&(!jsonObject(body.payload.manifest)||!validTemplate(body.payload.manifest.payload,body.payload.manifest.category)))return responseError(400,'input');
 if(body.operation==='set_remix'&&typeof body.payload.allowed!=='boolean')return responseError(400,'input');
 if(body.operation==='admin_official'&&typeof body.payload.official!=='boolean')return responseError(400,'input');
 if(body.operation==='admin_resolve_report'&&(!uuid.test(body.payload.report_id??'')||typeof body.payload.dismiss!=='boolean'))return responseError(400,'input');
 if(body.operation==='download'&&!uuid.test(body.payload.request_id??''))return responseError(400,'input');
 if(body.operation==='report'&&(!['copyright','safety','spam','other'].includes(body.payload.reason)||typeof (body.payload.details??'')!=='string'||(body.payload.details??'').length>2000))return responseError(400,'input');
 if(body.operation==='delete'&&body.payload.confirmed!==true)return responseError(409,'confirmation');
 if(body.operation==='my_reports'&&body.payload.offset!==undefined&&
  (!Number.isInteger(body.payload.offset)||body.payload.offset<0||body.payload.offset>10_000))return responseError(400,'input');
 const owner=await ownerVerifier(token,env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY);
 if(!owner)return responseError(401,'session');
 let centralAdmin=false;
 if(body.operation.startsWith('admin_')){
  try{
   const r=await fetcher(centralProject+'/rest/v1/rpc/is_ordo_admin',{method:'POST',cache:'no-store',headers:{apikey:env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000)});
   if(!r.ok)return responseError(503,'unavailable');
   const result=await r.json();
   if(typeof result!=='boolean')return responseError(503,'unavailable');
   centralAdmin=result;
  }catch{return responseError(503,'unavailable');}
  if(body.operation==='admin_status')return {status:200,body:{admin:centralAdmin}};
  if(!centralAdmin)return responseError(403,'forbidden');
 }
 const writerHeaders=previewWriterHeaders(env);
 if(!writerHeaders)return responseError(503,'unavailable');
 try{
  if(body.operation==='my_reports')return await readReportHistory(owner,body.payload.offset??0,writerHeaders,fetcher);
  const result=await restRpc('manage_fictio_resource_library_central',{p_owner:owner,p_operation:body.operation,p_payload:body.payload,p_central_admin:centralAdmin},writerHeaders,fetcher);
  return {status:200,body:result};
 }catch(error){
  const message=String(error.message||'');
  const status=error.status===401||error.status===403?403:message.includes('conflict')?409:message.includes('not found')||message.includes('unavailable')?404:message.includes('already submitted')?409:400;
  if(message.includes('forbidden'))return responseError(403,'forbidden');
  return responseError(status,message.includes('conflict')?'conflict':message.includes('not found')?'not_found':message.includes('already submitted')?'duplicate':'request');
 }
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const result=await handleResourceRequest(req);
 if(result.status===405)res.setHeader('Allow','GET, POST');
 return res.status(result.status).json(result.body);
}
