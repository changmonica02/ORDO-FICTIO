import test from 'node:test';
import assert from 'node:assert/strict';
import {authorize,Drive} from './drive.mjs';
import {publication} from '../api/public-character-card.js';

test('短期 Drive 工作階段恢復後保留原本到期時間，失效後停止使用',async t=>{
  const client=new Drive('fixture',90);
  const restored=Drive.restore(client.session);
  assert.deepEqual(restored.session,client.session);
  assert.equal(Drive.restore({token:'fixture',expiresAt:Date.now()-1}),null);
  assert.equal(Drive.restore({token:'fixture',expiresAt:Date.now()+86_400_000}),null);
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:401}));
  await assert.rejects(restored.identity(),{code:'revoked'});
  await assert.rejects(restored.identity(),{code:'expired'});
  assert.equal(fetch.mock.calls.length,1);
});

test('GIS 更新只提示既有帳號，第一次連結才強制選擇帳號',async()=>{
  const requests=[];
  const previous=globalThis.google;
  globalThis.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:({callback})=>({
    requestAccessToken(options){requests.push(options);callback({access_token:'fixture',expires_in:90});},
  })}}};
  try{
    await authorize();
    await authorize({hint:'drive@example.test'});
    assert.deepEqual(requests,[{prompt:'select_account'},{prompt:'',login_hint:'drive@example.test'}]);
  }finally{globalThis.google=previous;}
});

test('恢復只驗證既有 Drive 綁定，解除後的舊權杖不會重新綁定',async()=>{
  const actions=[];
  const rpc=async action=>{actions.push(action);return action==='status'?{}:action!=='verify_drive';};
  await assert.rejects(publication({operation:'verify_drive',slug:'owner',ownerId:'owner',body:{},rpc,
    drive:async()=>({user:{permissionId:'actor'}})}),/drive_binding/);
  assert.deepEqual(actions,['acquire','verify_drive','release']);
});

test('恢復時只讀取一次 Google 身分，綁定確認後才回傳身分',async()=>{
  const calls=[];
  const profile={permissionId:'actor',displayName:'測試者',emailAddress:'drive@example.test'};
  const result=await publication({operation:'verify_drive',slug:'owner',ownerId:'owner',body:{},
    rpc:async(action,args)=>{calls.push(action);if(action==='verify_drive')assert.equal(args.driveActor,'actor');return true;},
    drive:async path=>{calls.push(path);return {user:profile};}});
  assert.deepEqual(calls,['about','acquire','verify_drive','release']);
  assert.deepEqual(result,{ok:true,profile});
});

test('warm revision scans reuse unchanged content and coalesce simultaneous reads',async()=>{
 const client=new Drive('test');
 let version='1',lists=0,reads=0;
 const value={schema:1,id:'revision',parents:[],item:{id:'work',kind:'world',title:'World',body:'',assets:[],fields:[],links:[]}};
 client.list=async()=>{lists++;return [{id:'file',version}];};
 client.request=async()=>{reads++;return value;};
 const [first,second]=await Promise.all([client.records(),client.records()]);
 assert.deepEqual(first,second);
 assert.equal(lists,1);
 assert.equal(reads,1);
 await client.records();
 assert.equal(lists,2);
 assert.equal(reads,1);
 version='2';
 await client.records();
 assert.equal(reads,2);
});

test('可重建索引僅讀取缺少索引的版本，冷啟動可按需讀取個別版本',async()=>{
 const fixture={schema:1,id:'v1',parents:[],savedAt:'2026-12-07T00:00:00.000Z',
  item:{id:'work',kind:'novel',title:'作品',parent:null,body:'完整正文',assets:[],fields:[],links:[]}};
 const files=[{id:'revision-file',version:'1',appProperties:{fictioRecord:'1',fictioRevision:'v1',fictioItem:'work'}}];
 let indexBody, reads=0, indexReads=0;
 const connect=()=>{
  const client=new Drive('test');
  client.list=async()=>files;
  client.request=async path=>{
   if(path==='files/index'){indexReads++;return indexBody;}
   assert.equal(path,'files/revision-file');
   reads++;
   return fixture;
  };
  client.create=async (meta,blob)=>{
   assert.deepEqual(meta.parents,['appDataFolder']);
   indexBody=JSON.parse(await blob.text());
   const file={id:'index',version:'1',appProperties:{fictioRecordIndex:'1'}};
   files.push(file);
   return file;
  };
  return client;
 };
 const rebuilt=await connect().recordIndex();
 assert.equal(rebuilt[0].item.body,'完整正文');
 assert.equal(reads,1);
 const fresh=connect();
 const cold=await fresh.recordIndex();
 assert.equal(cold[0].indexOnly,true);
 assert.equal(cold[0].item.title,'作品');
 assert.equal(reads,1);
 assert.equal(indexReads,1);
 const [one,two]=await Promise.all([fresh.loadRevision('revision-file','1'),fresh.loadRevision('revision-file','1')]);
 assert.equal(one.item.body,'完整正文');
 assert.equal(one,two);
 assert.equal(reads,2);
 files.splice(files.findIndex(file=>file.id==='revision-file'),1);
 assert.deepEqual(await connect().recordIndex(),[]);
});

test('索引保留互相分支及永久刪除標記，清單不取回正文',async()=>{
 const client=new Drive('test');
 const revisions=[
  ['base',[],{}],['left',['base'],{}],['right',['base'],{}],
  ['deleted',['left','right'],{deleted:true,purged:true,purgePending:false}],
 ];
 client.list=async()=>revisions.map(([id,parents,state])=>({
  id:'file-'+id,version:'1',appProperties:{fictioRecord:'1',fictioRevision:id,fictioItem:'work'},
  description:JSON.stringify({schema:1,id,parents,savedAt:'2026-12-07T00:00:00.000Z',
   item:{id:'work',kind:'world',title:'世界',parent:null,body:'',assets:[],fields:[],links:[],...state}}),
 }));
 client.request=async()=>assert.fail('索引有效時不應下載正文');
 const {heads}=await import('./model.mjs');
 const rows=await client.recordIndex();
 assert.deepEqual(heads(rows.slice(0,3)).map(row=>row.id),['left','right']);
 assert.equal(heads(rows)[0].item.purged,true);
 assert.equal(heads(rows)[0].id,'deleted');
});
