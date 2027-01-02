// This is a Level-2 potential-ecosystem model, not a surveyed GET assignment.
// Azgaar's 13 classes inform climate / river moisture concepts only, not IDs.
export const ECOSYSTEMS=[
 ['T1','Tropical-subtropical forests','熱帶與亞熱帶森林','#268447'],['T2','Temperate-boreal forests and woodlands','溫帶與寒帶森林及疏林','#508356'],
 ['T3','Shrublands and shrubby woodlands','灌叢與灌木疏林','#b1a66c'],['T4','Savannas and grasslands','莽原與草原','#b8c47d'],['T5','Deserts and semi-deserts','沙漠與半沙漠','#dcc18d'],['T6','Polar-alpine','極地與高山生態','#c5cccf'],
 ['F1','Rivers and streams','河流與溪流','#278ec2'],['F2','Lakes','湖泊','#4e9ec3'],['M1','Marine shelf','海洋大陸棚','#76bac8'],['M2','Pelagic ocean waters','遠洋水域','#376e9d'],['M3','Deep sea floors','深海海床','#264964'],['S1','Subterranean lithic','地下岩石生態系統','#8d7a8b'],['TF1','Palustrine wetlands','內陸沼澤濕地','#589e8a']
];
// Climate-estimated habitat descriptions, deliberately distinct from official
// GET Level 3 identifiers: fire, soils, species and land use are not observed.
export const HABITATS=[
 ['rainforest','Tropical rainforests','熱帶雨林','#19743b','T1'],
 ['seasonal-forest','Tropical seasonal forests','熱帶季雨林','#52933c','T1'],
 ['montane-forest','Moist subtropical montane forests','濕潤亞熱帶山地森林','#397d67','T1'],
 ['boreal','Boreal and cold montane forests','寒帶與寒冷山地針葉林','#486f61','T2'],
 ['temperate-rainforest','Cool temperate rainforests','冷溫帶雨林','#327e6c','T2'],
 ['deciduous','Temperate broadleaf forests','溫帶落葉闊葉林','#669653','T2'],
 ['evergreen','Warm temperate evergreen forests','暖溫帶常綠闊葉林','#42894c','T2'],
 ['dry-shrub','Warm dry shrublands','暖地乾燥灌叢','#a49a58','T3'],
 ['seasonal-shrub','Seasonally dry temperate shrublands','溫帶季節乾燥灌叢','#aca373','T3'],
 ['woodland','Seasonal open woodlands','季節性疏林','#94a766','T4'],
 ['savanna','Tropical savannas','熱帶莽原','#bdbe6b','T4'],
 ['steppe','Dry temperate steppes','溫帶乾燥草原','#b8b38a','T4'],
 ['grassland','Subhumid grasslands','半濕潤草原','#a9bd79','T4'],
 ['hot-desert','Hot deserts','熱沙漠','#dcc18d','T5'],
 ['cold-desert','Cold deserts','寒冷沙漠','#c9bc9e','T5'],
 ['semi-desert','Semi-deserts','半沙漠','#c6be8a','T5'],
 ['tundra','Polar tundra','極地苔原','#a5b9a8','T6'],
 ['alpine','Alpine tundra and meadows','高山苔原與草甸','#9aaf9b','T6'],
 ['snow-ice','Persistent snow and ice','持續積雪與冰原','#e6ecec','T6'],
 ['wetland','Water-supported wetlands','河湖補水與沼澤濕地','#589e8a','TF1'],
 ['lake','Lakes','湖泊','#4e9ec3','F2'],
 ['shelf','Marine shelf','海洋大陸棚','#76bac8','M1'],
 ['ocean','Pelagic ocean waters','遠洋水域','#376e9d','M2'],
 ['deep-floor','Deep sea floors','深海海床','#264964','M3'],
];
