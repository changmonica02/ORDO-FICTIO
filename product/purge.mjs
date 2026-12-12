// Remove descendants before their ancestors so an interrupted purge can rediscover them.
export function purgeLevels(records, root, marker){
  const children=new Map();
  const byItem=new Map();
  for(const row of records){
    const {id,parent}=row.item;
    if(!byItem.has(id))byItem.set(id,[]);
    if(row.id!==marker)byItem.get(id).push(row);
    if(parent){
      if(!children.has(parent))children.set(parent,new Set());
      children.get(parent).add(id);
    }
  }
  const depths=new Map([[root,0]]);
  for(const [id,depth] of depths){
    for(const child of children.get(id)??[]){
      if(!depths.has(child))depths.set(child,depth+1);
      else if(depths.get(child)<=depth)throw new Error('項目階層不一致，請確認版本後重試');
    }
  }
  const levels=[];
  for(const [id,depth] of depths)(levels[depth]??=[]).push(...byItem.get(id));
  return levels.reverse();
}
