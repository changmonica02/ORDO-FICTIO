// Provisional potential-biome response curves; calibration is a separate step.
// Scores express relative suitability, not probabilities or observed vegetation.
const clamp=x=>Math.max(0,Math.min(1,x));
export function rising(x,low,high){if(!Number.isFinite(x)||!(high>low))throw RangeError('Invalid response curve');const v=clamp((x-low)/(high-low));return v*v*(3-2*v);}
export function falling(x,low,high){return 1-rising(x,low,high);}
export function optimum(x,a,b,c,d){return rising(x,a,b)*falling(x,c,d);}
const up=rising,down=falling;
// Miami potential NPP (Lieth): grams dry matter per square metre per year.
// This is a climate-only estimate, not carbon mass or observed productivity.
export function miamiNpp(mean,annual){
 if(!Number.isFinite(mean)||!Number.isFinite(annual)||annual<0)throw RangeError('Invalid NPP climate');
 const temperatureLimited=3000/(1+Math.exp(1.315-.119*mean));
 const precipitationLimited=3000*(-Math.expm1(-.000664*annual));
 return {temperatureLimited,precipitationLimited,potential:Math.min(temperatureLimited,precipitationLimited)};
}
// Provisional dimensionless growth potentials, not fractional vegetation cover.
export function vegetationGrowthPotential(e){
 const npp=miamiNpp(e.mean,e.annual),moisture=clamp(e.growingSatisfaction);
 const heat=up(e.degreeDays5,30,600),water=up(moisture,.03,.75);
 // Miami NPP already contains a rainfall limit; do not multiply that limit
 // by actual growing-season water satisfaction again.
 const productivity=up(npp.temperatureLimited,15,1000);
 const cover=Math.min(heat,water,productivity);
 const persistence=down(e.longestDrySeason,3,10);
 const tree=up(e.degreeDays5,250,1200)*(.75*up(moisture,.2,.85)+.25*persistence)*clamp(e.treeThermalPotential??1);
 const shrub=up(e.degreeDays5,100,600)*up(moisture,.05,.5)*(.35+.65*down(moisture,.65,1));
 const grass=up(e.degreeDays5,50,500)*up(moisture,.03,.5)*(.4+.6*(1-tree));
 const sum=tree+shrub+grass;
 const fractions={tree:sum?cover*tree/sum:0,shrub:sum?cover*shrub/sum:0,grass:sum?cover*grass/sum:0,bare:sum?1-cover:1};
 return {npp,cover:1-fractions.bare,woody:tree,herbaceous:grass,shrub, fractions};
}
// Inputs: cold/hot in Celsius, degreeDays5 in Celsius-days,
// annual in mm, aridity=P/PET, growingSatisfaction=AET/PET.
// Correlated water indicators form one composite constraint rather than repeated vetoes.
function forestWater(e,tropical){
 const supply=up(e.growingSatisfaction,tropical?.2:.15,tropical?.8:.7);
 const climate=up(e.aridity,tropical?.2:.15,tropical?.75:.65);
 const season=down(e.longestDrySeason,tropical?4:5,10);
 const drought=Number.isFinite(e.droughtSeverity)?down(e.droughtSeverity,.15,.85):season;
 return Math.sqrt((.7*supply+.3*climate)*(.6*season+.4*drought));
}
export const TERRESTRIAL_REQUIREMENTS=Object.freeze({
 T1:e=>({heat:up(e.cold,12,19),water:forestWater(e,true)}),
 T2:e=>({heat:up(e.degreeDays5,200,1000),water:forestWater(e,false),winter:down(e.cold,14,22)}),
 T3:e=>({heat:up(e.degreeDays5,300,1000),water:optimum(e.aridity,.15,.35,.65,1.3),growth:optimum(e.growingSatisfaction,.2,.45,.75,.98),season:up(e.longestDrySeason,1,5),winter:up(e.cold,-12,5)}),
 T4:e=>({heat:up(e.degreeDays5,150,650),water:optimum(e.aridity,.08,.25,.7,1.5),growth:optimum(e.growingSatisfaction,.1,.35,.8,1.01)}),
 T5:e=>({dryness:Math.max(down(e.aridity,.08,.45),down(e.annual,50,250)),growth:down(e.growingSatisfaction,.15,.65),heat:up(e.degreeDays5,50,350)}),
 T6:e=>({heat:Math.max(down(e.hot,5,13),down(e.degreeDays5,100,500))})
});
export function scoreTerrestrialEcosystems(environment,physicalVegetation=null){
 const e={...environment};
 for(const k of ['cold','hot','degreeDays5','annual','growingSatisfaction','longestDrySeason'])if(!Number.isFinite(e[k]))throw RangeError('Invalid ecosystem indicator: '+k);
 // No evaporative demand is not evidence of aridity. Thermal constraints
 // still distinguish polar environments from warm, water-limited ones.
 if(e.aridity===null)e.aridity=1;
 if(!Number.isFinite(e.aridity)||e.aridity<0)throw RangeError('Invalid aridity');
 const vegetation=physicalVegetation??vegetationGrowthPotential({...e,mean:e.mean??(e.hot+e.cold)/2});

 const candidates=Object.entries(TERRESTRIAL_REQUIREMENTS).map(([code,curve])=>{
  const factors=curve(e);
  // Local water evidence modestly supports existing vegetation; never overrides heat or drought exclusions.
  if(Number.isFinite(e.riparian)&&['T1','T2','T3','T4'].includes(code)&&factors.water>0)factors.water=clamp(factors.water+.15*clamp(e.riparian));
  // Woody potential is reported separately; it reuses the same climate indicators.
  if(physicalVegetation&&(code==='T1'||code==='T2'))factors.vegetation=vegetation.woody;
  if(code==='T3')factors.vegetation=vegetation.shrub;
  if(code==='T4')factors.vegetation=vegetation.herbaceous;
  if(code==='T5')factors.vegetation=vegetation.fractions.bare;

  const values=Object.values(factors);
  // Geometric mean penalizes limiting factors; zero is a hard exclusion.
  const score=Math.pow(values.reduce((p,x)=>p*x,1),1/values.length);
  return {code,score,factors};
 }).sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
 const [best,second]=candidates;
 const margin=best.score-second.score;
 return {vegetation,candidates,best:best.score>0?best.code:null,margin,transition:best.score>0&&second.score>0&&margin<=.12?{primary:best.code,secondary:second.code,margin}:null};
}
