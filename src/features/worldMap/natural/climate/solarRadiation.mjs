export function monthlySolarRadiation(latitude,m){
 const lat=latitude*Math.PI/180,decl=23.44*Math.PI/180*Math.sin(2*Math.PI*(m-2.5)/12);
 const a=Math.sin(lat)*Math.sin(decl),b=Math.cos(lat)*Math.cos(decl);
 const h=b<1e-12?(a>0?Math.PI:0):Math.acos(Math.max(-1,Math.min(1,-a/b)));
 return Math.max(0,1361*86400/1e6/Math.PI*(h*a+b*Math.sin(h)));
}
