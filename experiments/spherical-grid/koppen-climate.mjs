import {climateIndicators} from './environment-indicators.mjs';
// Thresholds: Beck et al. 2023, Scientific Data 10:724, Table 1 (CC BY 4.0).
// https://doi.org/10.1038/s41597-023-02549-6 ; independent implementation.
export const KOPPEN_CODES=['Ocean','Af','Am','Aw','BWh','BWk','BSh','BSk','Csa','Csb','Csc','Cwa','Cwb','Cwc','Cfa','Cfb','Cfc','Dsa','Dsb','Dsc','Dsd','Dwa','Dwb','Dwc','Dwd','Dfa','Dfb','Dfc','Dfd','ET','EF'];
export function classifyKoppen(temperature,precipitation,options){
 const {mean,annual,cold,hot,monthsAbove10:mon10,summerPrecipitation:sp,winterPrecipitation:wp,summerShare:sf}=climateIndicators(temperature,precipitation,options),p=precipitation;
 const threshold=20*mean+(sf>=.7?280:sf<=.3?0:140);
 if(annual<Math.max(0,threshold))return (annual<threshold/2?'BW':'BS')+(mean>=18?'h':'k');
 if(cold>=18)return Math.min(...p)>=60?'Af':Math.min(...p)>=100-annual/25?'Am':'Aw';
 if(hot<=10)return hot>0?'ET':'EF';
 const group=cold>0?'C':'D';
 const season=Math.min(...sp)<40&&Math.min(...sp)<Math.max(...wp)/3?'s':Math.min(...wp)<Math.max(...sp)/10?'w':'f';
 const heat=hot>=22?'a':mon10>=4?'b':group==='D'&&cold< -38?'d':'c';
 return group+season+heat;
}

 // Signed distances retain their physical units; they are not probabilities.
export function koppenTransitionIndicators(temperature,precipitation,options){
 const c=climateIndicators(temperature,precipitation,options);
 const threshold=Math.max(0,20*c.mean+(c.summerShare>=.7?280:c.summerShare<=.3?0:140));
 const continuousThreshold=Math.max(0,20*c.mean+280*Math.max(0,Math.min(1,(c.summerShare-.3)/.4)));
 const sp=c.summerPrecipitation,wp=c.winterPrecipitation;
 return {code:classifyKoppen(temperature,precipitation,options),seasonBasis:c.seasonBasis,
  dryMarginMm:c.annual-threshold,desertMarginMm:c.annual-threshold/2,
  continuousDryMarginMm:c.annual-continuousThreshold,
  tropicalMarginC:c.cold-18,polarMarginC:c.hot-10,iceMarginC:c.hot,
  continentalMarginC:c.cold,hotSummerMarginC:c.hot-22,
  rainforestMarginMm:c.driestMonth-60,monsoonMarginMm:c.driestMonth-(100-c.annual/25),
  drySummerMarginMm:Math.max(Math.min(...sp)-40,Math.min(...sp)-Math.max(...wp)/3),
  dryWinterMarginMm:Math.min(...wp)-Math.max(...sp)/10,
  summerShare:c.summerShare};
}
