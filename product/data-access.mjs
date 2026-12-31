const METHODS={readMapEnvironment:"readMapEnvironment",saveMapEnvironment:"saveMapEnvironment",openImageLibrary:"openImageLibrary",saveImageLibraryIndex:"saveImageLibraryIndex",
 reconcileImageLibrary:"reconcileImageLibrary",addImageReference:"addImageReference",addImageReferences:"addImageReferences",
 pickImageLibraryImages:"pickImageLibraryImages",uploadImageLibraryImage:"uploadImageLibraryImage",
 uploadImageLibraryImages:"uploadImageLibraryImages",relinkImageReference:"relinkImageReference",
 markImageReferenceMissing:"markImageReferenceMissing",readImageReference:"readImageReference",
 verifyImageSetFolder:"verifyImageSetFolder",listRevisions:"records",listRevisionIndex:"recordIndex",
 readRevision:"loadRevision",reserveRevision:"reserveRevisionFile",reserveRevisions:"reserveRevisionFiles",saveRevision:"save",
 deleteRevision:"deleteRevision",deleteRevisions:"deleteRevisions",sharePublication:"share",readAsset:"original",
 readImageAsset:"readImageAsset",readImageThumbnail:"readImageThumbnail",listAssets:"children",
 readThumbnail:"thumbnail",createFolder:"folder",selectExternalImages:"pick"};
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
