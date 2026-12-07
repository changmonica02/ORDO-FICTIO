import assert from 'node:assert/strict';
import test from 'node:test';
import {Drive} from './drive.mjs';

test('novel materials have a dedicated folder and move to the asset trash',async()=>{
 const drive=new Drive('test-token');
 const created=[];
 drive.list=async()=>[];
 drive.folder=async(name,parent,key)=>{const folder={id:key,name,parents:[parent],mimeType:'application/vnd.google-apps.folder'};created.push(folder);return folder;};
 const workspace={characterAssets:{id:'characters'},worldAssets:{id:'worlds'},novelAssets:{id:'novels'},legacyAssets:null,trashCharacters:{id:'deleted-characters'},trashWorlds:{id:'deleted-worlds'},trashAssets:{id:'deleted-assets'},trash:{id:'trash'}};
 const item={id:'novel-1',kind:'novel',title:'夜行列車'};
 const folder=await drive.projectMaterialFolder(item,workspace,{create:true});
 assert.equal(folder.parents[0],'novels');
 assert.equal(folder.name,'FICTIO小說-夜行列車');
 drive.projectMaterialFolder=async()=>({...folder,parents:['novels']});
 let request;
 drive.request=async(path,options)=>{request={path,options};return {};};
 await drive.relocateProjectFolder(item,workspace,true);
 assert.equal(request.options.params.addParents,'deleted-assets');
 assert.equal(request.options.params.removeParents,'novels');
});

test('作品讀取檢查真實祖先並拒絕已移出的圖片與捷徑',async()=>{
 const drive=new Drive('mock');
 const parent={id:'works'};
 const folder={id:'work',parents:[parent.id]};
 const records={
  img:{id:'img',mimeType:'image/png',parents:['child']},
  child:{id:'child',mimeType:'application/vnd.google-apps.folder',parents:['work']},
  foreign:{id:'foreign',mimeType:'application/vnd.google-apps.folder',parents:['other']},
  moved:{id:'moved',mimeType:'image/png',parents:['foreign']},
  shortcut:{id:'shortcut',mimeType:'application/vnd.google-apps.shortcut',parents:['work']},
  other:{id:'other',mimeType:'application/vnd.google-apps.folder',parents:[]},
 };
 drive.projectMaterialFolder=async()=>folder;
 const reads=[];
 drive.request=async(path,{params})=>{
  const id=path.slice('files/'.length);
  if(params.alt==='media'){reads.push(id);return 'image bytes';}
  return structuredClone(records[id]);
 };
 const workspace={characterAssets:parent};
 assert.equal(await drive.readProjectAsset(records.img,{},workspace),'image bytes');
 await assert.rejects(drive.readProjectAsset(records.moved,{},workspace),/已移出/);
 await assert.rejects(drive.readProjectAsset(records.shortcut,{},workspace),/格式/);
 assert.deepEqual(reads,['img']);
});

test('permanent deletion refuses external originals before trashing a managed folder',async()=>{
 const drive=new Drive('test');
 const workspace={trash:{id:'trash'}};
 drive.projectMaterialFolder=async()=>({id:'project',parents:['trash']});
 let children=[{id:'external',mimeType:'image/png'}];
 drive.children=async()=>children;
 const writes=[];
 drive.request=async (path,{method})=>writes.push([path,method]);
 await assert.rejects(drive.purgeProjectFolder({},workspace),/外部管理/);
 assert.deepEqual(writes,[]);
 children=[{id:'owned',mimeType:'image/png',appProperties:{fictioAsset:'1'}}];
 await drive.purgeProjectFolder({},workspace,{checkOnly:true});
 assert.deepEqual(writes,[]);
 await drive.purgeProjectFolder({},workspace);
 assert.deepEqual(writes,[['files/project','PATCH']]);
});
