// Provisional potential-biome response curves; calibration is a separate step.
// Scores express relative suitability, not probabilities or observed vegetation.
const clamp=x=>Math.max(0,Math.min(1,x));
export function rising(x,low,high){if(!Number.isFinite(x)||!(high>low))throw RangeError('Invalid response curve');const v=clamp((x-low)/(high-low));return v*v*(3-2*v);}
export function falling(x,low,high){return 1-rising(x,low,high);}
export function optimum(x,a,b,c,d){return rising(x,a,b)*falling(x,c,d);}
const up=rising,down=falling;
// Inputs: cold/hot in Celsius, degreeDays5 in Celsius-days,
// annual in mm, aridity=P/PET, growingSatisfaction=AET/PET.
export const TERRESTRIAL_REQUIREMENTS=Object.freeze({
 T1:e=>({heat:up(e.cold,12,19),water:up(e.aridity,.35,.85),growth:up(e.growingSatisfaction,.5,.85),season:down(e.longestDrySeason,3,8),rain:up(e.annual,400,1000)}),
 T2:e=>({heat:up(e.degreeDays5,200,1000),water:up(e.aridity,.3,.8),growth:up(e.growingSatisfaction,.45,.85),season:down(e.longestDrySeason,3,8),winter:down(e.cold,14,22)}),
 T3:e=>({heat:up(e.degreeDays5,300,1000),water:optimum(e.aridity,.15,.35,.65,1.3),growth:optimum(e.growingSatisfaction,.2,.45,.75,.98),season:up(e.longestDrySeason,1,5),winter:up(e.cold,-12,5)}),
 T4:e=>({heat:up(e.degreeDays5,150,650),water:optimum(e.aridity,.08,.25,.7,1.5),growth:optimum(e.growingSatisfaction,.1,.35,.8,1.01)}),
 T5:e=>({dryness:Math.max(down(e.aridity,.08,.45),down(e.annual,50,250)),growth:down(e.growingSatisfaction,.15,.65),heat:up(e.degreeDays5,50,350)}),
 T6:e=>({heat:Math.max(down(e.hot,5,13),down(e.degreeDays5,100,500))})
});
export function scoreTerrestrialEcosystems(environment){
 const e={...environment};
 for(const k of ['cold','hot','degreeDays5','annual','growingSatisfaction','longestDrySeason'])if(!Number.isFinite(e[k]))throw RangeError('Invalid ecosystem indicator: '+k);
 // No evaporative demand is not evidence of aridity. Thermal constraints
 // still distinguish polar environments from warm, water-limited ones.
 if(e.aridity===null)e.aridity=1;
 if(!Number.isFinite(e.aridity)||e.aridity<0)throw RangeError('Invalid aridity');
 const candidates=Object.entries(TERRESTRIAL_REQUIREMENTS).map(([code,curve])=>{
  const factors=curve(e),values=Object.values(factors);
  // Geometric mean penalizes limiting factors; zero is a hard exclusion.
  const score=Math.pow(values.reduce((p,x)=>p*x,1),1/values.length);
  return {code,score,factors};
 }).sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
 const [best,second]=candidates;
 return {candidates,best:best.score>0?best.code:null,margin:best.score-second.score};
}
