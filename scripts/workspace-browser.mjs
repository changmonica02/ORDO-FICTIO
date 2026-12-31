import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const require=createRequire(import.meta.url);
const engines=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const engine=process.env.FICTIO_BROWSER_ENGINE??'chromium';
const origin='https://fictio.test';
const owner='56b6963f-ae33-4649-a388-63e11e8b99bc';
const profile={permissionId:'fixture-drive',displayName:'測試 Drive'};
const tabName=index=>'角色資料分頁 '+String(index).padStart(2,'0');
const card={
  id:'character-fixture',kind:'character',title:'測試角色',parent:null,body:'',fields:[],assets:[],links:[],
  character_data:{blocks_version:3,pagesVersion:1,basePageTitle:'主要資料',wardrobePage:true,
    basic:{name:'測試角色'},basicBlock:{id:'basic:character-fixture',enabled:false},
    // Keep the resize target's column clear: the editor rejects overlapping resize patches.
    componentLayouts:{alias:{x:0,y:0,w:12,fixed:true},
      ...Object.fromEntries(Array.from({length:24},(_,i)=>['text-'+i,{x:12,y:0,w:24,fixed:true}]))},
    sections:[{id:'basic-fixture',type:'group',title:'',showTitle:false,pageRoot:true,contents:[
      {id:'alias',type:'key_value',title:'簡介',keyValues:[{id:'alias-field',key:'別名',value:'旅人'}]},
      ...Array.from({length:24},(_,i)=>({id:'text-'+i,type:'rich_text',title:'內容 '+i,richText:'角色背景。'.repeat(600)})),
    ]}],
    tabs:Array.from({length:17},(_,i)=>({id:'page-'+i,title:tabName(i),sections:[]})),
    wardrobe:{outfits:[{id:'outfit',name:'測試套裝',assetIds:[]}],selectedOutfitId:'outfit'}},
};
const items=[card,{...card,id:'world-fixture',kind:'world',title:'測試世界',character_data:undefined},
  ...Array.from({length:123},(_,i)=>({...card,id:'other-'+i,title:'角色副卡 '+i,character_data:undefined}))];
const savedAt='2026-12-08T00:00:00.000Z';
const rows=new Map(items.map(item=>[item.id,{schema:1,id:'v-'+item.id,parents:[],savedAt,item}]));
const browser=await engines[engine].launch(engine==='chromium'
  ?{args:['--no-sandbox'],executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
const widths=[[1366,850],[1180,820],[820,1180],[390,844]];

async function fixture(context,dir,latency=0,sharedFiles=new Map(rows),sharedAttachments=new Map()){
  const requests=[];
  const changeTokens=new Map();
  const state={revoked:false,temporary:false,publicationOutage:false,external:false,files:sharedFiles,attachments:sharedAttachments,deleteFailures:new Set()};
  const {publication}=await import(pathToFileURL(join(dir,'..','api/public-character-card.js')).href);
  const multipartBodies=new Map();
  if(engine==='webkit'){
    // The WebKit inspector can omit Blob request bodies from Playwright routing.
    // Capture the actual synthetic multipart payload without changing the upload body.
    await context.exposeFunction('fictioFixtureUpload',(id,body)=>{multipartBodies.set(id,body);});
    await context.addInitScript(()=>{
      const request=window.fetch.bind(window);
      window.fetch=async (url,options)=>{
        if(url instanceof URL&&url.hostname==='www.googleapis.com'&&url.pathname.startsWith('/upload/')&&
          options?.method==='POST'&&options.body instanceof Blob){
          const id=crypto.randomUUID();
          await window.fictioFixtureUpload(id,await options.body.text());
          const headers=new Headers(options.headers);
          headers.set('X-Fictio-Fixture-Upload',id);
          return request(url,{...options,headers});
        }
        return request(url,options);
      };
    });
  }
  await context.addInitScript(owner=>{
    const encode=value=>btoa(JSON.stringify(value)).replace(/=+$/,'');
    const exp=Math.floor(Date.now()/1000)+3600;
    const user={id:owner,email:'ordo@example.test'};
    const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:owner,exp,iat:exp-3600})+'.abcd';
    const accountKey='ordo-fictio-account';
    if(!localStorage.getItem(accountKey))
      localStorage.setItem(accountKey,JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:exp,user}));
  },owner);
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    const cors={'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,DELETE'};
    const json=(body,status=200)=>route.fulfill({status,json:body,headers:cors});
    if(req.method()==='OPTIONS')return json({});
    if(url.host==='fictio.test'){
      if(url.pathname==='/api/drive-connection'){
        const {operation}=req.postDataJSON();
        requests.push(operation==='status'?'binding-status':'binding');
        if(latency)await delay(latency);
        const binding={id:'fixture-binding',profile};
        if(state.temporary&&operation!=='status')return json({error:'network',binding},503);
        if(state.revoked&&operation!=='status')return json({error:'reauthorize',binding},409);
        return json({owner,binding,access:{token:'fixture',expiresAt:Date.now()+3600_000}});
      }
      if(url.pathname==='/api/public-character-card'){
        requests.push('publication');
        if(state.publicationOutage)return json({error:'unavailable'},503);
        if(latency)await delay(latency);
        const body=req.postDataJSON();
        try{
          const result=await publication({operation:body.operation,slug:body.slug,body,ownerId:owner,
            rpc:async action=>action==='status'?{}:true,
            drive:async()=>{if(latency)await delay(latency);return {user:profile};}});
          return json(result);
        }catch(error){return json({error:error.message},error.status??500);}
      }
      const path=join(dir,url.pathname==='/'?'index.html':url.pathname);
      try{return route.fulfill({path,body:await readFile(path)});}catch{return route.fulfill({status:404});}
    }
    if(url.host.endsWith('supabase.co')){
      if(url.pathname.endsWith('/read_public_character_card'))return json(card);
      requests.push('ORDO');
      if(latency)await delay(latency);
      return json({id:owner,email:'ordo@example.test'});
    }
    if(url.hostname==='www.googleapis.com'){
      if(latency)await delay(latency);
      const live=()=>new Map([...state.files].filter(([,row])=>!state.external||row.item.id!=='other-0'));
      const metadata=([id,row])=>({id,version:'1',
        appProperties:{fictioRecord:'1',fictioRevision:row.id,fictioItem:row.item.id},
        description:JSON.stringify({...row,item:{...row.item,character_data:undefined,project:undefined}})});
      const token=()=>{
        const key=randomUUID();
        changeTokens.set(key,live());
        return key;
      };
      if(url.pathname.endsWith('/startPageToken')){
        requests.push('cursor');
        return json({startPageToken:token()});
      }
      if(url.pathname.endsWith('/changes')){
        requests.push('changes');
        const previous=changeTokens.get(url.searchParams.get('pageToken'));
        if(!previous)return json({},410);
        const current=live();
        const changes=[...current].filter(([id,row])=>row!==previous.get(id))
          .map(entry=>({fileId:entry[0],file:metadata(entry)}));
        for(const id of previous.keys())if(!current.has(id))changes.push({fileId:id,removed:true});
        return json({changes,newStartPageToken:token()});
      }
      if(url.pathname.endsWith('/about')){requests.push('identity');return json({user:profile});}
      if(url.pathname.endsWith('/generateIds')){
        requests.push('reserve');
        return json({ids:Array.from({length:Number(url.searchParams.get('count'))||1},()=>randomUUID())});
      }
      if(req.method()==='DELETE'){
        const id=url.pathname.split('/').at(-1);
        requests.push('delete');
        if(state.deleteFailures.has(id))return json({},503);
        return route.fulfill({status:state.files.delete(id)?204:404,headers:cors});
      }
      if(url.pathname.includes('/upload/')&&req.method()==='POST'){
        requests.push('write');
        const bodyId=req.headers()['x-fictio-fixture-upload'];
        const body=req.postData()??multipartBodies.get(bodyId);
        const binary=req.postDataBuffer();
        multipartBodies.delete(bodyId);
        if(state.writeFailure)return json({},503);
        assert.ok(body,'模擬 Drive 未取得上傳內容');
        const parts=[...body.matchAll(/Content-Type: application\/json(?:; charset=UTF-8)?\r\n\r\n([^\r\n]+)/g)];
        const metadata=JSON.parse(parts[0][1]);
        if(metadata.appProperties?.fictioMapEnvironment==='1'){
          assert.ok(binary);
          const start=binary.indexOf(Buffer.from('Content-Type: application/gzip\r\n\r\n'))+'Content-Type: application/gzip\r\n\r\n'.length;
          const stop=binary.lastIndexOf(Buffer.from('\r\n--'));
          const data=binary.subarray(start,stop),id=metadata.id??randomUUID();
          state.attachments.set(id,{metadata,data});
          return json({id,version:'1'});
        }
        const record=JSON.parse(parts[1][1]);
        const id=metadata.id??randomUUID();
        if(state.files.has(id))return json({},409);
        state.files.set(id,record);
        return json({id,version:'1'});
      }
      if(url.pathname.endsWith('/files')){
        requests.push('index');
        const q=url.searchParams.get('q')??'';
        if(q.includes('fictioMapEnvironment')){
          const digest=q.match(/fictioDigest' and value = '([^']+)'/)?.[1],work=q.match(/fictioItem' and value = '([^']+)'/)?.[1];
          return json({files:[...state.attachments].filter(([,v])=>v.metadata.appProperties.fictioDigest===digest&&v.metadata.appProperties.fictioItem===work).map(([id,v])=>({id,size:String(v.data.length),appProperties:v.metadata.appProperties}))});
        }
        const offset=Number(url.searchParams.get('pageToken')??0);
        const limit=Number(url.searchParams.get('pageSize')??100);
        const requestedRevision=url.searchParams.get('q')?.match(/fictioRevision' and value = '([^']+)'/)?.[1];
        const versions=[...state.files].filter(([,row])=>(!state.external||row.item.id!=='other-0')&&
          (!requestedRevision||row.id===requestedRevision));
        const files=versions.slice(offset,offset+limit).map(metadata);
        return json({files,...(offset+limit<versions.length?{nextPageToken:String(offset+limit)}:{})});
      }
      const id=url.pathname.split('/').at(-1);
      if(url.searchParams.get('fields')&&state.files.has(id)){
        const row=state.files.get(id);
        return json({id,version:'1',appProperties:{fictioRevision:row.id,fictioItem:row.item.id}});
      }
      if(state.attachments.has(id)){requests.push('environment-body');return route.fulfill({status:200,body:state.attachments.get(id).data,headers:cors,contentType:'application/gzip'});}
      requests.push('body');
      return json(state.files.get(id)??{},state.files.has(id)?200:404);
    }
    return route.fulfill({status:200,body:''});
  });
  return {requests,state};
}

const settled=page=>page.waitForFunction(()=>Array.from(document.querySelectorAll('.work-browser-items'))
  .some(node=>node.getBoundingClientRect().height>0));
const work=(page,name)=>page.locator('.work-list-link').filter({has:page.getByText(name,{exact:true})});
const openWork=(page,name='測試角色')=>work(page,name).click();
const readyCard=page=>page.waitForFunction(()=>Boolean(document.querySelector('.character-tabbar button')));

// Panel visibility must preserve the paper position, zoom and scroll at each viewport.
async function checkNotePanels(dir){
  const context=await browser.newContext({viewport:{width:1366,height:850},hasTouch:true});
  try{
    await fixture(context,dir);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(origin+'/#note');
    await settled(page);
    await page.getByRole('button',{name:'建立',exact:true}).click();
    await page.getByRole('button',{name:'建立空白筆記',exact:true}).click();
    const bench=page.locator('.note-workbench');
    const left=bench.locator('[data-workspace-left]');
    const tools=bench.locator('.character-tools-panel');
    const canvas=bench.locator('.character-content-scroll');
    await left.waitFor();
    await tools.getByRole('button',{name:'表格',exact:true}).click();
    await canvas.locator('.note-table').waitFor();
    const ids=()=>canvas.locator('[data-component-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.componentId));
    const expected=await ids();
    assert.ok(expected.length>0);
    const right=bench.locator('[data-workspace-right]');
    const snapshot=()=>canvas.evaluate(n=>{
      const rect=element=>{const {x,y,width,height}=element.getBoundingClientRect();return {x,y,width,height};};
      return {canvas:rect(n),paper:rect(n.querySelector('.character-canvas-stage')),
        header:rect(document.querySelector('.shared-workspace-header')),
        tools:rect(document.querySelector('.note-context-toolbar')),
        left:n.scrollLeft,top:n.scrollTop};
    });
    const check=async(leftOpen,rightOpen,previous)=>{
      assert.equal(await bench.getAttribute('data-left'),String(leftOpen));
      assert.equal(await bench.getAttribute('data-right'),String(rightOpen));
      assert.deepEqual(await ids(),expected);
      assert.equal(await page.getByRole('button',{name:'編輯內容',exact:true}).count(),0);
      const bounds=await snapshot();
      assert.ok(bounds.canvas.width>200&&bounds.canvas.height>0,JSON.stringify(bounds));
      if(previous)assert.deepEqual(bounds,previous);
      if(leftOpen){
        assert.equal(Math.round((await tools.boundingBox()).width),260);
        assert.ok(await tools.locator('.note-flat-tabs button').evaluateAll(nodes=>
          nodes.every(n=>n.scrollWidth<=n.clientWidth+1)));
      }
      return bounds;
    };
    const wide=await check(true,false);
    await right.click();await check(true,true,wide);
    await left.click();await check(false,true,wide);
    await right.click();await check(false,false,wide);
    await left.click();await check(true,false,wide);

    for(const [width,height] of [[820,1180],[390,844]]){
      await page.setViewportSize({width,height});
      await canvas.evaluate(n=>{
        n.canvasZoomBy(1.2);
        n.scrollLeft=25;
        n.scrollTop=70;
      });
      const narrow=await check(true,false);
      assert.equal(narrow.top,70);
      await right.tap();await check(false,true,narrow);
      await right.tap();await check(false,false,narrow);
      await left.tap();await check(true,false,narrow);
    }
    await page.setViewportSize({width:1180,height:820});
    await check(true,false);
    console.log('筆記側欄開合、畫布及連續縮放通過');
  }finally{await context.close();}
}

// Exercise the real geometry pointer handlers and saved shape state, not just container dimensions.
async function checkNoteGeometry(dir){
 const context=await browser.newContext({viewport:{width:1366,height:850},hasTouch:true});
 try{
  await fixture(context,dir);const page=await context.newPage();page.setDefaultTimeout(8000);
  await page.goto(origin+'/#note');await settled(page);
  await page.getByRole('button',{name:'建立',exact:true}).click();
  await page.getByRole('button',{name:'建立空白筆記',exact:true}).click();
  const bench=page.locator('.note-workbench'),tools=bench.locator('.character-tools-panel');
  await tools.getByRole('button',{name:'圖形',exact:true}).click();
  await tools.getByRole('button',{name:'幾何圖',exact:true}).click();
  const view=page.locator('.note-geometry-canvas'),host=page.locator('.note-component').filter({has:view});
  await view.waitFor();await view.scrollIntoViewIfNeeded();
  const state=()=>host.evaluate(n=>n.noteGeometryState());
  const cmd=(k,v)=>host.evaluate((n,[k,v])=>n.noteGeometryCommand(k,v),[k,v]);
  const point=async(x,y)=>view.evaluate((n,p)=>{const pos=new DOMPoint(...p).matrixTransform(n.getScreenCTM());return {x:pos.x,y:pos.y};},[x,y]);
  const drag=async(a,b)=>{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:5});await page.mouse.up();};
  await cmd('snapAll',false);
  await tools.locator('.note-geometry-tools').getByRole('button',{name:'直線',exact:true}).click();
  // Tool selection survives closing the tool panel (including the narrow layout).
  await bench.locator('[data-workspace-left]').click();
  assert.equal((await state()).tool,'line');
  await drag(await point(20,20),await point(55,50));
  assert.equal(await view.locator('[data-note-shape]').count(),1);
  const first=(await state()).style.points;
  const handle=await view.locator('[data-geometry-resize="e"]').boundingBox();
  const resizeStart={x:handle.x+handle.width/2,y:handle.y+handle.height/2};
  const dx=(await point(10,0)).x-(await point(0,0)).x;
  await drag(resizeStart,{x:resizeStart.x+dx,y:resizeStart.y});
  const next=(await state()).style.points;
  assert.ok(next[1][0]>first[1][0]+5);assert.ok(Math.abs(next[1][1]-first[1][1])<.5);
  assert.equal(await view.locator('[data-geometry-resize]').count(),8);
  await cmd('tool','node');assert.equal(await view.locator('[data-note-point]').count(),2);
  const toolbar=page.locator('.note-geometry-toolbar');
  await toolbar.getByRole('button',{name:'吸附',exact:true}).click();
  await toolbar.getByRole('button',{name:'啟用全部',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  const right=bench.locator('[data-workspace-right]');
  if(await right.getAttribute('aria-expanded')==='false')await right.click();
  const layers=bench.locator('.note-geometry-layers');
  assert.equal(await layers.locator('input,select').count(),0);
  const frame=view.locator('xpath=ancestor::*[contains(@class,"character-editor-component")][1]');
  assert.equal(await frame.evaluate(n=>getComputedStyle(n).outlineStyle),'none');
  const row=layers.locator('.note-geometry-layer-row');
  await row.getByRole('button',{name:'隱藏：直線'}).click();
  assert.equal(await view.locator('[data-note-shape]').count(),0);
  await row.getByRole('button',{name:'顯示：直線'}).click();
  await row.getByRole('button',{name:'鎖定：直線'}).click();
  assert.equal(await view.locator('[data-note-point]').count(),0);
  await row.getByRole('button',{name:'解鎖：直線'}).click();
  const openActions=async index=>{
    await row.nth(index).getByRole('button',{name:'直線的圖層操作'}).click();
    return layers.locator('.work-actions-menu:popover-open');
  };
  await (await openActions(0)).getByRole('button',{name:'複製',exact:true}).click();
  assert.equal(await view.locator('[data-note-shape]').count(),2);
  const points=await view.locator('[data-note-shape] line').evaluateAll(lines=>lines.map(n=>n.getAttribute('x1')));
  await (await openActions(0)).getByRole('button',{name:'移至上層',exact:true}).click();
  assert.deepEqual(await view.locator('[data-note-shape] line').evaluateAll(lines=>lines.map(n=>n.getAttribute('x1'))),points.reverse());
  await (await openActions(0)).getByRole('button',{name:'刪除',exact:true}).click();
  assert.equal(await view.locator('[data-note-shape]').count(),1);
  await layers.getByRole('button',{name:'刪除整組幾何圖形',exact:true}).click();
  await page.getByRole('dialog').getByRole('heading',{name:'刪除整組幾何圖形？'}).waitFor();
  await page.getByRole('dialog').getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await view.locator('[data-note-shape]').count(),1);
  const top=await page.locator('.note-context-toolbar').boundingBox();
  const paper=await bench.locator('.character-canvas-stage').boundingBox();
  await bench.locator('.character-placement-grid[data-page-grid]').click({position:{x:380,y:20}});
  await toolbar.waitFor({state:'detached'});
  assert.deepEqual(await page.locator('.note-context-toolbar').boundingBox(),top);
  assert.deepEqual(await bench.locator('.character-canvas-stage').boundingBox(),paper);
  const p=await point(30,20+(30-20)*(50-20)/(next[1][0]-20));
  await page.mouse.click(p.x,p.y);
  await toolbar.waitFor();
  assert.deepEqual(await bench.locator('.character-canvas-stage').boundingBox(),paper);
  assert.equal(await frame.evaluate(n=>getComputedStyle(n).outlineStyle),'none');
  await page.setViewportSize({width:390,height:844});
  if(await right.getAttribute('aria-expanded')==='true')await right.tap();
  const mobilePaper=await bench.locator('.character-canvas-stage').boundingBox();
  const mobilePoint=await point(30,20+(30-20)*(50-20)/(next[1][0]-20));
  await page.touchscreen.tap(mobilePoint.x,mobilePoint.y);
  assert.equal(await right.getAttribute('aria-expanded'),'false');
  await right.tap();
  assert.deepEqual(await bench.locator('.character-canvas-stage').boundingBox(),mobilePaper);
  await row.getByRole('button',{name:'直線的圖層操作'}).tap();
  await layers.locator('.work-actions-menu:popover-open').getByRole('button',{name:'複製',exact:true}).tap();
  assert.equal(await view.locator('[data-note-shape]').count(),2);
  console.log('幾何新增、指標縮放、節點、吸附、圖層、刪除確認與固定頂欄通過');
 }finally{await context.close();}
}

async function checkSharedShell(dir){
  const context=await browser.newContext({viewport:{width:1366,height:850},hasTouch:true});
  try{
    await fixture(context,dir);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const nav=page.locator('#site-navigation');
    const navToggle=page.locator('#navigation-toggle');
    const trigger=page.locator('#account-menu-toggle');
    const menu=page.locator('#account-menu');
    const waitForClosed=async()=>{
      await menu.waitFor({state:'hidden'});
      assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    };
    const checkMenu=async()=>{
      await trigger.tap();
      await menu.waitFor();
      assert.equal(await trigger.getAttribute('aria-expanded'),'true');
      const button=await trigger.boundingBox(), panel=await menu.boundingBox();
      const {width,height}=page.viewportSize();
      assert.ok(panel.x>=0&&panel.x+panel.width<=width&&panel.y+panel.height<=height);
      assert.ok(Math.abs(panel.x+panel.width-button.x-button.width)<=1);
      assert.ok(panel.y>=button.y+button.height);
      await menu.getByText('ORDO 已登入',{exact:true}).waitFor();
      await menu.getByText('Google Drive 連線正常',{exact:true}).waitFor();
    };
    await page.goto(origin+'/#home');
    await settled(page);
    await waitForClosed();
    assert.equal(await page.locator('#status').textContent(),'');
    assert.equal(await page.locator('#notification').textContent(),'');
    await checkMenu();
    await page.keyboard.press('Escape');
    await waitForClosed();
    assert.ok(await trigger.evaluate(button=>button===document.activeElement));
    await checkMenu();
    await page.touchscreen.tap(2,2);
    await waitForClosed();

    // Keep the same page and session while moving in both directions across the breakpoint.
    const sizes=[[1180,820],[1000,570],[851,500],[850,500],[820,1180],[700,520],[600,420],[507,420],[390,844],[320,400],[650,430],[850,500],[851,500],[1180,820],[1366,850]];
    await checkMenu();
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await waitForClosed();
      const narrow=width<=850;
      await nav.waitFor({state:narrow?'hidden':'visible'});
      if(narrow)await navToggle.tap();
      const layout=await nav.evaluate(node=>{
        const bounds=node.getBoundingClientRect();
        const rows=[...node.children].filter(child=>child.getClientRects().length);
        const boxes=rows.map(child=>child.getBoundingClientRect());
        const settings=node.querySelector('a[href="#settings"]');
        node.scrollTop=node.scrollHeight;
        return {
          singleColumn:boxes.every((box,i)=>box.left>=bounds.left&&box.right<=bounds.right&&
            (i===0||box.top>=boxes[i-1].bottom-0.5))&&boxes.every(box=>box.left===boxes[0].left),
          groups:rows.filter(child=>child.classList.contains('nav-label')).map(child=>child.textContent),
          horizontallyContained:node.scrollWidth===node.clientWidth,
          settingsReachable:settings.getBoundingClientRect().bottom<=bounds.bottom,
          scrollable:node.scrollHeight>node.clientHeight&&node.scrollTop>0,
        };
      });
      assert.ok(layout.singleColumn&&layout.horizontallyContained&&layout.settingsReachable,JSON.stringify({width,height,layout}));
      assert.deepEqual(layout.groups,['創作','資源','管理']);
      if(height<=500)assert.ok(layout.scrollable,JSON.stringify({width,height,layout}));
      await navToggle.tap();
      await nav.waitFor({state:'hidden'});
      assert.equal(await navToggle.getAttribute('aria-expanded'),'false');
      if(!narrow)await navToggle.tap();
      await checkMenu();
    }
    await menu.getByRole('link',{name:'帳號與設定'}).tap();
    await page.getByRole('heading',{name:'帳號與設定'}).waitFor();
    await waitForClosed();
    await checkMenu();
    await page.evaluate(()=>{location.hash='character';});
    await page.getByRole('heading',{name:'角色卡',exact:true}).waitFor();
    await waitForClosed();
    await checkMenu();
    await page.getByRole('button',{name:'測試角色',exact:true}).focus();
    await page.keyboard.press('Enter');
    await readyCard(page);
    await waitForClosed();
    console.log('共用導覽及帳號面板通過同一頁面 15 次縮放、觸控關閉、鍵盤關閉及路由切換');
  }finally{await context.close();}
}

async function checkPersistentDrive(dir){
  const context=await browser.newContext({viewport:{width:1366,height:850}});
  try{
    const {state,requests}=await fixture(context,dir);
    state.publicationOutage=true;
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(origin+'/#character');
    await settled(page);
    await work(page,'測試角色').waitFor();
    assert.ok(!requests.includes('publication'));
    assert.equal(await page.evaluate(owner=>localStorage.getItem('fictio-drive:'+owner),owner),null);
    state.temporary=true;
    await page.goto(origin+'/#settings');
    await page.reload();
    const settings=page.locator('#app');
    await settings.locator('.settings-row').filter({has:page.getByRole('heading',{name:'Google Drive',exact:true})}).getByText('測試 Drive',{exact:true}).waitFor();
    const retry=settings.getByRole('button',{name:'檢查 Drive 連線',exact:true});
    await retry.waitFor();
    await settings.locator('.settings-connection[data-state="network"]').getByText('需要處理',{exact:true}).waitFor();
    const authorize=settings.getByRole('button',{name:'重新授權 Drive',exact:true});
    assert.equal(await authorize.count(),0);
    const trigger=page.locator('#account-menu-toggle');
    const notice=page.locator('#notification');
    assert.ok((await trigger.getAttribute('aria-label')).includes('Drive 需要處理'));
    await page.clock.install();
    await page.clock.fastForward(4100);
    assert.ok(await page.locator('#status').textContent());
    state.temporary=false;
    await retry.click();
    await settings.locator('.settings-connection[data-state="connected"]').getByText('已連線',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('#notification').textContent==='Google Drive 已恢復連線');
    assert.equal(await page.locator('#status').textContent(),'');
    await page.clock.fastForward(4100);
    assert.equal(await notice.textContent(),'');
    state.revoked=true;
    await page.reload();
    await authorize.waitFor();
    await settings.locator('.settings-connection[data-state="reauthorize"]').getByText('授權失效',{exact:true}).waitFor();
    await settings.locator('.settings-row').filter({has:page.getByRole('heading',{name:'Google Drive',exact:true})}).getByText('測試 Drive',{exact:true}).waitFor();
    state.revoked=false;
    await page.goto(origin+'/#settings/drive-return');
    await page.reload();
    await settings.locator('.settings-connection[data-state="connected"]').getByText('已連線',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('#notification').textContent==='Google Drive 綁定已確認');
    await page.clock.fastForward(4100);
    assert.equal(await notice.textContent(),'');
    assert.equal(await page.locator('#status').textContent(),'');
    console.log('Drive 持久綁定與公開服務隔離通過');
  }finally{await context.close();}
}

async function trashFromList(page,title){
  await page.getByRole('button',{name:title+'的更多操作'}).click();
  await page.getByRole('button',{name:'移至垃圾桶',exact:true}).click();
  await work(page,title).waitFor({state:'hidden'});
}
async function waitFor(test){
  for(let attempt=0;attempt<100;attempt++){
    if(test())return;
    await delay(50);
  }
  assert.ok(test(),'模擬 Drive 未達到預期狀態');
}

async function checkWorkspaceSync(dir){
  const context=await browser.newContext({viewport:{width:820,height:650},hasTouch:true});
  const {state,requests}=await fixture(context,dir,75);
  function history(id,title,kind='novel',parent=null){
    for(let index=0;index<4;index++){
      const key=id+'-'+index;
      state.files.set(key,{schema:1,id:key,parents:index?[id+'-'+(index-1)]:[],savedAt,
        item:{id,kind,parent,title,body:'',fields:[],links:[],assets:[],deleted:kind==='novel'}});
    }
  }
  history('cleanup-root','待永久刪除小說');
  history('cleanup-child','待刪除章節','chapter','cleanup-root');
  const page=await context.newPage();
  page.on('dialog',dialog=>void dialog.accept());
  page.setDefaultTimeout(8000);
  try{
    await page.goto(origin+'/#character');
    await settled(page);
    await delay(150);
    let offset=requests.length;
    await page.reload();
    await settled(page);
    assert.ok(requests.slice(offset).includes('binding'),'快取只在取得已驗證的綁定後啟用');
    await delay(150);
    assert.ok(requests.slice(offset).includes('changes'),'有效快取由變更記錄核對');
    assert.ok(!requests.slice(offset).includes('index'),'暖啟動不重新列出全部版本');
    state.writeFailure=true;
    await trashFromList(page,'測試角色');
    assert.ok(![...state.files.values()].some(row=>row.item.id===card.id&&row.item.deleted));
    assert.ok(!/同步中/.test(await page.locator('#status').textContent()));
    await page.close();
    const reopened=await context.newPage();
    reopened.on('dialog',dialog=>void dialog.accept());
    reopened.setDefaultTimeout(8000);
    await reopened.goto(origin+'/#trash');
    await reopened.getByRole('heading',{name:'測試角色',exact:true}).waitFor();
    const peer=await context.newPage();
    await peer.goto(origin+'/#trash');
    await peer.getByRole('heading',{name:'測試角色',exact:true}).waitFor();
    state.writeFailure=false;
    await waitFor(()=>[...state.files.values()].some(row=>row.item.id===card.id&&row.item.deleted));
    await reopened.waitForFunction(()=>document.querySelector('#account-menu-toggle').dataset.syncState==='');
    const trashCard=reopened.locator('.panel').filter({has:reopened.getByRole('heading',{name:'測試角色',exact:true})});
    await trashCard.getByRole('button',{name:'還原',exact:true}).click();
    await trashCard.waitFor({state:'hidden'}).catch(async error=>{
      console.error('restore fixture',await reopened.locator('#status').textContent(),await reopened.locator('#sync-indicator').textContent(),requests.slice(-18));
      throw error;
    });
    await waitFor(()=>[...state.files.values()].some(row=>row.item.id===card.id&&row.item.deleted===false));
    assert.equal([...state.files.values()].filter(row=>row.item.id===card.id&&row.item.deleted).length,1);
    state.deleteFailures.add('cleanup-child-1');
    const purge=reopened.locator('.panel').filter({has:reopened.getByRole('heading',{name:'待永久刪除小說',exact:true})});
    await purge.getByRole('button',{name:'永久刪除',exact:true}).click();
    await purge.getByRole('button',{name:'重試永久刪除',exact:true}).waitFor();
    assert.ok(state.files.has('cleanup-child-1'));
    assert.ok(state.files.has('cleanup-root-3'));
    assert.ok([...state.files.values()].some(row=>row.item.id==='cleanup-root'&&row.item.purgePending));
    state.deleteFailures.clear();
    await reopened.reload();
    await waitFor(()=>[...state.files.values()].some(row=>row.item.id==='cleanup-root'&&row.item.purged&&!row.item.purgePending));
    await purge.waitFor({state:'hidden'});
    assert.ok(![...state.files.values()].some(row=>row.item.id==='cleanup-child'));
    assert.equal([...state.files.values()].filter(row=>row.item.id==='cleanup-root').length,1);
    console.log(engine+' 快取重新整理、分頁重開、同步排程、垃圾桶還原及部分刪除自動接續通過');
  }finally{await context.close();}
}

async function checkTwoDevices(dir){
  const [first,second]=await Promise.all([browser.newContext(),browser.newContext()]);
  try{
    const shared=new Map(rows);
    await Promise.all([fixture(first,dir,60,shared),fixture(second,dir,60,shared)]);
    const [a,b]=await Promise.all([first.newPage(),second.newPage()]);
    await Promise.all([a,b].map(async page=>{
      await page.goto(origin+'/#character');
      await settled(page);
    }));
    const rename=async(page,title)=>{
      page.once('dialog',dialog=>void dialog.accept(title));
      await page.getByRole('button',{name:'測試角色的更多操作'}).click();
      await page.getByRole('button',{name:'重新命名',exact:true}).click();
      await work(page,title).waitFor();
    };
    const titles=['裝置 A 版本','裝置 B 版本'];
    await Promise.all([rename(a,titles[0]),rename(b,titles[1])]);
    await waitFor(()=>titles.every(title=>[...shared.values()].some(row=>row.item.title===title)));
    const heads=[...shared.values()].filter(row=>titles.includes(row.item.title));
    assert.deepEqual(heads.map(row=>row.parents),[['v-character-fixture'],['v-character-fixture']]);
    const delta=a.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/changes'));
    await a.reload();
    await delta;
    await settled(a);
    await a.locator('.work-list-link').filter({hasText:/裝置 [AB] 版本/}).click();
    await a.getByText(/有多個裝置儲存了不同版本|目前作品有來自其他裝置的版本/).waitFor();
    await b.goto(origin+'/#novel');
    await b.goto(origin+'/#character');
    await work(b,'角色副卡 2').waitFor();
    b.on('dialog',dialog=>void dialog.accept());
    await second.setOffline(true);
    await trashFromList(b,'角色副卡 2');
    assert.ok(![...shared.values()].some(row=>row.item.id==='other-2'&&row.item.deleted));
    await second.setOffline(false);
    await waitFor(()=>[...shared.values()].some(row=>row.item.id==='other-2'&&row.item.deleted));
    console.log('獨立瀏覽器工作階段保留衝突版本，斷線操作與恢復同步通過');
  }finally{await Promise.all([first.close(),second.close()]);}
}

async function benchmark(dir){
  const results=[];
  for(let n=0;n<5;n++){
    const context=await browser.newContext({viewport:{width:1366,height:850}});
    const {requests,state}=await fixture(context,dir,80);
    for(let index=0;index<8;index++){
      const id='bench-trash-'+index;
      state.files.set(id,{schema:1,id,parents:index?['bench-trash-'+(index-1)]:[],savedAt,
        item:{id:'bench-trash',kind:'novel',parent:null,title:'刪除效能測試',body:'',fields:[],links:[],assets:[],deleted:true}});
    }
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const sample=async(name,action)=>{
      const start=performance.now();
      const offset=requests.length;
      await action();
      results.push({name,ms:Math.round(performance.now()-start),requests:requests.slice(offset)});
    };
    page.on('dialog',dialog=>void dialog.accept());
    await sample('cold',async()=>{await page.goto(origin+'/#character');await settled(page);});
    await delay(160);
    for(let i=0;i<3;i++){
      await sample('reload',async()=>{await page.reload();await settled(page);});
      await delay(160);
    }
    await sample('open',async()=>{await openWork(page);await readyCard(page);});
    await sample('switch',async()=>{
      await page.getByRole('button',{name:'返回作品清單'}).click();
      await openWork(page,'角色副卡 1');await readyCard(page);
    });
    await page.goto(origin+'/#character');
    await work(page,'角色副卡 2').waitFor();
    await sample('trash',()=>trashFromList(page,'角色副卡 2'));
    await waitFor(()=>[...state.files.values()].some(row=>row.item.id==='other-2'&&row.item.deleted));
    await page.waitForFunction(()=>!document.querySelector('#account-menu-toggle').dataset.syncState);
    await page.goto(origin+'/#trash');
    const purge=page.locator('.panel').filter({has:page.getByRole('heading',{name:'刪除效能測試',exact:true})});
    await sample('purge',async()=>{
      await purge.getByRole('button',{name:'永久刪除',exact:true}).click();
      await purge.waitFor({state:'hidden'});
      assert.equal([...state.files.values()].filter(row=>row.item.id==='bench-trash').length,1);
    });
    await context.close();
  }
  const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
  return Object.fromEntries(['cold','reload','open','switch','trash','purge'].map(name=>{
    const matches=results.filter(value=>value.name===name);
    return [name,{ms:median(matches.map(value=>value.ms)),requests:median(matches.map(value=>value.requests.length)),
      first:matches[0].requests}];
  }));
}

async function checkTabs(page,{scrollBody=false}={}){
  const tabs=page.getByRole('navigation',{name:'角色卡分頁'});
  if(scrollBody){
    await tabs.evaluate(nav=>{
      const workbench=nav.parentElement.previousElementSibling;
      const body=workbench.querySelector('.character-content-scroll')??workbench;
      const fixture=document.createElement('div');
      fixture.dataset.browserScrollFixture='true';fixture.setAttribute('aria-hidden','true');
      fixture.style.height='1200px';body.append(fixture);
    });
  }
  const measure=await tabs.evaluate(nav=>{
    const bar=nav.parentElement;
    const body=bar.previousElementSibling.querySelector('.character-content-scroll')??bar.previousElementSibling;
    const rect=bar.getBoundingClientRect(),editor=bar.parentElement,workbench=bar.previousElementSibling;
    return {
      width:innerWidth,height:innerHeight,right:rect.right,bottom:rect.bottom,client:nav.clientWidth,
      scrollWidth:nav.scrollWidth,oneRow:new Set([...nav.children].map(tab=>Math.round(tab.getBoundingClientRect().top))).size===1,
      bodyHeight:body.clientHeight,bodyScroll:body.scrollHeight,bodyOverflow:getComputedStyle(body).overflowY,barTop:rect.top,
      editorTop:editor.getBoundingClientRect().top,editorHeight:editor.getBoundingClientRect().height,editorMinHeight:getComputedStyle(editor).minHeight,editorDisplay:getComputedStyle(editor).display,
      workbenchHeight:workbench.getBoundingClientRect().height,workbenchMinHeight:getComputedStyle(workbench).minHeight,workbenchFlex:getComputedStyle(workbench).flex,windowScrollY:scrollY,
      shellTop:document.querySelector('.shell')?.getBoundingClientRect().top,shellHeight:document.querySelector('.shell')?.getBoundingClientRect().height,
      contentTop:document.querySelector('.content')?.getBoundingClientRect().top,contentHeight:document.querySelector('.content')?.getBoundingClientRect().height,
      appTop:document.querySelector('#app')?.getBoundingClientRect().top,appHeight:document.querySelector('#app')?.getBoundingClientRect().height,
    };
  });
  assert.ok(measure.oneRow,JSON.stringify(measure));
  assert.ok(measure.scrollWidth>measure.client,JSON.stringify(measure));
  assert.ok(measure.right<=measure.width+1&&measure.bottom<=measure.height+1&&measure.height-measure.bottom<40,JSON.stringify(measure));
  assert.ok(measure.bodyHeight>measure.height/3,JSON.stringify(measure));
  const scroll=await tabs.evaluate(nav=>{nav.scrollLeft=nav.scrollWidth;return nav.scrollLeft;});
  assert.ok(scroll>0,JSON.stringify(measure));
  if(scrollBody){
    assert.equal(measure.bodyOverflow,'auto');
    assert.ok(measure.bodyScroll>measure.bodyHeight,JSON.stringify(measure));
    const after=await tabs.evaluate(nav=>{
      const workbench=nav.parentElement.previousElementSibling;
      const body=workbench.querySelector('.character-content-scroll')??workbench;
      body.scrollTop=500;
      return {top:nav.parentElement.getBoundingClientRect().top,scrolled:body.scrollTop};
    });
    assert.ok(after.scrolled>0);
    assert.equal(after.top,measure.barTop);
  }
}

async function checkWorkspaceHeader(header){
  const boxes=await header.evaluate(node=>{
    const bounds=node.getBoundingClientRect();
    const status=node.querySelector('.shared-workspace-center').getBoundingClientRect();
    const actions=node.querySelector('.shared-workspace-actions').getBoundingClientRect();
    return {width:bounds.width,left:bounds.left,right:bounds.right,viewport:innerWidth,
      statusCenter:(status.left+status.right)/2,actionsLeft:actions.left,actionsRight:actions.right};
  });
  assert.ok(Math.abs(boxes.width-boxes.viewport)<=1,JSON.stringify(boxes));
  assert.ok(Math.abs(boxes.statusCenter-(boxes.left+boxes.right)/2)<=1,JSON.stringify(boxes));
  assert.ok(boxes.actionsLeft>=boxes.left&&boxes.actionsRight<=boxes.right+1,JSON.stringify(boxes));
  const indicator=header.locator('.shared-save-status > .shared-save-label');
  await indicator.waitFor({state:'visible'});
  assert.equal(await indicator.count(),1,'專用工作區只應有一個共用儲存狀態');
  const status=await indicator.evaluate(node=>({
    state:node.dataset.state,text:node.textContent.trim(),color:getComputedStyle(node).color,
    dot:getComputedStyle(node,'::before').backgroundColor,display:getComputedStyle(node,'::before').display,
  }));
  assert.ok(['saved','dirty','saving','error','unavailable'].includes(status.state)&&status.text,JSON.stringify(status));
  if(status.state==='unavailable')assert.equal(status.display,'none');
  else assert.equal(status.dot,status.color,'儲存狀態圓點與文字須使用同一色階');
}

async function checkMenu(page,trigger,touch=false,outside){
  if(touch)await trigger.tap();else await trigger.click();
  const popup=page.locator('.work-actions-menu:popover-open');
  await popup.waitFor();
  const menu=await popup.evaluate(node=>{
    const bounds=node.getBoundingClientRect();
    return {left:bounds.left,top:bounds.top,right:bounds.right,bottom:bounds.bottom,width:innerWidth,height:innerHeight,
      rows:[...node.querySelectorAll('button')].map(button=>[button.getBoundingClientRect().top,getComputedStyle(button).borderLeftWidth]),
      hit:node.contains(node.getRootNode().elementFromPoint(bounds.left+10,bounds.top+10))};
  });
  assert.ok(menu.hit&&menu.left>=0&&menu.top>=0&&menu.right<=menu.width&&menu.bottom<=menu.height,JSON.stringify(menu));
  assert.ok(menu.rows.every(([y,border],i)=>border==='0px'&&(i===0||y>menu.rows[i-1][0])));
  await page.keyboard.press('Escape');
  await popup.waitFor({state:'hidden'});
  await trigger.click();
  await popup.waitFor();
  if(outside)await outside.click();
  else await page.mouse.click(1,1);
  await popup.waitFor({state:'hidden'});
}

async function checkPublicInfo(dir){
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  const requests=[],errors=[];
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());requests.push(url.href);
    if(url.hostname!=='fictio.test')return route.abort();
    let path=url.pathname.replace(/^\/+/, '');
    if(!path)path='index.html';else if(!path.includes('.'))path=path.replace(/\/$/,'')+'/index.html';
    try{return route.fulfill({path:join(dir,path),body:await readFile(join(dir,path))});}catch{return route.fulfill({status:404});}
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const slugs=['about','privacy','terms','help','data-deletion','licenses'];
  const titles=['產品介紹','隱私權政策','服務條款','使用說明與常見問題','帳號與資料刪除說明','第三方授權聲明'];
  for(let i=0;i<slugs.length;i++){
    await page.goto(origin+'/'+slugs[i]+'/');
    await page.getByRole('heading',{level:1,name:titles[i],exact:true}).waitFor();
    assert.equal(await page.title(),titles[i]+'｜FICTIO');
    assert.equal(await page.getByRole('navigation',{name:'公開資訊導覽'}).getByRole('link').count(),6);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await page.locator('script[src*="/app-"]').count(),0);
    await page.reload();await page.getByRole('heading',{level:1,name:titles[i],exact:true}).waitFor();
  }
  assert.deepEqual(errors,[]);
  assert.equal(requests.some(url=>new URL(url).pathname.startsWith('/api/')),false);
  await context.close();console.log('六個公開資訊頁面：直接進入、重新整理、匿名與行動版檢查通過');
}
async function checkWorld(dir){
  const context=await browser.newContext({viewport:{width:1366,height:850}});
  const {state}=await fixture(context,dir);
  const instrument=()=>{
    const NativeWorker=window.Worker;
    window.Worker=class extends NativeWorker{
      constructor(...args){super(...args);this.addEventListener('message',e=>{
        if(e.data?.progress)(window.mapProgress??=[]).push(e.data.progress.stage);
        const d=e.data?.drawing;
        if(d?.climate)window.environmentSummary={temperature:Array.from(d.climate.months[0].temperature.slice(0,100)),habitat:Array.from(d.natural.ecosystems.habitat.slice(0,100)),rivers:d.natural.rivers.map(r=>[r.id,r.monthly]),plateCount:d.plateCount};
      });}
    };
  };
  await context.addInitScript(instrument);
  const page=await context.newPage();
  page.setDefaultTimeout(30000);
  const action=name=>page.getByRole('button',{name,exact:true});
  try{
    await page.goto(origin+'/#world');
    await settled(page);
    await openWork(page,'測試世界');
    await page.getByRole('dialog',{name:'地圖生成器'}).waitFor();
    await action('生成').click();
    await action('人文').waitFor({timeout:120000});
    const header=page.locator('.shared-workspace-header');
    await checkWorkspaceHeader(header);
    const title=header.getByRole('heading',{name:'測試世界',exact:true});
    await checkMenu(page,action('更多操作'),false,title);
    await action('顯示').click();
    const rivers=page.getByRole('switch',{name:'河流',exact:true});
    const previous=await rivers.getAttribute('aria-checked');
    const previousKnob=await rivers.locator('.map-layer-track > span').evaluate(e=>getComputedStyle(e).transform);
    await rivers.click();
    assert.notEqual(await rivers.getAttribute('aria-checked'),previous);
    await page.waitForTimeout(200);
    assert.notEqual(await rivers.locator('.map-layer-track > span').evaluate(e=>getComputedStyle(e).transform),previousKnob);
    await action('政治圖').click();
    await action('文化圖').click();
    await action('輪廓圖').click();
    await action('關閉面板').click();
    await header.getByRole('button',{name:/月$/}).click();
    const month=page.getByRole('slider',{name:'月份'});
    await month.focus();await month.press('End');
    assert.match(await header.getByRole('button',{name:/隔年.*12/}).innerText(),/隔年/);
    await page.keyboard.press('Escape');
    await action('3D').click();
    await page.locator('canvas[aria-label="3D"][data-globe-ready="true"]').waitFor();
    await action('3D').click();
    await action('人文').click();
    await action('宗教').click();
    await action('新增').click();
    await page.getByLabel('名稱',{exact:true}).fill('星象信仰');
    await page.getByRole('dialog').last().getByRole('button',{name:'新增',exact:true}).click();
    await page.getByRole('textbox',{name:'正文',exact:true}).fill('觀察星象與曆法。');
    await action('完成編輯').click();
    await action('返回').click();
    await action('地標').click();
    await action('新增').click();
    await page.getByLabel('種類',{exact:true}).selectOption('town');
    await page.getByLabel('名稱',{exact:true}).fill('海港');
    await page.getByRole('dialog').last().getByRole('button',{name:'新增',exact:true}).click();
    await page.getByLabel('關聯條目',{exact:true}).selectOption('religions:1');
    await action('完成編輯').click();
    await action('返回').click();
    await action('國家').click();
    await action('新增').click();
    const mapCanvas=page.locator('canvas[data-global-map-canvas]');
    const points=await mapCanvas.evaluate(c=>{
      const ctx=c.getContext('2d'),rect=c.getBoundingClientRect(),pixels=ctx.getImageData(0,0,c.width,c.height).data,points=[];
      for(let y=Math.floor(c.height*.22);y<c.height*.8;y+=10)for(let x=Math.floor(c.width*.25);x<c.width*.86;x+=10){
        const i=(y*c.width+x)*4;
        if(pixels[i]===241&&pixels[i+1]===237&&pixels[i+2]===223&&points.every(p=>Math.hypot(p.x-x,p.y-y)>c.width*.09))points.push({x,y});
        if(points.length>=3)return points.map(p=>({x:rect.x+p.x/c.width*rect.width,y:rect.y+p.y/c.height*rect.height}));
      }
      return points.map(p=>({x:rect.x+p.x/c.width*rect.width,y:rect.y+p.y/c.height*rect.height}));
    });
    assert.ok(points.length>=2,'need two distinct land locations');
    await page.mouse.click(points[0].x,points[0].y);
    await page.mouse.click(points[1].x,points[1].y);
    await action('國家 1').click();
    await action('筆刷').click();
    await action('國家 2').click();
    assert.equal(await action('筆刷').getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByRole('dialog',{name:'離開編輯模式'}).count(),0);
    await action('完成編輯').click();
    await action('更多操作').click();
    await action('儲存').click();
    const saved=await Promise.race([
      (async()=>{for(let i=0;i<120;i++){
        const records=[...state.files.values()];
        const data=records.findLast(row=>row.item.project?.humanGeography?.religions?.[0]?.body)?.item.project.humanGeography;
        if(data)return data;
        await delay(100);
      }throw new Error('未取得雲端存檔回應');})(),
      page.waitForEvent('pageerror',{timeout:13000}).then(error=>{throw error;}).catch(error=>{
        if(error.name==='TimeoutError')return new Promise(()=>{});
        throw error;
      }),
    ]);
    assert.equal(saved.landmarks[0].center,null);
    assert.deepEqual(saved.religions[0].references,[{layer:'landmarks',id:1}]);
    assert.equal(saved.religions[0].body,'觀察星象與曆法。');
    assert.equal(state.attachments.size,1,'同一環境結果不重複上傳');
    const persisted=[...state.files.values()].findLast(r=>r.item.project?.humanGeography?.religions?.[0]?.body).item.project;
    assert.ok(persisted.environmentAttachment);
    const fresh=await browser.newContext({viewport:{width:1366,height:850}});
    try{
      const {requests}=await fixture(fresh,dir,0,state.files,state.attachments);
      await fresh.addInitScript(instrument);
      const device=await fresh.newPage();device.setDefaultTimeout(30000);
      await device.goto(origin+'/#world');await settled(device);await openWork(device,'測試世界');
      await device.getByRole('button',{name:'人文',exact:true}).waitFor({timeout:120000});
      await device.waitForFunction(()=>!!window.environmentSummary);
      assert.deepEqual(await device.evaluate(()=>window.environmentSummary),await page.evaluate(()=>window.environmentSummary),'跨裝置的氣候、生態、河流與板塊結果一致');
      assert.ok(requests.includes('environment-body'),'新裝置從 Drive 取得附件');
      assert.ok(!(await device.evaluate(()=>window.mapProgress??[])).some(s=>['ocean','climate','hydrology','ecosystems'].includes(s)),'開啟地圖不得推導');
    }finally{await fresh.close();}
    const missing=await browser.newContext({viewport:{width:1366,height:850}});
    try{
      await fixture(missing,dir,0,state.files,new Map());
      await missing.addInitScript(instrument);
      const device=await missing.newPage();device.setDefaultTimeout(30000);
      await device.goto(origin+'/#world');await settled(device);await openWork(device,'測試世界');
      await device.getByText('自然環境附件尚未建立或無法讀取；目前顯示已儲存地形與地理。請由更多操作手動重新計算自然環境。',{exact:true}).waitFor({timeout:120000});
      assert.equal(await device.evaluate(()=>window.environmentSummary),undefined);
      assert.ok(!(await device.evaluate(()=>window.mapProgress??[])).some(s=>['ocean','climate','hydrology','ecosystems'].includes(s)));
    }finally{await missing.close();}
    console.log('世界地圖 Worker、更多選單、人文條目關聯、儲存、跨裝置附件與附件缺失相容通過');
  }finally{await context.close();}
}

try{
  const dir=process.env.FICTIO_BROWSER_DIST??join(process.cwd(),'dist');
  if(process.env.FICTIO_BENCH_BASELINE){
    console.log(JSON.stringify({baseline:await benchmark(process.env.FICTIO_BENCH_BASELINE),updated:await benchmark(dir)},null,2));
  }
  if(process.env.FICTIO_MAP_ONLY==='1'){await checkWorld(dir);}else{
  await checkPublicInfo(dir);
  await checkSharedShell(dir);
  if(engine==='chromium'&&process.env.FICTIO_SYNC_ONLY!=='1'){await checkNotePanels(dir);await checkNoteGeometry(dir);}
  await checkPersistentDrive(dir);
  await checkWorkspaceSync(dir);
  if(engine==='chromium')await checkTwoDevices(dir);
  if(process.env.FICTIO_SYNC_ONLY==='1'||engine==='webkit')process.exitCode=0;
  else {
  for(const [width,height] of widths){
    const context=await browser.newContext({viewport:{width,height},hasTouch:width<1200});
    const {requests,state}=await fixture(context,dir);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/#character');
    await settled(page);
    assert.equal(requests.filter(request=>request==='body').length,0);
    const filter=page.getByRole('searchbox',{name:'搜尋角色卡',exact:true});
    assert.equal(await filter.getAttribute('placeholder'),'搜尋角色卡');
    const sortBy=page.getByRole('combobox',{name:'排列依據'});
    await sortBy.waitFor({state:'visible'});
    const direction=page.getByRole('button',{name:/排列方向/});
    await direction.waitFor({state:'visible'});
    const views=page.getByRole('group',{name:'檢視方式'});
    await views.getByRole('button',{name:'清單'}).click();
    assert.equal(await views.getByRole('button',{name:'清單'}).getAttribute('aria-pressed'),'true');
    await views.getByRole('button',{name:'網格'}).click();
    assert.equal(await views.getByRole('button',{name:'網格'}).getAttribute('aria-pressed'),'true');
    const overviewMenu=page.getByRole('button',{name:'測試角色的更多操作'});
    await checkMenu(page,overviewMenu,width<1200);
    await overviewMenu.click();
    await page.getByRole('button',{name:'設定角色卡封面',exact:true}).click();
    await page.getByRole('dialog',{name:'設定角色卡封面'}).waitFor();
    assert.equal(await page.locator('.work-actions-menu:popover-open').count(),0);
    await page.keyboard.press('Escape');
    await openWork(page);
    await readyCard(page);
    assert.equal(await page.getByRole('button',{name:'全站導覽',exact:true}).count(),0,
      '專用工作區不顯示全站導覽入口');
    await checkTabs(page,{scrollBody:true});
    const alias=page.getByRole('button',{name:'編輯欄位 別名',exact:true});
    await alias.click();
    assert.equal(await page.getByRole('textbox',{name:'別名',exact:true}).count(),0,'first click must only select the field');
    assert.equal(await page.locator('[data-field-pair="alias-field"][data-field-selected="true"]').count(),1);
    await alias.click();
    const field=page.getByRole('textbox',{name:'別名',exact:true});
    assert.equal(await field.inputValue(),'旅人');
    await field.fill('未儲存別名');
    await field.press('Escape');
    assert.equal(await alias.textContent(),'旅人');
    const assertEditingGrid=async()=>{
      const grid=page.locator('.character-placement-grid[data-page-grid]');
      await grid.waitFor({state:'visible'});
      await page.waitForFunction(()=>{
        const grid=document.querySelector('.character-placement-grid[data-page-grid]');
        return grid?.characterGrid?.columnPitch>0;
      });
      const geometry=await grid.evaluate(node=>{
        const style=getComputedStyle(node),state=node.characterGrid;
        return {paint:parseFloat(style.getPropertyValue('--character-column-pitch')),
          actual:(node.getBoundingClientRect().width+parseFloat(style.columnGap))/state.columns,
          row:state.unit,paintRow:parseFloat(style.getPropertyValue('--character-row-pitch')),
          background:style.backgroundImage,paintVisible:getComputedStyle(node.querySelector(':scope > .character-grid-paint')).display!=='none',paintErrors:(()=>{
            const svg=node.querySelector(':scope > .character-grid-paint'),path=svg.querySelector('.character-grid-lines'),matrix=svg.getScreenCTM(),g=node.getBoundingClientRect(),scale=g.width/state.width;
            const segments=path.getAttribute('d').split(/(?=M)/).filter(Boolean);
            const screen=(x,y)=>new DOMPoint(x,y).matrixTransform(matrix);
            const errors=[];
            for(let i=0;i<=state.columns;i++){
              const match=segments[i]?.match(/^M([^ ]+) 0V([^ ]+)/);
              errors.push(match?Math.abs(screen(Number(match[1]),0).x-g.left-i*state.unit*scale):Infinity);
            }
            for(const card of node.querySelectorAll(':scope > .character-grid-cell')){
              const b=state.placed.get(card.dataset.componentId),r=card.getBoundingClientRect();
              const top=segments[state.columns+1+b.y]?.match(/^M0 ([^H]+)H/),bottom=segments[state.columns+1+b.y+b.h]?.match(/^M0 ([^H]+)H/);
              const left=segments[b.x]?.match(/^M([^ ]+) /),right=segments[b.x+b.w]?.match(/^M([^ ]+) /);
              if(!top||!bottom||!left||!right){errors.push(Infinity);continue;}
              const a=screen(Number(left[1]),Number(top[1])),z=screen(Number(right[1]),Number(bottom[1]));
              errors.push(Math.max(Math.abs(a.x-r.left),Math.abs(a.y-r.top),Math.abs(z.x-r.right),Math.abs(z.y-r.bottom)));
            }
            return errors;
          })(),columns:state.columns,gridHeight:node.getBoundingClientRect().height,viewportHeight:node.closest('.character-content-scroll').clientHeight,requiredHeight:Math.max(0,...Array.from(state.placed.values(),b=>(b.y+b.h)*state.unit)),errors:[...node.querySelectorAll(':scope > .character-grid-cell')].map(card=>{const b=state.placed.get(card.dataset.componentId),r=card.getBoundingClientRect(),g=node.getBoundingClientRect();return b?Math.max(Math.abs(r.x-g.x-b.x*state.unit),Math.abs(r.y-g.y-b.y*state.unit),Math.abs(r.width-b.w*state.unit),Math.abs(r.height-b.h*state.unit)):Infinity;})};
      });
      assert.equal(geometry.columns,36);
      assert.ok(geometry.gridHeight+.5>=geometry.requiredHeight,JSON.stringify({grid:geometry.gridHeight,required:geometry.requiredHeight}));
      assert.ok(geometry.gridHeight+.5>=geometry.viewportHeight,JSON.stringify({grid:geometry.gridHeight,viewport:geometry.viewportHeight}));
      assert.ok(geometry.errors.every(error=>error<=.5),JSON.stringify(geometry.errors));
      assert.ok(Math.abs(geometry.paint-geometry.actual)<.1);
      assert.ok(Math.abs(geometry.row-geometry.paintRow)<.1);
      assert.equal(geometry.background,'none');
      assert.ok(geometry.paintVisible);
      assert.ok(geometry.paintErrors.every(error=>error<=.5),JSON.stringify(geometry.paintErrors));
      assert.ok(Math.abs(geometry.paint-geometry.paintRow)<.1);
      assert.equal(await page.getByRole('button',{name:'版面工具',exact:true}).count(),0);
    };
    await assertEditingGrid();
    // Zoom must change only rendered canvas geometry, not logical grid coordinates or editor chrome.
    const zoomGeometry=()=>page.evaluate(()=>{
      const grid=document.querySelector('.character-placement-grid[data-page-grid]'),stage=document.querySelector('.character-canvas-stage'),state=grid.characterGrid,r=grid.getBoundingClientRect();
      return {unit:state.unit,width:r.width,stage:stage.getBoundingClientRect().width,boxes:[...state.placed],header:document.querySelector('.work-editor-bar').getBoundingClientRect().height,tab:document.querySelector('.character-tabbar').getBoundingClientRect().height,errors:[...grid.querySelectorAll(':scope > .character-grid-cell')].map(card=>{const b=state.placed.get(card.dataset.componentId),p=card.getBoundingClientRect(),scale=r.width/state.width;return Math.max(Math.abs(p.x-r.x-b.x*state.unit*scale),Math.abs(p.y-r.y-b.y*state.unit*scale),Math.abs(p.width-b.w*state.unit*scale),Math.abs(p.height-b.h*state.unit*scale));})};
    });
    assert.equal(await page.locator('.shared-workspace-header .character-canvas-zoom-controls').count(),0);
    assert.equal(await page.locator('.character-workbench > .character-canvas-zoom-controls').count(),1);
    const zoomControls=page.locator('.character-workbench > .character-canvas-zoom-controls');
    const touchZoom=await page.evaluate(()=>matchMedia('(pointer:coarse), (hover:none), (max-width:650px)').matches);
    assert.equal(await zoomControls.isVisible(),!touchZoom);
    if(touchZoom){
      const initialZoom=await zoomGeometry();
      // Dispatch the same two-touch input used by the canvas handler; no desktop buttons.
      const pinch=async(scale)=>page.locator('.character-content-scroll').evaluate((host,scale)=>{
        const r=host.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
        const emit=(type,distance)=>{
          const event=new Event(type,{bubbles:true,cancelable:true});
          Object.defineProperty(event,'touches',{value:type==='touchend'?[]:[{clientX:x-distance/2,clientY:y},{clientX:x+distance/2,clientY:y}]});
          host.dispatchEvent(event);
        };
        emit('touchstart',100);emit('touchmove',100*scale);emit('touchend',0);
      },scale);
      await pinch(1.2);
      await page.waitForFunction(width=>document.querySelector('.character-placement-grid[data-page-grid]').getBoundingClientRect().width>width*1.15,initialZoom.width);
      const enlargedZoom=await zoomGeometry();
      assert.ok(Math.abs(enlargedZoom.width/initialZoom.width-1.2)<.02);
      assert.equal(enlargedZoom.unit,initialZoom.unit);assert.deepEqual(enlargedZoom.boxes,initialZoom.boxes);
      assert.equal(enlargedZoom.header,initialZoom.header);assert.equal(enlargedZoom.tab,initialZoom.tab);
      assert.ok(enlargedZoom.errors.every(error=>error<=1),JSON.stringify(enlargedZoom.errors));
      await pinch(1/1.2);
      await page.waitForFunction(width=>Math.abs(document.querySelector('.character-placement-grid[data-page-grid]').getBoundingClientRect().width-width)<1,initialZoom.width);
      await page.locator('.character-content-scroll').evaluate(region=>{region.scrollTop=0;region.scrollLeft=0;});
      await assertEditingGrid();
    }else{
      const initialZoom=await zoomGeometry();
      await page.getByRole('button',{name:'放大畫布',exact:true}).click();
      await page.waitForFunction(width=>document.querySelector('.character-placement-grid[data-page-grid]').getBoundingClientRect().width>width*1.15,initialZoom.width);
      const enlargedZoom=await zoomGeometry();
      assert.ok(Math.abs(enlargedZoom.width/initialZoom.width-1.2)<.02);
      assert.equal(enlargedZoom.unit,initialZoom.unit);assert.deepEqual(enlargedZoom.boxes,initialZoom.boxes);
      assert.equal(enlargedZoom.header,initialZoom.header);assert.equal(enlargedZoom.tab,initialZoom.tab);
      assert.ok(enlargedZoom.errors.every(error=>error<=1),JSON.stringify(enlargedZoom.errors));
      await page.locator('[data-canvas-zoom-value]').click();
      await page.waitForFunction(width=>Math.abs(document.querySelector('.character-placement-grid[data-page-grid]').getBoundingClientRect().width-width)<1,initialZoom.width);
      await page.locator('.character-content-scroll').evaluate(region=>{region.scrollTop=0;region.scrollLeft=0;});
      await assertEditingGrid();
    }
    assert.equal(await page.getByRole('button',{name:'重新命名 簡介',exact:true}).count(),1);
    const selection=page.locator('.character-grid-cell[data-component-id="alias"] > .character-editor-component');
    const title=page.getByRole('button',{name:'重新命名 簡介',exact:true});await title.click();const rename=page.locator('.character-grid-cell[data-component-id="alias"] input[aria-label="元件名稱"]');await rename.fill('暫時名稱');await rename.press('Escape');assert.equal(await title.count(),1);
    const aliasCard=page.locator('.character-grid-cell[data-component-id="alias"]');
    const aliasSurface=aliasCard.locator('> .character-editor-component');
    const inspector=page.getByRole('complementary',{name:'元件屬性',exact:true});
    const openInspector=async()=>{if(!await inspector.isVisible())await page.getByRole('button',{name:'展開元件屬性',exact:true}).click();};
    const geometry=async()=>page.locator('.character-placement-grid[data-page-grid]').evaluate(grid=>{const r=grid.getBoundingClientRect();return {width:r.width,x:r.x,cards:[...grid.querySelectorAll(':scope > .character-grid-cell')].map(card=>{const b=card.getBoundingClientRect();return [card.dataset.componentId,b.x-r.x,b.y-r.y,b.width,b.height];})};});
    const sameGeometry=(a,b)=>{assert.ok(Math.abs(a.width-b.width)<1&&Math.abs(a.x-b.x)<1);assert.equal(a.cards.length,b.cards.length);a.cards.forEach((row,i)=>{assert.equal(row[0],b.cards[i][0]);for(let j=1;j<row.length;j++)assert.ok(Math.abs(row[j]-b.cards[i][j])<1,JSON.stringify({before:row,after:b.cards[i]}));});};
    await alias.click();
    await field.fill('旅行者');
    await field.press('Enter');
    await assertEditingGrid();
    await selection.press('Enter');
    const handles=aliasCard.locator(':scope > [data-grid-handle]');
    assert.equal(await handles.count(),8);
    assert.deepEqual((await handles.evaluateAll(nodes=>nodes.map(node=>node.dataset.gridHandle))).sort(),['height','n','ne','nw','resize','sw','w','width']);
    assert.ok(await handles.evaluateAll(nodes=>nodes.every(node=>{
      const r=node.getBoundingClientRect(),c=node.parentElement.getBoundingClientRect();
      return r.right<=c.left+.5||r.left>=c.right-.5||r.bottom<=c.top+.5||r.top>=c.bottom-.5;
    })),'縮放控制點不得覆蓋元件內容');
    if(width===1366){
      const assertFrameBounds=async()=>{
        await page.waitForFunction(()=>{
          const card=document.querySelector('.character-grid-cell[data-component-id="alias"]');
          const surface=card?.querySelector(':scope > .character-editor-component');
          const frame=surface?.querySelector(':scope > .character-multi-field');
          if(!frame)return false;
          const a=surface.getBoundingClientRect(),b=frame.getBoundingClientRect(),c=card.getBoundingClientRect();
          return [a.x-c.x,a.y-c.y,a.width-c.width,a.height-c.height].every(delta=>Math.abs(delta)<=1)&&b.left>=a.left&&b.top>=a.top&&b.right<=a.right+1&&b.bottom<=a.bottom+1;
        });
      };
      await assertFrameBounds();
      const heightHandle=aliasCard.locator('[data-grid-handle="height"]');
      await heightHandle.scrollIntoViewIfNeeded();
      const handleBox=await heightHandle.boundingBox();
      const resizeProbe=await heightHandle.evaluate(handle=>{
        const card=handle.closest('.character-grid-cell'),grid=card.parentElement,state=grid.characterGrid;
        const box=state.placed.get(card.dataset.componentId),r=handle.getBoundingClientRect();
        const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        const h=box.h+Math.round(48/state.unit);
        const collisions=[...state.placed].filter(([id,b])=>id!==card.dataset.componentId&&box.x<b.x+b.w&&b.x<box.x+box.w&&box.y<b.y+b.h&&b.y<box.y+h);
        return {box,unit:state.unit,hit:hit?.outerHTML.slice(0,300),hitHandle:handle.contains(hit),collisions};
      });
      assert.equal(resizeProbe.collisions.length,0,JSON.stringify(resizeProbe));
      assert.equal(resizeProbe.hitHandle,true,JSON.stringify(resizeProbe));
      const beforeHeight=(await aliasSurface.boundingBox()).height;
      await page.mouse.move(handleBox.x+handleBox.width/2,handleBox.y+handleBox.height/2);
      await page.mouse.down();await page.mouse.move(handleBox.x+handleBox.width/2,handleBox.y+handleBox.height/2+48,{steps:8});await page.mouse.up();
      await page.waitForFunction(h=>document.querySelector('.character-grid-cell[data-component-id="alias"] > .character-editor-component').getBoundingClientRect().height>h+16,beforeHeight);
      await assertFrameBounds();
      await page.getByRole('button',{name:'復原',exact:true}).click();
      await selection.press('Enter');
      await assertFrameBounds();
    }
    assert.equal(await alias.textContent(),'旅行者');
    assert.equal(await aliasSurface.getAttribute('data-component-selected'),'true');
    assert.equal(await aliasCard.locator('.character-field-pair[data-field-selected]').count(),0);
    assert.equal(await aliasCard.locator('.character-edge-handle').count(),8);
    assert.equal(await aliasSurface.evaluate(el=>getComputedStyle(el).touchAction),'none');
    assert.ok(await handles.evaluateAll(nodes=>nodes.every(el=>getComputedStyle(el).touchAction==='none')));
    assert.equal(await page.getByRole('button',{name:'移動元件',exact:true}).count(),0);
    assert.equal(await inspector.isVisible(),width>=900);
    await (async()=>{const control=page.getByRole('button',{name:'編輯欄位名稱 別名',exact:true});await control.click();if(!await page.getByRole('textbox',{name:'欄位名稱',exact:true}).count())await control.click();})();
    const inlineName=page.getByRole('textbox',{name:'欄位名稱',exact:true});
    assert.equal(await inlineName.inputValue(),'別名');
    await inlineName.fill('測試改名');await inlineName.press('Enter');
    await (async()=>{const control=page.getByRole('button',{name:'編輯欄位名稱 測試改名',exact:true});await control.click();if(!await page.getByRole('textbox',{name:'欄位名稱',exact:true}).count())await control.click();})();
    await inlineName.fill('別名');await inlineName.press('Enter');
    assert.equal(await inspector.isVisible(),width>=900);
    assert.equal(await aliasCard.locator('.character-field-pair[data-field-selected="true"]').count(),1);
    await openInspector();
    await inspector.getByRole('heading',{name:'屬性',exact:true}).waitFor();
    assert.equal(await inspector.getByRole('textbox',{name:'元件名稱',exact:true}).inputValue(),'簡介');
    assert.equal(await inspector.getByRole('button',{name:'元件',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await inspector.getByRole('combobox',{name:'欄位類型',exact:true}).count(),0);
    await inspector.getByRole('button',{name:'欄位',exact:true}).click();
    assert.equal(await inspector.getByRole('combobox',{name:'欄位類型',exact:true}).isEnabled(),true);
    assert.equal(await inspector.getByRole('group',{name:'欄位佔格'}).getByRole('button',{name:'1',exact:true}).isEnabled(),true);
    if(width===1366){
      // Keep the canvas and inspector at their current offsets while applying a layout edit.
      // DOM click intentionally avoids Playwright scrolling the target into view before the edit.
      const offsets=await page.evaluate(()=>{
        const selectors=['.character-content-scroll','.character-properties-panel','.character-tools-panel','.character-tabbar'];
        return selectors.map(selector=>{
          const region=document.querySelector(selector);
          region.scrollTop=Math.min(300,region.scrollHeight-region.clientHeight);
          region.scrollLeft=Math.min(120,region.scrollWidth-region.clientWidth);
          return {selector,top:region.scrollTop,left:region.scrollLeft};
        });
      });
      assert.ok(offsets[0].top>0,'regression fixture must have a scrolled canvas');
      await inspector.getByRole('button',{name:'元件',exact:true}).evaluate(button=>button.click());
      const columns=inspector.getByRole('group',{name:'每排格數'});
      const oldColumn=await columns.locator('[aria-pressed="true"]').textContent();
      const newColumn=oldColumn.trim()==='3'?'2':'3';
      await columns.getByRole('button',{name:newColumn,exact:true}).evaluate(button=>button.click());
      await page.waitForFunction(expected=>expected.every(({selector,top,left})=>{
        const region=document.querySelector(selector);
        return region&&Math.abs(region.scrollTop-Math.min(top,region.scrollHeight-region.clientHeight))<=1&&
          Math.abs(region.scrollLeft-Math.min(left,region.scrollWidth-region.clientWidth))<=1;
      }),offsets);
      assert.equal(await aliasSurface.getAttribute('data-component-selected'),'true');
      await columns.getByRole('button',{name:oldColumn.trim(),exact:true}).evaluate(button=>button.click());
      await page.locator('.character-content-scroll').evaluate(region=>{region.scrollTop=0;region.scrollLeft=0;});
    }
    if(width===1366){
      const creationTools=page.getByRole('complementary',{name:'版面工具',exact:true});
      if(!await creationTools.isVisible())await page.getByRole('button',{name:'展開新增元件',exact:true}).click();
      await creationTools.getByRole('button',{name:'元件',exact:true}).click();
      const tools=creationTools.locator('.character-quick-tools');
      assert.equal(await tools.getByRole('button',{name:'標籤',exact:true}).count(),0);
      assert.equal(await tools.getByRole('button',{name:'關係',exact:true}).count(),0);
      assert.equal(await tools.getByRole('button',{name:'標籤',exact:true}).count(),0);
      assert.equal(await tools.getByRole('button',{name:'公式',exact:true}).count(),1);
      assert.equal(await tools.getByRole('button',{name:'表格引用',exact:true}).count(),1);
      await tools.getByRole('button',{name:'色票',exact:true}).click();
      const paletteCard=page.locator('.character-grid-cell').filter({has:page.locator('.character-palette-component')}).last();
      await paletteCard.locator('.character-editor-component').press('Enter');
      await openInspector();
      await inspector.getByRole('button',{name:'元件',exact:true}).click();
      const gridCount=inspector.getByRole('spinbutton',{name:'欄位格數',exact:true});
      assert.equal(await gridCount.inputValue(),'4');await gridCount.fill('12');await gridCount.press('Tab');
      assert.equal(await paletteCard.locator('.character-field-grid').getAttribute('data-columns'),'12');
      const palette=paletteCard.locator('.character-palette-swatch').first();await palette.click();
      await inspector.getByRole('button',{name:'欄位',exact:true}).click();
      assert.equal(await inspector.getByRole('combobox',{name:'欄位類型',exact:true}).count(),0);
      await inspector.getByRole('button',{name:'分層',exact:true}).click();
      await inspector.getByRole('button',{name:'3 色',exact:true}).click();
      await inspector.getByLabel('第三色',{exact:true}).fill('#123456');
      await inspector.getByRole('button',{name:'漸層',exact:true}).click();
      assert.equal(await inspector.getByLabel('第三色',{exact:true}).inputValue(),'#123456');
      await inspector.getByRole('button',{name:'單色',exact:true}).click();
      assert.equal(await inspector.getByLabel('第三色',{exact:true}).count(),0);
      await inspector.getByRole('button',{name:'漸層',exact:true}).click();
      assert.equal(await inspector.getByLabel('第三色',{exact:true}).inputValue(),'#123456');
      assert.match(await palette.evaluate(el=>el.style.background),/linear-gradient/);
    }
    await selection.press('Enter');
    await inspector.getByRole('button',{name:'欄位',exact:true}).click();
    assert.equal(await inspector.getByRole('combobox',{name:'欄位類型',exact:true}).isDisabled(),true);
    assert.equal(await inspector.getByRole('group',{name:'欄位佔格'}).getByRole('button',{name:'1',exact:true}).isDisabled(),true);
    await inspector.getByRole('button',{name:'收合屬性面板',exact:true}).click();
    assert.equal(await alias.textContent(),'旅行者');
    assert.equal(await inspector.isVisible(),false);
    await page.locator('.character-content-scroll').click({position:{x:2,y:2}});
    assert.equal(await aliasSurface.getAttribute('data-component-selected'),'false');
    if(width===1366){
      const before=await aliasCard.evaluate(card=>({x:card.style.left,y:card.style.top}));
      const rect=await aliasSurface.boundingBox();
      await page.mouse.move(rect.x+rect.width-8,rect.y+8);
      await page.mouse.down();await page.mouse.move(rect.x+rect.width-8,rect.y+68,{steps:10});await page.mouse.up();
      assert.deepEqual(await aliasCard.evaluate(card=>({x:card.style.left,y:card.style.top})),before,'未選取時不得拖曳');
      await selection.press('Enter');
      const selectedRect=await aliasSurface.boundingBox();
      await page.mouse.move(selectedRect.x+selectedRect.width-8,selectedRect.y+8);
      await page.mouse.down();await page.mouse.move(selectedRect.x+selectedRect.width-8,selectedRect.y+68,{steps:10});await page.mouse.up();
      await page.waitForFunction(before=>{
        const card=document.querySelector('.character-grid-cell[data-component-id="alias"]');
        if(!card)return false;
        const state=card.parentElement.characterGrid,box=state?.placed?.get('alias');
        return !!box&&parseFloat(card.style.top)>parseFloat(before)+state.unit/2&&Math.abs(parseFloat(card.style.top)-box.y*state.unit)<.1;
      },before.y);
      await assertEditingGrid();
      assert.equal(await aliasSurface.getAttribute('data-component-selected'),'true');
      await page.getByRole('button',{name:'復原',exact:true}).click();
      await page.locator('.character-content-scroll').click({position:{x:2,y:2}});
    }
    if(width===1366||width===820){
      // The visible creation entry point at these widths is the component tools panel.
      const creationTools=page.getByRole('complementary',{name:'版面工具',exact:true});
      const addFromTools=async name=>{
        if(!await creationTools.isVisible())await page.getByRole('button',{name:'展開新增元件',exact:true}).click();
        await creationTools.getByRole('button',{name:'元件',exact:true}).click();
        await creationTools.locator('.character-quick-tools').getByRole('button',{name,exact:true}).click();
      };
      const block=page.locator('.character-placement-grid[data-page-grid]');
      const componentOrder=()=>block.locator('> .character-grid-cell[data-component-id]')
        .evaluateAll(cards=>cards.map(card=>card.dataset.componentId));
      const previous=await componentOrder();
      await addFromTools('分隔線');
      const order=await componentOrder();
      assert.ok(previous.includes('alias'));
      assert.equal(order.length,previous.length+1);
      assert.equal(order.findIndex(id=>!previous.includes(id)),previous.length,'新增元件應加入目前頁面');
      assert.deepEqual(order.filter(id=>previous.includes(id)),previous);
      await assertEditingGrid();
      if(width===820){
        await addFromTools('單張圖片');
        await page.getByRole('button',{name:'加入圖片',exact:true}).click();
        const imageSource=page.getByRole('dialog',{name:'選擇一張圖片',exact:true});
        await imageSource.getByRole('button',{name:/^上傳圖片/}).waitFor();
        await imageSource.getByRole('searchbox',{name:'搜尋目前資料夾'}).waitFor();
        await imageSource.getByRole('button',{name:'從 Drive 加入',exact:true}).waitFor();
        await imageSource.getByRole('button',{name:'關閉',exact:true}).click();
        await imageSource.waitFor({state:'hidden'});
        await page.getByRole('button',{name:'加入圖片',exact:true}).waitFor();
  
      }
      assert.equal(await alias.textContent(),'旅行者');
    }
    assert.equal(await page.getByRole('button',{name:'切換作品',exact:true}).count(),0,
      '工作區須返回總覽後再選擇其他作品');
    assert.equal(await work(page,'角色副卡 1').count(),0);
    await page.getByRole('button',{name:'返回作品清單',exact:true}).click();
    await work(page,'角色副卡 1').waitFor();
    await openWork(page,'測試角色');
    await readyCard(page);
    const workspaceHeader=page.locator('.shared-workspace-header');
    await checkWorkspaceHeader(workspaceHeader);
    assert.equal(await workspaceHeader.locator('.shared-workspace-actions > .work-share,.shared-workspace-actions > .work-resources-button').count(),0,
      '分享與素材須收納於工作區更多操作');
    const workspaceMenuTrigger=workspaceHeader.getByRole('button',{name:'測試角色的更多操作'});
    await workspaceMenuTrigger.click();
    const workspacePopup=workspaceHeader.locator('.work-actions-menu:popover-open');
    await workspacePopup.waitFor();
    const assetsAction=workspacePopup.getByRole('button',{name:'素材',exact:true});
    await assetsAction.waitFor({state:'visible'});
    await assetsAction.click();
    const assetsDialog=page.getByRole('dialog',{name:'圖片與素材'});
    await assetsDialog.waitFor();
    await assetsDialog.getByRole('button',{name:'關閉',exact:true}).click();
    const workspaceTitle=workspaceHeader.getByRole('heading',{name:'測試角色',exact:true});
    await checkMenu(page,workspaceHeader.getByRole('button',{name:'測試角色的更多操作'}),
      width<1200,workspaceTitle);
    assert.equal(new URL(page.url()).hash,'#character/character-fixture');
    assert.equal(await workspaceHeader.getAttribute('data-mode'),'edit');
    const openLeft=page.getByRole('button',{name:'展開新增元件',exact:true});
    const openRight=page.getByRole('button',{name:'展開元件屬性',exact:true});
    const toolsPanel=page.getByRole('complementary',{name:'版面工具',exact:true});
    assert.equal(await toolsPanel.isVisible(),width>=900);
    assert.equal(await inspector.isVisible(),width>=900);
    const beforePanels=await geometry();
    if(width<900){const panelEdges=await Promise.all([openLeft.boundingBox(),openRight.boundingBox()]);assert.ok(panelEdges[0].x<panelEdges[1].x);await openLeft.click();}
    await toolsPanel.getByRole('button',{name:'外觀',exact:true}).click();
    await toolsPanel.getByRole('button',{name:'加入左側側幅圖片',exact:true}).waitFor();
    await toolsPanel.getByRole('button',{name:'加入右側側幅圖片',exact:true}).waitFor();
    await toolsPanel.getByRole('button',{name:'元件',exact:true}).click();
    assert.equal(await toolsPanel.isVisible(),true);
    await assertEditingGrid();
    await openInspector();
    assert.equal(await inspector.isVisible(),true);
    assert.equal(await toolsPanel.isVisible(),width>=900);
    await inspector.getByRole('button',{name:'收合屬性面板'}).click();
    if(width>=900)await toolsPanel.getByRole('button',{name:'收合工具面板'}).click();
    await assertEditingGrid();
    sameGeometry(beforePanels,await geometry());
    await checkTabs(page);
    await page.getByRole('button',{name:'衣櫃',exact:true}).click();
    await checkTabs(page);
    await checkMenu(page,page.getByRole('button',{name:'測試套裝的更多操作'}),width<1200,workspaceTitle);
    await page.getByRole('button',{name:'完成編輯',exact:true}).click();
    await checkTabs(page);
    assert.equal(await page.getByRole('button',{name:'衣櫃',exact:true}).getAttribute('aria-current'),'page');
    await page.getByRole('button',{name:'編輯',exact:true}).click();
    await page.getByRole('button',{name:'主要資料',exact:true}).click();
    const content=page.locator('.character-content-scroll');
    await assertEditingGrid();
    const beforeModeGeometry=await geometry();
    const beforeModeScroll=await content.evaluate(node=>{
      node.scrollTop=Math.min(500,node.scrollHeight-node.clientHeight);
      return node.scrollTop;
    });
    await page.getByRole('button',{name:'完成編輯',exact:true}).click();
    await page.waitForFunction(before=>{
      const node=document.querySelector('.character-workbench .character-content-scroll');
      return node&&node.scrollTop===before&&node.scrollHeight-node.clientHeight>=before;
    },beforeModeScroll);
    const afterModeScroll=await content.evaluate(node=>({top:node.scrollTop,max:node.scrollHeight-node.clientHeight}));
    assert.equal(afterModeScroll.top,Math.min(beforeModeScroll,afterModeScroll.max));
    sameGeometry(beforeModeGeometry,await geometry());
    await page.getByRole('button',{name:'編輯',exact:true}).click();
    await assertEditingGrid();
    await selection.press('Enter');
    await page.locator('.character-grid-cell[data-component-id="alias"] .character-field-add').click();
    const newField=page.getByRole('textbox',{name:'新欄位',exact:true});
    await newField.waitFor();
    await newField.press('Enter');
    await (async()=>{const control=page.getByRole('button',{name:'編輯欄位名稱 新欄位',exact:true});await control.click();if(!await page.getByRole('textbox',{name:'欄位名稱',exact:true}).count())await control.click();})();
    await page.getByRole('textbox',{name:'欄位名稱',exact:true}).press('Escape');
    await openInspector();
    await inspector.getByRole('button',{name:'欄位',exact:true}).click();
    await inspector.getByRole('combobox',{name:'欄位類型',exact:true}).selectOption('number');
    if(width<900)await inspector.getByRole('button',{name:'收合屬性面板'}).click();
    const newValue=page.getByRole('button',{name:'編輯欄位 新欄位',exact:true});
    await newValue.click();
    if(!await page.getByRole('spinbutton',{name:'新欄位',exact:true}).count())await newValue.click();
    const added=page.getByRole('spinbutton',{name:'新欄位',exact:true});
    await added.fill('42');
    await added.press('Enter');
    await page.getByRole('button',{name:'完成編輯',exact:true}).click();
    assert.ok(await content.getByText('42',{exact:true}).isVisible());
    assert.equal(await page.locator('.character-placement-grid[data-page-grid]').evaluate(node=>getComputedStyle(node.querySelector(':scope > .character-grid-paint')).display),'none');
    assert.equal(await page.getByRole('button',{name:'展開新增元件',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'展開元件屬性',exact:true}).count(),0);
    await page.getByRole('button',{name:'編輯',exact:true}).click();
    await assertEditingGrid();
    await selection.press('Enter');
    await openInspector();
    const fieldInspector=page.getByRole('complementary',{name:'元件屬性',exact:true});
    await fieldInspector.getByRole('button',{name:'元件',exact:true}).click();
    await fieldInspector.getByRole('group',{name:'每排格數'}).getByRole('button',{name:'4',exact:true}).click();
    const multiField=page.locator('.character-grid-cell[data-component-id="alias"] .character-field-grid');
    assert.equal(await multiField.getAttribute('data-columns'),'4');
    if(width<900)await fieldInspector.getByRole('button',{name:'收合屬性面板',exact:true}).click();
    await (async()=>{const control=page.getByRole('button',{name:'編輯欄位名稱 別名',exact:true});await control.click();if(!await page.getByRole('textbox',{name:'欄位名稱',exact:true}).count())await control.click();})();
    await page.getByRole('textbox',{name:'欄位名稱',exact:true}).press('Escape');
    if(width<900)await openInspector();
    await fieldInspector.getByRole('button',{name:'欄位',exact:true}).click();
    await fieldInspector.getByRole('group',{name:'欄位佔格'}).getByRole('button',{name:'2',exact:true}).click();
    const aliasPair=page.locator('.character-grid-cell[data-component-id="alias"] .character-field-pair')
      .filter({has:page.locator('[data-field-label="alias-field"]')});
    assert.equal(await aliasPair.evaluate(element=>element.style.getPropertyValue('--field-span')),'2');
    assert.ok(await multiField.locator('.character-field-row').evaluateAll(rows=>rows.every(row=>getComputedStyle(row).gridTemplateColumns.split(' ').length<=4)));
    await page.getByRole('button',{name:'完成編輯',exact:true}).click();
    assert.equal(await multiField.getAttribute('data-columns'),'4');
    await page.getByRole('button',{name:'編輯',exact:true}).click();
    const strip=page.locator('.character-tabbar');
    const active=()=>strip.locator('button[aria-current="page"]');
    const menu=page.locator('.character-page-popover:popover-open');
    await page.getByRole('button',{name:'新增頁面',exact:true}).click();
    assert.equal(await active().getAttribute('aria-label'),'未命名頁面');
    await active().click();
    await menu.getByRole('button',{name:'重新命名',exact:true}).click();
    await strip.getByRole('textbox',{name:'頁面名稱'}).fill('測試新頁');
    await strip.getByRole('textbox',{name:'頁面名稱'}).press('Enter');
    const addedTab=strip.getByRole('button',{name:'測試新頁',exact:true});
    assert.equal(await addedTab.getAttribute('aria-current'),'page');
    const newId=await addedTab.getAttribute('data-page-id');
    const previousId=await strip.locator('button[data-page-id]').evaluateAll(nodes=>nodes[nodes.length-2].dataset.pageId);
    await addedTab.scrollIntoViewIfNeeded();
    const from=await addedTab.boundingBox();
    const to=await strip.locator('button[data-page-id]').evaluateAll((nodes,id)=>{const r=nodes.find(n=>n.dataset.pageId===id).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};},previousId);
    await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
    await page.mouse.down();await delay(420);
    await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:8});await page.mouse.up();
    await page.waitForFunction(({newId,previousId})=>{const ids=[...document.querySelectorAll('.character-tabbar button[data-page-id]')].map(n=>n.dataset.pageId);return ids.indexOf(newId)<ids.indexOf(previousId);},{newId,previousId});
    await addedTab.click();
    await menu.getByRole('button',{name:'隱藏頁面',exact:true}).click();
    assert.equal(await addedTab.count(),0);
    await page.getByRole('button',{name:'管理頁面',exact:true}).click();
    await menu.locator('.character-page-manager-row').filter({has:page.getByRole('button',{name:'測試新頁',exact:true})}).getByRole('button',{name:'顯示',exact:true}).click();
    assert.equal(await addedTab.getAttribute('aria-current'),'page');
    const wardrobeTab=strip.getByRole('button',{name:'衣櫃',exact:true});
    await wardrobeTab.click();await wardrobeTab.click();
    assert.equal(await menu.getByRole('button',{name:'刪除頁面',exact:true}).count(),0);
    await menu.getByRole('button',{name:'隱藏頁面',exact:true}).click();
    assert.equal(await wardrobeTab.count(),0);
    await page.getByRole('button',{name:'管理頁面',exact:true}).click();
    await menu.locator('.character-page-manager-row').filter({has:page.getByRole('button',{name:'衣櫃',exact:true})}).getByRole('button',{name:'顯示',exact:true}).click();
    assert.equal(await wardrobeTab.getAttribute('aria-current'),'page');
    await page.getByRole('button',{name:'完成編輯',exact:true}).click();
    await page.getByRole('button',{name:'返回作品清單',exact:true}).click();
    await work(page,'測試角色').waitFor();
    await page.goto(origin+'/#home');
    await page.getByRole('button',{name:'測試角色',exact:true}).click();
    await readyCard(page);
    await page.getByRole('button',{name:'返回作品清單',exact:true}).click();
    await page.getByRole('heading',{name:'最近編輯',exact:true}).waitFor();
    await page.goto(origin+'/#share/character-fixture');
    await readyCard(page);
    await checkTabs(page);
    await page.getByRole('button',{name:'主要資料',exact:true}).click();
    await checkTabs(page,{scrollBody:true});
    assert.equal(await page.getByRole('button',{name:'版面工具',exact:true}).count(),0);
    await page.goto(origin+'/?workspace#character');
    await settled(page);
    state.external=true;
    state.publicationOutage=true;
    await page.reload();
    await settled(page);
    // Cached lists may render before the remote Drive change has been applied.
    await work(page,'角色副卡 0').waitFor({state:'detached'});
    assert.equal(await work(page,'角色副卡 0').count(),0);
    assert.equal(await page.getByRole('button',{name:'重新授權 Drive',exact:true}).count(),0);
    assert.deepEqual(errors,[]);
    console.log(width+'×'+height+' 通過');
    await context.close();
  }
  if(process.env.FICTIO_BROWSER_MAP==='1')await checkWorld(dir);
  }
  }
}finally{
  await browser.close();
}
