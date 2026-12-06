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
