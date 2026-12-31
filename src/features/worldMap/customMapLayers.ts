import type { HumanGeography } from './humanGeography';

export type CustomLayerEntry = {
  id: number;
  name: string;
  color: string;
  cells: number[];
  locked?: boolean;
  notes?: string;
  referenceIds?: number[];
};
export type CustomMapLayer = {
  id: string;
  name: string;
  distribution: 'exclusive' | 'overlap';
  mode: 'free' | 'restricted' | 'linked';
  reference: 'states' | 'provinces' | null;
  entries: CustomLayerEntry[];
};

/** Validate persisted distributions before accepting an edit. */
export function validateCustomLayers(layers: CustomMapLayer[], cellCount: number) {
  if (!Array.isArray(layers) || layers.length > 64) throw Error('自訂圖層數量無效');
  const layerIds = new Set<string>();
  for (const layer of layers) {
    if (typeof layer.id !== 'string' || !layer.id || layer.id.length > 100 || layerIds.has(layer.id) || typeof layer.name !== 'string' ||
        !layer.name.trim() || layer.name.length > 100 ||
        !['exclusive','overlap'].includes(layer.distribution) ||
        !['free','restricted','linked'].includes(layer.mode) ||
        ![null,'states','provinces'].includes(layer.reference) ||
        (layer.mode !== 'free' && !layer.reference) ||
        !Array.isArray(layer.entries) || layer.entries.length > 512) throw Error('自訂圖層資料無效');
    layerIds.add(layer.id);
    const ids = new Set<number>(), occupied = new Set<number>(), linkedReferences = new Set<number>();
    for (const entry of layer.entries) {
      if (!Number.isSafeInteger(entry.id) || entry.id < 1 || ids.has(entry.id) ||
          typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 100 ||
          !/^#[0-9a-f]{6}$/i.test(entry.color) ||
          (entry.referenceIds !== undefined && (!Array.isArray(entry.referenceIds) || entry.referenceIds.length > 512 || new Set(entry.referenceIds).size !== entry.referenceIds.length || entry.referenceIds.some(id => !Number.isSafeInteger(id) || id < 1))) ||
          (entry.notes !== undefined && (typeof entry.notes !== 'string' || entry.notes.length > 10000)) ||
          (entry.locked !== undefined && typeof entry.locked !== 'boolean') ||
          !Array.isArray(entry.cells) || entry.cells.length > cellCount ||
          new Set(entry.cells).size !== entry.cells.length) throw Error('自訂圖層項目無效');
      ids.add(entry.id);
      if(layer.mode==='linked'&&layer.distribution==='exclusive')for(const id of entry.referenceIds??[]){if(linkedReferences.has(id))throw Error('互斥連動圖層不可重複參照');linkedReferences.add(id);}
      for (const cell of entry.cells) {
        if (!Number.isInteger(cell) || cell < 0 || cell >= cellCount ||
            (layer.distribution === 'exclusive' && occupied.has(cell))) throw Error('自訂圖層分布無效');
        occupied.add(cell);
      }
    }
  }
}

/** Apply a free-mode stroke atomically without mutating the previous snapshot.
 * Referenced modes require a separate reference-aware transaction. */
export function paintCustomLayer(layer: CustomMapLayer, entryId: number, cells: number[], cellCount: number, erase = false): CustomMapLayer {
  validateCustomLayers([layer], cellCount);
  if (layer.mode !== 'free') throw Error('此圖層需要參照疆域交易');
  const selected = layer.entries.find(e => e.id === entryId);
  if (!selected || selected.locked) throw Error('請選取未鎖定項目');
  if (cells.some(c => !Number.isInteger(c) || c < 0 || c >= cellCount)) throw Error('地格無效');
  const protectedCells = new Set(layer.distribution === 'exclusive'
    ? layer.entries.filter(e => e.id !== entryId && e.locked).flatMap(e => e.cells) : []);
  const stroke = new Set(cells.filter(c => !protectedCells.has(c)));
  const next = {...layer, entries: layer.entries.map(e => {
    if (e.id === entryId) return {...e, cells: erase
      ? e.cells.filter(c => !stroke.has(c))
      : [...new Set([...e.cells, ...stroke])]};
    if (!erase && layer.distribution === 'exclusive' && !e.locked)
      return {...e, cells: e.cells.filter(c => !stroke.has(c))};
    return e;
  })};
  validateCustomLayers([next], cellCount);
  return next;
}

/** Resolve referenced distributions against the current geography, never a stale copy. */
export function resolveCustomLayer(layer: CustomMapLayer, h: HumanGeography, cellCount: number): CustomMapLayer {
  if (layer.mode === 'free') return layer;
  if (!layer.reference) throw Error('缺少參照圖層');
  const owners = layer.reference === 'states' ? h.state : h.province;
  const entities = h[layer.reference];
  const valid = new Set(entities.map(e => e.id));
  const next = {...layer, entries: layer.entries.map(e => {
    const ids = new Set(e.referenceIds ?? []);
    if ([...ids].some(id => !valid.has(id))) throw Error('參照對象不存在');
    const cells = layer.mode === 'linked'
      ? owners.flatMap((id,i) => ids.has(id) ? [i] : [])
      : e.cells.filter(i => ids.has(owners[i]));
    return {...e,cells};
  })};
  validateCustomLayers([next],cellCount);
  return next;
}

/** Restricted strokes are clipped to the selected reference territories.
 * Linked entries are derived and must be edited through reference selection. */
export function paintReferencedCustomLayer(layer: CustomMapLayer, h: HumanGeography, entryId: number, cells: number[], cellCount: number, erase = false): CustomMapLayer {
  if (layer.mode === 'free') return paintCustomLayer(layer,entryId,cells,cellCount,erase);
  if (layer.mode === 'linked') throw Error('連動圖層請修改參照對象');
  const resolved = resolveCustomLayer(layer,h,cellCount);
  const entry = resolved.entries.find(e => e.id === entryId);
  if (!entry || entry.locked) throw Error('請選取未鎖定項目');
  const owners = layer.reference === 'states' ? h.state : h.province;
  const ids = new Set(entry.referenceIds ?? []);
  if (cells.some(i => !Number.isInteger(i) || i < 0 || i >= cellCount)) throw Error('地格無效');
  const painted = paintCustomLayer({...resolved,mode:'free'},entryId,cells.filter(i => ids.has(owners[i])),cellCount,erase);
  return {...painted,mode:layer.mode};
}

export type CustomLayerAction =
  | {type:'createLayer'; layer:CustomMapLayer}
  | {type:'removeLayer'; layerId:string}
  | {type:'renameLayer'; layerId:string; name:string}
  | {type:'createEntry'; layerId:string; entry:CustomLayerEntry}
  | {type:'removeEntry'; layerId:string; entryId:number}
  | {type:'patchEntry'; layerId:string; entryId:number; patch:Partial<Pick<CustomLayerEntry,'name'|'color'|'locked'|'referenceIds'|'notes'>>};

export function manageCustomLayers(layers:CustomMapLayer[], action:CustomLayerAction, cellCount:number):CustomMapLayer[] {
  validateCustomLayers(layers,cellCount);
  let next:CustomMapLayer[];
  if(action.type==='createLayer') next=[...layers,structuredClone(action.layer)];
  else {
    const layer=layers.find(l=>l.id===action.layerId);
    if(!layer) throw Error('找不到自訂圖層');
    if(action.type==='removeLayer'){
      if(layer.entries.some(e=>e.locked)) throw Error('請先解除項目鎖定');
      next=layers.filter(l=>l.id!==layer.id);
    } else {
      let updated:CustomMapLayer;
      if(action.type==='renameLayer') updated={...layer,name:action.name.trim()};
      else if(action.type==='createEntry') updated={...layer,entries:[...layer.entries,structuredClone(action.entry)]};
      else {
        const entry=layer.entries.find(e=>e.id===action.entryId);
        if(!entry) throw Error('找不到圖層項目');
        if(entry.locked && (action.type==='removeEntry' || Object.keys(action.patch).some(k=>k!=='locked'))) throw Error('請先解除項目鎖定');
        updated={...layer,entries:action.type==='removeEntry'
          ? layer.entries.filter(e=>e.id!==entry.id)
          : layer.entries.map(e=>e.id===entry.id?{...e,...structuredClone(action.patch)}:e)};
      }
      next=layers.map(l=>l.id===layer.id?updated:l);
    }
  }
  validateCustomLayers(next,cellCount);
  return next;
}
