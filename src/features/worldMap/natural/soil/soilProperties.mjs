import {miamiNpp} from '../ecosystem/ecosystem-suitability.mjs';
// Static CLORPT-inspired soil inference; no erosion or soil evolution simulation.
// Water retention: Saxton & Rawls (2006), doi:10.2136/sssaj2005.0117.
import {km} from '../../core/grid/sphericalField.mjs';
import {createEnvironmentField} from '../contracts/environmentFields.mjs';
export const PARENT_MATERIAL={residual:1,alluvial:2,colluvial:3,aeolian:4,glacial:5,exposed:6};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
// Initial fine-earth textures by lithology (sand, silt, clay).
const textures=[null,[.65,.22,.13],[.42,.28,.30],[.48,.32,.20],[.30,.30,.40],[.48,.32,.20],[.25,.35,.40],[.52,.28,.20]];
export function soilHydraulicProperties(s,c,organicMatter){
 const om=organicMatter*100;
 const w=-.024*s+.487*c+.006*om+.005*s*om-.013*c*om+.068*s*c+.031;
 const wp=clamp(w+.14*w-.02,.01,.6);
 const f=-.251*s+.195*c+.011*om+.006*s*om-.027*c*om+.452*s*c+.299;
 const fc=clamp(f+1.283*f*f-.374*f-.015,wp+.005,.7);
 const d=.278*s+.034*c+.022*om-.018*s*om-.027*c*om-.584*s*c+.078;
 const porosity=clamp(fc+d+.636*d-.107-.097*s+.043,fc+.005,.8);
 const lambda=(Math.log(fc)-Math.log(wp))/(Math.log(1500)-Math.log(33));
 return {wiltingPoint:wp,fieldCapacity:fc,porosity,saturatedConductivity:1930*(porosity-fc)**(3-lambda)};
}
export function derivePackSoil(pack,bedrock,climate,routing,sourceGrid=null){
 const n=pack.points.length,out={};
 for(const key of ['parentMaterial','soilDepth','sandFraction','siltFraction','clayFraction','gravelFraction','organicMatter','nutrientPotential','porosity','fieldCapacity','wiltingPoint','saturatedConductivity','bedrockExposure','rootableFraction'])out[key]=createEnvironmentField('soil','pack',key,n);
 const area=Float64Array.from(pack.catchmentAreas,(a,i)=>pack.oceanMask[i]?0:a);
 for(let k=routing.order.length-1;k>=0;k--){const i=routing.order[k],j=routing.receivers[i];if(j>=0)area[j]+=area[i];}
 const sourceSlope=sourceGrid?Float64Array.from(sourceGrid.heights,(h,i)=>{const ns=sourceGrid.neighbors[i].filter(j=>sourceGrid.heights[j]>=0);return Math.sqrt(ns.reduce((a,j)=>a+((h-sourceGrid.heights[j])*100/(1000*km(sourceGrid.points[i],sourceGrid.points[j])))**2,0)/Math.max(1,ns.length));}):null;
 const sample=(field,i)=>pack.sources[i].reduce((s,g,k)=>s+field[g]*pack.sourceAreas[i][k],0)/pack.catchmentAreas[i];
 for(let i=0;i<n;i++)if(!pack.oceanMask[i]){
  const h=pack.heights[i],neighbors=pack.neighbors[i].filter(j=>!pack.oceanMask[j]);
  const coarseSlope=neighbors.reduce((s,j)=>s+Math.abs(h-pack.heights[j])/(1000*km(pack.points[i],pack.points[j])),0)/Math.max(1,neighbors.length);
  const slope=sourceSlope?Math.max(coarseSlope,Math.sqrt(pack.sources[i].reduce((a,g,k)=>a+sourceSlope[g]**2*pack.sourceAreas[i][k],0)/Math.max(1,pack.catchmentAreas[i]))):coarseSlope;
  const relief=sourceGrid?Math.sqrt(pack.sources[i].reduce((a,g,k)=>a+(sourceGrid.heights[g]*100-h)**2*pack.sourceAreas[i][k],0)/Math.max(1,pack.catchmentAreas[i])):0;
  const relative=h-neighbors.reduce((s,j)=>s+pack.heights[j],0)/Math.max(1,neighbors.length);
  const t=climate.months.map(m=>sample(m.temperature,i)),p=climate.months.map(m=>sample(m.precipitation,i));
  const mean=t.reduce((a,b)=>a+b,0)/12,rain=p.reduce((a,b)=>a+b,0),pet=climate.months.reduce((a,m)=>a+sample(m.pet,i),0);
  const wet=clamp(rain/Math.max(1,pet)),warm=clamp((mean+5)/30),weather=bedrock.weatherability[i]*(.2+.8*wet)*(.2+.8*warm);
  const valley=clamp(-relative/300),flat=1-clamp(slope/.035),flow=clamp(Math.log1p(area[i]/pack.catchmentAreas[i])/7);
  const alluvial=flat*flow*(.4+.6*valley),colluvial=valley*clamp(slope/.02),aeolian=(1-wet)*flat*(.4+.6*bedrock.basinPotential[i]);
  const glacial=clamp((5-mean)/15)*clamp((Math.max(...t)+2)/12)*clamp(rain/500);
  const freezeThaw=t.filter(x=>x>-5&&x<5).length/12;
  const rugged=clamp(relief/700)*(.5+.5*clamp(slope/.025));
  const retention=Math.exp(-slope/.035)*(1-.65*rugged*(1-valley))*(1-.35*freezeThaw*rugged);
  const slopeExposure=clamp(1-(1-clamp(slope/.06))*(1-rugged*(1-valley)))*(.5+.5*bedrock.rockResistance[i])*(1-.5*weather);
  const sediment=clamp(alluvial+colluvial+aeolian+glacial);
  const resistantSurface=.35*bedrock.rockResistance[i]*(1-weather)*(1-sediment);
  const exposed=1-(1-slopeExposure)*(1-resistantSurface);
  const scores=[.38,alluvial,colluvial,aeolian,glacial,exposed],material=1+scores.indexOf(Math.max(...scores));
  const depth=clamp((.12+1.4*weather+1.1*alluvial+.5*colluvial+.4*aeolian)*retention,.03,3);
  const parentTextures={2:[.35,.45,.20],3:[.48,.30,.22],4:[.65,.30,.05],5:[.48,.35,.17]};
  const native=textures[bedrock.bedrockType[i]],deposit=parentTextures[material]??native;
  const mix=material===1||material===6?0:.65;
  const sand=clamp(native[0]*(1-mix)+deposit[0]*mix-.12*weather,.05,.9);
  const clay=clamp(native[2]*(1-mix)+deposit[2]*mix+.10*weather,.03,1-sand-.02);
  const silt=1-sand-clay,gravel=clamp(.08+.55*exposed+.25*colluvial+.2*glacial-.15*alluvial,.02,.85);
  const npp=miamiNpp(mean,rain).potential;
  const organic=clamp(.005+.055*npp/3000*(1-.65*warm)*(.5+.5*wet),.005,.08);
  const hydraulic=soilHydraulicProperties(sand,clay,organic);
  const exposure=clamp(exposed*(1-depth/3)+(material===6?.25:0));
  const rootable=clamp((1-gravel)*(1-exposure));
  const values={parentMaterial:material,soilDepth:depth,sandFraction:sand,siltFraction:silt,clayFraction:clay,gravelFraction:gravel,organicMatter:organic,nutrientPotential:clamp(.65*bedrock.mineralPotential[i]+.2*weather+.15*organic/.08),...hydraulic,bedrockExposure:exposure,rootableFraction:rootable};
  for(const [key,value] of Object.entries(values))out[key][i]=value;
 }
 return out;
}
