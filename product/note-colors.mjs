import {bindActionMenu,closeActionMenu} from './action-menu.mjs';

export const NOTE_COLORS=['#202020','#1675b9','#b32926','#448039'];
export const NOTE_MORE_COLORS=['#202020','#666666','#aaaaaa','#b32926','#e28b30','#b59a25','#448039','#269f98','#1675b9','#314a97','#9164a7','#d15b91'];
const valid=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
export function recentNoteColors(old,value){return valid(value)?[value.toLowerCase(),...(Array.isArray(old)?old:[]).filter(c=>valid(c)&&c.toLowerCase()!==value.toLowerCase()).map(c=>c.toLowerCase())].slice(0,4):[];}
export function lastNoteColor(tool,fallback='#202020'){const c=read('fictio-note-color-'+tool,fallback);return valid(c)?c:fallback;}
export function noteColorControl({value='#202020',tool='text',onChange=()=>{},label='顏色',compact=false,onClear}={}){
 const root=document.createElement('div');root.className='note-color-control';root.setAttribute('aria-label',label);
 let current=valid(value)?value.toLowerCase():lastNoteColor(tool),recent=read('fictio-note-recent-colors',[]);
 const quick=document.createElement('div');quick.className='note-color-quick';
 const more=document.createElement('button');more.type='button';more.className='note-color-more';more.textContent=compact?label:'⋯';more.setAttribute('aria-label',compact?label:label+'：更多顏色');more.setAttribute('aria-expanded','false');
 const panel=document.createElement('div');panel.className='note-color-popover';panel.hidden=!compact;panel.setAttribute('role','group');panel.setAttribute('aria-label','色票');
 const choose=c=>{if(!valid(c))return;current=c.toLowerCase();recent=recentNoteColors(recent,current);write('fictio-note-recent-colors',recent);write('fictio-note-color-'+tool,current);close();draw();onChange(current);};
 const swatch=c=>{const b=document.createElement('button');b.type='button';b.className='note-color-swatch';b.style.setProperty('--swatch',c);b.setAttribute('aria-label',label+' '+c);b.setAttribute('aria-pressed',String(current===c));b.onclick=()=>choose(c);return b;};
 const close=()=>{
  if(compact)closeActionMenu(panel);
  else{panel.hidden=true;more.setAttribute('aria-expanded','false');}
 };
 const draw=()=>{if(!compact)quick.replaceChildren(...NOTE_COLORS.map(swatch));panel.replaceChildren();const all=document.createElement('div');all.className='note-color-grid';all.append(...NOTE_MORE_COLORS.map(swatch));panel.append(all);const title=document.createElement('small');title.textContent='近期使用';const row=document.createElement('div');row.className='note-color-quick';row.append(...(Array.isArray(recent)?recent.filter(valid):[]).map(swatch));panel.append(title,row);const custom=document.createElement('input');custom.type='color';custom.value=current;custom.setAttribute('aria-label','自訂顏色');custom.onchange=()=>choose(custom.value);panel.append(custom);
  if(onClear){
   const clear=document.createElement('button');
   clear.type='button';
   clear.textContent='無填色';
   clear.onclick=()=>{close();onClear();};
   panel.append(clear);
  }
 };
 if(compact){
  panel.setAttribute('popover','auto');
  bindActionMenu(more,panel);
  more.onclick=()=>{if(panel.matches(':popover-open'))panel.hidePopover();else panel.showPopover();};
  root.append(more,panel);
 }else{
  more.onclick=()=>{panel.hidden=!panel.hidden;more.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){const r=more.getBoundingClientRect();panel.style.top=Math.min(r.bottom+4,Math.max(4,window.innerHeight-210))+'px';panel.style.left=Math.max(4,Math.min(r.left,window.innerWidth-208))+'px';}};
  root.append(quick,more,panel);
 }
 if(!compact)root.addEventListener('pointerdown',event=>{if(event.target.closest('button'))event.preventDefault();});
 root.addEventListener('keydown',event=>{if(event.key==='Escape')close();});
 draw();return root;
}
