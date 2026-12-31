// Camera-space rotation: drag right/up moves the front-facing surface right/up.
export const identityGlobe=()=>new Float32Array([1,0,0,0,1,0,0,0,1]);
export function rotateGlobe(matrix:Float32Array<ArrayBuffer>,dx:number,dy:number){
 const angle=Math.hypot(dx,dy);if(!angle)return matrix;
 const x=-dy/angle,y=dx/angle,c=Math.cos(angle),s=Math.sin(angle),t=1-c;
 const out=new Float32Array(9);
 for(let i=0;i<9;i+=3){
  const a=matrix[i],b=matrix[i+1],d=matrix[i+2],dot=x*a+y*b;
  out[i]=a*c+y*d*s+x*dot*t;
  out[i+1]=b*c-x*d*s+y*dot*t;
  out[i+2]=d*c+(x*b-y*a)*s;
 }
 return out;
}
