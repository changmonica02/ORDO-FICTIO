export const characterMediaCategories = Object.freeze({illustrations:'插圖',misc:'雜圖'});

export function createCharacterMediaPage(category, ids, id = crypto.randomUUID()) {
  const title = characterMediaCategories[category];
  return {id,title,mediaCategory:category,sections:[{
    id:id+':group',type:'group',title,contents:[{
      id:id+':images',type:'gallery',title:'',galleryAssetIds:[...new Set(ids)],size:{span:12},
    }],
  }]};
}

export function normalizeCharacterPages(data, itemId) {
  if (data.pagesVersion === 1) return data;
  const tabs = data.tabs ?? [];
  const empty = !tabs.length && !data.sections?.length && data.basicBlock?.enabled === false;
  return {...data,pagesVersion:1,tabs,
    basePageTitle:data.basePageTitle ?? (empty ? '未命名頁面' : '基本頁'),
    wardrobePage:data.wardrobePage ?? true,
  };
}

export function characterPages(data, {wardrobe = true} = {}) {
  const pages = [
    ...(data.basePageDeleted||data.basePageHidden ? [] : [{id:'base',title:data.basePageTitle ?? '基本頁'}]),
    ...(data.tabs ?? []).filter(tab=>!data.hiddenPageIds?.includes(tab.id)),
    ...(wardrobe && data.wardrobePage !== false ? [{id:'wardrobe',title:'衣櫃',special:true}] : []),
  ];
  const byId = new Map(pages.map(page=>[page.id,page]));
  return [...new Set([...(data.pageOrder??[]),...byId.keys()])]
    .flatMap(id=>byId.has(id)?[byId.get(id)]:[]);
}

export function removeCharacterPage(data, id) {
  const pages = characterPages(data);
  if (!pages.some(page=>page.id===id)) return data;
  const pageOrder = pages.filter(page=>page.id!==id).map(page=>page.id);
  if (id==='wardrobe') return {...data,wardrobePage:false,pageOrder};
  if (pages.filter(page=>!page.special).length<=1) return data;
  if (id==='base') return {...data,basePageHidden:true,pageOrder};
  return {...data,hiddenPageIds:[...new Set([...(data.hiddenPageIds??[]),id])],pageOrder};
}

export function deleteCharacterPage(data,id){
 const pages=characterPages(data,{wardrobe:false});
 if(!pages.some(page=>page.id===id)||pages.length<=1)return data;
 const pageAppearance={...data.pageAppearance};delete pageAppearance[id];
 const pageAnnotations={...data.pageAnnotations};delete pageAnnotations[id];
 const common={...data,pageAnnotations,pageAppearance,pageOrder:(data.pageOrder??[]).filter(x=>x!==id),hiddenPageIds:(data.hiddenPageIds??[]).filter(x=>x!==id)};
 return id==='base'?{...common,basePageDeleted:true,basePageHidden:false,sections:[],basicBlock:{...data.basicBlock,enabled:false}}:{...common,tabs:(data.tabs??[]).filter(t=>t.id!==id)};
}
