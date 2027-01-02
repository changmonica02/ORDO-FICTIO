import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyKoppen} from '../experiments/spherical-grid/koppen-climate.mjs';
// JMA 1991–2020 monthly station normals:
// https://www.data.jma.go.jp/stats/data/en/normal/normal.html
// Station observations are climate references, not observed vegetation labels.
const stations=[
 ['Sapporo',43.1,[-3.2,-2.7,1.1,7.3,13,17,21.1,22.3,18.6,12.1,5.2,-.9],[108.4,91.9,77.6,54.6,55.5,60.4,90.7,126.8,142.2,109.9,113.8,114.5],'Dfa'],
 ['Tokyo',35.7,[5.4,6.1,9.4,14.3,18.8,21.9,25.7,26.9,23.3,18,12.5,7.7],[59.7,56.5,116,133.7,139.7,167.8,156.2,154.7,224.9,234.8,96.3,57.9],'Cfa'],
 ['Naha',26.2,[17.3,17.5,19.1,21.5,24.2,27.2,29.1,29,27.9,25.5,22.5,19],[101.6,114.5,142.8,161,245.3,284.4,188.1,240,275.2,179.2,119.1,110],'Cfa']
];
for(const [name,latitude,t,p,expected] of stations)test('JMA normals: '+name,()=>assert.equal(classifyKoppen(t,p,{latitude}),expected));
