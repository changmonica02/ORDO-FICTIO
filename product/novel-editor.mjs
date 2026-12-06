export const NOVEL_COVER_MAX_BYTES=3*1024*1024;
const NOVEL_COVER_TYPES=new Set(['image/png','image/jpeg','image/webp']);
export function isSupportedNovelCover(file){return Boolean(file&&NOVEL_COVER_TYPES.has(file.type)&&Number.isFinite(file.size)&&file.size>0&&file.size<=NOVEL_COVER_MAX_BYTES)}
export function novelCoverAsset(novel,settings=novel?.novel_settings){
 const id=normalizeNovelSettings(settings).coverAssetId;
 return (novel?.assets??[]).find(file=>file.id===id&&NOVEL_COVER_TYPES.has(file.mimeType))??null;
}
export const DEFAULT_NOVEL_SETTINGS=Object.freeze({
 chaptersEnabled:false,synopsis:'',chapterOrder:[],theme:'parchment',fontSize:18,fontFamily:'serif',
 lineHeight:2,paragraphIndent:true,showWordCount:true,tocExpanded:true,settingsCollapsed:true,
});
const THEMES=Object.freeze({
 parchment:{background:'#f4ead5',color:'#352d25'},
 cream:{background:'#fff7e8',color:'#332d27'},
 eye_care:{background:'#e7efe1',color:'#29362b'},
 dark:{background:'#242424',color:'#eeeeee'},
 pure_white:{background:'#ffffff',color:'#202020'},
});
export function normalizeNovelSettings(value={}){
 const settings={...DEFAULT_NOVEL_SETTINGS,...value};
 settings.chapterOrder=Array.isArray(settings.chapterOrder)?[...new Set(settings.chapterOrder.filter(id=>typeof id==='string'))]:[];
 settings.fontSize=Math.max(14,Math.min(26,Number(settings.fontSize)||18));
 settings.lineHeight=Math.max(1.6,Math.min(2.4,Number(settings.lineHeight)||2));
 if(!Object.hasOwn(THEMES,settings.theme))settings.theme='parchment';
 if(!['serif','sans','kai'].includes(settings.fontFamily))settings.fontFamily='serif';
 return settings;
}
export function orderedNovelChapters(novel,chapters){
 const order=normalizeNovelSettings(novel?.novel_settings).chapterOrder;
 const byId=new Map(chapters.filter(item=>item.parent===novel.id&&!item.deleted).map(item=>[item.id,item]));
 const result=order.flatMap(id=>byId.has(id)?[byId.get(id)]:[]);
 const used=new Set(result.map(item=>item.id));
 const remainder=chapters.filter(item=>item.parent===novel.id&&!item.deleted&&!used.has(item.id))
  .slice().sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0)||a.title.localeCompare(b.title,'zh-TW'));
 return [...result,...remainder];
}
export function chapterNeighbors(chapters,id){
 const index=chapters.findIndex(item=>item.id===id);
 return {previous:index>0?chapters[index-1]:null,next:index>=0&&index<chapters.length-1?chapters[index+1]:null};
}
export function wordCount(text=''){const value=String(text);const cjk=(value.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)??[]).length;const latin=(value.match(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g)??[]).length;return cjk+latin}
export function parseNovelBody(text=''){
 const blocks=[];let paragraph;
 for(const line of String(text).split(/\r?\n/)){
  if(!line.trim()){paragraph=undefined;continue;}
  const heading=/^(#{1,2})\s+(.+)$/.exec(line.trim());
  if(heading){blocks.push({type:heading[1].length===1?'h1':'h2',text:heading[2]});paragraph=undefined;continue;}
  if(paragraph)paragraph.text+='\n'+line;
  else{paragraph={type:'paragraph',text:line};blocks.push(paragraph);}
 }
 return blocks.map(block=>{
  const value=block.text;
  const segments=[];let cursor=0;
  const inline=/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  for(const match of value.matchAll(inline)){
   if(match.index>cursor)segments.push({type:'text',text:value.slice(cursor,match.index)});
   segments.push({type:match[1]?'strong':'em',text:match[1]??match[2]});
   cursor=match.index+match[0].length;
  }
  if(cursor<value.length)segments.push({type:'text',text:value.slice(cursor)});
  if(!segments.length)segments.push({type:'text',text:value});
  return {type:block.type,segments};
 });
}
export function novelReaderStyle(settings){
 const value=normalizeNovelSettings(settings),theme=THEMES[value.theme];
 return {backgroundColor:theme.background,color:theme.color,fontSize:value.fontSize+'px',
  lineHeight:String(value.lineHeight),fontFamily:value.fontFamily==='serif'?'serif':value.fontFamily==='kai'?'"DFKai-SB", KaiTi, "Kaiti TC", STKaiti, serif':'system-ui,sans-serif',
  textIndent:value.paragraphIndent?'2em':'0'};
}

