// Story Heart: explicit, preview-first manual analysis. No polling or extra background requests.
import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, chatLoveData, getChatId, getNativeGroup, escHtml, toast } from './config.js';
import { getConnectionProfiles } from './ai.js';
import { previewHistoryImport, applyHistoryImport, reviewGroupDiary, groupDiaryTargets, isGroupDiaryBusy, getGroupAutoStatus, configureGroupAuto, getAutoReviewStatus } from './slowburn-observer.js';
import { relationshipState, characterReply, GROUP_DIARY_LIMIT, historySuggestedScore, branchKey, reviewInterval, groupDiaryStates } from './slowburn-core.js';
import { refreshWidget } from './heart.js';
import { updatePromptInjection } from './prompt.js';
export const STORY_CORE_CSS = "\n.ls-panel-inner .ls-story-shell{border:1px solid var(--ls-line);border-radius:14px;background:var(--ls-surface);margin:7px 0 10px;overflow:hidden;min-width:0}.ls-story-shell .ls-story-card{border:0;border-radius:0;margin:0;background:transparent;padding:10px}.ls-story-shell .ls-story-head{cursor:default}.ls-story-shell .ls-story-settings{padding:0 10px 10px;min-width:0}.ls-story-settings>.ls-fold,.ls-story-settings>#ls-story-manual-tools>.ls-fold{margin:4px 0}.ls-story-settings .ls-story-enabled{margin:8px 0 2px;font-size:12px}.ls-story-group .ls-solo-review-interval{display:none!important}.ls-story-shell .ls-autocard{margin:0;padding:8px;box-shadow:none}.ls-story-settings #ls-story-connection .ls-model-row{min-width:0}.ls-story-settings #ls-story-connection select{min-width:0;max-width:100%}\n" + "\n.ls-panel-inner .ls-story-quick{width:100%;margin:5px 0 2px;min-height:36px;border:1px solid var(--ls-line);border-radius:9px;background:color-mix(in srgb,var(--ls-rose) 13%,var(--ls-surface));color:var(--ls-ink);font-size:12px}\n.ls-panel-inner .ls-story-quick i,.ls-story-head i{color:var(--ls-rose)}\n.ls-story-card{padding:10px;border:1px solid var(--ls-line);border-radius:14px;background:var(--ls-surface);color:var(--ls-ink);margin:7px 0 10px;min-width:0}\n.ls-story-head{display:flex;align-items:center;gap:8px;width:100%;border:0;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer;padding:3px;min-height:36px}\n.ls-story-head strong{flex:1;font-size:13px}.ls-story-head small{font-size:10px;color:var(--ls-muted);font-weight:400;display:block;margin-top:3px}.ls-story-body{padding-top:9px}\n.ls-story-map{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(64px,.75fr) minmax(0,1fr);grid-template-rows:repeat(3,minmax(45px,auto));gap:7px;align-items:center;padding:4px 0 8px;isolation:isolate}\n.ls-story-lines{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}.ls-story-lines path{stroke:var(--ls-rose);stroke-width:1;stroke-dasharray:3 4;fill:none;opacity:.75}.ls-story-lines path.off{opacity:.15}\n.ls-story-node{box-sizing:border-box;min-width:0;min-height:45px;padding:5px 3px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;text-align:center;border:1px solid var(--ls-line);border-radius:10px;background:var(--ls-surface);color:var(--ls-muted);font:inherit;font-size:11px;line-height:1.15;cursor:pointer;overflow-wrap:anywhere}\n.ls-story-node[aria-pressed=true]{border-color:color-mix(in srgb,var(--ls-rose) 72%,var(--ls-line));background:color-mix(in srgb,var(--ls-rose) 12%,var(--ls-surface));color:var(--ls-ink)}.ls-story-node[aria-pressed=true] i{color:var(--ls-rose)}.ls-story-node:disabled{opacity:.42;cursor:default}\n.ls-story-heart{grid-column:2;grid-row:1/4;display:grid;place-items:center;min-width:0;position:relative;pointer-events:none}.ls-story-heart svg{width:100%;max-width:92px;height:auto;overflow:visible}.ls-story-heart svg path{fill:color-mix(in srgb,var(--ls-rose) 75%,var(--ls-surface));stroke:var(--ls-rose);stroke-width:1.2}.ls-story-heart svg circle{stroke:var(--ls-rose);stroke-dasharray:2 4;fill:none;opacity:.6}.ls-story-heart svg text{fill:var(--ls-ink);font-size:17px;font-weight:700;text-anchor:middle}.ls-story-heart svg text:last-child{font-size:7px;font-weight:400}\n.ls-story-heart.work svg{animation:ls-story-beat 1.4s ease-in-out infinite}@keyframes ls-story-beat{50%{transform:scale(.92)}}@media(prefers-reduced-motion:reduce){.ls-story-heart.work svg{animation:none}}\n.ls-story-body .ls-story-run{display:block;width:100%;min-height:40px;margin:9px 0 3px;background:color-mix(in srgb,var(--ls-rose) 23%,var(--ls-surface));border:1px solid var(--ls-rose);border-radius:10px;color:var(--ls-ink);white-space:normal}\n.ls-story-caption{font-size:11px;color:var(--ls-muted);line-height:1.4;margin:5px 0;overflow-wrap:anywhere}.ls-story-body .ls-story-targets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.ls-story-targets label{min-width:0;font-size:12px;overflow-wrap:anywhere}\n.ls-story-result{padding:8px;margin-top:7px;border:1px solid var(--ls-line);border-radius:9px;overflow-wrap:anywhere}.ls-story-result p{font-size:12px;margin:6px 0;white-space:pre-wrap}.ls-story-result b{font-size:11px;color:var(--ls-rose)}.ls-story-result h4{margin:0 0 5px}\n.ls-story-hero-quick{display:block;min-height:27px;margin:3px 0 0;padding:2px 6px;border:1px solid var(--ls-line);border-radius:6px;background:var(--ls-surface);font:inherit;font-size:10px;color:var(--ls-rose);cursor:pointer}\n.ls-story-card select{max-width:100%;min-width:0}.ls-story-card .ls-actions{flex-wrap:wrap}.ls-story-card button:focus-visible{outline:2px solid var(--ls-rose);outline-offset:2px}\n@media(max-width:360px){.ls-story-map{gap:4px;grid-template-columns:minmax(0,1fr) 64px minmax(0,1fr)}.ls-story-node{font-size:10px}.ls-story-card{padding:7px}}\n";
const fields=[
 ['relation','Этап и связь','fa-heart','summary','allowed','barrier','meters','emotionTags','secretThought','inferredRelationship','attachmentProfile'],
 ['score','Очки любви','fa-heart-pulse'],
 ['reasons','Причины','fa-comment-dots','whatChanged','tension'],
 ['memory','Память','fa-book-open','memory','heartMemories'],
 ['initiative','Инициатива','fa-seedling','next'],
 ['timeline','Хронология','fa-calendar-days','timeline']
];
const icon=n=>'<i class="fa-solid '+n+'" aria-hidden="true"></i>';
const chat=()=>SillyTavern.getContext().chat||[];
const group=()=>!!getNativeGroup()||cfg().groupMode;
let currentId,selected=new Set(),draft=null,busy=false,error='',serial=0,enabled=new Set(['relation','reasons','memory','initiative','timeline']);
function sync(){const id=getChatId();if(id!==currentId){currentId=id;selected=new Set();draft=null;error='';serial++;}const valid=new Set(groupDiaryTargets().map(n=>String(n.id)));selected=new Set([...selected].filter(id=>valid.has(id)).slice(0,GROUP_DIARY_LIMIT));}
function available(){return fields.filter(f=>f[0]!=='score'||!group()).map(f=>f[0]);}
function chosen(){return available().filter(k=>enabled.has(k));}
function changeFields(){draft=null;error='';}
function mergeState(next,prev={},selection=[]){
 const out={...prev};const pick=new Set(selection);
 for(const [key,,, ...keys] of fields)if(pick.has(key))for(const k of keys)if(next[k]!==undefined)out[k]=next[k];
 return out;
}
function soloMerged(v,selection){
 const d=chatLoveData(),prev=relationshipState(d,chat()).record||{},out=mergeState(v,prev,selection);
 // The baseline format requires these fields. On a new story the relation module is compulsory.
 for(const k of ['summary','allowed','barrier'])if(!out[k])out[k]=v[k];
 for(const [k,max] of Object.entries({summary:240,allowed:180,barrier:180,memory:1200,next:160}))out[k]=typeof out[k]==='string'?out[k].slice(0,max):'';
 out.applySuggestedScore=selection.includes('score')&&v.applySuggestedScore===true;
 out.suggestedScorePct=v.suggestedScorePct;out.scoreReason=v.scoreReason;out.storyFields=selection;
 return out;
}
function timelineText(t){return t?('Знакомы: '+(t.known||'не указано')+' · Вместе: '+(t.together||'не указано')):'Даты и длительность не подтверждены историей.';}
function text(label,v){return '<p><b>'+label+'</b><br>'+escHtml(v||'Не определено')+'</p>';}
function resultHTML(state,selection,name=''){
 let h='<div class="ls-story-result">'+(name?'<h4>'+escHtml(name)+'</h4>':'');
 if(selection.includes('relation')){h+=text('Этап и связь',state.summary)+text('Установленная близость',state.allowed)+text('Граница',state.barrier);const m=state.meters||{};h+=text('Шкалы',Object.entries({liking:'Симпатия',trust:'Доверие',attraction:'Притяжение',attachment:'Привязанность',feelings:'Чувства',readiness:'Готовность',hurt:'Обида'}).filter(([k])=>Number.isFinite(m[k])).map(([k,l])=>l+' '+Math.round(m[k]*10)+'%').join(' · '));}
 if(selection.includes('reasons'))h+=text('Что изменилось',state.whatChanged)+text('Внутреннее противоречие',state.tension);
 if(selection.includes('memory'))h+=text('Память',state.memory)+text('События',state.heartMemories?.map(e=>e.text).join('\n'));
 if(selection.includes('initiative'))h+=text('Следующая инициатива',state.next);
 if(selection.includes('timeline'))h+=text('Хронология',timelineText(state.timeline))+(state.timeline?.quote?text('Подтверждение',state.timeline.quote):'');
 if(selection.includes('score')){const score=historySuggestedScore(state.suggestedScorePct,chatLoveData().maxScore);h+=text('Предложение по очкам',score===undefined?'Нет уверенной оценки':score+' / '+chatLoveData().maxScore)+text('Причина',state.scoreReason);if(score!==undefined)h+='<label class="checkbox_label"><input type="checkbox" data-ls-story-score'+(state.applySuggestedScore?' checked':'')+'> Изменить текущие очки</label>';}
 return h+'</div>';
}
export function renderStoryCore(){
 sync();const host=document.getElementById('ls-story-core');if(!host)return;
 const d=chatLoveData(),c=cfg(),isGroup=group(),targets=groupDiaryTargets(d),profiles=getConnectionProfiles(),profile=profiles.find(p=>p.id===c.genProfileId);
 const connection=document.getElementById('ls-story-connection');
 if(connection&&!profile&&connection.dataset.lsChat!==String(getChatId()))connection.open=true;
 if(connection)connection.dataset.lsChat=String(getChatId());
 const groupAutoOpen=host.querySelector('details.ls-story-auto')?.open;
 let h='<section class="ls-story-card"><div class="ls-story-head">'+icon('fa-heart-pulse')+'<strong>Сердце истории<small>AI-анализ отношений'+(profile?' · '+escHtml(profile.name):' · выбери профиль')+'</small></strong></div>';
 const locked=busy||isGroupDiaryBusy(d),record=isGroup?null:relationshipState(d,chat()).record,known=isGroup?groupDiaryStates(d,chat(),targets):null;const initial=isGroup?targets.some(n=>selected.has(String(n.id))&&!known.has(n.id)):!record||!record.summary||!record.allowed||!record.barrier;
 if(initial)enabled.add('relation');
 const items=chosen(),canRun=c.isEnabled&&!!profile&&chat().some(characterReply)&&items.length>0&&(!isGroup||selected.size>0)&&!locked;
 h+='<div class="ls-story-body"><div class="ls-story-map"><svg class="ls-story-lines" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden="true">';
 const lines=['M50 25 Q110 25 150 75','M250 25 Q190 25 150 75','M50 75 H150','M250 75 H150','M50 125 Q110 125 150 75','M250 125 Q190 125 150 75'];
 for(let i=0;i<fields.length;i++)h+='<path d="'+lines[i]+'" class="'+(items.includes(fields[i][0])?'':'off')+'"/>';
 h+='</svg><div class="ls-story-heart'+(busy?' work':'')+'"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48"/><path d="M50 86 C36 76 9 56 10 35 C11 13 36 10 50 30 C64 10 89 13 90 35 C91 56 64 76 50 86Z"/><text x="50" y="52">AI</text><text x="50" y="64">LOVE CORE</text></svg></div>';
 for(let i=0;i<fields.length;i++){const [key,label,ic]=fields[i],on=items.includes(key),disabled=locked||(key==='score'&&isGroup)||(key==='relation'&&initial);h+='<button type="button" class="ls-story-node" data-ls-act="story-core-field" data-v="'+key+'" style="grid-column:'+(i%2?3:1)+';grid-row:'+(Math.floor(i/2)+1)+'" aria-pressed="'+on+'"'+(disabled?' disabled':'')+' title="'+(key==='score'&&isGroup?'Очки группы не пересчитываются AI':key==='relation'&&initial?'Нужна исходная связь для первого анализа':label)+'">'+icon(ic)+'<span>'+label+'</span></button>';}
 h+='</div><div class="ls-story-caption">Выбрано: '+items.length+' · один объединённый запрос. Невыбранные разделы сохраняются. При обрезанном ответе возможен повтор согласно настройкам.'+(initial?' Для первого анализа нужна исходная связь.':'')+'</div>';
 if(isGroup){h+='<div class="ls-story-caption">Герои: '+selected.size+'/'+GROUP_DIARY_LIMIT+' · очки сохраняются</div><div class="ls-actions"><button type="button" class="menu_button" data-ls-act="story-core-all"'+(locked?' disabled':'')+'>Выбрать до '+GROUP_DIARY_LIMIT+'</button><button type="button" class="menu_button" data-ls-act="story-core-clear"'+(locked?' disabled':'')+'>Снять выбор</button></div><div class="ls-story-targets">';
 for(const n of targets){const id=String(n.id),on=selected.has(id);h+='<label class="checkbox_label"><input type="checkbox" data-ls-story-target value="'+escHtml(id)+'"'+(on?' checked':'')+((locked||(!on&&selected.size>=GROUP_DIARY_LIMIT))?' disabled':'')+'>'+escHtml(n.name)+'</label>';}
 h+='</div>';}
 if(!c.isEnabled)h+='<div class="ls-story-caption">Включи Love Score для анализа.</div>';else if(!chat().some(characterReply))h+='<div class="ls-story-caption">В чате пока нет ответов персонажей.</div>';else if(!profile)h+='<button type="button" class="menu_button" data-ls-act="story-core-settings">'+icon('fa-plug')+' Выбрать AI-профиль</button>';
 if(error)h+='<div class="ls-retry" role="alert">'+escHtml(error)+'</div>';
 if(draft){const v=draft.value,coverage=v.coverage;h+='<div class="ls-story-caption">Черновик — ещё не применён.'+(coverage?' Передано '+coverage.included+' из '+coverage.total+' сообщений; сокращено '+coverage.truncated+'.':'')+'</div>';
 if(v.warnings?.length)h+='<div class="ls-story-caption">'+v.warnings.map(escHtml).join(' · ')+'</div>';
 h+=draft.group?v.states.map(e=>resultHTML(e.state,draft.fields,e.name)).join(''):resultHTML(v.state,draft.fields);
 h+='<div class="ls-actions"><button type="button" class="menu_button" data-ls-act="story-core-apply"'+(locked?' disabled':'')+'>'+icon('fa-check')+' Применить</button><button type="button" class="menu_button" data-ls-act="story-core-cancel">Отменить</button></div>';}
 else h+='<button type="button" class="menu_button ls-story-run" data-ls-act="story-core-run"'+(!canRun?' disabled':'')+'>'+icon(busy?'fa-circle-notch fa-spin':'fa-wand-magic-sparkles')+' '+(busy?'Анализирую…':'Проанализировать историю')+'</button><div class="ls-story-caption">Результат появится перед сохранением. Очки не меняются без отдельного подтверждения.</div>';
 if(isGroup){
 const s=getGroupAutoStatus(d,chat()),interval=s.interval;
 h+='<details class="ls-fold ls-story-auto"'+(groupAutoOpen?' open':'')+'><summary>'+icon('fa-clock')+' Автоанализ группы</summary><button type="button" class="menu_button" data-ls-act="story-core-auto-toggle"'+(locked?' disabled':'')+'>'+(s.enabled?'Выключить':'Включить')+' автоанализ</button><label class="ls-setup-row">Интервал <select data-ls-story-interval'+(locked?' disabled':'')+'>'+[...new Set([5,10,15,20,30,50,100,interval])].sort((a,b)=>a-b).map(n=>'<option value="'+n+'"'+(n===interval?' selected':'')+'>'+n+' ответов</option>').join('')+'</select></label><div class="ls-story-caption">'+(!s.enabled?'Автоанализ выключен':'До пересмотра: '+s.remaining+' ответов')+'</div></details>';
 }
 const base=d._autoBaseline;const t=!isGroup&&base?.timeline&&Number.isInteger(base.before)&&base.before<=chat().length&&base.contextKey===branchKey(chat(),base.before)?base.timeline:null;
 if(t)h+='<div class="ls-story-caption">'+escHtml(timelineText(t))+'</div>';
 host.innerHTML=h+'</div></section>';
}
export function storyCoreChange(el,refresh){
 if(!el?.dataset)return false;
 if('lsStoryTarget' in el.dataset){if(!busy){if(el.checked&&selected.size<GROUP_DIARY_LIMIT)selected.add(el.value);else selected.delete(el.value);changeFields();refresh();}return true;}
 if('lsStoryScore' in el.dataset){if(draft&&!draft.group)draft.value.state.applySuggestedScore=el.checked;return true;}
 if('lsStoryProfile' in el.dataset){if(!busy){cfg().genProfileId=el.value;for(const id of ['ls-gen-profile-select','ls-ov-profile','ls-wiz-profile']){const select=document.getElementById(id);if(select)select.value=el.value;}changeFields();saveSettingsDebounced();refresh();}return true;}
 if('lsStoryInterval' in el.dataset){if(!busy){if(group())configureGroupAuto(chatLoveData(),chat(),{interval:el.value});else cfg().autoReviewInterval=reviewInterval(el.value);saveSettingsDebounced();refresh();}return true;}return false;
}
export function storyCoreClick(b,e,refresh,ids=null){
 const act=b.dataset.lsAct;if(!act?.startsWith('story-core-')&&!ids)return false;
 e.preventDefault();sync();
 if(act==='story-core-open'||ids){if(group()&&!busy){const list=ids||(b.dataset.nid?[b.dataset.nid]:null);if(list){selected=new Set(list.map(String).slice(0,GROUP_DIARY_LIMIT));changeFields();}}b.closest('.ls-panel-inner')?.querySelector('.ls-nav-tab[data-tab="overview"]')?.click();refresh();document.getElementById('ls-story-core')?.scrollIntoView({block:'nearest'});return true;}
 if(act==='story-core-settings'){const detail=document.getElementById('ls-story-connection');if(detail){detail.open=true;detail.scrollIntoView({block:'nearest'});detail.querySelector('select')?.focus();}return true;}
 if(busy||isGroupDiaryBusy())return true;
 if(act==='story-core-field'){const k=b.dataset.v;if(available().includes(k)){enabled.has(k)?enabled.delete(k):enabled.add(k);changeFields();renderStoryCore();}return true;}
 if(act==='story-core-all'||act==='story-core-clear'){selected=new Set(act==='story-core-all'?groupDiaryTargets().slice(0,GROUP_DIARY_LIMIT).map(n=>String(n.id)):[]);changeFields();renderStoryCore();return true;}
 if(act==='story-core-auto-toggle'){const d=chatLoveData();configureGroupAuto(d,chat(),{enabled:!getGroupAutoStatus(d,chat()).enabled});saveSettingsDebounced();refresh();return true;}
 if(act==='story-core-cancel'){draft=null;error='';renderStoryCore();return true;}
 if(act==='story-core-run'){const ticket=++serial,id=getChatId(),selection=chosen(),isGroup=group();if(!selection.length)return true;busy=true;error='';draft=null;renderStoryCore();
  (async()=>{try{const value=isGroup?await reviewGroupDiary([...selected],{preview:true,storyFields:selection}):await previewHistoryImport({storyFields:selection});if(ticket===serial&&id===getChatId()){draft={value,fields:selection,group:isGroup};}}catch(err){if(ticket===serial&&id===getChatId())error=String(err?.message||err);}finally{busy=false;saveSettingsDebounced();refresh();}})();return true;}
 if(act==='story-core-apply'){if(!draft)return true;try{const v=draft;if(v.group){v.value.apply((next,prev)=>{const merged=mergeState(next,prev||{},v.fields);if(!merged.summary)merged.summary=next.summary;return merged;});}else applyHistoryImport(v.value,soloMerged(v.value.state,v.fields));draft=null;error='';saveSettingsDebounced();updatePromptInjection();refreshWidget();toast('success','Сердце истории обновлено');}catch(err){error=String(err?.message||err);draft=null;}refresh();return true;}
 return true;
}
