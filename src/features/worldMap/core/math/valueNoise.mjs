const fade=t=>t*t*(3-2*t);
function hash3(ix,iy,iz,seed){
 let x=(seed^Math.imul(ix,0x9e3779b1)^Math.imul(iy,0x85ebca6b)^Math.imul(iz,0xc2b2ae35))>>>0;
 x=Math.imul(x^(x>>>16),0x7feb352d);
 x=Math.imul(x^(x>>>15),0x846ca68b);
 return ((x^(x>>>16))>>>0)/4294967295*2-1;
}
// Seamless on the spherical longitude boundary: sample 3D unit vectors,
// rather than separately sampling equirectangular x/y coordinates.
export function valueNoise3(p,f,seed){
 const px=p[0]*f,py=p[1]*f,pz=p[2]*f;
 const x=Math.floor(px),y=Math.floor(py),z=Math.floor(pz);
 const u=fade(px-x),v=fade(py-y),w=fade(pz-z);
 const h=(dx,dy,dz)=>hash3(x+dx,y+dy,z+dz,seed);
 const lerp=(a,b,t)=>a+(b-a)*t;
 return lerp(
  lerp(lerp(h(0,0,0),h(1,0,0),u),lerp(h(0,1,0),h(1,1,0),u),v),
  lerp(lerp(h(0,0,1),h(1,0,1),u),lerp(h(0,1,1),h(1,1,1),u),v),w);
}
