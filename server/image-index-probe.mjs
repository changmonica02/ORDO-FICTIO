import {randomUUID} from 'node:crypto';

const base='https://www.googleapis.com/drive/v3/files';
const upload='https://www.googleapis.com/upload/drive/v3/files';
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,256}$/.test(id);

// This probe never accepts a caller-supplied file ID or reads the real image index.
export async function probeImageIndexEtag(token,{fetcher=fetch}={}){
 const steps=[];let fileId,verdict='inconclusive',phase='T01',cleanup='not_needed';
 const result={get verdict(){return verdict;},steps,get cleanup(){return cleanup;}};
 const nonce=randomUUID();
 const record=(id,passed,detail={})=>steps.push({id,passed,...detail});
 const request=async(url,options={})=>fetcher(url,{
  ...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
  headers:{Authorization:'Bearer '+token,...options.headers},
 });
 const read=()=>request(base+'/'+encodeURIComponent(fileId)+'?alt=media');
 const patch=(etag,value)=>request(upload+'/'+encodeURIComponent(fileId)+'?uploadType=media&fields=id,version',{
  method:'PATCH',headers:{'Content-Type':'application/json','If-Match':etag},body:JSON.stringify({nonce,value}),
 });
 const fail=()=>{verdict='unsupported';};
 const same=(data,value)=>data?.nonce===nonce&&data?.value===value;
 try{
  const boundary='fictio-probe-'+nonce;
  const metadata={name:'FICTIO ETag probe '+nonce+'.json',parents:['appDataFolder'],appProperties:{fictioEtagProbe:'1'}};
  const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify({nonce,value:'initial'})+'\r\n--'+boundary+'--\r\n';
  const created=await request(upload+'?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
  const data=await created.json().catch(()=>null);
  if(created.ok&&validId(data?.id))fileId=data.id;
  record('T01',!!fileId,{status:created.status});
  if(!fileId){cleanup=created.ok?'unknown':'not_needed';return result;}
  phase='T02';
  const first=await read();const oldTag=first.headers.get('etag');
  const initial=await first.json().catch(()=>null);
  record('T02',first.ok&&!!oldTag&&same(initial,'initial'),{status:first.status,etagPresent:!!oldTag});
  if(!first.ok||!same(initial,'initial'))return result;
  if(!oldTag){fail();return result;}
  phase='T03';
  const updated=await patch(oldTag,'first');
  record('T03',updated.ok,{status:updated.status});
  if(!updated.ok){if([400,405,412,428,501].includes(updated.status))fail();return result;}
  phase='T04';
  const second=await read();const newTag=second.headers.get('etag');
  const secondBody=await second.json().catch(()=>null);
  const changed=second.ok&&!!newTag&&oldTag!==newTag&&same(secondBody,'first');
  record('T04',changed,{status:second.status,etagPresent:!!newTag,etagChanged:!!newTag&&oldTag!==newTag});
  if(!second.ok)return result;
  if(!changed){fail();return result;}
  phase='T05';
  const stale=await patch(oldTag,'stale');
  record('T05',stale.status===412,{status:stale.status});
  phase='T06';
  const after=await read();const afterTag=after.headers.get('etag');const afterBody=await after.json().catch(()=>null);
  const preserved=after.ok&&same(afterBody,'first');
  record('T06',preserved,{status:after.status});
  if(stale.status!==412||!preserved){if(stale.ok||[400,405,428,501].includes(stale.status)||(after.ok&&!preserved))fail();return result;}
  if(!afterTag){fail();return result;}
  phase='T07';
  const [left,right]=await Promise.all([patch(afterTag,'left'),patch(afterTag,'right')]);
  const winner=left.ok&&!right.ok?'left':right.ok&&!left.ok?'right':null;
  const rejected=winner==='left'?right.status:winner==='right'?left.status:0;
  const final=await read();const finalBody=await final.json().catch(()=>null);
  const atomic=!!winner&&rejected===412&&final.ok&&same(finalBody,winner);
  record('T07',atomic,{statuses:[left.status,right.status],contentPreserved:!!winner&&same(finalBody,winner)});
  if(atomic)verdict='supported';else if((left.ok&&right.ok)||(final.ok&&winner&&!same(finalBody,winner))||[400,405,428,501].includes(rejected))fail();
 }catch{record(phase,false,{reason:'request_failed'});}
 finally{
  if(fileId){
   try{
    const removed=await request(base+'/'+encodeURIComponent(fileId),{method:'DELETE'});
    cleanup=removed.ok||removed.status===404?'removed':'failed';
    record('T08',cleanup==='removed',{status:removed.status});
   }catch{cleanup='failed';record('T08',false,{reason:'request_failed'});}
  }
 }
 return result;
}
