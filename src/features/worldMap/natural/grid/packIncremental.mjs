// Isolated experimental spherical Delaunay/Voronoi Pack. Grid remains immutable.
import {dot,cross} from '../../core/grid/sphericalField.mjs';
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const norm=a=>{const len=Math.hypot(...a);return a.map(x=>x/len)};
const midpoint=(a,b)=>norm([a[0]+b[0],a[1]+b[1],a[2]+b[2]]);
const edgeKey=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;
function outward(face,pts){const [a,b,c]=face.map(i=>pts[i]);return dot(a,cross(b,c))>0?face:[face[0],face[2],face[1]]}
function circumcenter(face,pts){const [a,b,c]=face.map(i=>pts[i]);let n=norm(cross(sub(b,a),sub(c,a)));return dot(n,a)>0?n:n.map(x=>-x)}
import {finishPack} from './packDual.mjs';
import {createSphericalPack} from './packSubdivision.mjs';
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
