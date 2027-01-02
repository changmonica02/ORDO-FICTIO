// Shared monthly climate indicators. Temperature: Celsius; water: mm/month.
// Monthly-mean degree days are estimates, not daily observations.
export const MONTH_DAYS=Object.freeze([31,28,31,30,31,30,31,31,30,31,30,31]);
const sum=a=>Array.from(a).reduce((s,x)=>s+x,0);
function validate(a,name,nonnegative=false){
 if(a?.length!==12||!Array.from(a).every(x=>Number.isFinite(x)&&(!nonnegative||x>=0)))throw RangeError('Expected 12 valid monthly '+name);
}
export function thermalIndicators(t){
 validate(t,'temperatures');
 return {mean:sum(t)/12,hot:Math.max(...t),cold:Math.min(...t),growingDays:t.reduce((s,x,m)=>s+(x>5?MONTH_DAYS[m]:0),0),degreeDays5:t.reduce((s,x,m)=>s+Math.max(0,x-5)*MONTH_DAYS[m],0),warmMonths:t.filter(x=>x>=10).length,monthsAbove10:t.filter(x=>x>10).length};
}
export function climateIndicators(t,p,{latitude}={}){
 const thermal=thermalIndicators(t);validate(p,'precipitation',true);
 const annual=sum(p),a=[3,4,5,6,7,8],b=[9,10,11,0,1,2];
 const thermalSummer=sum(a.map(i=>t[i]))>=sum(b.map(i=>t[i]))?a:b;
 if(latitude!==undefined&&(!Number.isFinite(latitude)||Math.abs(latitude)>90))throw RangeError('Invalid latitude');
 const summer=latitude===undefined||latitude===0?thermalSummer:latitude>0?a:b,winter=summer===a?b:a;
 const summerPrecipitation=summer.map(i=>p[i]),winterPrecipitation=winter.map(i=>p[i]);
 const summerShare=annual?sum(summerPrecipitation)/annual:.5;
 return {...thermal,annual,summer,winter,thermalSummer,seasonBasis:latitude===undefined||latitude===0?'thermal':'hemisphere',summerPrecipitation,winterPrecipitation,summerShare,temperatureRange:thermal.hot-thermal.cold,driestMonth:Math.min(...p)};
}
export function aridityIndicators(p,pet,aet){
 validate(p,'precipitation',true);validate(pet,'potential evapotranspiration',true);
 if(aet!=null)validate(aet,'actual evapotranspiration',true);
 const annual=sum(p),annualPET=sum(pet),annualAET=aet==null?null:sum(aet);
 const aridity=annualPET>0?annual/annualPET:null;
 return {annual,annualPET,annualAET,aridity,annualDemandSatisfaction:annualPET>0&&annualAET!==null?annualAET/annualPET:null,climaticWaterBalance:annual-annualPET,aridityClass:aridity===null?null:aridity<.05?'hyper-arid':aridity<.2?'arid':aridity<.5?'semi-arid':aridity<.65?'dry-subhumid':'humid'};
}

// Annual fields shared by downstream solvers; zero PET uses zero as an undefined-ratio sentinel; consult annualPET.
export function deriveClimateIndicators(months,oceanMask,latitude){const n=oceanMask.length;const fields=Object.fromEntries(['annualPrecipitation','annualPET','growingDegreeDays5','growingDays','meanTemperature','coldestTemperature','warmestTemperature','aridityIndex'].map(k=>[k,new Float32Array(n)]));for(let i=0;i<n;i++)if(!oceanMask[i]){const t=months.map(m=>m.temperature[i]),p=months.map(m=>m.precipitation[i]),pet=months.map(m=>m.pet[i]);const c=climateIndicators(t,p,{latitude:latitude[i]}),a=aridityIndicators(p,pet);fields.annualPrecipitation[i]=c.annual;fields.annualPET[i]=a.annualPET;fields.growingDegreeDays5[i]=c.degreeDays5;fields.growingDays[i]=c.growingDays;fields.meanTemperature[i]=c.mean;fields.coldestTemperature[i]=c.cold;fields.warmestTemperature[i]=c.hot;fields.aridityIndex[i]=a.aridity??0;}return fields;}
