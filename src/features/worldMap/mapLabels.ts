export type LabelBox={left:number;right:number;top:number;bottom:number};
export class MapLabelIndex{
 private buckets=new Map<string,LabelBox[]>();
 private readonly cellSize:number;
 constructor(cellSize=64){this.cellSize=Number.isFinite(cellSize)&&cellSize>0?cellSize:64;}
 private keys(box:LabelBox){const keys:string[]=[];for(let x=Math.floor((box.left-4)/this.cellSize);x<=Math.floor((box.right+4)/this.cellSize);x++)for(let y=Math.floor((box.top-3)/this.cellSize);y<=Math.floor((box.bottom+3)/this.cellSize);y++)keys.push(x+':'+y);return keys;}
 overlaps(box:LabelBox){return this.keys(box).some(key=>this.buckets.get(key)?.some(b=>box.left<b.right+4&&box.right>b.left-4&&box.top<b.bottom+3&&box.bottom>b.top-3));}
 add(box:LabelBox){for(const key of this.keys(box)){const bucket=this.buckets.get(key)??[];bucket.push(box);this.buckets.set(key,bucket);}}
}

export type MapLabelCandidate={text:string;x:number;y:number;font:number;priority:number;color:string;weight?:string;outline?:string;positions?:[number,number][];minFont?:number;key?:string;spacing?:number;angle?:number;kind?:LabelKind;family?:string;italic?:boolean;placements?:LabelPlacement[];rank?:number};
export function projectGlobeLabel(item:MapLabelCandidate,rotation:ArrayLike<number>,zoom:number,width:number,height:number){
 if(![item.x,item.y,zoom,width,height].every(Number.isFinite)||zoom<=0||width<=0||height<=0||rotation.length<9)return null;
 const lon=item.x*Math.PI/180,lat=item.y*Math.PI/180;
 const a=Math.cos(lat)*Math.sin(lon),b=Math.sin(lat),c=Math.cos(lat)*Math.cos(lon);
 const x=rotation[0]*a+rotation[3]*b+rotation[6]*c,y=rotation[1]*a+rotation[4]*b+rotation[7]*c,z=rotation[2]*a+rotation[5]*b+rotation[8]*c;
 if(![x,y,z].every(Number.isFinite)||z<=0.08)return null;
 const radius=Math.min(width,height)*zoom*.85/2;
 return {x:width/2+x*radius,y:height/2-y*radius};
}

export function labelFontSizes(item:MapLabelCandidate){const min=item.minFont??item.font;const sizes:number[]=[];for(let n=item.font;n>min;n-=2)sizes.push(n);sizes.push(min);return sizes;}
export function labelOutlineWidth(font:number){return Math.max(1,Math.min(2.5,font*.09));}
export function labelPositions(item:MapLabelCandidate,previous?:[number,number]):[number,number][]{return orderedPlacements(item.placements??(item.positions??[[item.x,item.y]]).map(([x,y])=>({x,y,angle:item.angle??0})),previous,1).map(p=>[p.x,p.y]);}

export type LabelKind='country'|'province'|'town'|'landmark'|'river'|'lake'|'road'|'custom'|'contour'|'plate';
export type LabelPlacement={x:number;y:number;angle:number;score?:number};
const serif='"Noto Serif TC", Georgia, serif', sans='"Noto Sans TC", system-ui, sans-serif';
export const mapLabelStyles={
 country:{font:28,weight:'600',priority:800,color:'#342f2b',spacing:1.6,family:serif,italic:false},
 province:{font:17,weight:'500',priority:600,color:'#534b42',spacing:.6,family:serif,italic:false},
 town:{font:12,weight:'600',priority:500,color:'#302d2a',spacing:0,family:sans,italic:false},
 landmark:{font:11,weight:'500',priority:450,color:'#504638',spacing:0,family:sans,italic:false},
 river:{font:12,weight:'400',priority:300,color:'#205c7b',spacing:.15,family:serif,italic:true},
 lake:{font:13,weight:'500',priority:350,color:'#205c7b',spacing:.35,family:serif,italic:true},
 road:{font:11,weight:'400',priority:250,color:'#805338',spacing:0,family:sans,italic:true},
 custom:{font:12,weight:'500',priority:400,color:'#51455c',spacing:.2,family:sans,italic:false},
 plate:{font:12,weight:'600',priority:220,color:'#263744',spacing:.3,family:sans,italic:false},
 contour:{font:10,weight:'400',priority:100,color:'#42513b',spacing:0,family:sans,italic:false}
} as const;
export const labelAngleLimit:Record<LabelKind,number>={country:35,province:20,town:0,landmark:0,river:45,lake:15,road:35,custom:20,contour:45,plate:0};
export function uprightAngle(angle:number){return ((angle+Math.PI/2)%Math.PI+Math.PI)%Math.PI-Math.PI/2;}
export function angleAllowed(kind:LabelKind,angle:number){return Math.abs(uprightAngle(angle))<=labelAngleLimit[kind]*Math.PI/180+1e-8;}
export function labelAppearance(kind:LabelKind,dark=false){const s=mapLabelStyles[kind];return {...s,kind,color:dark?(kind==='river'||kind==='lake'?'#bce4f3':kind==='road'?'#f4d6a9':'#f5f1e8'):s.color,outline:dark?'#182c3c':'#fff9e9'};}
export function labelFont(item:MapLabelCandidate,font:number){return `${item.italic?'italic ':''}${item.weight??'400'} ${font}px ${item.family??sans}`;}
export function orderedPlacements(positions:LabelPlacement[],previous:[number,number]|undefined,scale:number){
 if(!previous)return positions;
 return [...positions].sort((a,b)=>{const d=(p:LabelPlacement)=>Math.hypot(p.x-previous[0],p.y-previous[1])*scale;const da=d(a),db=d(b);return Number(db<=18)-Number(da<=18)||(da<=18&&db<=18?da-db:0);});
}
export function labelOrder(a:MapLabelCandidate,b:MapLabelCandidate){return b.priority-a.priority||(b.rank??0)-(a.rank??0)||(a.key??a.text).localeCompare(b.key??b.text);}
export function labelBudget(width:number,height:number){return Math.max(12,Math.floor(width*height/1900));}
export function labelBounds(x:number,y:number,width:number,font:number,angle=0){const hw=Math.abs(Math.cos(angle))*width/2+Math.abs(Math.sin(angle))*font*.58,hh=Math.abs(Math.sin(angle))*width/2+Math.abs(Math.cos(angle))*font*.58;return {left:x-hw-3,right:x+hw+3,top:y-hh-3,bottom:y+hh+3};}
export function pointPlacements(x:number,y:number,width:number,font:number,scale:number):LabelPlacement[]{const h=font*.65+6,w=width/2+8;return [[w,0],[0,h],[-w,0],[0,-h],[w,h],[-w,h],[w,-h],[-w,-h]].map(([dx,dy])=>({x:x+dx/scale,y:y+dy/scale,angle:0}));}
export function areaPlacements(points:Point[],kind:LabelKind):LabelPlacement[]{const angles=[0,10,-10,20,-20,30,-30].filter(a=>Math.abs(a)<=labelAngleLimit[kind]);return points.slice(0,36).flatMap(([x,y])=>angles.map(a=>({x,y,angle:a*Math.PI/180})));}
/** Candidate windows follow arc length, not vertex index. Reject bends and steep text rather than rotating away from the feature. */
export function linePlacements(points:readonly (readonly number[])[],width:number,scale:number,kind:LabelKind):LabelPlacement[]{
 const p:Point[]=[],dist:number[]=[];let total=0;
 for(const q of points){if(!Number.isFinite(q[0])||!Number.isFinite(q[1]))continue;const a=p.at(-1),x=a?q[0]+360*Math.round((a[0]-q[0])/360):q[0],y=q[1];if(a){const d=Math.hypot(x-a[0],y-a[1]);if(d<1e-8)continue;total+=d;}p.push([x,y]);dist.push(total);}
 const half=(width/2+5)/Math.max(scale,.001);if(p.length<2||total<2*half)return [];
 const at=(d:number):Point=>{let lo=0,hi=dist.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(dist[m]<d)lo=m;else hi=m;}const t=(d-dist[lo])/(dist[hi]-dist[lo]);return [p[lo][0]+(p[hi][0]-p[lo][0])*t,p[lo][1]+(p[hi][1]-p[lo][1])*t];};
 const out:LabelPlacement[]=[];const count=Math.min(64,Math.max(12,Math.ceil(total/half)));
 for(let i=0;i<=count;i++){const d=half+(total-2*half)*i/count,a=at(d-half),b=at(d+half),m=at(d),dx=b[0]-a[0],dy=b[1]-a[1],chord=Math.hypot(dx,dy),angle=uprightAngle(Math.atan2(dy,dx));if(chord<half*1.75||!angleAllowed(kind,angle))continue;
  let bend=0;for(const t of [-.5,0,.5]){const q=at(d+t*half);bend=Math.max(bend,Math.abs((q[0]-a[0])*dy-(q[1]-a[1])*dx)/chord*scale);}if(bend>Math.max(3,width*.09))continue;
  out.push({x:m[0],y:m[1],angle,score:chord/(2*half)*4-bend*.15-Math.abs(angle)*.6-Math.abs(d/total-.5)*.4});}
 return out.sort((a,b)=>(b.score??0)-(a.score??0)).slice(0,24);
}

export function labelTextWidth(ctx:CanvasRenderingContext2D,text:string,spacing=0){return spacing?Array.from(text).reduce((w,c)=>w+ctx.measureText(c).width,0)+Math.max(0,Array.from(text).length-1)*spacing:ctx.measureText(text).width;}
export function paintLabelText(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,spacing=0,stroke=false){if(!spacing){if(stroke)ctx.strokeText(text,x,y);else ctx.fillText(text,x,y);return;}ctx.save();ctx.textAlign='left';let left=x-labelTextWidth(ctx,text,spacing)/2;for(const c of Array.from(text)){if(stroke)ctx.strokeText(c,left,y);else ctx.fillText(c,left,y);left+=ctx.measureText(c).width+spacing;}ctx.restore();}
type Point=[number,number];
export function polylabel(rings:Point[][],precision=.01):Point|undefined{
 const outer=rings[0];if(!outer?.length)return;
 const xs=outer.map(p=>p[0]),ys=outer.map(p=>p[1]);const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const distance=(x:number,y:number)=>{let inside=false,d=Infinity;for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [a,b]=ring[i],[c,e]=ring[j];if((b>y)!==(e>y)&&x<(c-a)*(y-b)/(e-b)+a)inside=!inside;const dx=c-a,dy=e-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));d=Math.min(d,Math.hypot(x-a-t*dx,y-b-t*dy));}return (inside?1:-1)*d;};
 const cell=(x:number,y:number,h:number)=>{const d=distance(x,y);return {x,y,h,d,max:d+h*Math.SQRT2};};let best=cell(outer[0][0],outer[0][1],0);const h=Math.max(maxX-minX,maxY-minY)/2;if(!h)return outer[0];const queue=[cell((minX+maxX)/2,(minY+maxY)/2,h)];let iterations=0;while(queue.length&&iterations++<12000){queue.sort((a,b)=>a.max-b.max);const c=queue.pop()!;if(c.d>best.d)best=c;if(c.max-best.d<=precision||c.h<=precision/2)continue;const n=c.h/2;for(const dx of [-n,n])for(const dy of [-n,n])queue.push(cell(c.x+dx,c.y+dy,n));}return [best.x,best.y];
}
export function lineLabelPoint(points:Point[]):Point|undefined{if(!points.length)return;const p:Point[]=[points[0]];for(const [x,y] of points.slice(1)){const last=p[p.length-1][0];p.push([last+((x-last+540)%360)-180,y]);}const lengths=p.slice(1).map((q,i)=>Math.hypot(q[0]-p[i][0],q[1]-p[i][1]));let remaining=lengths.reduce((a,b)=>a+b,0)/2;for(let i=0;i<lengths.length;i++){if(remaining<=lengths[i]&&lengths[i]>0){const t=remaining/lengths[i];return [p[i][0]+(p[i+1][0]-p[i][0])*t,p[i][1]+(p[i+1][1]-p[i][1])*t];}remaining-=lengths[i];}return p[0];}

/** Dissolve shared cell edges before searching the territory interior. */
export function territoryLabelPoint(cells:Point[][],anchor:number):Point|undefined{
 const edges=new Map<string,[Point,Point]>();const key=(p:Point)=>p.map(v=>Math.round(v*1e6)).join(',');
 for(const ring of cells){const points:Point[]=ring.map(([x,y])=>[anchor+((x-anchor+540)%360)-180,y]);for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],ka=key(a),kb=key(b);if(ka===kb)continue;const id=ka<kb?ka+'|'+kb:kb+'|'+ka;if(edges.has(id))edges.delete(id);else edges.set(id,[a,b]);}}
 const adjacency=new Map<string,Set<string>>(),vertices=new Map<string,Point>();for(const [a,b] of edges.values()){const ka=key(a),kb=key(b);vertices.set(ka,a);vertices.set(kb,b);for(const [u,v] of [[ka,kb],[kb,ka]]){const ns=adjacency.get(u)??new Set<string>();ns.add(v);adjacency.set(u,ns);}}
 const rings:Point[][]=[];for(const start of adjacency.keys()){while(adjacency.get(start)?.size){let current=start;const ring:Point[]=[];do{ring.push(vertices.get(current)!);const next=adjacency.get(current)?.values().next().value;if(next===undefined)break;adjacency.get(current)!.delete(next);adjacency.get(next)?.delete(current);current=next;}while(current!==start);if(current===start&&ring.length>=3)rings.push(ring);}}
 if(!rings.length)return;const area=(ring:Point[])=>Math.abs(ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1];},0));rings.sort((a,b)=>area(b)-area(a));const outer=rings[0];const contains=(p:Point)=>{let inside=false;for(let i=0,j=outer.length-1;i<outer.length;j=i++){const a=outer[i],b=outer[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;};return polylabel([outer,...rings.slice(1).filter(r=>contains(r[0]))],.05);
}
