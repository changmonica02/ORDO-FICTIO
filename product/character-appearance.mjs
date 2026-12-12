// Page appearance is independent of component geometry and field data.
export const PAGE_THEMES=[['default','原色'],['minimal','陶棕'],['archive','霧松'],['art','暮紫']];
export const PAGE_THEME_COLORS={
 default:{background:'#f7f5ef',title:'#302b26',text:'#6f665e',line:'#ded8ce',accent:'#8f4431'},
 minimal:{background:'#f3efe7',title:'#39322e',text:'#81756a',line:'#d5c7b7',accent:'#a45a44'},
 archive:{background:'#e9e8df',title:'#263d36',text:'#677b70',line:'#b9c6ba',accent:'#527d69'},
 art:{background:'#24242e',title:'#f0ede5',text:'#a7a3b6',line:'#a7a3b6',accent:'#b8a6d9'}
};
export function pageThemeColors(theme,overrides={}){
 const base=PAGE_THEME_COLORS[theme]??PAGE_THEME_COLORS.default;
 return Object.fromEntries(Object.entries(base).map(([key,value])=>[key,/^#[0-9a-f]{6}$/i.test(overrides?.[key]??'')?overrides[key]:value]));
}
export function normalizeTypographyScale(value){return Number.isFinite(value)?Math.max(75,Math.min(125,Math.round(value/5)*5)):100;}
export function pageAppearance(data,id){
 const own=data.pageAppearance?.[id]??{},legacy=data.sideAppearance??{};
 const preset=PAGE_THEMES.some(([key])=>key===own.theme)?own.theme:'default';
 const lastPreset=PAGE_THEMES.some(([key])=>key===own.lastPreset)?own.lastPreset:preset;
 // Legacy overrides were applied to the selected preset. Preserve their effective colors on migration.
 const customColors=pageThemeColors('default',own.customColors??(own.colors?pageThemeColors(preset,own.colors):{}));
 const theme=own.theme==='custom'||(own.colors&&!own.customColors)?'custom':preset;
 const {colors,...rest}=own;
 return {...rest,theme,lastPreset,customColors,typographyScale:normalizeTypographyScale(own.typographyScale),side:{...legacy,...own.side}};
}
export function activePageThemeColors(appearance){return appearance.theme==='custom'?pageThemeColors('default',appearance.customColors):pageThemeColors(appearance.theme);}
export function updatePageAppearance(data,id,patch){
 const prior=pageAppearance(data,id);
 return {...data,pageAppearance:{...data.pageAppearance,[id]:{...prior,...patch}}};
}
export function snapshotPageAppearance(data,{assets=false}={}){
 const ids=['base',...(data.tabs??[]).filter(tab=>!data.hiddenPageIds?.includes(tab.id)).map(tab=>tab.id)];
 return Object.fromEntries(ids.filter(id=>!(id==='base'&&data.basePageHidden)&&(data.pageAppearance?.[id]||data.sideAppearance)).map(id=>{
  const value=pageAppearance(data,id), side=value.side??{};
  const decoration=key=>{const v=value[key]??{};return {enabled:v.enabled===true,line:v.line!==false,left:String(v.left??''),center:String(v.center??''),right:String(v.right??'')};};
  return [id,{theme:value.theme,lastPreset:value.lastPreset,customColors:value.customColors,typographyScale:value.typographyScale,header:decoration('header'),footer:decoration('footer'),side:{fit:side.fit==='contain'?'contain':'cover',leftAssetId:assets?side.leftAssetId??null:null,rightAssetId:assets?side.rightAssetId??null:null}}];
 }));
}
