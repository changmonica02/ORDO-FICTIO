// Page appearance is independent of component geometry and field data.
export const PAGE_THEMES=[['default','預設風格'],['minimal','極簡編輯風'],['archive','角色檔案風'],['art','美術設定集']];
export function pageAppearance(data,id){
 const own=data.pageAppearance?.[id]??{},legacy=data.sideAppearance??{};
 return {...own,theme:PAGE_THEMES.some(([key])=>key===own.theme)?own.theme:'default',side:{...legacy,...own.side}};
}
export function updatePageAppearance(data,id,patch){
 const prior=pageAppearance(data,id);
 return {...data,pageAppearance:{...data.pageAppearance,[id]:{...prior,...patch}}};
}
export function snapshotPageAppearance(data,{assets=false}={}){
 const ids=['base',...(data.tabs??[]).filter(tab=>!data.hiddenPageIds?.includes(tab.id)).map(tab=>tab.id)];
 return Object.fromEntries(ids.filter(id=>!(id==='base'&&data.basePageHidden)&&(data.pageAppearance?.[id]||data.sideAppearance)).map(id=>{
  const value=pageAppearance(data,id), side=value.side??{};
  const decoration=key=>{const v=value[key]??{};return {enabled:v.enabled===true,line:v.line!==false,left:String(v.left??''),center:String(v.center??''),right:String(v.right??'')};};
  return [id,{theme:value.theme,header:decoration('header'),footer:decoration('footer'),side:{fit:side.fit==='contain'?'contain':'cover',leftAssetId:assets?side.leftAssetId??null:null,rightAssetId:assets?side.rightAssetId??null:null}}];
 }));
}
