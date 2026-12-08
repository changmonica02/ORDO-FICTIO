import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
await rm('dist',{recursive:true,force:true});
await mkdir('dist');
execFileSync(process.execPath,['node_modules/@tailwindcss/cli/dist/index.mjs','-i','src/components/world-map.css','-o','dist/world-map.css','--minify'],{stdio:'inherit'});
for (const name of ['index.html','style.css','action-menu.css']) await cp('product/'+name,'dist/'+name);
await writeFile('product/config.mjs','export default '+JSON.stringify({
  pickerKey:process.env.FICTIO_PICKER_KEY??'',
  centralAuthKey:process.env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY??'',
  authKey:process.env.FICTIO_SUPABASE_PUBLISHABLE_KEY??'',
  drivePreview:process.env.FICTIO_DRIVE_PREVIEW==='1',
})+';');
await import('./scripts/build-azgaar-command-tools.mjs');
const notices=(await Promise.all(['vendor/azgaar/LICENSE','node_modules/delaunator/LICENSE',
  'node_modules/robust-predicates/LICENSE'].map(path=>readFile(path,'utf8')))).join('\n\n');
await writeFile('dist/world-map-notices.txt',notices);
await build({entryPoints:['product/app.mjs'],outdir:'dist',outExtension:{'.js':'.mjs'},bundle:true,splitting:true,format:'esm',jsx:'automatic',target:'es2022',minify:true});
await build({entryPoints:['src/features/worldMap/globalMapWorker.ts'],outfile:'dist/global-map-worker.js',
  bundle:true,format:'iife',minify:true,logOverride:{'empty-import-meta':'silent'},target:'es2022',define:{'process.argv':'undefined'},banner:{js:'/*! '+notices+' */'}});
