// Bump the affected domain only when its numerical semantics change.
export const NATURAL_ALGORITHM_VERSIONS=Object.freeze({geology:1,climate:1,pack:1,soil:1,hydrology:1,vegetation:1,classification:1});
export function generationVersionKey(stage='all'){const v=NATURAL_ALGORITHM_VERSIONS;switch(stage){case 'upstream':return [v.geology,v.climate].join('.');case 'pack':return [v.pack,v.soil,v.hydrology,v.vegetation,v.classification].join('.');case 'all':return Object.values(v).join('.');default:throw new RangeError('Unknown natural stage');}}
