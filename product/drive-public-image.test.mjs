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

test('creates separate stable roots and keeps the legacy root discoverable',async()=>{
  const client=new Drive('test');
  const created=[];
  client.folder=async(name,parent,key)=>{created.push({name,parent,key});return {id:key,name};};
  client.list=async query=>{
    if(query.includes("'root' in parents")) return [{id:'legacy-assets',name:'創作素材',appProperties:{fictioFolder:'assets'}}];
    return [];
  };
  const workspace=await client.workspace();
  assert.equal(workspace.assets.id,'root');
  assert.equal(workspace.characterAssets.id,'character-assets');
  assert.equal(workspace.worldAssets.id,'world-assets');
  assert.equal(workspace.novelAssets.id,'novel-assets');
  assert.equal(workspace.legacyAssets.id,'legacy-assets');
  assert.equal(workspace.trash.id,'trash');
  assert.equal(workspace.trashCharacters.id,'trash-characters');
  assert.equal(workspace.trashWorlds.id,'trash-worlds');
  assert.equal(workspace.trashAssets.id,'trash-assets');
  assert.deepEqual(created.map(({name,key})=>[name,key]),[
    ['FICTIO','root'],['角色素材','character-assets'],['世界觀素材','world-assets'],['小說素材','novel-assets'],['垃圾桶','trash'],
    ['已刪除角色','trash-characters'],['已刪除世界觀','trash-worlds'],['已刪除素材','trash-assets'],
  ]);
});
test('creates new project folders in their matching category root',async()=>{
  for(const [kind,parentId] of [['character','character-assets'],['world','world-assets'],['novel','novel-assets']]) {
    const client=new Drive('test');
    const workspace={characterAssets:{id:'character-assets'},worldAssets:{id:'world-assets'},novelAssets:{id:'novel-assets'},legacyAssets:null,trash:{id:'trash'}};
    client.list=async()=>[];
    const created=[];
    client.folder=async(name,parent,key)=>{const folder={name,parent,key};created.push(folder);return {id:'folder-'+created.length,...folder};};
    const result=await client.projectMaterialFolder({id:'item-'+kind,kind,title:'標題'},workspace,{create:true});
    assert.equal(result.parent,parentId);
    assert.equal(created[0].key,'work-item-'+kind);
    if(kind==='character'){
      assert.deepEqual(created.slice(1).map(folder=>folder.name),['衣櫃','插圖','雜圖']);
      assert.ok(created.slice(1).every(folder=>folder.parent===result.id));
    }else assert.equal(created.length,1);
  }
});
test('moves legacy project folders to trash and restores them into the current category',async()=>{
  const client=new Drive('test');
  const workspace={characterAssets:{id:'character-assets'},worldAssets:{id:'world-assets'},legacyAssets:{id:'legacy-assets'},trash:{id:'trash'},trashCharacters:{id:'trash-characters'},trashWorlds:{id:'trash-worlds'},trashAssets:{id:'trash-assets'}};
  const item={id:'world-1',kind:'world'};
  let parents=['legacy-assets'];
  client.projectMaterialFolder=async()=>({id:'project-folder',parents});
  const moves=[];
  client.request=async(path,options)=>{moves.push({path,params:options.params});parents=[options.params.addParents];};
  await client.relocateProjectFolder(item,workspace,true);
  await client.relocateProjectFolder(item,workspace,false);
  assert.deepEqual(moves.map(move=>[move.params.addParents,move.params.removeParents]),[
    ['trash-worlds','legacy-assets'],['world-assets','trash-worlds'],
  ]);
});
test('moves novel covers to the asset trash and restores them into the novel root',async()=>{
  const client=new Drive('test');
  const workspace={characterAssets:{id:'character-assets'},worldAssets:{id:'world-assets'},novelAssets:{id:'novel-assets'},legacyAssets:null,trash:{id:'trash'},trashCharacters:{id:'trash-characters'},trashWorlds:{id:'trash-worlds'},trashAssets:{id:'trash-assets'}};
  const item={id:'novel-1',kind:'novel'};
  let parents=['novel-assets'];
  client.projectMaterialFolder=async()=>({id:'novel-folder',parents});
  const moves=[];
  client.request=async(path,options)=>{moves.push({path,params:options.params});parents=[options.params.addParents];};
  await client.relocateProjectFolder(item,workspace,true);
  await client.relocateProjectFolder(item,workspace,false);
  assert.deepEqual(moves.map(move=>[move.params.addParents,move.params.removeParents]),[
    ['trash-assets','novel-assets'],['novel-assets','trash-assets'],
  ]);
});
test('does not move a project folder from an unknown Drive parent',async()=>{
  const client=new Drive('test');
  const workspace={characterAssets:{id:'character-assets'},worldAssets:{id:'world-assets'},legacyAssets:{id:'legacy-assets'},trash:{id:'trash'},trashCharacters:{id:'trash-characters'},trashWorlds:{id:'trash-worlds'},trashAssets:{id:'trash-assets'}};
  client.projectMaterialFolder=async()=>({id:'foreign-folder',parents:['unrelated-folder']});
  client.request=async()=>{throw new Error('unexpected move');};
  await assert.rejects(client.relocateProjectFolder({id:'world-1',kind:'world'},workspace,true),/位置已變更/);
});

test('creates and reuses the required character material folders', async () => {
  const {client}=fixture([]);
  const folderIndex=new Map([['work-character-1',{id:'character-folder',name:'FICTIO角卡-角色',mimeType:'application/vnd.google-apps.folder'}]]);
  const created=[];
  client.list=async query=>{
    const match=[...folderIndex.entries()].find(([key])=>query.includes("value = '"+key+"'"));
    return match?[match[1]]:[];
  };
  client.create=async metadata=>{
    created.push(metadata);
    const key=metadata.appProperties.fictioFolder;
    const folder={id:'created-'+created.length,...metadata};
    folderIndex.set(key,folder);
    return folder;
  };
  const item={id:'character-1',kind:'character',title:'角色'};
  const workspace={characterAssets:{id:'character-assets'},worldAssets:{id:'world-assets'}};
  const first=await client.projectMaterialFolder(item,workspace,{create:true});
  assert.equal(first.id,'character-folder');
  assert.deepEqual(created.map(folder=>folder.name),['衣櫃','插圖','雜圖']);
  assert.ok(created.every(folder=>folder.parents[0]==='character-folder'));
  await client.projectMaterialFolder(item,workspace,{create:true});
  assert.equal(created.length,3);
});

test('renames an outfit only while it remains in the wardrobe folder',async()=>{
  const {client,calls}=fixture([]);
  client.request=async(path,options={})=>{
    calls.push({path,...options});
    if(!options.method)return {id:'outfit',name:'舊名',mimeType:'application/vnd.google-apps.folder',parents:['wardrobe'],appProperties:{fictioFolder:'user'}};
    return {id:'outfit',name:JSON.parse(await options.body.text()).name,mimeType:'application/vnd.google-apps.folder',parents:['wardrobe']};
  };
  const folder={id:'outfit',name:'舊名',mimeType:'application/vnd.google-apps.folder',parents:['wardrobe'],appProperties:{fictioFolder:'user'}};
  const renamed=await client.renameFolder(folder,'新名稱','wardrobe');
  assert.equal(renamed.name,'新名稱');
  assert.equal(calls[1].method,'PATCH');
  assert.equal(JSON.parse(await calls[1].body.text()).name,'新名稱');
  await assert.rejects(client.renameFolder({...folder,mimeType:'image/png'},'新名稱','wardrobe'),/資料夾/);
});
