// Proposed v1 solver contract; independent of existing persisted attachment format.
export const ENVIRONMENT_CONTRACT_VERSION=1;
export const ENVIRONMENT_FIELDS={
  "geology": {
    "grid": [
      "bedrockType:id",
      "crustType:id",
      "crustAgeMa:Ma",
      "weatherability:fraction",
      "rockPermeability:mm/h"
    ]
  },
  "climate": {
    "grid": [
      "temperature:C:12",
      "precipitation:mm/month:12",
      "solarRadiation:MJ/m2/day:12",
      "potentialEvapotranspiration:mm/month:12",
      "koppenCode:id"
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
      "bedrockExposure:fraction"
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
      "wetlandPotential:fraction"
    ]
  },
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
