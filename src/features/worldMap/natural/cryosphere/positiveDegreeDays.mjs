export const SNOW_PDD_PARAMETERS=Object.freeze({sigma:4,iceToSnowMeltRatio:2});
export function normalCdf(x){
 const a=Math.abs(x),t=1/(1+.2316419*a);
 const tail=Math.exp(-a*a/2)/Math.sqrt(2*Math.PI)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 return x>=0?1-tail:tail;
}
export function expectedPositiveTemperature(t,sigma=SNOW_PDD_PARAMETERS.sigma){
 if(!Number.isFinite(t)||!Number.isFinite(sigma)||sigma<0)throw Error('Invalid snow temperature');
 if(sigma===0)return Math.max(0,t);
 const z=t/sigma;
 return Math.max(0,sigma*Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)+t*normalCdf(z));
}
