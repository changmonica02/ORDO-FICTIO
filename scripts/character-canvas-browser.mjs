import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const bundle=await build({stdin:{contents:`
import {renderCharacterEditor} from './product/character-editor.mjs';
import {builtInCharacterData} from './product/character-templates.mjs';
import {createTable} from './product/character-table.mjs';
window.mount=(type,mode='use')=>{
 const id='canvas-'+type, data=builtInCharacterData(type==='legacy'?'blank':type,id,'測試角色');
 if(type==='legacy'){
  const source={id:'table',type:'character_table',title:'舊表格',grid:createTable(12,6)};
  delete source.grid.sizeMode;source.grid.fitWidth=false;
  Object.assign(source.grid.cells[0][0],{type:'number',value:2});Object.assign(source.grid.cells[0][1],{type:'formula',formula:'A1*2',editable:false});
  const other={id:'text',type:'plain_text',title:'旁邊元件',plainText:'不應被表格遮住'};
  data.sections[0].contents.push(source,other);
  data.componentLayouts={table:{x:0,y:0,w:12,h:8},text:{x:13,y:0,w:12,h:8}};
 }
 window.fixture=data;
 const editor=renderCharacterEditor({id,kind:'character',title:'測試角色',assets:[]},data,{mode});
 document.querySelector('.work-main').replaceChildren(editor);return true;
};
`,resolveDir:process.cwd()},bundle:true,platform:'browser',format:'esm',minify:true,write:false,logLevel:'warning'});
const js=bundle.outputFiles[0].text,css=(await Promise.all(['style.css','shared-controls.css','workspace-header.css','action-menu.css'].map(p=>readFile('product/'+p,'utf8')))).join('\n');
const engine=process.env.FICTIO_BROWSER_ENGINE==='webkit'?webkit:chromium;
const browser=await engine.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true,isMobile:true,deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.stack??e.message);});page.on('requestfailed',r=>console.error('REQUEST FAILED',r.url(),r.failure()));
 await page.route('https://canvas.fixture/**',r=>{const path=new URL(r.request().url()).pathname;return r.fulfill(path==='/main.js'?{contentType:'application/javascript',body:js}:path==='/style.css'?{contentType:'text/css',body:css}:{contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="app" style="height:100dvh;width:100%;padding:0;max-width:none"><section class="workspace character-workspace-shell" data-editing="true" style="height:100%;min-height:0;display:flex;flex-direction:column"><main class="work-main" style="height:100%;min-height:0;flex:1;display:flex;flex-direction:column"></main></section></div><script type="module" src="/main.js"></script>'});});
 await page.goto('https://canvas.fixture/');
 await page.waitForFunction(()=>typeof window.mount==='function',null,{timeout:10000}).catch(e=>{throw Error('fixture did not initialize: '+errors.join('; '),{cause:e});});
 const settle=async()=>{await page.waitForFunction(()=>document.querySelector('[data-elastic-grid=true]')?.characterGrid?.placed?.size>0,null,{timeout:10000}).catch(async e=>{console.error('LAYOUT DIAGNOSTIC',await page.evaluate(()=>({text:document.body.innerText.slice(0,200),root:document.querySelector('.character-workspace')?.getBoundingClientRect().toJSON(),grids:[...document.querySelectorAll('.character-placement-grid')].map(g=>({dataset:{...g.dataset},rect:g.getBoundingClientRect().toJSON(),children:g.children.length,placed:g.characterGrid?.placed?.size,style:g.style.cssText})),host:document.querySelector('.character-content-scroll')?.getBoundingClientRect().toJSON()})));throw e;});await page.waitForTimeout(250);};
 const verify=async(label)=>{
  const issues=await page.evaluate(()=>{
   const issues=[],host=document.querySelector('.character-content-scroll'),stage=host.querySelector('.character-canvas-stage');
   if(!host.clientHeight||!stage.offsetWidth||!stage.offsetHeight)issues.push('empty stage');
   for(const grid of host.querySelectorAll('[data-elastic-grid=true]')){
    const box=grid.getBoundingClientRect(),cells=[...grid.querySelectorAll(':scope > .character-grid-cell')];
    if(box.width<=0||box.height<=0)issues.push('empty grid');
    for(const cell of cells){
     const a=cell.getBoundingClientRect();if(a.width<=0||a.height<=0||a.right>box.right+2||a.bottom>box.bottom+2)issues.push('outside grid '+cell.dataset.componentId);
     for(const b of cells.slice(cells.indexOf(cell)+1).map(c=>c.getBoundingClientRect()))if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)issues.push('overlap '+cell.dataset.componentId);
     for(const scroll of cell.querySelectorAll('.character-table-scroll')){
      const t=scroll.getBoundingClientRect();if(t.right>a.right+2)issues.push('table outside allocation');
      if(scroll.scrollWidth>scroll.clientWidth+2&&getComputedStyle(scroll).overflowX==='visible')issues.push('uncontained table');
     }
    }
   }return issues;
  });
  assert.deepEqual(issues,[],label);console.log('render PASS',label);
 };
 for(const type of ['legacy','oc','dnd5e','coc7e']){
  await page.evaluate(t=>window.mount(t),type);await settle();await verify(type+' main');
  if(type==='legacy'){await page.waitForFunction(()=>document.querySelector('[data-formula-output]')?.textContent==='4',{},{timeout:30000});console.log('browser formula PASS');}
  // The first page is visible; selecting a component must not change its geometry.
  const cell=page.locator('[data-elastic-grid=true] > .character-grid-cell').first();
  const before=await cell.boundingBox();await cell.locator('.character-editor-component').evaluate(el=>el.click());await settle();
  const after=await cell.boundingBox();
  assert.ok(await page.locator('.character-floating-overlay').count()>0,'floating selection missing');for(const k of ['x','y','width','height'])assert.ok(Math.abs(before[k]-after[k])<=2, type+' selection changes '+k);
  await page.getByRole('button',{name:'畫布符合可用寬度'}).click();await settle();await verify(type+' fit');
  await page.getByRole('button',{name:'放大畫布'}).click();await settle();await verify(type+' zoom');
  const ids=await page.evaluate(()=>window.fixture.tabs?.map(t=>t.id)??[]);
  for(const id of ids){const selector=page.locator('.character-tabbar button[data-page-id="'+id+'"]');if(await selector.count()===0)continue; await selector.click();await settle();await verify(type+' '+id);}
 }
 assert.deepEqual(errors,[],'browser page errors');
 console.log('CHARACTER CANVAS BROWSER PASS',engine.name());
}finally{await browser.close();}
