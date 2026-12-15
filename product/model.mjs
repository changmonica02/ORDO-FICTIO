export const isCardWork = kind => ['character','note','presentation'].includes(kind);
export const kinds = {character:'角色卡', note:'筆記', presentation:'簡報', novel:'小說', chapter:'章節', world:'世界觀', entry:'條目', map:'世界地圖', template:'模板'};
export function createItem(kind, parent = null) {
  if (!Object.hasOwn(kinds, kind)) throw new Error('未知的創作類型');
  return {id:crypto.randomUUID(), kind, parent, title:'', body:'', fields:[], assets:[], links:[], deleted:false,
    ...(isCardWork(kind)?{coverAssetId:null}:{})};
}
export function workCoverId(item) {
  if(item.kind==='novel')return item.novel_settings?.coverAssetId;
  if(isCardWork(item.kind)&&Object.hasOwn(item,'coverAssetId'))return item.coverAssetId;
  return (item.character_data??item.world_data)?.basic?.avatarAssetId;
}
export function remapWorldMapBlocks(profile,ids) {
  if(!profile)return profile;
  const visit=section=>({
    ...section,...(section.type==='map'?{mapId:ids.get(section.mapId)??null}:{}),
    ...(Array.isArray(section.contents)?{contents:section.contents.map(visit)}:{}),
  });
  return {...profile,
    ...(Array.isArray(profile.sections)?{sections:profile.sections.map(visit)}:{}),
    ...(Array.isArray(profile.tabs)?{tabs:profile.tabs.map(tab=>({...tab,sections:tab.sections?.map(visit)}))}:{}),
  };
}
export function cloneSubtree(items, rootId,ids=new Map()) {
  const byId = new Map(items.map(item => [item.id,item]));
  const included = new Set();
  const visit = id => {
    if (included.has(id) || !byId.has(id)) return;
    included.add(id);
    for (const child of items) if (child.parent === id && !child.deleted) visit(child.id);
  };
  visit(rootId);
  if (!included.has(rootId)) throw new Error('找不到要複製的創作項目');
  for(const id of included)ids.set(id,crypto.randomUUID());
  return items.filter(item => included.has(item.id)).sort((a,b) => a.id === rootId ? -1 : b.id === rootId ? 1 : 0).map(source => {
    const copy = structuredClone(source);
    copy.id = ids.get(source.id);
    copy.parent = ids.get(source.parent) ?? source.parent ?? null;
    copy.deleted = false;
    if (copy.kind==='world'&&copy.world_data)copy.world_data=remapWorldMapBlocks(copy.world_data,ids);
    if (Array.isArray(copy.links)) copy.links = copy.links.map(id => ids.get(id) ?? id);
    if (copy.kind === 'novel' && Array.isArray(copy.novel_settings?.chapterOrder)) {
      copy.novel_settings.chapterOrder = copy.novel_settings.chapterOrder.flatMap(id => ids.has(id) ? [ids.get(id)] : []);
    }
    if (copy.kind === 'chapter' && ids.has(copy.migrationSourceId)) copy.migrationSourceId = ids.get(copy.migrationSourceId);
    if (source.id === rootId) copy.title = source.title ? source.title+' 副本' : '未命名副本';
    return copy;
  });
}
export function revision(item, parents) {
  return {schema:1, id:crypto.randomUUID(), item, parents:[...new Set(parents)], savedAt:new Date().toISOString()};
}
export function validRevision(value) {
  const item = value?.item;
  return value?.schema === 1 && typeof value.id === 'string' && Array.isArray(value.parents) &&
    value.parents.every(id => typeof id === 'string') && item && typeof item.id === 'string' &&
    Object.hasOwn(kinds,item.kind) && typeof item.title === 'string' && typeof item.body === 'string' &&
    Array.isArray(item.fields) && Array.isArray(item.assets) && Array.isArray(item.links);
}
export function heads(revisions) {
  const unique = new Map(revisions.map(row => [row.id,row]));
  const markers=[...unique.values()].filter(row=>row.item?.purged===true);
  if(markers.length){
    const complete=markers.filter(row=>!row.item.purgePending);
    return (complete.length?complete:markers).sort((a,b)=>b.savedAt.localeCompare(a.savedAt)||a.id.localeCompare(b.id)).slice(0,1);
  }
  const ancestors = new Set([...unique.values()].flatMap(row => row.parents));
  return [...unique.values()].filter(row => !ancestors.has(row.id))
    .sort((a,b) => b.savedAt.localeCompare(a.savedAt) || a.id.localeCompare(b.id));
}
