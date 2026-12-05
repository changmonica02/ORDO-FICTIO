const METHODS={workspace:"workspace",loadRevisions:"records",reserveRevisionFile:"reserveRevisionFile",save:"save",deleteRevision:"deleteRevision",share:"share",inspectPublicImage:"inspectPublicImage",projectMaterialFolder:"projectMaterialFolder",importProjectImage:"importProjectImage",relocateProjectFolder:"relocateProjectFolder",original:"original",children:"children",upload:"upload",folder:"folder",move:"move",patch:"patch",pick:"pick"};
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
