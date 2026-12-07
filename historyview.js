import { signalView, isPulse } from './living-bonds.js';
// History onboarding and relationship overview. Uses the existing Love Score
// classes and colors; no styles or layout assets are replaced.
import { saveSettingsDebounced } from '../../../../script.js';
import { chatLoveData, getChatId, escHtml, toast, cfg } from './config.js';
import { relationshipState, characterReply, METER_KEYS, EMOTION_METERS, diaryFields, heartMemories, managedHeartState, heartMemoryEnabled, heartMemoryScope, historySuggestedScore } from './slowburn-core.js';
import { createHistoryDraft, previewHistoryImport, applyHistoryImport, getAutoReviewStatus } from './slowburn-observer.js';

let draft=null,busy=false,opened=false,viewChat=null,actionEpoch=0,errorText='';
const chat=()=>SillyTavern.getContext().chat||[];
const current=()=>draft?.chatId===getChatId()?draft:null;
const icon=n=>`<i class="fa-solid ${n}"></i>`;
const rerender=()=>document.dispatchEvent(new CustomEvent('ls-history-view'));
const field=(k,label,cap,rows=2)=>`<label for="ls-history-${k}">${label}</label><textarea id="ls-history-${k}" class="text_pole" rows="${rows}" maxlength="${cap}" data-ls-history-field="${k}" style="width:100%">${escHtml(current()?.state?.[k]||'')}</textarea>`;

export function historyImportHTML({manualOnly=false}={}){
 if(viewChat!==getChatId()){viewChat=getChatId();opened=false;draft=null;errorText='';actionEpoch++;}
 const d=chatLoveData(),state=relationshipState(d,chat()),v=current();
 if(!chat().some(characterReply))return '';
 if(manualOnly&&!v)return '<div class="ls-actions"><button type="button" class="menu_button" data-ls-act="history-manual"'+(busy?' disabled':'')+'>'+icon('fa-pen')+' Редактировать состояние и память</button></div><div class="ls-hint">Ручной ввод без AI-запроса. Для анализа используй сердце выше.</div>';
 const completed=state.source!=='none';
 if(!opened&&!v&&completed&&!state.invalidBaseline)return `<div class="ls-compact-history"><span>${icon('fa-check')} История подхвачена</span><button type="button" class="menu_button" data-ls-act="history-open">Обновить</button></div>`;
 if(!opened&&!v&&d._historyDismissed&&!state.invalidBaseline)return `<button type="button" class="menu_button" data-ls-act="history-open">${icon('fa-book-open')} Подхватить текущую историю</button>`;
 let h=`<div class="ls-pbox"><h4>${icon('fa-book-open')} ${manualOnly?'Редактировать состояние и память':'Подхватить текущую историю'}</h4><div class="ls-hint">${state.stale?'История изменилась: последняя сохранённая оценка доступна для просмотра. ':''}Ответов персонажа: ${chat().filter(characterReply).length} · Очки сохранятся.</div>`;
 if(!v){
  if(errorText)h+=`<div class="ls-retry" role="alert">${icon('fa-triangle-exclamation')} ${escHtml(errorText)}<div class="ls-hint">Можно повторить или заполнить вручную. Очки не изменены.</div></div>`;
  h+=`<div class="ls-actions ls-history-actions"><button type="button" class="menu_button" data-ls-act="history-ai"${busy?' disabled':''}>${icon(busy?'fa-circle-notch fa-spin':'fa-wand-magic-sparkles')} ${busy?'Разбираю историю…':'Разобрать историю'}${busy?'':' <span class="ls-history-cost">· 1 AI-запрос</span>'}</button><button type="button" class="menu_button" data-ls-act="history-manual"${busy?' disabled':''}>${icon('fa-pen')} Вручную</button><button type="button" class="menu_button" data-ls-act="history-dismiss">Позже</button></div><details class="ls-fold"><summary>Как это работает</summary><div class="ls-hint">AI покажет черновик. Длинная история передаётся выборочно; результат можно исправить. Ручной ввод не вызывает AI.</div></details>`;
 }else{
  const c=v.coverage;
  h+=`<div class="ls-hint">Черновик · проверь результат.${c?` Передано сообщений: ${c.included} из ${c.total}; сокращено: ${c.truncated}.${c.sampled?' Часть истории пропущена.':''}`:' Ручной ввод, без AI-запроса.'} Проверь уже установленную близость.</div>`;
  const target=historySuggestedScore(v.state.suggestedScorePct,d.maxScore);
  if(v.source==='ai'&&target!==undefined)h+=`<label class="checkbox_label"><input type="checkbox" id="ls-history-score-opt"${v.state.applySuggestedScore?' checked':''}> Установить стартовый счёт: ${target} / ${d.maxScore}</label><div class="ls-hint">Без галочки текущий счёт сохраняется. Число не определяет близость.</div>`;
  if(v.warnings?.length)h+=`<div class="ls-hint" role="status" style="opacity:1">${icon('fa-triangle-exclamation')} Часть ответа AI восстановлена. Проверь отмеченные поля — новый запрос не нужен.<ul>${v.warnings.map(w=>`<li>${escHtml(w)}</li>`).join('')}</ul></div>`;
  if(v.state.inferredRelationship)h+=`<div class="ls-hint">${icon('fa-link')} Связь определена AI; после применения появится в разделе «Связь» (если не закреплена вручную).</div>`;
  h+=field('summary','Сейчас между вами',240)+field('allowed','Какая близость уже допустима',180)+field('barrier','Что его сдерживает / оставшаяся граница',180)+field('next','Ближайшая небольшая инициатива',160);
  h+=`<details class="ls-adv"><summary>Память и независимые шкалы</summary>${field('memory','Полная память',1200,4)}<div class="ls-hint">Шкалы от 0 до 10. Можно оставить пустыми; они не открывают близость.</div>`;
  for(const [k,label]of Object.entries({feelings:'Чувства',trust:'Доверие',readiness:'Готовность к близости',liking:'Симпатия',attraction:'Романтическое притяжение',attachment:'Привязанность',hurt:'Нерешённая обида'}))h+=`<div class="ls-setup-row"><label for="ls-history-${k}">${label}</label><input class="ls-num-input" type="number" min="0" max="10" step="0.1" id="ls-history-${k}" data-ls-history-meter="${k}" value="${escHtml(String(v.state.meters?.[k]??''))}"></div>`;
  h+=field('tension','Внутреннее противоречие',180)+field('whatChanged','Что изменилось',180)+field('secretThought','Возможная тайная мысль',240);
  h+=heartMemoryHTML(v.state,{group:true,readonly:true});
  h+=`</details><div class="ls-actions ls-history-actions"><button type="button" class="menu_button" data-ls-act="history-apply">${icon('fa-check')} Применить</button><button type="button" class="menu_button" data-ls-act="history-cancel">Отменить</button></div>`;
 }
 return h+'</div>';
}



const memoryKinds={gift:['Подарок','fa-gift','sand'],promise:['Обещание','fa-handshake','blue'],care:['Забота','fa-heart','rose'],conflict:['Конфликт','fa-heart-crack','muted'],milestone:['Важный момент','fa-star','rose'],shared:['Совместное событие','fa-book-open','sage'],other:['Воспоминание','fa-bookmark','blue']};
export function heartMemoryHTML(record,{group=false,open=false,readonly=false,npc=null}={}){
 const d=chatLoveData(),enabled=heartMemoryEnabled(d);
 const events=readonly?heartMemories(record):heartMemories(managedHeartState(d,chat(),record,heartMemoryScope(npc)));
 const sorted=[...events].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||b.index-a.index);
 const controls=e=>readonly?'':'<div class="ls-memory-actions"><button type="button" class="menu_button ls-memory-pin" data-ls-act="memory-pin" data-index="'+e.index+'" data-kind="'+e.kind+'" aria-pressed="'+!!e.pinned+'" title="'+(e.pinned?'Открепить':'Закрепить')+'" aria-label="'+(e.pinned?'Открепить':'Закрепить')+'">'+icon('fa-thumbtack')+'</button><button type="button" class="menu_button ls-memory-delete" data-ls-act="memory-delete" data-index="'+e.index+'" data-kind="'+e.kind+'" title="Удалить воспоминание" aria-label="Удалить воспоминание">'+icon('fa-trash')+'</button></div>';
 return '<details class="ls-fold ls-heart-memory" '+(group?'data-ls-fold="memory"':'id="ls-overview-heart-memory"')+(open?' open':'')+'><summary>'+icon('fa-book-heart')+' Память сердца <span class="ls-memory-count">'+events.length+(enabled?'':' · Выкл.')+'</span></summary>'+
  (!enabled?'<div class="ls-hint">Архив выключен. Записи сохранены, но не используются.</div>':'')+
  (events.length?'<div class="ls-memory-list">'+sorted.map(e=>{
   const [label,ic,col]=memoryKinds[e.kind];
   return '<div class="ls-memory-entry"><span class="ls-memory-icon" style="color:var(--ls-'+col+')">'+icon(ic)+'</span><div class="ls-memory-text"><small>'+label+' · #'+e.index+(e.pinned?' · Закреплено':'')+'</small><div>'+escHtml(e.text)+'</div><details class="ls-memory-source"><summary>Цитата из истории</summary><q>'+escHtml(e.quote)+'</q></details></div>'+controls(e)+'</div>';
  }).join('')+'</div>':'<div class="ls-hint">Важные события появятся после анализа.</div>')+'</details>';
}

const signalNames={liking:'Симпатия',attraction:'Притяжение',attachment:'Привязанность',hurt:'Обида'};
export function signalReportHTML(subject){
 const last=subject._bondLast,rows=Array.isArray(last?.changes)?last.changes:[];
 const list=rows.map(e=>{const label=signalNames[e.key];if(!label)return '';const value=e.after==null?'—':e.after+'%';const delta=e.after==null?'нет оценки':e.before==null?'начальное значение':e.after===e.before?'без изменений':(e.after>e.before?'+':'')+(e.after-e.before)+' п.п.';return '<div class="ls-meter-caption"><span>'+label+'</span><b>'+value+' · '+delta+'</b></div>';}).join('');
 return '<details class="ls-fold" data-ls-fold="bond-report" id="ls-bond-report"><summary>Дневник чувств</summary><div class="ls-hint">B — симпатия, притяжение, привязанность, обида (именно в этом порядке). До ±5 п.п. за ответ. LS — отдельные очки любви. Чувства, доверие и готовность обновляются через AI-анализ.</div>'+(last?(last.present?(list||'<div class="ls-hint">Эмоции без изменений.</div>'):'<div class="ls-hint">В последнем обработанном ответе нет B-тега.</div>'):'<div class="ls-hint">Изменения появятся после нового ответа.</div>')+'</details>';
}
export function relationshipOverviewHTML(){
 const d=chatLoveData(),state=relationshipState(d,chat()),record=state.displayRecord,r=cfg().heartSignals!==false?signalView(d,record):record,s=getAutoReviewStatus();
 const meter=(k,label,color)=>{
   const raw=r?.meters?.[k],v=typeof raw==='number'&&Number.isFinite(raw)?Math.max(0,Math.min(10,raw)):null;
   return `<div class="ls-dossier-meter" style="--ls-meter-color:var(--ls-${color})"><div class="ls-meter-caption"><span>${label}</span><b>${v===null?'—':Math.round(v*10)+'%'}</b></div><div class="ls-meter-track"${v===null?' aria-label="Нет оценки"':` role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v*10)}"`}><span style="width:${v===null?0:v*10}%"></span></div></div>`;
 };
 const detail=(label,value)=>value?`<div class="ls-diary-part"><small>${label}</small><div class="ls-pre">${escHtml(value)}</div></div>`:'';
 const diary=diaryFields(r);
 return `<section class="ls-dossier ls-diary"><div class="ls-dossier-heading"><span class="ls-dossier-icon">${icon('fa-heart')}</span><h3>Отношения</h3></div>
 <div class="ls-dossier-meters">${meter('liking','Симпатия','rose')}${meter('attraction','Притяжение','sand')}${meter('attachment','Привязанность','sage')}${meter('hurt','Обида','blue')}</div>
 ${state.stale?'<div class="ls-hint" role="status">Показано последнее сохранённое состояние. После изменения сюжета его можно обновить; данные не удалены.</div>':''}
 ${cfg().heartSignals!==false?signalReportHTML(d):''}
 ${!r?.meters||!Object.values(r.meters).some(v=>typeof v==='number'&&Number.isFinite(v))?'<div class="ls-hint">Шкалы появятся после анализа.</div>':''}
 ${detail('Между вами сейчас',r?.summary||r?.memory?.split('\n')[0].slice(0,240)||'Отношения пока не оценены.')}
 <details class="ls-fold ls-diary-details" id="ls-overview-emotions"><summary>Подробнее об отношениях</summary>
 ${detail('Внутреннее противоречие',r?.tension)}
 ${detail('Что изменилось',diary.whatChanged)}
 ${diary.emotionTags?.length?`<div class="ls-diary-part"><small>Эмоциональная память</small><div class="ls-chips">${diary.emotionTags.map(t=>`<span class="ls-chip">${escHtml(t)}</span>`).join('')}</div></div>`:''}
 ${diary.secretThought?`<details class="ls-fold ls-secret-thought" id="ls-overview-thought"><summary>${icon('fa-eye')} Раскрыть тайную мысль</summary><div class="ls-hint">Возможная интерпретация AI</div><div class="ls-pre">${escHtml(diary.secretThought)}</div></details>`:''}
 ${r?.next&&!(isPulse(d)&&cfg().heartDesires!==false&&cfg().heartDesiresHidden!==false)?`<div class="ls-dossier-next"><small>${icon('fa-seedling')} Возможный следующий шаг</small><div>${escHtml(r.next)}</div></div>`:''}
 <div class="ls-dossier-meters ls-extra-meters">${meter('feelings','Чувства','rose')}${meter('readiness','Готовность к близости','sage')}${meter('trust','Доверие','blue')}</div>
 <details class="ls-fold" id="ls-overview-boundaries"><summary>Границы и память</summary>${detail('Установленная близость',r?.allowed||'Определяется прожитой историей.')}${detail('Личный барьер',r?.barrier||'Границы из карточки персонажа.')}${detail('Память',r?.memory)}<div class="ls-hint">Очки не определяют готовность к близости.</div></details></details>
 ${heartMemoryHTML(r)}
 <div class="ls-dossier-footer">${icon('fa-clock')} <span>До пересмотра: ${s.remaining} ответов</span></div></section>`;
}

export function captureHistoryInput(target){
 const v=current();if(!v)return;
 if(target?.id==='ls-history-score-opt'){v.state.applySuggestedScore=target.checked;return;}
 const k=target?.dataset?.lsHistoryField,m=target?.dataset?.lsHistoryMeter;
 if(k&&['summary','allowed','barrier','next','memory','tension','whatChanged','secretThought'].includes(k))v.state[k]=target.value;
 if(m&&METER_KEYS.includes(m)){
  v.state.meters||={};if(target.value==='')delete v.state.meters[m];else v.state.meters[m]=Number(target.value);
 }
}

export async function handleHistoryAction(act){
 if(!act.startsWith('history-'))return false;
 try{
  if(act==='history-open'){opened=true;chatLoveData()._historyDismissed=false;}
  else if(act==='history-dismiss'){actionEpoch++;opened=false;draft=null;chatLoveData()._historyDismissed=true;saveSettingsDebounced();}
  else if(act==='history-cancel'){actionEpoch++;draft=null;opened=false;}
  else if(act==='history-ai'){
   if(busy)return true;const ticket=++actionEpoch,id=getChatId();busy=true;errorText='';rerender();
   try{const preview=await previewHistoryImport();if(ticket===actionEpoch&&id===getChatId()){draft=preview;opened=true;}}catch(e){if(ticket===actionEpoch&&id===getChatId()){errorText=String(e?.message||e);opened=true;}}finally{busy=false;saveSettingsDebounced();}
  }else if(act==='history-manual'){
   const d=chatLoveData(),s=relationshipState(d,chat()),r=signalView(d,s.displayRecord);errorText='';
   draft={...createHistoryDraft({summary:r?.summary||'',memory:r?.memory||'',allowed:r?.allowed||'',barrier:r?.barrier||'',next:r?.next||'',tension:r?.tension||'',...diaryFields(r),inferredRelationship:r?.inferredRelationship,heartMemories:heartMemories(r),meters:{...r?.meters}}),source:'manual'};opened=true;
  }else if(act==='history-apply'){
   if(!current())throw Error('Черновик относится к другому чату');
   applyHistoryImport(current());draft=null;opened=false;errorText='';chatLoveData()._historyDismissed=false;
   saveSettingsDebounced();document.dispatchEvent(new CustomEvent('ls-history-applied'));
   toast('success','История подхвачена; следующий пересмотр — после новых ответов.');
  }
 }catch(e){toast('warning',String(e?.message||e));}
 rerender();return true;
}
