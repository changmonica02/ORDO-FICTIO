// Proposed v1 solver contract; independent of existing persisted attachment format.
export const ENVIRONMENT_CONTRACT_VERSION=1;
export const ENVIRONMENT_FIELDS={
  "geology": {
    "grid": [
      "bedrockType:id",
      "crustType:id",
      "crustAgeMa:Ma",
      "weatherability:fraction",
      "rockPermeability:mm/h",
      "orogenInfluence:fraction",
      "riftInfluence:fraction",
      "volcanicInfluence:fraction",
      "basinPotential:fraction",
      "rockResistance:fraction",
      "mineralPotential:fraction"
    ]
  },
  "climate": {
    "grid": [
      "temperature:C:12",
      "precipitation:mm/month:12",
      "solarRadiation:MJ/m2/day:12",
      "potentialEvapotranspiration:mm/month:12",
      "koppenCode:id",
      "pressure:hPa:12",
      "windEast:m/s:12",
      "windNorth:m/s:12",
      "seaSurfaceTemperature:C:12",
      "annualPrecipitation:mm/year",
      "growingDegreeDays5:C day",
      "aridityIndex:ratio"
    ]
  },
  "soil": {
    "pack": [
      "parentMaterial:id",
      "soilDepth:m",
      "sandFraction:fraction",
      "siltFraction:fraction",
      "clayFraction:fraction",
      "gravelFraction:fraction",
      "organicMatter:fraction",
      "nutrientPotential:fraction",
      "porosity:fraction",
      "fieldCapacity:fraction",
      "wiltingPoint:fraction",
      "saturatedConductivity:mm/h",
      "bedrockExposure:fraction",
      "rootableFraction:fraction"
    ]
  },
  "hydrology": {
    "pack": [
      "rootLiquid:mm:12",
      "deepLiquid:mm:12",
      "rootFrozen:mm:12",
      "deepFrozen:mm:12",
      "groundwater:mm:12",
      "runoff:mm/month:12",
      "actualEvapotranspiration:mm/month:12",
      "riverFlow:m3/s:12",
      "snowWaterEquivalent:mm:12",
      "wetlandPotential:fraction",
      "infiltration:mm/month:12",
      "groundwaterRecharge:mm/month:12",
      "baseflow:mm/month:12",
      "deepDrainage:mm/month:12",
      "snowmelt:mm/month:12",
      "permanentIcePotential:fraction",
      "floodDuration:days/year"
    ]
  },
  // Cover fields describe overlapping strata; bareCover is the uncovered union complement.
  "vegetation": {
    "pack": [
      "potentialNpp:gDM/m2/year",
      "treePotential:fraction",
      "shrubPotential:fraction",
      "grassPotential:fraction",
      "lowVegetationPotential:fraction",
      "treeCover:fraction",
      "shrubCover:fraction",
      "grassCover:fraction",
      "lowVegetationCover:fraction",
      "bareCover:fraction"
    ]
  },
  "classification": {
    "grid": [
      "climateMajor:id",
      "climateDetail:id"
    ],
    "pack": [
      "ecosystemMajor:id",
      "ecosystemDetail:id"
    ]
  }
};
export function validateField(values,cellCount,{monthly=false,fraction=false,integer=false}={}){if(!ArrayBuffer.isView(values)||values.length!==cellCount*(monthly?12:1))throw new RangeError('Invalid field dimensions');for(const v of values){if(!Number.isFinite(v)||(fraction&&(v<0||v>1))||(integer&&(!Number.isInteger(v)||v<0)))throw new RangeError('Invalid field value');}return values;}

// Monthly arrays use month-major layout: month * cellCount + cell.
export function fieldDescriptor(domain,realm,name){const row=ENVIRONMENT_FIELDS[domain]?.[realm]?.find(x=>x.split(':')[0]===name);if(!row)throw new RangeError('Unknown environment field');const [,unit,months]=row.split(':');return {name,unit,monthly:months==='12',fraction:unit==='fraction',integer:unit==='id'};}
export function createEnvironmentField(domain,realm,name,cellCount){if(!Number.isSafeInteger(cellCount)||cellCount<0)throw new RangeError('Invalid cell count');const d=fieldDescriptor(domain,realm,name);return new (d.integer?Uint8Array:Float32Array)(cellCount*(d.monthly?12:1));}
export function validateEnvironmentField(domain,realm,name,values,cellCount){const d=fieldDescriptor(domain,realm,name);if(!(values instanceof (d.integer?Uint8Array:Float32Array)))throw new TypeError('Invalid field storage type');return validateField(values,cellCount,d);}
