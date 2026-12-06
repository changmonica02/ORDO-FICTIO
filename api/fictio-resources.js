import {verifiedOwner,previewWriterHeaders} from './public-character-card.js';

const project='https://nfhhrrszncltxiuwyxty.supabase.co';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const operations=new Set(['publish_new','save_draft','discard_draft','publish_draft','download','history','my_resources','withdraw','republish','delete','report','set_remix','admin_status','admin_takedown','admin_official','admin_reports','admin_resolve_report']);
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
export async function handleResourceRequest(req,{env=process.env,fetcher=fetch,ownerVerifier=verifiedOwner}={}){
 if(req.method==='GET'){
  const params=new URL(req.url,'https://fictio.invalid').searchParams;
  const category=params.get('category')||null,filter=params.get('filter')||'all',search=params.get('q')||'';
  const id=params.get('id'),offset=Number(params.get('offset')??0);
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
 const owner=await ownerVerifier(token,env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY);
 if(!owner)return responseError(401,'session');
 const writerHeaders=previewWriterHeaders(env);
 if(!writerHeaders)return responseError(503,'unavailable');
 try{
  const result=await restRpc('manage_fictio_resource_library',{p_owner:owner,p_operation:body.operation,p_payload:body.payload},writerHeaders,fetcher);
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
