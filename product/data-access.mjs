const METHODS={openWorkspace:"workspace",openWardrobeFolder:"openWardrobeFolder",listRevisions:"records",reserveRevision:"reserveRevisionFile",saveRevision:"save",deleteRevision:"deleteRevision",sharePublication:"share",inspectPublicAsset:"inspectPublicImage",projectMaterialFolder:"projectMaterialFolder",importProjectImage:"importProjectImage",moveProjectMaterialFolder:"relocateProjectFolder",purgeProjectFolder:"purgeProjectFolder",renameFolder:"renameFolder",readAsset:"original",readProjectAsset:"readProjectAsset",activeProjectFolder:"activeProjectFolder",copyProjectImages:"copyProjectImages",listAssets:"children",listWardrobeImages:"wardrobeImages",readThumbnail:"thumbnail",uploadAsset:"upload",createFolder:"folder",moveAsset:"move",updateAsset:"patch",selectExternalImages:"pick"};
export function createCreativeDataAccess(storage){
 if(!storage||typeof storage!=="object")throw new TypeError("創作資料存取服務尚未連線");
 const api={};
 for(const [operation,method] of Object.entries(METHODS))api[operation]=(...args)=>{
  const action=storage[method];
  if(typeof action!=="function")throw new Error("目前的儲存來源不支援「"+operation+"」");
  return action.apply(storage,args);
 };
 return Object.freeze(api);
}
