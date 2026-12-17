import test from 'node:test';
import assert from 'node:assert/strict';
import {probeImageIndexEtag} from '../server/image-index-probe.mjs';
function fake({missing=false,ignore=false}={}){
 let data,version=0,deleted=false;
 const fetcher=async(url,opts)=>{
  const method=opts.method??'GET';
  if(method==='POST'){
   assert.match(opts.body,/appDataFolder/);
   assert.doesNotMatch(opts.body,/fictioImageIndex/);
   data=JSON.parse(opts.body.split('\r\n\r\n')[2].split('\r\n--')[0]);
   return Response.json({id:'probe-only'});
  }
  assert.match(url,/probe-only/);
  if(method==='DELETE'){deleted=true;return new Response(null,{status:204});}
  if(method==='PATCH'){
   if(!ignore&&opts.headers['If-Match']!=='"'+version+'"')return new Response(null,{status:412});
   data=JSON.parse(opts.body);version++;return Response.json({id:'probe-only',version:String(version)});
  }
  return Response.json(data,{headers:missing?{}:{ETag:'"'+version+'"'}});
 };
 return {fetcher,deleted:()=>deleted};
}
for(const [name,options,expected] of [['conditional writes',{},'supported'],['missing ETag',{missing:true},'unsupported'],['ignored If-Match',{ignore:true},'unsupported']]){
 test(name,async()=>{const f=fake(options);const result=await probeImageIndexEtag('test',{fetcher:f.fetcher});assert.equal(result.verdict,expected);assert.equal(result.cleanup,'removed');assert.equal(f.deleted(),true);assert.equal(result.steps.at(-1).id,'T08');});
}
