// Page appearance is independent of component geometry and field data.
export const PAGE_THEMES=[['default','原色'],['minimal','素白'],['archive','霧松'],['art','暮紫']];
export const PAGE_THEME_COLORS={
 default:{background:'#f7f5ef',title:'#302b26',text:'#6f665e',line:'#ded8ce'},
 minimal:{background:'#f7f6f2',title:'#30332e',text:'#8b8a81',line:'#dcdcd3'},
 archive:{background:'#e9e8df',title:'#263d36',text:'#677b70',line:'#b9c6ba'},
 art:{background:'#24242e',title:'#f0ede5',text:'#a7a3b6',line:'#45454d'}
};
export function pageThemeColors(theme,overrides={}){
 const base=PAGE_THEME_COLORS[theme]??PAGE_THEME_COLORS.default;
 return Object.fromEntries(Object.entries(base).map(([key,value])=>[key,/^#[0-9a-f]{6}$/i.test(overrides?.[key]??'')?overrides[key]:value]));
}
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
  return [id,{theme:value.theme,...(value.colors?{colors:pageThemeColors(value.theme,value.colors)}:{}),header:decoration('header'),footer:decoration('footer'),side:{fit:side.fit==='contain'?'contain':'cover',leftAssetId:assets?side.leftAssetId??null:null,rightAssetId:assets?side.rightAssetId??null:null}}];
 }));
}
