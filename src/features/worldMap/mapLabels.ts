export type LabelBox={left:number;right:number;top:number;bottom:number};
export class MapLabelIndex{
 private buckets=new Map<string,LabelBox[]>();
 private readonly cellSize:number;
 constructor(cellSize=64){this.cellSize=Number.isFinite(cellSize)&&cellSize>0?cellSize:64;}
 private keys(box:LabelBox){const keys:string[]=[];for(let x=Math.floor((box.left-4)/this.cellSize);x<=Math.floor((box.right+4)/this.cellSize);x++)for(let y=Math.floor((box.top-3)/this.cellSize);y<=Math.floor((box.bottom+3)/this.cellSize);y++)keys.push(x+':'+y);return keys;}
 overlaps(box:LabelBox){return this.keys(box).some(key=>this.buckets.get(key)?.some(b=>box.left<b.right+4&&box.right>b.left-4&&box.top<b.bottom+3&&box.bottom>b.top-3));}
 add(box:LabelBox){for(const key of this.keys(box)){const bucket=this.buckets.get(key)??[];bucket.push(box);this.buckets.set(key,bucket);}}
}

export type MapLabelCandidate={text:string;x:number;y:number;font:number;priority:number;color:string;weight?:string;outline?:string};
export function projectGlobeLabel(item:MapLabelCandidate,rotation:ArrayLike<number>,zoom:number,width:number,height:number){
 if(![item.x,item.y,zoom,width,height].every(Number.isFinite)||zoom<=0||width<=0||height<=0||rotation.length<9)return null;
 const lon=item.x*Math.PI/180,lat=item.y*Math.PI/180;
 const a=Math.cos(lat)*Math.sin(lon),b=Math.sin(lat),c=Math.cos(lat)*Math.cos(lon);
 const x=rotation[0]*a+rotation[3]*b+rotation[6]*c,y=rotation[1]*a+rotation[4]*b+rotation[7]*c,z=rotation[2]*a+rotation[5]*b+rotation[8]*c;
 if(![x,y,z].every(Number.isFinite)||z<=0.08)return null;
 const radius=Math.min(width,height)*zoom*.85/2;
 return {x:width/2+x*radius,y:height/2-y*radius};
}
