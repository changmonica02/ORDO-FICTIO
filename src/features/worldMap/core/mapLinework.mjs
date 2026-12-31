// Group equal boundary types, preserving every original edge and graph junction.
export function joinMapSegments(segments,stopKeys=new Set()) {
 const nodes=new Map(),edges=segments.map(([a,b],i)=>({a,b,i}));
 const key=p=>`${Math.round((((p[0]+180)%360+360)%360-180)*1e6)}:${Math.round(p[1]*1e6)}`;
 for(const edge of edges)for(const p of [edge.a,edge.b]){const k=key(p);if(!nodes.has(k))nodes.set(k,[]);nodes.get(k).push(edge);}
 const used=new Set(),lines=[];
 const walk=(edge,start)=>{
  const line=[start];let e=edge,p=start;
  while(e&&!used.has(e.i)){
   used.add(e.i);const end=key(e.a)===key(p)?e.b:e.a,lon=line.at(-1)[0];line.push([lon+((end[0]-lon+540)%360)-180,end[1]]);
   const next=nodes.get(key(end));p=end;e=next.length===2&&!stopKeys.has(key(end))?next.find(x=>!used.has(x.i)):undefined;
  }
  lines.push(line);
 };
 for(const edge of edges)if(!used.has(edge.i)){const a=nodes.get(key(edge.a)),b=nodes.get(key(edge.b));if(a.length!==2||b.length!==2||stopKeys.has(key(edge.a))||stopKeys.has(key(edge.b)))walk(edge,a.length!==2||stopKeys.has(key(edge.a))?edge.a:edge.b);}
 for(const edge of edges)if(!used.has(edge.i))walk(edge,edge.a);
 return lines;
}
