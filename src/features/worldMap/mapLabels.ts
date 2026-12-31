export type LabelBox={left:number;right:number;top:number;bottom:number};
export class MapLabelIndex{
 private buckets=new Map<string,LabelBox[]>();
 private readonly cellSize:number;
 constructor(cellSize=64){this.cellSize=Number.isFinite(cellSize)&&cellSize>0?cellSize:64;}
 private keys(box:LabelBox){const keys:string[]=[];for(let x=Math.floor((box.left-4)/this.cellSize);x<=Math.floor((box.right+4)/this.cellSize);x++)for(let y=Math.floor((box.top-3)/this.cellSize);y<=Math.floor((box.bottom+3)/this.cellSize);y++)keys.push(x+':'+y);return keys;}
 overlaps(box:LabelBox){return this.keys(box).some(key=>this.buckets.get(key)?.some(b=>box.left<b.right+4&&box.right>b.left-4&&box.top<b.bottom+3&&box.bottom>b.top-3));}
 add(box:LabelBox){for(const key of this.keys(box)){const bucket=this.buckets.get(key)??[];bucket.push(box);this.buckets.set(key,bucket);}}
}

export type MapLabelCandidate={text:string;x:number;y:number;font:number;priority:number;color:string;weight?:string;outline?:string;positions?:[number,number][];minFont?:number;key?:string;spacing?:number;angle?:number};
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
export function labelPositions(item:MapLabelCandidate,previous?:[number,number]):[number,number][]{const positions=item.positions??[[item.x,item.y]];return previous?[previous,...positions]:positions;}

export const mapLabelStyles={country:{spacing:1.5},town:{font:13,weight:'500',priority:400},river:{font:12,weight:'400',priority:300,color:'#245c78'},lake:{font:13,weight:'400',priority:310,color:'#245c78'},road:{font:11,weight:'400',priority:250,color:'#80452c'}} as const;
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
