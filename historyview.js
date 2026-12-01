// History onboarding and relationship overview. Uses the existing Love Score
// classes and colors; no styles or layout assets are replaced.
import { saveSettingsDebounced } from '../../../../script.js';
import { chatLoveData, getChatId, escHtml, toast } from './config.js';
import { relationshipState, characterReply, METER_KEYS, EMOTION_METERS } from './slowburn-core.js';
import { createHistoryDraft, previewHistoryImport, applyHistoryImport, getAutoReviewStatus } from './slowburn-observer.js';

let draft=null,busy=false,opened=false,viewChat=null,actionEpoch=0;
const chat=()=>SillyTavern.getContext().chat||[];
const current=()=>draft?.chatId===getChatId()?draft:null;
const icon=n=>`<i class="fa-solid ${n}"></i>`;
const rerender=()=>document.dispatchEvent(new CustomEvent('ls-history-view'));
const field=(k,label,cap,rows=2)=>`<label for="ls-history-${k}">${label}</label><textarea id="ls-history-${k}" class="text_pole" rows="${rows}" maxlength="${cap}" data-ls-history-field="${k}" style="width:100%">${escHtml(current()?.state?.[k]||'')}</textarea>`;

export function historyImportHTML(){
 if(viewChat!==getChatId()){viewChat=getChatId();opened=false;draft=null;actionEpoch++;}
 const d=chatLoveData(),state=relationshipState(d,chat()),v=current();
 if(!chat().some(characterReply))return '';
 const completed=state.source!=='none';
 if(!opened&&!v&&completed&&!state.invalidBaseline)return `<div class="ls-compact-history"><span>${icon('fa-check')} История подхвачена</span><button type="button" class="menu_button" data-ls-act="history-open">Обновить</button></div>`;
 if(!opened&&!v&&d._historyDismissed&&!state.invalidBaseline)return `<button type="button" class="menu_button" data-ls-act="history-open">${icon('fa-book-open')} Подхватить текущую историю</button>`;
 let h=`<div class="ls-pbox"><h4>${icon('fa-book-open')} Подхватить текущую историю</h4><div class="ls-hint">${state.invalidBaseline?'История после подхвата изменена: прежнее исходное состояние не используется. ':''}Ответов персонажа: ${chat().filter(characterReply).length} · Очки сохранятся.</div>`;
 if(!v){
  h+=`<div class="ls-actions ls-history-actions"><button type="button" class="menu_button" data-ls-act="history-ai"${busy?' disabled':''}>${icon(busy?'fa-circle-notch fa-spin':'fa-wand-magic-sparkles')} ${busy?'Разбираю историю…':'Разобрать историю'}${busy?'':' <span class="ls-history-cost">· 1 AI-запрос</span>'}</button><button type="button" class="menu_button" data-ls-act="history-manual"${busy?' disabled':''}>${icon('fa-pen')} Вручную</button><button type="button" class="menu_button" data-ls-act="history-dismiss">Позже</button></div><details class="ls-fold"><summary>Как это работает</summary><div class="ls-hint">AI покажет черновик. Длинная история передаётся выборочно; результат можно исправить. Ручной ввод не вызывает AI.</div></details>`;
 }else{
  const c=v.coverage;
  h+=`<div class="ls-hint">Черновик · очки не изменятся.${c?` Передано сообщений: ${c.included} из ${c.total}; сокращено: ${c.truncated}.${c.sampled?' Часть истории пропущена.':''}`:' Ручной ввод, без AI-запроса.'} Проверь уже установленную близость.</div>`;
  if(v.warnings?.length)h+=`<div class="ls-hint" role="status" style="opacity:1">${icon('fa-triangle-exclamation')} Часть ответа AI восстановлена. Проверь отмеченные поля — новый запрос не нужен.<ul>${v.warnings.map(w=>`<li>${escHtml(w)}</li>`).join('')}</ul></div>`;
  h+=field('summary','Сейчас между вами',240)+field('allowed','Какая близость уже допустима',180)+field('barrier','Что его сдерживает / оставшаяся граница',180)+field('next','Ближайшая небольшая инициатива',160);
  h+=`<details class="ls-adv"><summary>Память и независимые шкалы</summary>${field('memory','Полная память',1200,4)}<div class="ls-hint">Шкалы от 0 до 10. Можно оставить пустыми; они не открывают близость.</div>`;
  for(const [k,label]of Object.entries({feelings:'Чувства',trust:'Доверие',readiness:'Готовность к близости',liking:'Симпатия',attraction:'Романтическое притяжение',attachment:'Привязанность',hurt:'Нерешённая обида'}))h+=`<div class="ls-setup-row"><label for="ls-history-${k}">${label}</label><input class="ls-num-input" type="number" min="0" max="10" step="0.1" id="ls-history-${k}" data-ls-history-meter="${k}" value="${escHtml(String(v.state.meters?.[k]??''))}"></div>`;
  h+=field('tension','Внутреннее противоречие',180);
  h+=`</details><div class="ls-actions ls-history-actions"><button type="button" class="menu_button" data-ls-act="history-apply">${icon('fa-check')} Применить</button><button type="button" class="menu_button" data-ls-act="history-cancel">Отменить</button></div>`;
 }
 return h+'</div>';
}


export function relationshipOverviewHTML(){
 const {record:r,invalidBaseline}=relationshipState(chatLoveData(),chat());
 const s=getAutoReviewStatus();
 const meter=(k,label,ic,color)=>{
  const raw=r?.meters?.[k],v=typeof raw==='number'&&Number.isFinite(raw)?Math.max(0,Math.min(10,raw)):null;
  return `<div class="ls-dossier-meter" style="--ls-meter-color:${color}"><div class="ls-meter-caption"><span>${icon(ic)} ${label}</span><b>${v===null?'—':escHtml(String(v))+' / 10'}</b></div><div class="ls-meter-track"${v===null?' aria-label="Нет оценки"':` role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${v}"`}><span style="width:${v===null?0:v*10}%"></span></div></div>`;
 };
 const detail=(label,value,ic)=>`<div class="ls-dossier-detail"><h4>${icon(ic)} ${label}</h4><div class="ls-pre">${escHtml(value)}</div></div>`;
 return `<section class="ls-dossier"><div class="ls-dossier-heading"><span class="ls-dossier-icon">${icon('fa-heart')}</span><h3>Между вами</h3></div>
 <div class="ls-dossier-summary">${escHtml(r?.summary||r?.memory?.split('\n')[0].slice(0,240)||(invalidBaseline?'История изменилась. Обнови её.':'Отношения пока не оценены.'))}</div>
 <div class="ls-dossier-meters">${meter('feelings','Чувства','fa-heart','#ce91a4')}${meter('trust','Доверие','fa-handshake','#91b2d0')}${meter('readiness','Готовность к близости','fa-door-open','#b5c8a9')}</div>
 ${!r?.meters||!Object.values(r.meters).some(v=>typeof v==='number'&&Number.isFinite(v))?'<div class="ls-hint">Шкалы появятся после анализа.</div>':''}
 ${r?.next?`<div class="ls-dossier-next"><small>${icon('fa-seedling')} Возможный следующий шаг</small><div>${escHtml(r.next)}</div></div>`:''}
 <details class="ls-fold" id="ls-overview-emotions"><summary>${icon('fa-heart-pulse')} Эмоции подробнее</summary>
 <div class="ls-dossier-meters ls-extra-meters">${meter('liking','Симпатия','fa-face-smile','#ce91a4')}${meter('attraction','Романтическое притяжение','fa-heart','#d5b698')}${meter('attachment','Привязанность','fa-link','#91b2d0')}${meter('hurt','Нерешённая обида','fa-heart-crack','#bd8490')}</div>
 ${!EMOTION_METERS.some(k=>typeof r?.meters?.[k]==='number')?'<div class="ls-hint">Появятся после следующего анализа.</div>':''}
 <div class="ls-hint">Не влияют напрямую на очки.</div></details>
 ${r?.tension?`<div class="ls-dossier-tension"><small>${icon('fa-heart-crack')} Внутреннее противоречие</small><div>${escHtml(r.tension)}</div></div>`:''}
 <details class="ls-fold" id="ls-overview-boundaries"><summary>${icon('fa-heart-circle-check')} Границы и память</summary>
 ${detail('Установленная близость',r?.allowed||'Определяется прожитой историей.','fa-hand')}
 ${detail('Личный барьер',r?.barrier||'Границы из карточки персонажа.','fa-mountain')}
 ${r?.memory?detail('Память',r.memory,'fa-book-open'):''}
 <div class="ls-hint">Очки не определяют готовность к близости.</div></details>
 <div class="ls-dossier-footer">${icon('fa-clock')} <span>До пересмотра: ${s.remaining} ответов</span></div></section>`;
}

export function captureHistoryInput(target){
 const v=current();if(!v)return;
 const k=target?.dataset?.lsHistoryField,m=target?.dataset?.lsHistoryMeter;
 if(k&&['summary','allowed','barrier','next','memory','tension'].includes(k))v.state[k]=target.value;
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
   if(busy)return true;const ticket=++actionEpoch,id=getChatId();busy=true;rerender();
   try{const preview=await previewHistoryImport();if(ticket===actionEpoch&&id===getChatId()){draft=preview;opened=true;}}finally{busy=false;saveSettingsDebounced();}
  }else if(act==='history-manual'){
   const r=relationshipState(chatLoveData(),chat()).record;
   draft={...createHistoryDraft({summary:r?.summary||'',memory:r?.memory||'',allowed:r?.allowed||'',barrier:r?.barrier||'',next:r?.next||'',tension:r?.tension||'',meters:{...r?.meters}}),source:'manual'};opened=true;
  }else if(act==='history-apply'){
   if(!current())throw Error('Черновик относится к другому чату');
   applyHistoryImport(current());draft=null;opened=false;chatLoveData()._historyDismissed=false;
   saveSettingsDebounced();document.dispatchEvent(new CustomEvent('ls-history-applied'));
   toast('success','История подхвачена. Очки сохранены; следующий пересмотр — после новых ответов.');
  }
 }catch(e){toast('warning',String(e?.message||e));}
 rerender();return true;
}
