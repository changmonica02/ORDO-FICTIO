import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('image tools are available before Drive library initialization',async()=>{
 const app=await readFile(new URL('./app.mjs',import.meta.url),'utf8');
 const view=app.slice(app.indexOf('async function assetsView()'),app.indexOf('async function saveCopiedWorks'));
 assert.ok(view.includes('group(imageDiagnosticsButton(),imageIndexProbeButton()'));
 assert.ok(view.indexOf('app.append(diagnostics,host)')<view.indexOf('await openSharedImageLibrary'));
 assert.match(app,/function imageIndexProbeButton\(\)/);
});
test('built app HTML uses hashed entry when build exists',async()=>{
 let html;try{html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');}catch(error){if(error.code==='ENOENT')return;throw error;}
 assert.match(html,/src="\/app-[A-Za-z0-9]+\.mjs"/);
 assert.doesNotMatch(html,/src="\/app\.mjs"/);
});
