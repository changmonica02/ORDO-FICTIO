import {dot} from '../../core/grid/sphericalField.mjs';
export const unit=a=>{const n=Math.hypot(...a);return a.map(x=>x/n);};
export const clamp=(v,lo=-1,hi=1)=>Math.min(hi,Math.max(lo,v));
export const sphereDistance=(a,b)=>Math.acos(clamp(dot(a,b)));
export const CRUST=Object.freeze({oceanic:0,continental:1,shelf:2,arc:3,rift:4,terrane:5});
export const TYPES=Object.freeze({convergent:'convergent',divergent:'divergent',transform:'transform',inactive:'inactive'});
