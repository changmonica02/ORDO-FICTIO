// Isolated experimental spherical Delaunay/Voronoi Pack. Grid remains immutable.
import {RADIUS_KM} from './grid.mjs';
import {triangleArea,dot,cross} from '../../core/grid/sphericalField.mjs';
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const norm=a=>{const len=Math.hypot(...a);return a.map(x=>x/len)};
const midpoint=(a,b)=>norm([a[0]+b[0],a[1]+b[1],a[2]+b[2]]);
const edgeKey=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;
function outward(face,pts){const [a,b,c]=face.map(i=>pts[i]);return dot(a,cross(b,c))>0?face:[face[0],face[2],face[1]]}
function circumcenter(face,pts){const [a,b,c]=face.map(i=>pts[i]);let n=norm(cross(sub(b,a),sub(c,a)));return dot(n,a)>0?n:n.map(x=>-x)}
import {finishPack} from './packDual.mjs';
export function createSphericalPack(grid,ocean,{maxInsertions=Infinity,startingPack=null,areaReference=null}={}){
 // A previous Pack is reusable only if its coastal insertion sequence is an
 // exact prefix of the new sorted sequence. Otherwise build from the Grid.
 const points=(startingPack?.points??grid.points).map(p=>p.slice());
 const sourceIds=startingPack?[...startingPack.sourceIds]:points.map((_,i)=>i);
 const siteKeys=startingPack?[...startingPack.siteKeys]:points.map((_,i)=>`grid:${i}`);
 const triangles=(startingPack?.triangles??grid.triangles).map(t=>t.slice());
 const journal=startingPack?[...startingPack.journal]:[];
 let recordFace=null;
 const incidence=new Map();
 function edgeFaces(a,b){return incidence.get(edgeKey(a,b))}
 function attach(fid){const t=triangles[fid];for(let j=0;j<3;j++){const k=edgeKey(t[j],t[(j+1)%3]);let s=incidence.get(k);if(!s){s=new Set();incidence.set(k,s)}s.add(fid)}}
 function detach(fid){const t=triangles[fid];for(let j=0;j<3;j++){const k=edgeKey(t[j],t[(j+1)%3]);const s=incidence.get(k);s.delete(fid);if(!s.size)incidence.delete(k)}}
 triangles.forEach((_,i)=>attach(i));
 function replace(f1,t1,f2,t2){recordFace?.(f1);recordFace?.(f2);detach(f1);detach(f2);triangles[f1]=outward(t1,points);triangles[f2]=outward(t2,points);attach(f1);attach(f2)}
 let inserted=startingPack?.inserted??0, flips=startingPack?.flips??0, skipped=0;
 // Insert additional sites on Delaunay edges straddling ocean and land.
 const coastEdges=[];
 for(let i=0;i<grid.neighbors.length;i++)for(const j of grid.neighbors[i])if(i<j && ocean[i]!==ocean[j])coastEdges.push([i,j]);
 if(startingPack){
  if(startingPack.skipped||startingPack.inserted!==startingPack.coastEdges.length||
     startingPack.coastEdges.length>coastEdges.length)
   throw Error('Incremental Pack prefix is not valid');
  for(let i=0;i<startingPack.coastEdges.length;i++){
   const [a,b]=startingPack.coastEdges[i],[u,v]=coastEdges[i];
   if(a!==u||b!==v||
      startingPack.sourceIds[grid.points.length+i] !== (ocean[u]?v:u))
    throw Error('Incremental Pack coast sequence or land source is not a prefix');
  }
 }
 const firstNew=startingPack?.coastEdges.length??0;
 for(const [a,b] of coastEdges.slice(firstNew)){
  if(inserted>=maxInsertions)break;
  const prevTriangles=triangles.length,prevPoints=points.length,prevFlips=flips;
  const touched=new Map();
  recordFace=fid=>{if(fid<prevTriangles&&!touched.has(fid))touched.set(fid,triangles[fid].slice())};
  const shared=edgeFaces(a,b);
  const m=points.length;
  const chosen=midpoint(points[a],points[b]);
  sourceIds.push(ocean[a]?b:a);
  siteKeys.push(`coast:${a}:${b}`);
  let stack;
  if(shared?.size===2){
   const [f1,f2]=[...shared].sort((a,b)=>a-b),old1=triangles[f1],old2=triangles[f2];
   const c=old1.find(x=>x!==a&&x!==b),d=old2.find(x=>x!==a&&x!==b);
   points.push(chosen);
   recordFace(f1);recordFace(f2);
   detach(f1);detach(f2);
   triangles[f1]=outward([a,m,c],points);triangles[f2]=outward([b,m,d],points);
   const f3=triangles.length;triangles.push(outward([m,b,c],points));
   const f4=triangles.length;triangles.push(outward([m,a,d],points));
   for(const fid of [f1,f2,f3,f4])attach(fid);
   stack=[[a,c],[b,c],[a,d],[b,d]];
  }else{
   // An earlier Delaunay flip can remove an original coast edge.
   // Insert a nearby interior point instead of silently dropping the sample.
   const site=sourceIds[m],target=norm(points[site].map((x,i)=>.02*x+.98*chosen[i]));
   let found=-1;
   for(let fid=0;fid<triangles.length;fid++){
    const [u,v,w]=triangles[fid];
    if(dot(cross(points[u],points[v]),target)<1e-12||dot(cross(points[v],points[w]),target)<1e-12||dot(cross(points[w],points[u]),target)<1e-12)continue;
    found=fid;break;
   }
   if(found===-1){sourceIds.pop();siteKeys.pop();recordFace=null;skipped++;continue}
   points.push(target);
   const [u,v,w]=triangles[found];recordFace(found);detach(found);
   triangles[found]=outward([u,v,m],points);
   const f2=triangles.length;triangles.push(outward([v,w,m],points));
   const f3=triangles.length;triangles.push(outward([w,u,m],points));
   for(const fid of [found,f2,f3])attach(fid);
   stack=[[u,v],[v,w],[w,u]];
  }
  inserted++;
  // Spherical local empty-circumcap Delaunay legalization.
  let attempts=0;
  while(stack.length){
   if(++attempts>4000)throw Error('Pack edge-flip legalization did not converge');
   const [u,v]=stack.pop(),faces=edgeFaces(u,v);
   if(!faces||faces.size!==2)continue;
   const [x,y]=[...faces],tx=triangles[x],ty=triangles[y];
   const withM=tx.includes(m)?x:ty.includes(m)?y:null;
   if(withM===null)continue;
   const other=withM===x?y:x,far=triangles[other].find(q=>q!==u&&q!==v);
   if(far===undefined||far===m)continue;
   const center=circumcenter(triangles[withM],points);
   if(dot(center,points[far])<=dot(center,points[u])+1e-12)continue;
   const flipA=outward([m,u,far],points),flipB=outward([m,far,v],points);
   if(dot(points[flipA[0]],cross(points[flipA[1]],points[flipA[2]]))<1e-14||dot(points[flipB[0]],cross(points[flipB[1]],points[flipB[2]]))<1e-14)continue;
   replace(withM,flipA,other,flipB);flips++;
   stack.push([u,far],[v,far]);
  }
  journal.push({prevTriangles,prevPoints,prevFlips,faces:[...touched]});
  recordFace=null;
 }
 return finishPack(grid,points,triangles,sourceIds,siteKeys,coastEdges,inserted,flips,skipped,journal,areaReference??startingPack);
}
// Exact sequential continuation when the existing coastal site sequence is
// preserved. Changes that remove/reorder sites must use full rebuilding.
export function extendSphericalPack(grid,ocean,priorPack){
 return createSphericalPack(grid,ocean,{startingPack:priorPack});
}

export function canExtendSphericalPack(grid,ocean,priorPack){
 if(!priorPack||priorPack.skipped||priorPack.inserted!==priorPack.coastEdges?.length)return false;
 const edges=[];
 for(let i=0;i<grid.neighbors.length;i++)for(const j of grid.neighbors[i])
  if(i<j&&ocean[i]!==ocean[j])edges.push([i,j]);
 if(priorPack.coastEdges.length>edges.length)return false;
 for(let i=0;i<priorPack.coastEdges.length;i++)
  if(priorPack.coastEdges[i][0]!==edges[i][0]||
     priorPack.coastEdges[i][1]!==edges[i][1]||
     priorPack.sourceIds[grid.points.length+i] !== (ocean[edges[i][0]]?edges[i][1]:edges[i][0]))return false;
 return true;
}

export function canShrinkSphericalPack(grid,ocean,priorPack){
 if(!priorPack||priorPack.skipped||!Array.isArray(priorPack.journal)||
  priorPack.journal.length!==priorPack.inserted||
  priorPack.inserted!==priorPack.coastEdges?.length)return false;
 const after=[];
 for(let i=0;i<grid.neighbors.length;i++)for(const j of grid.neighbors[i])
  if(i<j&&ocean[i]!==ocean[j])after.push([i,j]);
 if(after.length>=priorPack.coastEdges.length)return false;
 for(let i=0;i<after.length;i++)
  if(after[i][0]!==priorPack.coastEdges[i][0]||
     after[i][1]!==priorPack.coastEdges[i][1]||
     priorPack.sourceIds[grid.points.length+i] !== (ocean[after[i][0]]?after[i][1]:after[i][0]))return false;
 return true;
}
// Inverse of a suffix of recorded local insertions. Every touched existing
// face is restored to its pre-insertion value, then appended faces/sites go away.
// Fails closed unless the *entire new* coast-edge sequence is an exact prefix.
export function shrinkSphericalPack(grid,ocean,priorPack){
 if(!canShrinkSphericalPack(grid,ocean,priorPack))
  throw Error('Incremental Pack coast deletion is not a recorded suffix');
 const coastEdges=[];
 for(let i=0;i<grid.neighbors.length;i++)for(const j of grid.neighbors[i])
  if(i<j&&ocean[i]!==ocean[j])coastEdges.push([i,j]);
 const points=priorPack.points.map(p=>p.slice());
 const triangles=priorPack.triangles.map(t=>t.slice());
 const sourceIds=[...priorPack.sourceIds],siteKeys=[...priorPack.siteKeys];
 const journal=[...priorPack.journal];
 let inserted=priorPack.inserted,flips=priorPack.flips;
 while(inserted>coastEdges.length){
  const step=journal.pop();
  triangles.length=step.prevTriangles;
  for(const [fid,face] of step.faces)triangles[fid]=face.slice();
  points.length=step.prevPoints;
  sourceIds.length=step.prevPoints;
  siteKeys.length=step.prevPoints;
  flips=step.prevFlips;
  inserted--;
 }
 return finishPack(grid,points,triangles,sourceIds,siteKeys,coastEdges,inserted,flips,0,journal,priorPack);
}

/**
 * Replay the changed suffix of coastal point insertions rather than rebuilding
 * the entire spherical triangulation. This accepts edits in the *middle* of
 * the sorted coastline, but work still scales with the replayed suffix.
 *
 * A retained edge is safe only if both endpoint IDs AND its inland Grid parent
 * match. Even when a coast edge survives, a land/sea inversion changes the
 * auxiliary site and cannot reuse its previous insertion.
 *
 * Returns null if no nonempty prefix can be reused or the old insertion journal
 * is incomplete. Callers must fall back to createSphericalPack in that case.
 * Does not mutate priorPack, Grid geometry, or Grid height.
 */
export function replaySphericalPackSuffix(grid,ocean,priorPack){
 if(!priorPack||priorPack.skipped||
    !Array.isArray(priorPack.journal)||
    priorPack.journal.length!==priorPack.inserted||
    priorPack.inserted!==priorPack.coastEdges?.length||
    priorPack.points?.length!==grid.points.length+priorPack.inserted||
    priorPack.sourceIds?.length!==priorPack.points.length||
    priorPack.siteKeys?.length!==priorPack.points.length)return null;
 const nextEdges=[];
 for(let a=0;a<grid.neighbors.length;a++)
  for(const b of grid.neighbors[a])
   if(a<b&&ocean[a]!==ocean[b])nextEdges.push([a,b]);
 let prefix=0;
 while(prefix<Math.min(nextEdges.length,priorPack.coastEdges.length)){
  const [a,b]=nextEdges[prefix];
  const [oldA,oldB]=priorPack.coastEdges[prefix];
  if(a!==oldA||b!==oldB||
     priorPack.sourceIds[grid.points.length+prefix]!==(ocean[a]?b:a))break;
  prefix++;
 }
 if(prefix===0)return null;
 // Undo journal entries from the end to the first affected insertion.
 const points=priorPack.points.map(p=>p.slice());
 const triangles=priorPack.triangles.map(t=>t.slice());
 const sourceIds=[...priorPack.sourceIds],siteKeys=[...priorPack.siteKeys];
 const journal=priorPack.journal.slice();
 let flips=priorPack.flips,undone=0;
 while(journal.length>prefix){
  const step=journal.pop();
  if(!step||!Number.isInteger(step.prevTriangles)||!Number.isInteger(step.prevPoints)||
     step.prevTriangles<0||step.prevTriangles>triangles.length||
     step.prevPoints<grid.points.length||step.prevPoints>points.length||
     !Array.isArray(step.faces))throw Error('Invalid Pack insertion journal');
  triangles.length=step.prevTriangles;
  for(const [fid,face] of step.faces){
   if(!Number.isInteger(fid)||fid<0||fid>=triangles.length||!Array.isArray(face)||face.length!==3)
    throw Error('Invalid Pack triangle rollback record');
   triangles[fid]=face.slice();
  }
  points.length=step.prevPoints;
  sourceIds.length=step.prevPoints;
  siteKeys.length=step.prevPoints;
  flips=step.prevFlips;
  undone++;
 }
 const retained={points,triangles,sourceIds,siteKeys,journal,
   coastEdges:priorPack.coastEdges.slice(0,prefix),inserted:prefix,flips,skipped:0};
 const pack=createSphericalPack(grid,ocean,{startingPack:retained,areaReference:priorPack});
 return {pack,retainedCoastalSites:prefix,replayedCoastalSites:nextEdges.length-prefix,
   undoneCoastalSites:undone};
}
