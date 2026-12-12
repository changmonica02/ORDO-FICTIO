import {characterDataForItem, instantiateCharacterTemplate, withCharacterData} from './character-data.mjs';

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fieldsOf = component => {
  const fields = new Set();
  if (component.richTextFieldId) fields.add(component.richTextFieldId);
  for (const value of Object.values(component).filter(Array.isArray)) {
    for (const entry of value) {
      if (!entry || typeof entry !== 'object') continue;
      for (const [key, id] of Object.entries(entry)) {
        if (key === 'fieldId' || key.endsWith('FieldId')) fields.add(id);
        if (key === 'cells') for (const cell of Object.values(id)) fields.add(cell);
      }
    }
  }
  return fields;
};

function index(data) {
  const entries = new Map();
  const children = new Map();
  function add(list, parent, childKey) {
    children.set(parent, list.map(entry => entry.id));
    for (const entry of list) {
      const {contents, sections, ...value} = entry;
      entries.set(entry.id, {parent, value});
      if (childKey === 'sections') add(sections ?? [], entry.id, 'contents');
      if (childKey === 'contents'||Array.isArray(contents)) add(contents ?? [], entry.id, 'contents');
    }
  }
  add(data.tabs ?? [], 'tabs', 'sections');
  add(data.sections, 'base', 'contents');
  return {entries, children};
}

function mergeProperties(base, current, incoming) {
  const result = {...incoming};
  for (const key of new Set([...Object.keys(base), ...Object.keys(current)])) {
    if (equal(base[key], current[key])) continue;
    if (Object.hasOwn(current, key)) result[key] = current[key];
    else delete result[key];
  }
  return result;
}

export function instantiateBoundCharacter(character, template) {
  const ids = new Map();
  const data = instantiateCharacterTemplate(characterDataForItem(template), character.id, ids);
  const binding = template.templateSourceId && template.templateSourceVersionId ? {
    resourceId: template.templateSourceId, versionId: template.templateSourceVersionId,
    versionNumber: template.templateSourceVersionNumber,
    baseline: template.templateSourceSnapshot
      ? instantiateCharacterTemplate(template.templateSourceSnapshot,character.id,ids) : structuredClone(data),
    ids: [...ids],
  } : undefined;
  data.basic.name = character.title;
  return {...character, character_data: data, ...(binding ? {templateBinding: binding} : {})};
}

export function updateBoundCharacter(character, resourceId, release) {
  const binding = character.templateBinding;
  if (!binding || binding.resourceId !== resourceId || release.resource_id !== resourceId)
    throw new Error('只能更新此角色卡原先綁定的模板');
  if (release.version_number <= binding.versionNumber || !release.payload?.character_data)
    throw new Error('目前沒有可套用的新版角色模板');

  const current = characterDataForItem(character);
  const ids = new Map(binding.ids);
  const incoming = instantiateCharacterTemplate(release.payload.character_data, character.id, ids);
  const previousIndex = index(binding.baseline);
  const currentIndex = index(current);
  const nextIndex = index(incoming);
  const kept = new Map();
  const finalEntries = new Map();
  const isLeaf = entry => entry.value.type && !['group','columns'].includes(entry.value.type);
  const archived = new Set(current.hiddenPageIds??[]);
  if(current.basePageHidden)for(const id of currentIndex.children.get('base')??[])archived.add(id);
  for(const id of archived)for(const child of currentIndex.children.get(id)??[])archived.add(child);
  for(const id of archived)if(currentIndex.entries.has(id))finalEntries.set(id,currentIndex.entries.get(id));

  for (const [id, entry] of nextIndex.entries) {
    if(archived.has(id)||archived.has(entry.parent)||(current.basePageHidden&&entry.parent==='base'))continue;
    const previous = previousIndex.entries.get(id);
    const local = currentIndex.entries.get(id);
    if (previous && !local) continue; // Respect a component explicitly removed from this copy.
    if (!previous || !local) {
      finalEntries.set(id, entry);
      continue;
    }
    const incompatible = isLeaf(local) && (local.value.type !== entry.value.type ||
      [...fieldsOf(entry.value)].some(fieldId => {
        const oldType = current.fieldDefinitions?.[fieldId]?.type;
        const newType = incoming.fieldDefinitions?.[fieldId]?.type;
        return oldType && newType && oldType !== newType;
      }));
    if (incompatible) {
      kept.set(id, local.value);
      continue;
    }
    finalEntries.set(id, {
      parent: previous.parent!==local.parent ? local.parent : entry.parent,
      value: mergeProperties(previous.value, local.value, entry.value),
    });
  }

  for (const [id, entry] of currentIndex.entries) {
    if (finalEntries.has(id) || kept.has(id)) continue;
    if (!previousIndex.entries.has(id)) finalEntries.set(id, entry);
    else if (isLeaf(entry)) kept.set(id, entry.value);
  }
  for (const [id, entry] of finalEntries) {
    if (entry.parent==='tabs'||entry.parent==='base'||finalEntries.has(entry.parent)) continue;
    if (isLeaf(entry)) kept.set(id, entry.value);
    else finalEntries.set(id, {...entry,parent:'base'});
    if (isLeaf(entry)) finalEntries.delete(id);
  }

  function ordered(parent) {
    const local = currentIndex.children.get(parent) ?? [];
    const old = previousIndex.children.get(parent) ?? [];
    const remote = nextIndex.children.get(parent) ?? [];
    const valid = id => finalEntries.get(id)?.parent===parent;
    const hasLocalPlacement = local.some(id=>previousIndex.entries.get(id)?.parent!==parent);
    const customizedOrder = hasLocalPlacement || !equal(local.filter(id=>old.includes(id)), old.filter(id=>local.includes(id)));
    const preferred = customizedOrder ? [...local,...remote] : [...remote,...local];
    return [...new Set([...preferred,...finalEntries.keys()].filter(valid))];
  }
  const makeBlocks = parent => ordered(parent).map(id=>{
    const value=finalEntries.get(id).value;
    return ['group','columns'].includes(value.type)?{...value,contents:makeBlocks(id)}:value;
  });
  const sections = makeBlocks('base');
  const tabs = ordered('tabs').map(id=>({...finalEntries.get(id).value,sections:makeBlocks(id)}));
  const retainedFields = new Set([...kept.values()].flatMap(component=>[...fieldsOf(component)]));
  const definitions = {...current.fieldDefinitions};
  for (const [id, definition] of Object.entries(incoming.fieldDefinitions ?? {})) {
    const base = binding.baseline.fieldDefinitions?.[id];
    const local = current.fieldDefinitions?.[id];
    if (retainedFields.has(id) || (local && local.type!==definition.type)) continue;
    definitions[id] = base && local ? mergeProperties(base, local, definition) : definition;
  }
  const values = {...incoming.fieldValues,...current.fieldValues};
  const visibleFields = new Set([...finalEntries.values()].filter(isLeaf).flatMap(entry=>[...fieldsOf(entry.value)]));
  const orphaned = Object.keys(binding.baseline.fieldDefinitions ?? {}).filter(id=>!visibleFields.has(id)&&
    !retainedFields.has(id)&&definitions[id]&&values[id]!==''&&values[id]!==undefined&&values[id]!==null);
  const retained = [...kept.values()];
  if (orphaned.length) retained.push({
    id:crypto.randomUUID(),type:'key_value',title:'保留欄位',size:{span:12},
    keyValues:orphaned.map(fieldId=>({id:crypto.randomUUID(),fieldId})),
  });
  if (retained.length) {
    const existing=sections.find(block=>block.id===binding.retainedBlockId);
    if (existing) existing.contents.push(...retained);
    else sections.push({id:binding.retainedBlockId??crypto.randomUUID(),type:'group',title:'保留內容',contents:retained});
  }
  const nextBinding = {...binding,versionId:release.version_id,versionNumber:release.version_number,
    baseline:incoming,ids:[...ids],...(retained.length?{retainedBlockId:sections.find(block=>block.id===binding.retainedBlockId)?.id??sections.at(-1).id}:{})};
  const componentLayouts={...current.componentLayouts};
  for(const [id,remote] of Object.entries(incoming.componentLayouts??{})){
    if(!componentLayouts[id]||equal(componentLayouts[id],binding.baseline.componentLayouts?.[id]))componentLayouts[id]=remote;
  }
  const tableCollections={...incoming.tableCollections,...current.tableCollections};
  const pageAppearance={...current.pageAppearance};for(const [id,value] of Object.entries(incoming.pageAppearance??{}))if(!pageAppearance[id]||equal(pageAppearance[id],binding.baseline.pageAppearance?.[id]))pageAppearance[id]=value;
  return {...withCharacterData(character,{...current,sections,tabs,fieldDefinitions:definitions,fieldValues:values,componentLayouts,tableCollections,pageAppearance}),templateBinding:nextBinding};
}

export function summarizeCharacterTemplateUpdate(before,after){
  const previous=characterDataForItem(before),next=characterDataForItem(after);
  const a=index(previous),b=index(next);
  const retainedId=after.templateBinding?.retainedBlockId;
  const inRetained=retainedId?b.children.get(retainedId)??[]:[];
  const summary={added:[],retained:[],renamed:[],moved:[],changed:[],removed:[]};
  const title=entry=>entry.value.title||entry.value.name||entry.value.type||'未命名';
  for(const [id,entry] of b.entries){
    if(id===retainedId)continue;
    const old=a.entries.get(id);
    if(inRetained.includes(id)){if(old?.parent!==retainedId)summary.retained.push(title(entry));continue;}
    if(!old){summary.added.push(title(entry));continue;}
    if(title(old)!==title(entry))summary.renamed.push(title(old)+' → '+title(entry));
    const shared=(collection,other,parent)=>(collection.children.get(parent)??[])
      .filter(key=>other.entries.get(key)?.parent===parent);
    if(old.parent!==entry.parent||shared(a,b,old.parent).indexOf(id)!==shared(b,a,entry.parent).indexOf(id))
      summary.moved.push(title(entry));
    const {title:oldTitle,...oldDetails}=old.value;
    const {title:newTitle,...newDetails}=entry.value;
    if(!equal(oldDetails,newDetails))summary.changed.push(title(entry));
  }
  for(const [id,entry] of a.entries)if(!b.entries.has(id))summary.removed.push(title(entry));
  for(const [id,definition] of Object.entries(next.fieldDefinitions??{})){
    const old=previous.fieldDefinitions?.[id];
    if(old&&!equal(old,definition))summary.changed.push(definition.label||old.label||'欄位');
  }
  return summary;
}
