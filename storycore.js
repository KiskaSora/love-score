import { isPulse, pulseText, weather, progressLabel, pulseData } from './living-bonds.js';
import { livingModeHTML, pulseScale } from './living-ui.js';
// Story Heart: explicit, preview-first manual analysis. No polling or extra background requests.
import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, chatLoveData, getChatId, getNativeGroup, escHtml, toast, fmtScore } from './config.js';
import { getConnectionProfiles } from './ai.js';
import { previewHistoryImport, applyHistoryImport, reviewGroupDiary, groupDiaryTargets, isGroupDiaryBusy, getGroupAutoStatus, configureGroupAuto, getAutoReviewStatus } from './slowburn-observer.js';
import { relationshipState, characterReply, GROUP_DIARY_LIMIT, historySuggestedScore, branchKey, reviewInterval, groupDiaryStates } from './slowburn-core.js';
import { refreshWidget, storyHeartColors, relationshipHeartColor, appearanceColors } from './heart.js';
import { boutiqueSVG, isBoutique, pulseHeartSVG } from './heart-fx.js';
import { effectiveRelationship, relationshipLabel } from './relationship-model.js';
import { autoStage } from './autostage.js';
import { updatePromptInjection } from './prompt.js';
export const STORY_CORE_CSS = "\n.ls-panel-inner .ls-story-shell{border:1px solid var(--ls-line);border-radius:14px;background:var(--ls-surface);margin:7px 0 10px;overflow:hidden;min-width:0}.ls-story-shell .ls-story-card{border:0;border-radius:0;margin:0;background:transparent;padding:10px}.ls-story-shell .ls-story-head{cursor:default}.ls-story-shell .ls-story-settings{padding:0 10px 10px;min-width:0}.ls-story-settings>.ls-fold,.ls-story-settings>#ls-story-manual-tools>.ls-fold{margin:4px 0}.ls-story-settings .ls-story-enabled{margin:8px 0 2px;font-size:12px}.ls-story-group .ls-solo-review-interval{display:none!important}.ls-story-shell .ls-autocard{margin:0;padding:8px;box-shadow:none}.ls-story-settings #ls-story-connection .ls-model-row{min-width:0}.ls-story-settings #ls-story-connection select{min-width:0;max-width:100%}\n" + "\n.ls-panel-inner .ls-story-quick{width:100%;margin:5px 0 2px;min-height:36px;border:1px solid var(--ls-line);border-radius:9px;background:color-mix(in srgb,var(--ls-story-accent,var(--ls-rose)) 13%,var(--ls-surface));color:var(--ls-ink);font-size:12px}\n.ls-panel-inner .ls-story-quick i,.ls-story-head i{color:var(--ls-story-accent,var(--ls-rose))}\n.ls-story-card{padding:10px;border:1px solid var(--ls-line);border-radius:14px;background:var(--ls-surface);color:var(--ls-ink);margin:7px 0 10px;min-width:0}\n.ls-story-head{display:flex;align-items:center;gap:8px;width:100%;border:0;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer;padding:3px;min-height:36px}\n.ls-story-head strong{flex:1;font-size:13px}.ls-story-head small{font-size:10px;color:var(--ls-muted);font-weight:400;display:block;margin-top:3px}.ls-story-body{padding-top:9px}\n.ls-story-map{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(64px,.75fr) minmax(0,1fr);grid-template-rows:repeat(3,minmax(45px,auto));gap:7px;align-items:center;padding:4px 0 8px;isolation:isolate}\n.ls-story-lines{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}.ls-story-lines path{stroke:var(--ls-story-accent,var(--ls-rose));stroke-width:1;stroke-dasharray:3 4;fill:none;opacity:.75}.ls-story-lines path.off{opacity:.15}\n.ls-story-node{box-sizing:border-box;min-width:0;min-height:45px;padding:5px 3px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;text-align:center;border:1px solid var(--ls-line);border-radius:10px;background:var(--ls-surface);color:var(--ls-muted);font:inherit;font-size:11px;line-height:1.15;cursor:pointer;overflow-wrap:anywhere}\n.ls-story-node[aria-pressed=true]{border-color:color-mix(in srgb,var(--ls-story-accent,var(--ls-rose)) 72%,var(--ls-line));background:color-mix(in srgb,var(--ls-story-accent,var(--ls-rose)) 12%,var(--ls-surface));color:var(--ls-ink)}.ls-story-node[aria-pressed=true] i{color:var(--ls-story-accent,var(--ls-rose))}.ls-story-node:disabled{opacity:.42;cursor:default}\n.ls-story-heart{grid-column:2;grid-row:1/4;display:grid;place-items:center;min-width:0;position:relative;pointer-events:none}.ls-story-heart svg{width:100%;max-width:92px;height:auto;overflow:visible}\n.ls-story-heart.work svg{animation:ls-story-beat 1.4s ease-in-out infinite}@keyframes ls-story-beat{50%{transform:scale(.92)}}@media(prefers-reduced-motion:reduce){.ls-story-heart.work svg{animation:none}}\n.ls-story-body .ls-story-run{display:block;width:100%;min-height:40px;margin:9px 0 3px;background:color-mix(in srgb,var(--ls-story-accent,var(--ls-rose)) 23%,var(--ls-surface));border:1px solid var(--ls-story-accent,var(--ls-rose));border-radius:10px;color:var(--ls-ink);white-space:normal}\n.ls-story-caption{font-size:11px;color:var(--ls-muted);line-height:1.4;margin:5px 0;overflow-wrap:anywhere}.ls-story-body .ls-story-targets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.ls-story-targets label{min-width:0;font-size:12px;overflow-wrap:anywhere}\n.ls-story-result{padding:8px;margin-top:7px;border:1px solid var(--ls-line);border-radius:9px;overflow-wrap:anywhere}.ls-story-result p{font-size:12px;margin:6px 0;white-space:pre-wrap}.ls-story-result b{font-size:11px;color:var(--ls-story-accent,var(--ls-rose))}.ls-story-result h4{margin:0 0 5px}\n.ls-story-hero-quick{display:block;min-height:27px;margin:3px 0 0;padding:2px 6px;border:1px solid var(--ls-line);border-radius:6px;background:var(--ls-surface);font:inherit;font-size:10px;color:var(--ls-story-accent,var(--ls-rose));cursor:pointer}\n.ls-story-card select{max-width:100%;min-width:0}.ls-story-card .ls-actions{flex-wrap:wrap}.ls-story-card button:focus-visible{outline:2px solid var(--ls-story-accent,var(--ls-rose));outline-offset:2px}\n@media(max-width:360px){.ls-story-map{gap:4px;grid-template-columns:minmax(0,1fr) 64px minmax(0,1fr)}.ls-story-node{font-size:10px}.ls-story-card{padding:7px}}\n" + "\n.ls-story-card .ls-story-map{isolation:isolate}.ls-story-heart{align-self:stretch;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px}.ls-story-heart .ls-story-art{width:100%;max-width:96px;aspect-ratio:1;display:grid;place-items:center;position:relative}.ls-story-heart .ls-story-art:before{content:\"\";position:absolute;inset:1px;border:1px dashed var(--ls-story-accent);border-radius:50%;opacity:.55;pointer-events:none}.ls-story-heart svg{position:relative;max-width:100%;height:auto;width:100%;display:block}.ls-story-heart .ls-story-art svg{width:88%;max-width:88%;overflow:visible}.ls-story-heart .ls-story-art:has(.ls-story-blur) svg{filter:drop-shadow(0 0 3px var(--ls-story-fill))}.ls-story-heart .ls-story-center-label{font-size:8px;letter-spacing:.07em;color:var(--ls-muted);line-height:1;text-align:center}.ls-story-legend{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 11px;margin:0 0 6px;font-size:11px;line-height:1.4;color:var(--ls-ink)}.ls-story-legend span{display:inline-flex;align-items:center;gap:4px;min-width:0;overflow-wrap:anywhere}.ls-story-dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none;background:var(--ls-story-dot,var(--ls-story-accent));border:1px solid color-mix(in srgb,var(--ls-ink) 20%,transparent)}.ls-story-targets label .ls-story-dot{margin-inline:2px}.ls-story-card .ls-story-lines path:not(.off){opacity:.82;stroke-dasharray:3 4}.ls-story-card .ls-story-lines path.off{opacity:.17}.ls-story-card.ls-story-running .ls-story-lines path:not(.off){stroke-dasharray:5 10;animation:ls-story-flow 1s linear infinite}@keyframes ls-story-flow{to{stroke-dashoffset:-30}}.ls-story-card .ls-story-run{background:color-mix(in srgb,var(--ls-story-accent) 30%,var(--ls-surface));border-color:var(--ls-story-accent)}.ls-story-card .ls-story-node[aria-pressed=true]{border-color:color-mix(in srgb,var(--ls-story-accent) 72%,var(--ls-line))}.ls-story-card .ls-story-node[aria-pressed=true] i,.ls-story-card .ls-story-head i{color:var(--ls-story-accent)}.ls-story-card .ls-story-heart.work svg{animation:ls-story-beat 1.4s ease-in-out infinite}:root.ls-no-glow .ls-story-heart svg{filter:none!important;box-shadow:none!important}:root.ls-no-glow .ls-story-art{filter:none!important}@media(prefers-reduced-motion:reduce){.ls-story-card .ls-story-heart svg,.ls-story-card.ls-story-running .ls-story-lines path{animation:none!important}}\n";
const fields=[
 ['relation','Этап и связь','fa-heart','summary','allowed','barrier','meters','emotionTags','secretThought','inferredRelationship','inferredAgreement','attachmentProfile'],
 ['score','Очки любви','fa-heart-pulse'],
 ['reasons','Причины','fa-comment-dots','whatChanged','tension'],
 ['memory','Память','fa-book-open','memory','heartMemories'],
 ['initiative','Инициатива','fa-seedling','next'],
 ['timeline','Хронология','fa-calendar-days','timeline']
];
const icon=n=>'<i class="fa-solid '+n+'" aria-hidden="true"></i>';
const chat=()=>SillyTavern.getContext().chat||[];
const group=()=>!!getNativeGroup()||cfg().groupMode;
let currentId,selected=new Set(),selectionTouched=false,draft=null,busy=false,error='',serial=0,enabled=new Set(['relation','reasons','memory','initiative','timeline']);
function sync(){const id=getChatId();if(id!==currentId){currentId=id;selected=new Set();selectionTouched=false;draft=null;error='';serial++;}const valid=new Set(groupDiaryTargets().map(n=>String(n.id)));selected=new Set([...selected].filter(id=>valid.has(id)).slice(0,GROUP_DIARY_LIMIT));if(!selectionTouched&&!selected.size&&valid.size)selected=new Set([...valid].slice(0,GROUP_DIARY_LIMIT));}
function available(){return fields.filter(f=>f[0]!=='score'||!group()).map(f=>f[0]);}
function chosen(){return available().filter(k=>enabled.has(k));}
function changeFields(){draft=null;error='';}
function mergeState(next,prev={},selection=[]){
 const out={...prev};const pick=new Set(selection);
 for(const [key,,, ...keys] of fields)if(pick.has(key))for(const k of keys)if(next[k]!==undefined)out[k]=k==='meters'?{...prev.meters,...next.meters}:next[k];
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
// Only a single selected hero has a meaningful personal score in a group.
function storyVisual(d,c,isGroup,targets,selectedIds,record,known){
 const chosen=targets.filter(n=>selectedIds.has(String(n.id)));
 const subject=isGroup?(chosen.length===1?chosen[0]:null):d;
 const colors=appearanceColors(c.appearancePalette);
 if(!subject)return {outline:colors.muted,fill:colors.muted,score:0,max:100,shared:true,label:chosen.length?'Группа · '+chosen.length+' героев':'Выбери персонажа',stage:''};
 const spec=effectiveRelationship(subject,isGroup?known?.get(subject.id):record);
 const score=Number.isFinite(Number(subject.score))?Number(subject.score):0,max=Math.max(1,Number(subject.maxScore)||100);
 const p=isPulse(subject)?pulseData(subject):null;return {...storyHeartColors(score,max,spec.type,c.appearancePalette),...(p?{fill:colors[p.color],pulse:p}:{}),score,max,shared:false,label:(isGroup?String(subject.name||'')+' · ':'')+relationshipLabel(spec),display:isPulse(subject)?pulseText(subject):fmtScore(score),caption:isPulse(subject)?'пульс':'/'+max,stage:isPulse(subject)?weather(subject):progressLabel(spec.type,score,max)||autoStage(score,max).label};
}
function storyArt(style,v){
 const score=v.shared?0:v.score,max=v.max;
 if(v.pulse)return pulseHeartSVG(style,v.pulse,v.fill,v.outline,'story-core');
 if(isBoutique(style))return boutiqueSVG(style,score,max,v.fill,{id:'story-core',outline:v.outline,water:false,display:v.display??fmtScore(score),caption:v.caption||'/'+max,showScore:!v.shared});
 const path='M60 108C44 94 9 70 9 36C9 10 42 3 60 27C78 3 111 10 111 36C111 70 76 94 60 108Z';
 const ratio=Math.max(0,Math.min(1,Math.abs(score)/(score<0?100:max))),y=108-ratio*96,flip=score<0?' transform="rotate(180 60 60)"':'';
 return '<svg class="'+(style==='blur'?'ls-story-blur':'ls-story-standard')+'" viewBox="0 0 120 120" aria-hidden="true"><defs><clipPath id="ls-story-shape"><path d="'+path+'"/></clipPath><linearGradient id="ls-story-fill" x2="0" y2="1"><stop stop-color="'+v.fill+'"/><stop offset="1" stop-color="'+v.fill+'" stop-opacity=".65"/></linearGradient></defs><g'+flip+'><path d="'+path+'" fill="'+v.outline+'" fill-opacity=".09"/><g clip-path="url(#ls-story-shape)">'+(ratio>0?'<path d="M0 '+y+' Q30 '+(y-5)+' 60 '+y+' T120 '+y+' V120H0Z" fill="url(#ls-story-fill)"/>':'')+'</g><path d="'+path+'" fill="none" stroke="'+v.outline+'" stroke-width="2.7"/></g>'+(v.shared?'':'<text x="60" y="58" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" stroke="#342a35" stroke-width="2.5" paint-order="stroke">'+escHtml(v.display??fmtScore(score))+'</text><text x="60" y="73" text-anchor="middle" font-size="12" fill="#fff" stroke="#342a35" stroke-width="1.8" paint-order="stroke">'+escHtml(v.caption||'/'+max)+'</text>')+'</svg>';
}
export function renderStoryCore(){
 sync();const host=document.getElementById('ls-story-core');if(!host)return;
 const d=chatLoveData(),c=cfg(),isGroup=group(),targets=groupDiaryTargets(d),profiles=getConnectionProfiles(),profile=profiles.find(p=>p.id===c.genProfileId);
 const connection=document.getElementById('ls-story-connection');
 if(connection&&!profile&&connection.dataset.lsChat!==String(getChatId()))connection.open=true;
 if(connection)connection.dataset.lsChat=String(getChatId());
 const groupAutoOpen=host.querySelector('details.ls-story-auto')?.open;const livingOpen=new Set([...host.querySelectorAll('details[data-ls-fold][open]')].map(e=>e.dataset.lsFold));
 const locked=busy||isGroupDiaryBusy(d),record=isGroup?null:relationshipState(d,chat()).record,known=isGroup?groupDiaryStates(d,chat(),targets):null;const initial=isGroup?targets.some(n=>selected.has(String(n.id))&&!known.has(n.id)):!record||!record.summary||!record.allowed||!record.barrier;
 const v=storyVisual(d,c,isGroup,targets,selected,record,known);
 const animate=busy&&c.heartFx!==false;
 let h='<section class="ls-story-card'+(animate?' ls-story-running':'')+'" style="--ls-story-accent:'+v.outline+';--ls-story-fill:'+v.fill+'"><div class="ls-story-head">'+icon('fa-heart-pulse')+'<strong>Сердце истории<small>AI-анализ отношений'+(profile?' · '+escHtml(profile.name):' · выбери профиль')+'</small></strong></div>';
 if(initial)enabled.add('relation');
 const items=chosen(),canRun=c.isEnabled&&!!profile&&chat().some(characterReply)&&items.length>0&&(!isGroup||selected.size>0)&&!locked;
 h+='<div class="ls-story-body"><div class="ls-story-map"><svg class="ls-story-lines" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden="true">';
 const lines=['M50 25 Q110 25 150 75','M250 25 Q190 25 150 75','M50 75 H150','M250 75 H150','M50 125 Q110 125 150 75','M250 125 Q190 125 150 75'];
 for(let i=0;i<fields.length;i++)h+='<path d="'+lines[i]+'" class="'+(items.includes(fields[i][0])?'':'off')+'"/>';
 h+='</svg><div class="ls-story-heart'+(animate?' work':'')+'"><div class="ls-story-art">'+storyArt(c.heartStyle||'svg',v)+'</div><span class="ls-story-center-label">'+(v.pulse?'LIVING BOND':'LOVE CORE')+'</span></div>';
 for(let i=0;i<fields.length;i++){const [key,label,ic]=fields[i],on=items.includes(key),disabled=locked||(key==='score'&&isGroup)||(key==='relation'&&initial);h+='<button type="button" class="ls-story-node" data-ls-act="story-core-field" data-v="'+key+'" style="grid-column:'+(i%2?3:1)+';grid-row:'+(Math.floor(i/2)+1)+'" aria-pressed="'+on+'"'+(disabled?' disabled':'')+' title="'+(key==='score'&&isGroup?'Очки группы не пересчитываются AI':key==='relation'&&initial?'Нужна исходная связь для первого анализа':label)+'">'+icon(ic)+'<span>'+label+'</span></button>';}
 h+='</div><div class="ls-story-legend"><span><i class="ls-story-dot" style="--ls-story-dot:'+v.outline+'" aria-hidden="true"></i>'+escHtml(v.label)+'</span>'+(v.shared?'':'<span><i class="ls-story-dot" style="--ls-story-dot:'+v.fill+'" aria-hidden="true"></i>'+escHtml(v.stage)+'</span>')+'</div>'+(!isGroup?livingModeHTML(d,record,c):v.pulse?pulseScale(targets.find(n=>selected.has(String(n.id)))):'')+'<div class="ls-story-caption">Выбрано: '+items.length+' · один объединённый запрос. Невыбранные разделы сохраняются. При обрезанном ответе возможен повтор согласно настройкам.'+(initial?' Для первого анализа нужна исходная связь.':'')+'</div>';
 if(isGroup){h+='<div class="ls-story-caption">Герои: '+selected.size+'/'+GROUP_DIARY_LIMIT+' · очки сохраняются</div><div class="ls-actions"><button type="button" class="menu_button" data-ls-act="story-core-all"'+(locked?' disabled':'')+'>Выбрать до '+GROUP_DIARY_LIMIT+'</button><button type="button" class="menu_button" data-ls-act="story-core-clear"'+(locked?' disabled':'')+'>Снять выбор</button></div><div class="ls-story-targets">';
 for(const n of targets){const id=String(n.id),on=selected.has(id);h+='<label class="checkbox_label"><input type="checkbox" data-ls-story-target value="'+escHtml(id)+'"'+(on?' checked':'')+((locked||(!on&&selected.size>=GROUP_DIARY_LIMIT))?' disabled':'')+'><i class="ls-story-dot" style="--ls-story-dot:'+relationshipHeartColor(effectiveRelationship(n,known?.get(n.id)).type,c.appearancePalette)+'" aria-hidden="true"></i>'+escHtml(n.name)+'</label>';}
 h+='</div>';}
 if(!c.isEnabled)h+='<div class="ls-story-caption">Включи Love Score для анализа.</div>';else if(!chat().some(characterReply))h+='<div class="ls-story-caption">В чате пока нет ответов персонажей.</div>';else if(!profile)h+='<button type="button" class="menu_button" data-ls-act="story-core-settings">'+icon('fa-plug')+' Выбрать AI-профиль</button>';
 if(isGroup&&!targets.length)h+='<div class="ls-story-caption" role="status">Нет доступных героев. Добавь персонажей во вкладке «Герои» или отключи групповое окружение для одиночного чата.</div>';else if(isGroup&&!selected.size)h+='<div class="ls-story-caption" role="status">Выбери хотя бы одного героя: разделы анализа и герои выбираются отдельно.</div>';else if(!items.length)h+='<div class="ls-story-caption" role="status">Выбери хотя бы один раздел анализа.</div>';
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
 host.innerHTML=h+'</div></section>';for(const e of host.querySelectorAll('details[data-ls-fold]'))if(livingOpen.has(e.dataset.lsFold))e.open=true;
}
export function storyCoreChange(el,refresh){
 if(!el?.dataset)return false;
 if('lsStoryTarget' in el.dataset){if(!busy){selectionTouched=true;if(el.checked&&selected.size<GROUP_DIARY_LIMIT)selected.add(el.value);else selected.delete(el.value);changeFields();refresh();}return true;}
 if('lsStoryScore' in el.dataset){if(draft&&!draft.group)draft.value.state.applySuggestedScore=el.checked;return true;}
 if('lsStoryProfile' in el.dataset){if(!busy){cfg().genProfileId=el.value;for(const id of ['ls-gen-profile-select','ls-ov-profile','ls-wiz-profile']){const select=document.getElementById(id);if(select)select.value=el.value;}changeFields();saveSettingsDebounced();refresh();}return true;}
 if('lsStoryInterval' in el.dataset){if(!busy){if(group())configureGroupAuto(chatLoveData(),chat(),{interval:el.value});else cfg().autoReviewInterval=reviewInterval(el.value);saveSettingsDebounced();refresh();}return true;}return false;
}
export function storyCoreClick(b,e,refresh,ids=null){
 const act=b.dataset.lsAct;if(!act?.startsWith('story-core-')&&!ids)return false;
 e.preventDefault();sync();
 if(act==='story-core-open'||ids){if(group()&&!busy){const list=ids||(b.dataset.nid?[b.dataset.nid]:null);if(list){selectionTouched=true;selected=new Set(list.map(String).slice(0,GROUP_DIARY_LIMIT));changeFields();}}b.closest('.ls-panel-inner')?.querySelector('.ls-nav-tab[data-tab="overview"]')?.click();refresh();document.getElementById('ls-story-core')?.scrollIntoView({block:'nearest'});return true;}
 if(act==='story-core-settings'){const detail=document.getElementById('ls-story-connection');if(detail){detail.open=true;detail.scrollIntoView({block:'nearest'});detail.querySelector('select')?.focus();}return true;}
 if(busy||isGroupDiaryBusy())return true;
 if(act==='story-core-field'){const k=b.dataset.v;if(available().includes(k)){enabled.has(k)?enabled.delete(k):enabled.add(k);changeFields();renderStoryCore();}return true;}
 if(act==='story-core-all'||act==='story-core-clear'){selectionTouched=true;selected=new Set(act==='story-core-all'?groupDiaryTargets().slice(0,GROUP_DIARY_LIMIT).map(n=>String(n.id)):[]);changeFields();renderStoryCore();return true;}
 if(act==='story-core-auto-toggle'){const d=chatLoveData();configureGroupAuto(d,chat(),{enabled:!getGroupAutoStatus(d,chat()).enabled});saveSettingsDebounced();refresh();return true;}
 if(act==='story-core-cancel'){draft=null;error='';renderStoryCore();return true;}
 if(act==='story-core-run'){const ticket=++serial,id=getChatId(),selection=chosen(),isGroup=group();if(!selection.length)return true;busy=true;error='';draft=null;renderStoryCore();
  (async()=>{try{const value=isGroup?await reviewGroupDiary([...selected],{preview:true,storyFields:selection}):await previewHistoryImport({storyFields:selection});if(ticket===serial&&id===getChatId()){draft={value,fields:selection,group:isGroup};}}catch(err){if(ticket===serial&&id===getChatId())error=String(err?.message||err);}finally{busy=false;saveSettingsDebounced();refresh();}})();return true;}
 if(act==='story-core-apply'){if(!draft)return true;try{const v=draft;if(v.group){v.value.apply((next,prev)=>{const merged=mergeState(next,prev||{},v.fields);if(!merged.summary)merged.summary=next.summary;return merged;});}else applyHistoryImport(v.value,soloMerged(v.value.state,v.fields));draft=null;error='';saveSettingsDebounced();updatePromptInjection();refreshWidget();toast('success','Сердце истории обновлено');}catch(err){error=String(err?.message||err);draft=null;}refresh();return true;}
 return true;
}
