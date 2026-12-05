// User-triggered only. The local Tavern API supplies saved chat metadata, not AI.
import { saveSettingsDebounced, getRequestHeaders } from '../../../../script.js';
import { cfg, getChat, getChatId, chatLoveData, escHtml, toast, ensureLDFields } from './config.js';
import { invalidateAutoReview } from './slowburn-observer.js';
import { captureChat, createArchive, parseArchive, importStories, restoreReviews, transferStory, ARCHIVE_LIMIT, validId } from './archive-core.js';
import { branchKey } from './slowburn-core.js';
const $=id=>document.getElementById(id),esc=escHtml;
const icon=n=>'<i class="fa-solid '+n+'" aria-hidden="true"></i>';
let draft=null,busy=false;
const bytes=n=>n<1024?n+' Б':n<1048576?(n/1024).toFixed(1)+' КБ':(n/1048576).toFixed(1)+' МБ';
const fileId=x=>String(x??'').replace(/\.jsonl$/i,'');
const current=()=>String(getChatId());
const entries=()=>Object.entries(cfg().chatLoveData||{}).filter(([id,d])=>validId(id)&&d&&typeof d==='object');
function label(id,d){return String(d._archiveLabel||id);}
export function archiveHTML(){return '<section id="ls-archive" class="ls-archive"><div class="ls-archive-title">'+icon('fa-box-archive')+'<div><b>Архив сердца</b><small>Профили, память и история отношений</small></div></div><div id="ls-archive-stats" class="ls-archive-stats"></div><div class="ls-archive-actions"><button type="button" class="ls-archive-tile" data-archive="export">'+icon('fa-download')+'<b>Экспорт</b><small>Сохранить архив</small></button><button type="button" class="ls-archive-tile" data-archive="import">'+icon('fa-upload')+'<b>Импорт</b><small>Восстановить архив</small></button></div><input type="file" id="ls-archive-file" accept=".json,application/json" hidden><div id="ls-archive-work"></div><div class="ls-archive-list-head"><b>Истории</b><input type="search" id="ls-archive-search" placeholder="Поиск" aria-label="Поиск истории"></div><div id="ls-archive-list"></div><div class="ls-archive-note">Только данные Love Score. Без оформления, API-ключей и текста переписки.</div></section>';}
export function renderArchive(){
 if(!$('ls-archive'))return;
 const all=entries(),q=String($('ls-archive-search')?.value||'').toLowerCase();
 $('ls-archive-stats').innerHTML='<div><small>Истории</small><b>'+all.length+'</b></div><div><small>Объём записей</small><b>'+bytes(new TextEncoder().encode(JSON.stringify(cfg().chatLoveData||{})).length)+'</b></div>';
 $('ls-archive-list').innerHTML=all.filter(([id,d])=>label(id,d).toLowerCase().includes(q)).map(([id,d])=>'<div class="ls-archive-row"><span class="ls-archive-row-icon">'+icon('fa-heart')+'</span><span class="ls-archive-row-label"><b>'+esc(label(id,d))+'</b><small>'+(id===current()?'Текущая история · ':'')+(d._livingMode==='pulse'?'Устоявшаяся связь':esc(d.score)+' / '+esc(d.maxScore))+(d.groupNpcs?.length?' · '+d.groupNpcs.length+' героев':'')+(d._archiveMessages?' · записи AI ожидают совпадения чата':'')+'</small></span><button type="button" class="ls-archive-icon-btn" data-archive="one" data-id="'+esc(id)+'" title="Экспортировать историю" aria-label="Экспортировать историю">'+icon('fa-download')+'</button></div>').join('')||'<div class="ls-archive-note">Историй не найдено</div>';
}
const work=html=>{const e=$('ls-archive-work');if(e)e.innerHTML=html;};
const controls=()=>'<div class="ls-archive-inline"><button type="button" class="menu_button" data-archive="cancel">Отмена</button>';
function exportMenu(){draft=null;work('<div class="ls-archive-box"><b>Сохранить данные</b><label><input type="radio" name="ls-archive-scope" value="all" checked> Все истории</label><label><input type="radio" name="ls-archive-scope" value="current"> Текущая история</label><label><input type="radio" name="ls-archive-scope" value="selected"> Выбрать истории</label><div id="ls-archive-selection" hidden>'+entries().map(([id,d])=>'<label><input type="checkbox" class="ls-archive-select" value="'+esc(id)+'"> '+esc(label(id,d))+'</label>').join('')+'</div><small>Профили, оценки, эмоции, герои, память и доступные записи AI. Без оформления.</small>'+controls()+'<button type="button" class="menu_button ls-archive-primary" data-archive="download">'+icon('fa-download')+' Скачать JSON</button></div></div>');}
async function post(path,body){const res=await fetch(path,{method:'POST',headers:getRequestHeaders(),body:JSON.stringify(body)});if(!res.ok)throw Error('HTTP '+res.status);return res.json();}
function extractChat(raw){if(!Array.isArray(raw))return null;return raw.filter(x=>x&&typeof x.mes==='string');}
async function readInactive(id,lookup){
 const matches=lookup.filter(e=>fileId(e.file_name)===fileId(id));if(matches.length!==1)return null;
 const e=matches[0],file=fileId(e.file_name);
 if(e.group!=null)return extractChat(await post('/api/chats/group/get',{id:file}));
 if(e.avatar)return extractChat(await post('/api/chats/get',{avatar_url:e.avatar,file_name:file}));
 return null;
}
function download(a){
 const text=JSON.stringify(a,null,2);if(new TextEncoder().encode(text).length>ARCHIVE_LIMIT)throw Error('Архив больше 64 МБ. Экспортируй истории частями.');
 const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='love-score-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function collect(ids,progress=true){
 const cur=current(),initial=entries().filter(([id])=>ids.includes(id)).map(([id,d])=>({id,label:label(id,d),data:structuredClone(d),messages:null}));
 if(!initial.length)throw Error('Выбери хотя бы одну историю');
 const active=initial.find(e=>e.id===cur);if(active)active.messages=captureChat(active.data,getChat());
 let lookup=[];if(initial.some(e=>e.id!==cur)){if(progress)work('<div class="ls-archive-box">Читаю сохранённые записи AI…</div>');try{const a=await post('/api/chats/recent',{max:100000,metadata:false});if(Array.isArray(a))lookup=a;}catch{}}
 let unavailable=0,reviewCount=0;
 for(let i=0;i<initial.length;i++){
  const e=initial[i];
  if(e.id!==cur){if(progress)work('<div class="ls-archive-box">Сохраняю историю '+(i+1)+' / '+initial.length+'…</div>');try{const chat=await readInactive(e.id,lookup);if(chat)e.messages=captureChat(e.data,chat);}catch{}}
  if(!e.messages&&e.data._archiveMessages)e.messages=e.data._archiveMessages;
  if(!e.messages)unavailable++;else reviewCount+=e.messages.reviews?.length||0;
 }
 return {archive:createArchive(initial),unavailable,reviewCount};
}
async function doExport(ids){
 if(busy)return;busy=true;
 try{const a=await collect(ids);download(a.archive);work('<div class="ls-archive-box"><b>'+icon('fa-circle-check')+' Архив сохранён</b><small>'+a.archive.stories.length+' историй · '+a.reviewCount+' записей AI.'+(a.unavailable?' Не удалось прочитать переписку для '+a.unavailable+' историй; их локальные данные сохранены.':'')+'</small></div>');}
 catch(e){work('<div class="ls-archive-box">'+esc(e.message||e)+'</div>');toast('warning',String(e.message||e));}finally{busy=false;}
}
function importMenu(a){
 draft=a;
 const store=cfg().chatLoveData||{},conflicts=a.stories.filter(e=>Object.hasOwn(store,e.id)).length,missing=a.stories.filter(e=>!e.messages&&!e.data._archiveMessages).length;
 work('<div class="ls-archive-box"><b>'+icon('fa-file-circle-check')+' Архив проверен</b><small>'+a.stories.length+' историй · '+conflicts+' совпадений'+(missing?' · '+missing+' без доступных записей AI':'')+'</small><label>При совпадении<select id="ls-archive-conflict"><option value="keep">Сохранить текущие</option><option value="choose">Выбрать вручную</option><option value="replace">Заменить из архива</option></select></label><div id="ls-archive-import-list">'+a.stories.map(e=>'<label><input type="checkbox" class="ls-archive-import-check" value="'+esc(e.id)+'" '+(Object.hasOwn(store,e.id)?'':'checked')+'> <span>'+esc(e.label)+(Object.hasOwn(store,e.id)?' · уже есть':' · новая')+'</span></label>').join('')+'</div>'+controls()+'<button type="button" class="menu_button ls-archive-primary" data-archive="restore">Восстановить</button></div>'+(a.stories.length===1?'<button type="button" class="menu_button" data-archive="transfer">'+icon('fa-link')+' Перенести связь в текущий чат</button><small>Переносит состояние, не чужие сообщения.</small>':'')+'</div>');
}
async function loadFile(f){if(!f||busy)return;busy=true;try{if(f.size>ARCHIVE_LIMIT)throw Error('Файл больше 64 МБ');importMenu(parseArchive(await f.text()));}catch(e){draft=null;work('<div class="ls-archive-box">'+esc(e.message||e)+'</div>');}finally{busy=false;}}
export function activateArchiveReviews(){
 const d=chatLoveData(),a=d._archiveMessages;if(!a)return;
 const chat=getChat(),result=restoreReviews(a,chat);
 if(!result.matched||result.count!==(a.reviews||[]).length)return;
 // Keep the portable record until the host has actually persisted the restored metadata.
 if(result.count){const ctx=SillyTavern.getContext();if(typeof ctx.saveChat!=='function')return;try{Promise.resolve(ctx.saveChat()).then(()=>{if(d._archiveMessages===a){delete d._archiveMessages;saveSettingsDebounced();}}).catch(()=>toast('warning','Не удалось сохранить записи AI в файле чата'));}catch{}}
 else{delete d._archiveMessages;saveSettingsDebounced();}
}
async function commitImport(transfer,refresh){
 if(!draft||busy)return;busy=true;
 try{
 const a=draft,store=cfg().chatLoveData||{},cur=current(),before=branchKey(getChat());
 const selected=new Set([...document.querySelectorAll('.ls-archive-import-check:checked')].map(e=>e.value)),policy=$('ls-archive-conflict')?.value||'keep';
 const replace=new Set(a.stories.filter(e=>selected.has(e.id)&&Object.hasOwn(store,e.id)&&policy!=='keep').map(e=>e.id));
 const victims=transfer?[cur]:[...replace];
 if(transfer&&(!validId(cur)||a.stories.length!==1))throw Error('Открой нужный чат');
 if(!transfer&&!selected.size)throw Error('Выбери истории');
 if(victims.length){
  if(!window.confirm('Заменить данные Love Score? Сначала будет скачана резервная копия.'))return;
  const old=await collect(victims,false);
  if(old.unavailable&&!window.confirm('Часть записей AI недоступна для резервной копии. Продолжить замену?'))return;
  download(old.archive);
 }
 if(current()!==cur||branchKey(getChat())!==before||cfg().chatLoveData!==store||draft!==a)throw Error('Чат изменился, импорт отменён');
 invalidateAutoReview();
 if(transfer){const d=transferStory(a.stories[0],getChat());cfg().chatLoveData={...store,[cur]:ensureLDFields(d)};}
 else{const result=importStories(store,a.stories,{selected,replace});cfg().chatLoveData=result.store;toast('success','Добавлено: '+result.added+' · заменено: '+result.replaced+' · пропущено: '+result.skipped);}
 draft=null;activateArchiveReviews();saveSettingsDebounced();refresh();renderArchive();work('<div class="ls-archive-box"><b>'+icon('fa-circle-check')+' Данные восстановлены</b><small>Если переписка не совпадает, записи AI сохраняются в архиве до открытия подходящего чата.</small></div>');
 }catch(e){toast('warning',String(e.message||e));}finally{busy=false;}
}
export function bindArchive(root,refresh){
 if(!root||root.dataset.archiveBound)return;root.dataset.archiveBound='1';
 root.addEventListener('click',e=>{const b=e.target.closest('[data-archive]');if(!b||busy)return;const act=b.dataset.archive;
 if(act==='export')exportMenu();else if(act==='import')$('ls-archive-file')?.click();else if(act==='cancel'){draft=null;work('');}else if(act==='one')doExport([b.dataset.id]);else if(act==='download'){const scope=document.querySelector('input[name="ls-archive-scope"]:checked')?.value;doExport(scope==='current'?[current()]:scope==='selected'?[...document.querySelectorAll('.ls-archive-select:checked')].map(x=>x.value):entries().map(x=>x[0]));}else if(act==='restore'||act==='transfer')commitImport(act==='transfer',refresh);
 });
 root.addEventListener('change',e=>{if(e.target.id==='ls-archive-file'){const f=e.target.files?.[0];e.target.value='';loadFile(f);}if(e.target.name==='ls-archive-scope')$('ls-archive-selection').hidden=e.target.value!=='selected';if(e.target.id==='ls-archive-conflict'){const store=cfg().chatLoveData||{};for(const cb of root.querySelectorAll('.ls-archive-import-check'))if(Object.hasOwn(store,cb.value))cb.checked=e.target.value==='replace';}});
 root.addEventListener('input',e=>{if(e.target.id==='ls-archive-search')renderArchive();});
}

export const ARCHIVE_CSS="\n.ls-archive{display:grid;gap:9px;min-width:0;color:var(--ls-ink)}.ls-archive-title{display:flex;align-items:center;gap:10px;padding:4px 0}.ls-archive-title>i{font-size:24px;color:var(--ls-rose)}.ls-archive-title>div,.ls-archive-row-label,.ls-archive-tile{display:flex;flex-direction:column;gap:3px;min-width:0}.ls-archive small,.ls-archive-note{font-size:11px;color:var(--ls-muted);line-height:1.45;overflow-wrap:anywhere}.ls-archive-stats,.ls-archive-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.ls-archive-stats>div,.ls-archive-tile,.ls-archive-box{padding:10px;border:1px solid var(--ls-line);border-radius:11px;background:var(--ls-surface);min-width:0;box-sizing:border-box}.ls-archive-stats>div{display:grid;gap:3px}.ls-archive-stats b{font-size:18px}.ls-panel-inner .ls-archive-tile{align-items:center;justify-content:center;text-align:center;min-height:84px;font:inherit;color:var(--ls-ink);white-space:normal;cursor:pointer;background:color-mix(in srgb,var(--ls-rose) 9%,var(--ls-surface))}.ls-archive-tile i{font-size:20px;color:var(--ls-rose)}.ls-archive-tile:last-child i{color:var(--ls-blue)}.ls-archive-list-head,.ls-archive-row,.ls-archive-inline{display:flex;align-items:center;gap:7px;min-width:0}.ls-archive-list-head>input{flex:1;min-width:0;max-width:50%;margin-left:auto}.ls-archive-row{padding:7px 3px;border-bottom:1px solid var(--ls-line)}.ls-archive-row-icon{display:grid;place-items:center;width:30px;height:30px;flex:none;border-radius:8px;color:var(--ls-rose);background:color-mix(in srgb,var(--ls-rose) 12%,transparent)}.ls-archive-row-label{flex:1}.ls-archive-row-label b{font-size:12px;overflow-wrap:anywhere}.ls-panel-inner .ls-archive-icon-btn{border:0;background:transparent;color:var(--ls-muted);padding:8px;cursor:pointer}.ls-archive-box{display:grid;gap:8px;font-size:12px}.ls-archive-box label{display:flex;align-items:center;gap:6px;min-width:0;overflow-wrap:anywhere}.ls-archive-box label>select{min-width:0;flex:1}.ls-archive-inline{justify-content:flex-end;flex-wrap:wrap}.ls-archive-primary{background:color-mix(in srgb,var(--ls-rose) 22%,var(--ls-surface))!important;border-color:var(--ls-rose)!important}#ls-archive-selection,#ls-archive-import-list{max-height:220px;overflow:auto;padding:3px;display:grid;gap:5px}#ls-archive-selection[hidden]{display:none}.ls-archive-maintenance{margin-top:12px}.ls-archive-maintenance>summary{font-size:12px;color:var(--ls-muted);cursor:pointer}\n";
