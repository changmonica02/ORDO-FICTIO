import {cp,mkdir,readFile,rm,writeFile,access} from 'node:fs/promises';
import {join} from 'node:path';
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {publicInfoPages} from './product/public-info-pages.mjs';
await rm('dist',{recursive:true,force:true});
await mkdir('dist');
await cp('node_modules/katex/dist/katex.min.css','dist/katex.min.css');
await cp('node_modules/katex/dist/fonts','dist/fonts',{recursive:true});
await build({entryPoints:['product/media-stream-worker.mjs'],outfile:'dist/media-stream-worker.mjs',bundle:true,format:'esm',target:'es2022',minify:true});
execFileSync(process.execPath,['node_modules/@tailwindcss/cli/dist/index.mjs','-i','src/components/world-map.css','-o','dist/world-map.css','--minify'],{stdio:'inherit'});
for (const name of ['index.html','style.css','shared-controls.css','workspace-header.css','action-menu.css','public-info.css']) await cp('product/'+name,'dist/'+name);
const escapeHtml=value=>String(value).replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
const links=publicInfoPages.map(page=>'<a href="/'+page.slug+'/">'+escapeHtml(page.title)+'</a>').join('');
for(const page of publicInfoPages){
 const html='<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="'+escapeHtml(page.desc)+'"><title>'+escapeHtml(page.title)+'｜FICTIO</title><link rel="stylesheet" href="/public-info.css"></head><body><header><div class="bar"><a class="brand" href="/">FICTIO</a><nav class="nav" aria-label="主要導覽"><a href="/about/">產品介紹</a><a class="start" href="/#home">開始使用</a></nav></div></header><main class="wrap"><article class="card"><p class="meta">FICTIO 公開資訊</p><h1>'+escapeHtml(page.title)+'</h1><div class="content">'+page.body+'</div></article></main><footer><div class="bar"><p class="footnote">FICTIO｜ORDO 生態系創作工作區</p><nav class="nav" aria-label="公開資訊導覽">'+links+'</nav></div></footer></body></html>';
 const dir='dist/'+page.slug;await mkdir(dir,{recursive:true});await writeFile(dir+'/index.html',html);
}
await writeFile('product/config.mjs','export default '+JSON.stringify({
  pickerKey:process.env.FICTIO_PICKER_KEY??'',
  centralAuthKey:process.env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY??'',
  authKey:process.env.FICTIO_SUPABASE_PUBLISHABLE_KEY??'',
  drivePreview:process.env.FICTIO_DRIVE_PREVIEW==='1',
  buildVersion:(process.env.VERCEL_GIT_COMMIT_SHA??process.env.GITHUB_SHA??'local').slice(0,12),
})+';');
await import('./scripts/build-azgaar-command-tools.mjs');
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
const packageNotices=[];
for(const [path,info] of Object.entries(lock.packages??{})){
 if(!path.startsWith('node_modules/')||info.dev)continue;
 const manifestPath=join(path,'package.json');
 let manifest;try{manifest=JSON.parse(await readFile(manifestPath,'utf8'));}catch{continue;}
 const candidates=['LICENSE','LICENSE.md','LICENSE.txt','COPYING','COPYING.md'];
 let text='';
 for(const filename of candidates){try{await access(join(path,filename));text=await readFile(join(path,filename),'utf8');break;}catch{}}
 packageNotices.push(manifest.name+' '+manifest.version+' — '+JSON.stringify(manifest.license??'授權資訊請見套件原始發布')+(text?'\n'+text:''));
}
const notices=(await Promise.all(['vendor/azgaar/LICENSE'].map(path=>readFile(path,'utf8')))).join('\n\n')+'\n\n'+packageNotices.join('\n\n---\n\n');
await writeFile('dist/world-map-notices.txt',notices);
const appBuild=await build({entryPoints:['product/app.mjs'],outdir:'dist',entryNames:'app-[hash]',chunkNames:'chunk-[hash]',outExtension:{'.js':'.mjs'},bundle:true,splitting:true,format:'esm',jsx:'automatic',target:'es2022',minify:true,metafile:true});
const entry=Object.entries(appBuild.metafile.outputs).find(([,value])=>value.entryPoint==='product/app.mjs')?.[0];
if(!entry||!/^dist\/app-[A-Za-z0-9]+\.mjs$/.test(entry))throw new Error('Missing hashed application entry');
const html=await readFile('dist/index.html','utf8');
if(!html.includes('src="/app.mjs"'))throw new Error('Missing application script placeholder');
await writeFile('dist/index.html',html.replace('src="/app.mjs"','src="/'+entry.slice(5)+'"'));
await build({entryPoints:['src/features/worldMap/globalMapWorker.ts'],outfile:'dist/global-map-worker.js',
  bundle:true,format:'iife',minify:true,logOverride:{'empty-import-meta':'silent'},target:'es2022',define:{'process.argv':'undefined'},banner:{js:'/*! 第三方授權文字：/world-map-notices.txt */'}});
