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
  await assert.rejects(publication({operation:'verify_drive',slug:'owner',body:{},rpc,
    drive:async()=>({user:{permissionId:'actor'}})}),/drive_binding/);
  assert.deepEqual(actions,['acquire','status','verify_drive','release']);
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
