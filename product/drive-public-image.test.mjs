import assert from 'node:assert/strict';
import test from 'node:test';
import {Drive} from './drive.mjs';

function fixture(responses) {
  const client = new Drive('isolation-test');
  const calls = [];
  client.request = async (path, options) => {
    calls.push({path, ...options});
    assert.equal(options.method, undefined);
    if (!responses.length) throw new Error('Unexpected request');
    return responses.shift();
  };
  return {client,calls};
}
const image = {id:'sample_image', name:'Example', mimeType:'image/png'};
test('finds an existing public permission across pages without changing it', async () => {
  const {client,calls} = fixture([
    {...image,resourceKey:'live-key',capabilities:{canShare:false}},
    {permissions:[{type:'user',role:'reader'}],nextPageToken:'next'},
    {permissions:[{type:'anyone',role:'reader',allowFileDiscovery:false}]},
  ]);
  assert.deepEqual(await client.inspectPublicImage(image), {name:'Example',state:'existing-public'});
  assert.equal(calls[2].params.pageToken,'next');
  assert.equal(calls[2].resource.resourceKey,'live-key');
});
test('keeps unshared and unshareable images distinct', async () => {
  for (const canShare of [true,false]) {
    const {client} = fixture([{...image,capabilities:{canShare}},{permissions:[]}]);
    assert.equal((await client.inspectPublicImage(image)).state,
      canShare ? 'can-request-public' : 'cannot-share');
  }
});
test('rejects folders, trashed references and invalid file IDs', async () => {
  for (const file of [{...image,trashed:true},{...image,mimeType:'application/vnd.google-apps.folder'}]) {
    const {client,calls} = fixture([file]);
    await assert.rejects(client.inspectPublicImage(image),/不是圖片/);
    assert.equal(calls.length,1);
  }
  const {client,calls} = fixture([]);
  await assert.rejects(client.inspectPublicImage({id:'../files'}),/辨識/);
  assert.equal(calls.length,0);
});

test('imports an external image into the project without changing its sharing', async () => {
  const client=new Drive('test');
  const calls=[];
  client.request=async (path,options)=>{
    calls.push(path);
    if (calls.length===1) return {...image,parents:['another-project']};
    assert.equal(options.method,'POST');
    assert.deepEqual(JSON.parse(await options.body.text()),{
      name:image.name,parents:['project-folder'],appProperties:{fictioAsset:'1'},
    });
    return {...image,id:'private-copy'};
  };
  assert.equal((await client.importProjectImage(image,{id:'project-folder'})).id,'private-copy');
  assert.deepEqual(calls,['files/sample_image','files/sample_image/copy']);
});
test('reuses an image already inside the selected project folder',async()=>{
  const source={...image,parents:['project-folder']};
  const {client,calls}=fixture([source]);
  assert.equal(await client.importProjectImage(image,{id:'project-folder'}),source);
  assert.equal(calls.length,1);
});
