import {climateIndicators} from './environment-indicators.mjs';
// Thresholds: Beck et al. 2023, Scientific Data 10:724, Table 1 (CC BY 4.0).
// https://doi.org/10.1038/s41597-023-02549-6 ; independent implementation.
export const KOPPEN_CODES=['Ocean','Af','Am','Aw','BWh','BWk','BSh','BSk','Csa','Csb','Csc','Cwa','Cwb','Cwc','Cfa','Cfb','Cfc','Dsa','Dsb','Dsc','Dsd','Dwa','Dwb','Dwc','Dwd','Dfa','Dfb','Dfc','Dfd','ET','EF'];
export function classifyKoppen(temperature,precipitation){
 const {mean,annual,cold,hot,monthsAbove10:mon10,summerPrecipitation:sp,winterPrecipitation:wp,summerShare:sf}=climateIndicators(temperature,precipitation),p=precipitation;
 const threshold=20*mean+(sf>=.7?280:sf<=.3?0:140);
 if(annual<Math.max(0,threshold))return (annual<threshold/2?'BW':'BS')+(mean>=18?'h':'k');
 if(cold>=18)return Math.min(...p)>=60?'Af':Math.min(...p)>=100-annual/25?'Am':'Aw';
 if(hot<=10)return hot>0?'ET':'EF';
 const group=cold>0?'C':'D';
 const season=Math.min(...sp)<40&&Math.min(...sp)<Math.max(...wp)/3?'s':Math.min(...wp)<Math.max(...sp)/10?'w':'f';
 const heat=hot>=22?'a':mon10>=4?'b':group==='D'&&cold< -38?'d':'c';
 return group+season+heat;
}
