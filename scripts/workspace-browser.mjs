import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const origin='https://fictio.test';
const owner='56b6963f-ae33-4649-a388-63e11e8b99bc';
const profile={permissionId:'fixture-drive',displayName:'測試 Drive'};
const tabName=index=>'角色資料分頁 '+String(index).padStart(2,'0');
const card={
  id:'character-fixture',kind:'character',title:'測試角色',parent:null,body:'',fields:[],assets:[],links:[],
  character_data:{pagesVersion:1,basePageTitle:'主要資料',wardrobePage:true,
    basic:{name:'測試角色'},basicBlock:{enabled:false},
    sections:Array.from({length:24},(_,i)=>({id:'group-'+i,type:'group',title:'正文 '+i,
      contents:[{id:'text-'+i,type:'rich_text',title:'內容 '+i,richText:'角色背景。'.repeat(600)}]})),
    tabs:Array.from({length:17},(_,i)=>({id:'page-'+i,title:tabName(i),sections:[]})),
    wardrobe:{outfits:[{id:'outfit',name:'測試套裝',assetIds:[]}],selectedOutfitId:'outfit'}},
};
const items=[card,...Array.from({length:124},(_,i)=>({...card,id:'other-'+i,title:'角色副卡 '+i,character_data:undefined}))];
const savedAt='2026-12-08T00:00:00.000Z';
const rows=new Map(items.map(item=>[item.id,{schema:1,id:'v-'+item.id,parents:[],savedAt,item}]));
const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_EXECUTABLE});
const widths=[[1366,850],[1180,820],[820,1180],[390,844]];

async function fixture(context,dir,latency=0){
  const requests=[];
  const state={revoked:false,busy:0,external:false,bindingMismatch:false};
  await context.addInitScript(({owner,profile})=>{
    const encode=value=>btoa(JSON.stringify(value)).replace(/=+$/,'');
    const exp=Math.floor(Date.now()/1000)+3600;
    const user={id:owner,email:'ordo@example.test'};
    const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:owner,exp,iat:exp-3600})+'.abcd';
    const accountKey='ordo-fictio-account';
    const driveKey='fictio-drive:'+owner;
    if(!localStorage.getItem(accountKey))
      localStorage.setItem(accountKey,JSON.stringify({access_token:token,refresh_token:'fixture',expires_at:exp,user}));
    if(!localStorage.getItem(driveKey))
      localStorage.setItem(driveKey,JSON.stringify({profile,session:{token:'fixture',expiresAt:Date.now()+90_000}}));
  },{owner,profile});
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    const json=(body,status=200)=>route.fulfill({status,json:body,headers:{
      'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST'}});
    if(req.method()==='OPTIONS')return json({});
    if(url.host==='fictio.test'){
      if(url.pathname==='/api/public-character-card'){
        requests.push('binding');
        // Include its server-side identity and database round trips in the fixture.
        const verify=req.postDataJSON().operation==='verify_drive';
        const baseline=dir.endsWith('/baseline/dist');
        if(latency)await delay(latency*(baseline?5:4));
        if(state.revoked)return json({error:'drive_session'},401);
        if(state.bindingMismatch)return json({error:'drive_binding'},409);
        if(verify&&state.busy>0){state.busy--;return json({error:'busy'},409);}
        return json({ok:true,profile});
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
      if(url.pathname.endsWith('/about')){requests.push('identity');return json({user:profile});}
      if(url.pathname.endsWith('/files')){
        requests.push('index');
        const offset=Number(url.searchParams.get('pageToken')??0);
        const limit=Number(url.searchParams.get('pageSize')??100);
        const versions=[...rows.values()].filter(row=>!state.external||row.item.id!=='other-0');
        const files=versions.slice(offset,offset+limit).map(row=>({id:row.item.id,version:'1',
          appProperties:{fictioRecord:'1',fictioRevision:row.id,fictioItem:row.item.id},
          description:JSON.stringify({...row,item:{...row.item,character_data:undefined}})}));
        return json({files,...(offset+limit<versions.length?{nextPageToken:String(offset+limit)}:{})});
      }
      const id=url.pathname.split('/').at(-1);
      requests.push('body');
      return json(rows.get(id)??{},rows.has(id)?200:404);
    }
    return route.fulfill({status:200,body:''});
  });
  return {requests,state};
}

const settled=page=>page.locator('.work-browser-items').waitFor();
const work=(page,name)=>page.locator('.work-list-link').filter({has:page.getByText(name,{exact:true})});
const openWork=(page,name='測試角色')=>work(page,name).click();
const readyCard=page=>page.getByRole('navigation',{name:'角色卡分頁'}).waitFor();

async function benchmark(dir){
  const results=[];
  for(let n=0;n<5;n++){
    const context=await browser.newContext({viewport:{width:1366,height:850}});
    const {requests}=await fixture(context,dir,80);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const sample=async(name,action)=>{
      const start=performance.now();
      const offset=requests.length;
      await action();
      results.push({name,ms:Math.round(performance.now()-start),requests:requests.slice(offset)});
    };
    await sample('cold',async()=>{await page.goto(origin+'/#character');await settled(page);});
    for(let i=0;i<3;i++)await sample('reload',async()=>{await page.reload();await settled(page);});
    await sample('open',async()=>{await openWork(page);await readyCard(page);});
    await sample('switch',async()=>{
      await page.getByRole('button',{name:'返回作品清單'}).click();
      await openWork(page,'角色副卡 1');await readyCard(page);
    });
    await context.close();
  }
  const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
  return Object.fromEntries(['cold','reload','open','switch'].map(name=>{
    const matches=results.filter(value=>value.name===name);
    return [name,{ms:median(matches.map(value=>value.ms)),requests:median(matches.map(value=>value.requests.length)),
      first:matches[0].requests}];
  }));
}

async function checkTabs(page,{scrollBody=false}={}){
  const tabs=page.getByRole('navigation',{name:'角色卡分頁'});
  const measure=await tabs.evaluate(nav=>{
    const bar=nav.parentElement;
    const body=bar.previousElementSibling;
    const rect=bar.getBoundingClientRect();
    return {
      width:innerWidth,height:innerHeight,right:rect.right,bottom:rect.bottom,client:nav.clientWidth,
      scrollWidth:nav.scrollWidth,oneRow:new Set([...nav.children].map(tab=>Math.round(tab.getBoundingClientRect().top))).size===1,
      bodyHeight:body.clientHeight,bodyScroll:body.scrollHeight,bodyOverflow:getComputedStyle(body).overflowY,barTop:rect.top,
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
      const body=nav.parentElement.previousElementSibling;
      body.scrollTop=500;
      return {top:nav.parentElement.getBoundingClientRect().top,scrolled:body.scrollTop};
    });
    assert.ok(after.scrolled>0);
    assert.equal(after.top,measure.barTop);
  }
}

async function checkMenu(page,trigger,touch=false){
  if(touch)await trigger.tap();else await trigger.click();
  const popup=page.locator('.work-actions-menu:popover-open');
  await popup.waitFor();
  const menu=await popup.evaluate(node=>{
    const bounds=node.getBoundingClientRect();
    return {left:bounds.left,top:bounds.top,right:bounds.right,bottom:bounds.bottom,width:innerWidth,height:innerHeight,
      rows:[...node.querySelectorAll('button')].map(button=>[button.getBoundingClientRect().top,getComputedStyle(button).borderLeftWidth]),
      hit:node.contains(document.elementFromPoint(bounds.left+10,bounds.top+10))};
  });
  assert.ok(menu.hit&&menu.left>=0&&menu.top>=0&&menu.right<=menu.width&&menu.bottom<=menu.height,JSON.stringify(menu));
  assert.ok(menu.rows.every(([y,border],i)=>border==='0px'&&(i===0||y>menu.rows[i-1][0])));
  await page.keyboard.press('Escape');
  await popup.waitFor({state:'hidden'});
  await trigger.click();
  await popup.waitFor();
  await page.mouse.click(1,1);
  await popup.waitFor({state:'hidden'});
}

try{
  const dir=process.env.FICTIO_BROWSER_DIST??join(process.cwd(),'dist');
  if(process.env.FICTIO_BENCH_BASELINE){
    console.log(JSON.stringify({baseline:await benchmark(process.env.FICTIO_BENCH_BASELINE),updated:await benchmark(dir)},null,2));
  }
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
    await checkMenu(page,page.getByRole('button',{name:'測試角色的更多操作'}),width<1200);
    await openWork(page);
    await readyCard(page);
    await checkTabs(page,{scrollBody:true});
    await checkMenu(page,page.getByRole('button',{name:'測試角色的更多操作'}));
    await page.getByRole('button',{name:'版面工具',exact:true}).click();
    await checkTabs(page);
    await page.getByRole('button',{name:'衣櫃',exact:true}).click();
    await checkTabs(page);
    await checkMenu(page,page.getByRole('button',{name:'測試套裝的更多操作'}),width<1200);
    await page.getByRole('button',{name:'檢視模式',exact:true}).click();
    await checkTabs(page);
    await page.goto(origin+'/#share/character-fixture');
    await readyCard(page);
    await checkTabs(page);
    await page.getByRole('button',{name:'主要資料',exact:true}).click();
    await checkTabs(page,{scrollBody:true});
    assert.equal(await page.getByRole('button',{name:'版面工具',exact:true}).count(),0);
    await page.goto(origin+'/?workspace#character');
    await settled(page);
    state.external=true;
    state.busy=width===1366?1:0;
    await page.reload();
    await settled(page);
    assert.equal(await work(page,'角色副卡 0').count(),0);
    assert.equal(await page.getByRole('button',{name:'更新 Drive 授權',exact:true}).count(),0);
    state.revoked=true;
    await page.reload();
    await page.getByRole('button',{name:'重新授權 Drive',exact:true}).waitFor();
    assert.equal(await work(page,'測試角色').count(),0);
    assert.deepEqual(errors,[]);
    console.log(width+'×'+height+' 通過');
    await context.close();
  }
}finally{
  await browser.close();
}
