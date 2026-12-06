// Heart Archive v1: only Love Score data; no full chat, connection credentials or appearance.
import { branchKey, branchMatches, groupDiaryKey, groupDiaryStates, relationshipState, managedHeartState, heartMemoryScope, groupDiaryIdentity } from './slowburn-core.js';
export const ARCHIVE_LIMIT=64*1024*1024;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const forbidden=k=>['__proto__','prototype','constructor'].includes(k)||/^(?:genApiKey|genEndpoint|api[_-]?key|password|authorization|access[_-]?token|refresh[_-]?token|secret[_-]?key|credential[s]?)$/i.test(k);
export const validId=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!['__proto__','prototype','constructor','__global__'].includes(x);
export function cleanCopy(x,depth=0){
 if(depth>64)throw Error('Слишком глубокая структура архива');
 if(x===null||typeof x==='boolean'||typeof x==='string')return x;
 if(typeof x==='number')return Number.isFinite(x)?x:null;
 if(Array.isArray(x))return x.map(v=>cleanCopy(v,depth+1));
 if(obj(x)){const out={};for(const [k,v] of Object.entries(x))if(!forbidden(k)&&v!==undefined&&typeof v!=='function')out[k]=cleanCopy(v,depth+1);return out;}
 return null;
}
const finite=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
function validateSubject(x){
 if(!obj(x)||!finite(x.maxScore,1,1000000)||!finite(x.score,-100,x.maxScore))throw Error('Некорректные очки или максимум');
 if(x._livingPulse!=null&&!finite(x._livingPulse,-50,50))throw Error('Некорректный пульс');
 if(x._livingMode!=null&&!['pulse','grow','classic'].includes(x._livingMode))throw Error('Неизвестный режим связи');
 if(x._bondSignals!=null&&(!obj(x._bondSignals)||Object.values(x._bondSignals).some(v=>!finite(v,0,100))))throw Error('Некорректные эмоции');
}
export function validateData(d){
 validateSubject(d);
 for(const k of ['scoreLog','groupNpcs','_msgSnapshots','_groupDiary','_heartMemoryOverrides','_livingHistory'])if(d[k]!=null&&!Array.isArray(d[k]))throw Error('Некорректная запись: '+k);
 const ids=new Set();for(const n of d.groupNpcs||[]){validateSubject(n);const id=String(n.id??'');if(!validId(id)||ids.has(id))throw Error('Некорректный ID героя');ids.add(id);}
 return d;
}
function hash(v){let h=2166136261;const t=String(v??'');for(let i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),16777619);return t.length+':'+(h>>>0);}
const swipeText=(m,i)=>i===(m.swipe_id??0)?m.mes:m.swipes?.[i];
export function collectReviews(chat){
 const rows=[];
 for(let index=0;index<chat.length;index++){
  const m=chat[index];if(!m||m.is_user||m.is_system)continue;
  const found=new Map(),collect=reviews=>{if(obj(reviews))for(const [k,v] of Object.entries(reviews))if(/^\d+$/.test(k)&&obj(v)&&[1,2,3].includes(v.version))found.set(Number(k),v);};
  for(const swipe of m.swipe_info||[])collect(swipe?.extra?.lsAutoReviews);
  collect(m.extra?.lsAutoReviews);
  for(const [swipe,record] of found){
   const t=swipeText(m,swipe);if(typeof t!=='string'||record.text!==t)continue;
   const data=cleanCopy(record);delete data.text;
   rows.push({index,swipe,hash:hash(t),name:String(m.name||''),data});
  }
 }
 return rows;
}
export function captureChat(d,chat){
 const record=relationshipState(d,chat).record;
 const solo=managedHeartState(d,chat,record);
 const groups=[...groupDiaryStates(d,chat)].map(([id,state])=>{const n=(d.groupNpcs||[]).find(x=>x.id===id);return {id:String(id),state:managedHeartState(d,chat,state,heartMemoryScope(n))};});
 const portable=x=>{if(!x)return null;const y=cleanCopy(x);delete y.text;return y;};
 return {key:branchKey(chat),count:chat.length,reviews:collectReviews(chat),solo:portable(solo),groups:groups.map(g=>({...g,state:portable(g.state)}))};
}
export function createArchive(entries){
 return {format:'love-score-heart-archive',version:1,createdAt:new Date().toISOString(),stories:entries.map(e=>({id:e.id,label:String(e.label||e.id).slice(0,512),data:cleanCopy(e.data),messages:e.messages?cleanCopy(e.messages):null}))};
}
function validMessages(m){return obj(m)&&typeof m.key==='string'&&Number.isInteger(m.count)&&m.count>=0&&Array.isArray(m.reviews)&&Array.isArray(m.groups)&&m.reviews.every(x=>obj(x)&&Number.isInteger(x.index)&&x.index>=0&&x.index<m.count&&Number.isInteger(x.swipe)&&x.swipe>=0&&typeof x.hash==='string'&&obj(x.data)&&[1,2,3].includes(x.data.version));}
export function parseArchive(text){
 if(typeof text!=='string'||text.length>ARCHIVE_LIMIT)throw Error('Архив слишком большой (максимум 64 МБ)');
 let a;try{a=JSON.parse(text);}catch{throw Error('Не удалось прочитать JSON');}
 if(!obj(a)||a.format!=='love-score-heart-archive'||a.version!==1||!Array.isArray(a.stories)||a.stories.length>10000)throw Error('Неподдерживаемый формат архива Love Score');
 const ids=new Set(),stories=[];
 for(const raw of a.stories){
  if(!obj(raw)||!validId(raw.id)||ids.has(raw.id))throw Error('Некорректный или повторяющийся ID истории');
  ids.add(raw.id);const data=validateData(cleanCopy(raw.data)),m=raw.messages==null?null:cleanCopy(raw.messages);
  if(m&&!validMessages(m)||data._archiveMessages!=null&&!validMessages(data._archiveMessages))throw Error('Некорректные записи AI');
  stories.push({id:raw.id,label:String(raw.label||raw.id).slice(0,512),data,messages:m});
 }
 return {...a,stories};
}
export function restoreReviews(snapshot,chat){
 if(!snapshot||!branchMatches(snapshot.key,chat)||snapshot.count!==chat.length)return {matched:false,count:0};
 let count=0;
 for(const row of snapshot.reviews||[]){
  const m=chat[row.index],t=m&&swipeText(m,row.swipe);
  if(!m||m.is_user||m.is_system||String(m.name||'')!==row.name||typeof t!=='string'||hash(t)!==row.hash)continue;
  const record={...cleanCopy(row.data),text:t};
  const attach=target=>{if(!target)return;target.extra||={};target.extra.lsAutoReviews||={};target.extra.lsAutoReviews[row.swipe]=record;};
  attach(m);attach(m.swipe_info?.[row.swipe]);count++;
 }
 return {matched:true,count};
}
export function importStories(store,stories,{replace=new Set(),selected=null}={}){
 const next={...store};let added=0,replaced=0,skipped=0;
 for(const e of stories){
  if(selected&&!selected.has(e.id)){skipped++;continue;}
  if(Object.hasOwn(next,e.id)&&!replace.has(e.id)){skipped++;continue;}
  if(Object.hasOwn(next,e.id))replaced++;else added++;
  const d=cleanCopy(e.data);if(e.messages){if(d._archiveMessages&&d._archiveMessages.key!==e.messages.key)d._archivePreviousMessages=d._archiveMessages;d._archiveMessages=cleanCopy(e.messages);}d._archiveLabel=e.label;next[e.id]=d;
 }
 return {store:next,added,replaced,skipped};
}
export function transferStory(e,chat){
 const d=cleanCopy(e.data),m=e.messages||d._archiveMessages;
 const source={baseline:d._autoBaseline||null,groupDiary:d._groupDiary||[],memoryOverrides:d._heartMemoryOverrides||[],snapshots:d._msgSnapshots||[],messages:d._archiveMessages||null};
 d._archiveTransferSource=source;
 d._msgSnapshots=[];d._autoFloor=chat.length;d._autoLocalStart=chat.length;
 delete d._autoBaseline;delete d._groupDiary;delete d._groupAuto;delete d._autoProfileAttempt;delete d._heartMemoryOverrides;
 if(d._autoProfile)d._autoProfile.manual=true;
 const portable=m?.solo||source.baseline;
 if(portable){d._autoBaseline={...cleanCopy(portable),before:chat.length,contextKey:branchKey(chat),source:'archive',at:Date.now()};}
 const groups=m?.groups?.length?m.groups:(d.groupNpcs||[]).map(n=>({id:String(n.id),state:[...source.groupDiary].reverse().flatMap(c=>Array.isArray(c?.states)?c.states:[]).find(e=>e?.identity===groupDiaryIdentity(n))?.state}));
 if(groups.length){const states=groups.map(g=>{const n=(d.groupNpcs||[]).find(x=>String(x.id)===g.id);return n&&g.state?{identity:groupDiaryIdentity(n),state:cleanCopy(g.state)}:null;}).filter(Boolean);if(states.length)d._groupDiary=[{before:chat.length,contextKey:groupDiaryKey(chat),states,at:Date.now()}];}
 if(m)d._archiveMessages=cleanCopy(m);
 d._archiveLabel=e.label;
 return d;
}
