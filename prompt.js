import { applySignals, signalTags, signalCue, SIGNAL_RULE, applyProgress, livingCue, isPulse, shortId, npcTagMatches, signalView, reconcileSignals } from './living-bonds.js';
import { saveSettingsDebounced, setExtensionPrompt, extension_prompt_types } from '../../../../script.js';
import { cfg, chatLoveData, loveData, RELATION_TYPES, MIN_SCORE, PROMPT_KEY, toast, addToLog, roundScore, takeMsgSnapshot, restoreMsgSnapshot, takeFullState, restoreFullState, msgFp, getChat, getChatId, getAiMsgCount, getNativeGroup, findNativeNpc, syncGroupRoster, SNAP_CAP } from './config.js';
import { refreshWidget, pulseWidget, flipWidget, playWidgetFx } from './heart.js';
import { stripOldTagsFromMessages, stripOldTagsFromPrompt } from './tagstrip.js';

import { autoModeActive, autoTagScoring, buildAutoPrompt, reviewAutoMessage, maybeAutoGroupDiary } from './slowburn-observer.js';
import { branchRecord, tagStep, parseScoreTag, scoreTagText, autoScoreSource } from './slowburn-core.js';
import { tagRules, groupDiaryStates, groupDiaryCue, relationshipState, initiativeStatus, initiativeCue, characterReply, managedHeartState, heartMemoryScope, npcScoreUpdates } from './slowburn-core.js';
import { relationshipGuidance } from './relationship-model.js';

// ─── Построение промпта ───────────────────────────────────────────────────────
// ─── Нативная группа: кто сейчас говорит ──────────────────────────────────────
// GENERATION_STARTED отдаёт force_chid — персонаж, чей ответ сейчас генерируется.
// Не знаем говорящего (impersonate, не группа) — работаем как раньше, без урезания.
let _speaker = null,initiativeContext=null;
export function prepareInitiativeContext(type,opts,dryRun){
  if(dryRun)return;
  initiativeContext={chatId:getChatId(),type:String(type||'normal')};
}
function initiativeBefore(chat){
  const t=initiativeContext?.chatId===getChatId()?initiativeContext.type:'';
  return t==='swipe'&&characterReply(chat.at(-1))?chat.length-1:chat.length;
}
function currentInitiative(d,chat,before,state,scope,subject=d){
  const t=initiativeContext?.chatId===getChatId()?initiativeContext.type:'';
  if(['impersonate','continue','quiet'].includes(t))return '';
  const mature=cfg().heartDesires!==false&&isPulse(subject),settings=mature?{...d._initiative,enabled:true,pace:cfg().heartDesirePace||d._initiative?.pace||'natural'}:d._initiative;
  return initiativeCue(initiativeStatus(chat,settings,before),state,scope);
}
export function onGroupGenerationStart(type, opts, dryRun) {
  try {
    const x = SillyTavern.getContext();
    if (dryRun || !x.groupId || !cfg().isEnabled) { _speaker = null; return; }
    const ch = opts?.force_chid != null ? x.characters?.[opts.force_chid] : null;
    _speaker = ch ? { name: ch.name, avatar: ch.avatar } : null;
    updatePromptInjection();
  } catch { _speaker = null; }
}
export function resetGroupSpeaker() { _speaker = null; initiativeContext=null; }

function getSpeakerNpc(d, c) {
  const g=getNativeGroup();if(!_speaker||!g)return null;
  return findNativeNpc(d.groupNpcs,g.members,_speaker.name,_speaker.avatar);
}
// Копия данных чата, где «основной» счёт — счёт говорящего. buildPrompt только читает.
function speakerView(real,sp){return {score:sp.score,maxScore:sp.maxScore||real.maxScore,relationType:sp.relationType||'neutral',relationshipContext:sp.relationshipContext||{}};}

export function buildPrompt() {
  const c = cfg(), real = chatLoveData(); if (!c.isEnabled) return '';
  const history=getChat(),before=initiativeBefore(history),selected=history.slice(0,before);
  if (autoModeActive()) return buildAutoPrompt(real,currentInitiative(real,history,before,relationshipState(real,history,before).record,'solo'));
  const native=getNativeGroup();
  const diaries=(native||c.groupMode)?groupDiaryStates(real,selected):new Map();
  const sp = getSpeakerNpc(real, c);
  if(native){
    if(sp){
      const d=speakerView(real,sp);
      return '[GROUP LOVE SCORE] You are '+sp.name+'. Track ONLY your own bond with the player. Other characters have separate relationships. Card and lived history determine behavior; do not assume romance, consent or reciprocity.\n'+relationshipGuidance(d,diaries.get(sp.id))+'\n'+livingCue(sp,diaries.get(sp.id),{group:c.heartStrings!==false,desires:c.heartDesires!==false})+'\n'+(c.heartSignals!==false?signalCue(sp,diaries.get(sp.id))+'\n'+SIGNAL_RULE:'')+'\n'+groupDiaryCue(managedHeartState(real,selected,c.heartSignals!==false?signalView(sp,diaries.get(sp.id)):diaries.get(sp.id),heartMemoryScope(sp),{forPrompt:true}))+'\n'+currentInitiative(real,history,before,diaries.get(sp.id),'native',sp)+'\n'+tagRules(sp.score,sp.maxScore,c.autoSlowBurnPace,isPulse(sp));
    }
    return '[GROUP LOVE SCORE] Track only the character speaking in this reply. After the narrative, outside reasoning, append one hidden signed change: <!-- [LS:+0.1:short reason] --> or <!-- [LS:0] -->. A non-zero change MUST include one short concrete sentence in the story language (aim for 6–12 words, at most 100 characters), explaining what the player did and why it mattered. Never use another character’s score or an absolute total. Reward earned actions only; ordinary turns may be zero.'+'\n'+(c.heartSignals!==false?SIGNAL_RULE:'')+'\n'+(real.groupNpcs||[]).filter(n=>native.members.some(m=>m.avatar===n.avatar)).slice(0,6).map(n=>n.name+': '+relationshipGuidance(n,diaries.get(n.id))+' '+livingCue(n,diaries.get(n.id),{group:c.heartStrings!==false,desires:c.heartDesires!==false})).join('\n').slice(0,5000)+'\n'+currentInitiative(real,history,before,null,'native');
  }
  // Solo with NPCs: use the same relationship engine, not Classic.
  // The main card has its own score; NPC changes use explicit stable IDs.
  const matureNpc=(real.groupNpcs||[]).find(isPulse);const initiative=currentInitiative(real,history,before,isPulse(real)?relationshipState(real,history,before).record:diaries.get(matureNpc?.id),'npc',isPulse(real)?real:matureNpc||real);
  let prompt=buildAutoPrompt(real,initiative,{forceTags:true});
  const npcs=(real.groupNpcs||[]).filter(n=>n?.name?.trim()&&n.id!=null&&/^[^:\]\r\n<>]+$/.test(String(n.id)));
  if(npcs.length){
    const rows=npcs.map(n=>{
      const state=managedHeartState(real,selected,c.heartSignals!==false?signalView(n,diaries.get(n.id)):diaries.get(n.id),heartMemoryScope(n),{forPrompt:true});
      const desc=n.skipDescInject?'':String(n.description||'').trim().slice(0,200);
      return 'ID '+shortId(n)+' | '+String(n.name).slice(0,100)+' | '+n.score+'/'+n.maxScore+' | '+(RELATION_TYPES[n.relationType]?.label||'neutral')+(desc?' | '+desc:'')+(state?' | '+groupDiaryCue(state):'')+' | '+relationshipGuidance(n,diaries.get(n.id))+' | '+livingCue(n,diaries.get(n.id),{group:c.heartStrings!==false,desires:c.heartDesires!==false})+(c.heartSignals!==false?' | '+signalCue(n,diaries.get(n.id),shortId(n)):'');
    });
    prompt+='\n[INDIVIDUAL NPC RELATIONSHIPS]\n'+rows.join('\n').slice(0,9000);
    prompt+='\nOnly update NPCs who actually interact with the player. Append one signed change per changed NPC outside reasoning: <!-- [NS:ID:+0.1:reason] --> or <!-- [NS:ID:-0.1:reason] -->. Every non-zero change MUST include one short concrete sentence in the story language (aim for 6–12 words, at most 100 characters), explaining what the player did and why it mattered to this NPC. Use the exact ID above. No absolute totals. Each NPC uses the same selected pace relative to their own maximum. No points are transferred between characters.'+(c.heartSignals!==false?' For involved NPCs append <!-- [NB:ID:L,A,B,H] --> using the same B values. Omit unaffected NPCs.':'');
  }
  return prompt;
}

// Глубина инжекта в чате: 0 = вплотную к ответу (сильнее всего, но reasoning-модели
// больше «надумывают» над ним); чем выше — тем дальше вверх по истории, фиксация слабее,
// но и соблюдение тегов чуть ниже. Кап INJECT_DEPTH_MAX держит значение в разумных рамках.
export const INJECT_DEPTH_MAX = 8;
// Роли для setExtensionPrompt (значения extension_prompt_roles в таверне: SYSTEM=0, USER=1, ASSISTANT=2).
// Числа, а не импорт — чтобы не ломать расширение на версиях таверны без этого экспорта.
const INJECT_ROLES = { system: 0, user: 1, assistant: 2 };
export function updatePromptInjection() {
  try {
    const c = cfg();
    const depth = Math.max(0, Math.min(INJECT_DEPTH_MAX, parseInt(c.injectDepth, 10) || 0));
    if (c.isEnabled && getNativeGroup()) {
      if (syncGroupRoster(chatLoveData())) { saveSettingsDebounced(); try { renderGroupNpcsHook?.(); } catch {} }
    }
    _lastInjected = c.isEnabled ? buildPrompt() : '';
    const role = INJECT_ROLES[c.injectRole] ?? INJECT_ROLES.system;
    setExtensionPrompt(PROMPT_KEY, _lastInjected, extension_prompt_types.IN_CHAT, depth, false, role);
    _injectionSnapshot = {text:_lastInjected,role,depth,enabled:c.isEnabled,chatId:getChatId(),at:Date.now()};
  }
  catch(e) { toast('error', 'Ошибка промпта: '+e.message); }
}

// ─── Вырезание старых тегов из исходящего промпта ─────────────────────────────
// Хранится сам чат нетронутым — чистится только то, что уходит модели.
let _lastInjected = '';
let _injectionSnapshot = null;
// Return the text actually installed by the extension, never rebuild it merely
// for inspection and never expose the previous chat's prompt after a switch.
export function getCurrentInjection() {
  return _injectionSnapshot?.chatId === getChatId() ? {..._injectionSnapshot} : null;
}
let renderGroupNpcsHook = null;   // подставляется из index.js, чтобы панель NPC обновилась при добавлении участников
export function setRosterRenderHook(fn) { renderGroupNpcsHook = fn; }
export function onChatCompletionPromptReady(data) {
  try {
    const c = cfg(); if (!c.isEnabled || c.stripOldTags === false) return;
    stripOldTagsFromMessages(data?.chat, c.keepTagMsgs ?? 3);
  } catch (e) { console.warn('[Love Score] strip tags:', e); }
}
export function onTextPromptReady(data) {
  try {
    const c = cfg(); if (!c.isEnabled || c.stripOldTags === false || !data) return;
    if (typeof data.prompt === 'string') data.prompt = stripOldTagsFromPrompt(data.prompt, c.keepTagMsgs ?? 3, _lastInjected);
  } catch (e) { console.warn('[Love Score] strip tags:', e); }
}

// ─── Ядро подсчёта: применить теги одного поста AI к состоянию ─────────────────
// Используется и при живом приёме сообщения (S — реальные сайд-эффекты: тосты,
// биение/переворот сердца, перерисовка), и при пересчёте после удаления (S —
// заглушки). Чистая логика состояния одинакова, поэтому пересчёт из чата даёт
// ровно тот же счёт, что и живое накопление.
// Авто-слоубёрн, очки тегом модели: тег ставится после каждого ответа, значение режется потолком.
// Записи пересмотра (из режима «по пересмотру») в старых чатах по-прежнему учитываются.
function applyTagScore(d, c, text, S, msg) {
  const clampS = v => roundScore(Math.max(MIN_SCORE, Math.min(d.maxScore, v)));
  const rec = msg ? branchRecord(getChat(), getChat().indexOf(msg)) : null;
  const st = tagStep({ text, score: d.score, pace: rec?.scorePace||c.autoSlowBurnPace, maxScore: d.maxScore, bigCD: d._autoBigCD });
  d._autoBigCD = st.bigCD;
  if (st.delta !== 0) {
    const ov = d.score; applyProgress(d,st.delta,st.reason);
    const dl = roundScore(d.score - ov);
    if (dl !== 0) {
      addToLog(d, dl, st.reason || 'Модель не указала причину');
      if ((ov >= 0 && d.score < 0) || (ov < 0 && d.score >= 0)) S.flip(); else S.pulse();
      S.refresh(); S.fx?.(ov,d.score,{msg});
    }
  }
  S.refresh(); S.syncUI(); S.renderScoreLog();
}

function applyNativeGroupScore(d,c,text,S,msg,group){
  const author=findNativeNpc(d.groupNpcs,group.members,msg?.name,msg?.original_avatar);
  if(!author)return;
  const st=tagStep({text,score:author.score,pace:c.autoSlowBurnPace,maxScore:author.maxScore,bigCD:author._autoBigCD});
  author._autoBigCD=st.bigCD;
  const before=author.score;
  applyProgress(author,st.delta,st.reason);
  if(author.score!==before){addToLog(d,roundScore(author.score-before),st.reason || 'Модель не указала причину',false,author);S.renderGroupNpcs();S.pulse();}
  S.refresh();S.syncUI();S.renderScoreLog();
  if(author.score!==before)S.fx?.(before,author.score,{npcId:author.id,msg});
}
function updateSignals(d,c,text,msg){
 if(c.heartSignals===false)return;
 const tags=signalTags(text),native=getNativeGroup(),history=getChat(),before=Math.max(0,history.indexOf(msg));
 if(native){const n=findNativeNpc(d.groupNpcs,native.members,msg?.name,msg?.original_avatar);if(n)applySignals(n,tags.get(''),groupDiaryStates(d,history.slice(0,before)).get(n.id));return;}
 applySignals(d,tags.get(''),relationshipState(d,history,before).record);
 if(c.groupMode){const known=groupDiaryStates(d,history.slice(0,before));for(const [id,v] of tags){if(!id)continue;const found=npcTagMatches(d.groupNpcs||[],id);if(found.length===1)applySignals(found[0],v,known.get(found[0].id));}}
}
function applyScoring(d,c,text,S,aiIndex,msg){
  const native=getNativeGroup();
  if(native){applyNativeGroupScore(d,c,text,S,msg,native);return;}
  if(c.groupMode){
    applyTagScore(d,c,text,S,msg);
    const updates=npcScoreUpdates(text,d.groupNpcs,c.autoSlowBurnPace);
    for(const result of updates){
      const npc=d.groupNpcs.find(n=>n.id===result.id);
      if(!npc)continue;
      const before=npc.score; applyProgress(npc,result.delta,result.reason);npc._autoBigCD=result.bigCD;
      if(npc.score!==before)addToLog(d,roundScore(npc.score-before),result.reason || 'Модель не указала причину',false,npc);
    }
    if(updates.length){S.renderGroupNpcs();S.renderScoreLog();S.syncUI();}
    return;
  }
  const reviewed=msg?branchRecord(getChat(),getChat().indexOf(msg)):null;
  if(autoScoreSource(reviewed,autoTagScoring())==='tags'){applyTagScore(d,c,text,S,msg);return;}
  if(msg?.extra?.lsAutoUnverified===msg?.mes||!reviewed)return;
  const before=d.score;
  applyProgress(d,reviewed.delta,reviewed.reason);
  if(d.score!==before){addToLog(d,roundScore(d.score-before),reviewed.reason);S.pulse();}
  S.refresh();S.syncUI();S.renderScoreLog();
  if(d.score!==before)S.fx?.(before,d.score,{msg,special:S.freshReview===true&&reviewed.breakthrough===true&&!!reviewed.evidence});
}

// Заглушки сайд-эффектов — для «тихого» пересчёта (без тостов и перерисовки).

// Индекс сообщения с таким отпечатком, начиная с from (порядок снимков совпадает
// с порядком сообщений, поэтому поиск идёт только вперёд).
function fpIndexOf(chat, key, from = 0) {
  for (let i = Math.max(0, from); i < chat.length; i++) if (msgFp(chat[i]) === key) return i;
  return -1;
}

// Пересадить снимки на новые индексы после сдвига сообщений; снимки постов,
// которых в чате больше нет, выбрасываем — якорем они уже не являются.

// ─── Теги из стрима ──────────────────────────────────────────────────────────
// При стриминге таверна присылает накопленный текст по ходу генерации. Теги видны
// в нём, даже если потом «Удалять неоконченные предложения», regex-скрипт или другое
// расширение вырежет их из итогового поста. Запоминаем последний накопленный текст,
// и если в готовом посте тега счёта нет, а в стриме он был — возвращаем его в пост.
let _streamText = '';
export function onStreamToken(text) { if (typeof text === 'string') _streamText = text; }
export function resetStreamBuf() { _streamText = ''; }

function restoreTagsFromStream(msg) {
  const buf = _streamText; _streamText = '';
  if (!buf || cfg().restoreStreamTag === false) return false;
  const tag=scoreTagText(buf);
  const tags=tag&&!parseScoreTag(msg.mes)?[tag[0]]:[];
  const existing=signalTags(msg.mes),stream=signalTags(buf);
  const npcTags=t=>{const out=new Map();for(const m of String(t||'').replace(/<(think|thinking|reasoning)(?:\s[^>]*)?>[\s\S]*?(?:<\/\1\s*>|$)/gi,'').matchAll(/<!--\s*\[(NPC_SCORE|NS):([^\]:]+):[^\]]*\]\s*-->/gi))out.set(m[1].toUpperCase()+':'+m[2],m[0]);return out;};
  const oldNpc=npcTags(msg.mes);for(const [id,tag] of npcTags(buf))if(!oldNpc.has(id))tags.push(tag);
  for(const [id,v] of stream)if(!existing.has(id))tags.push('<!-- ['+(id?'NB:'+id:'B')+':'+(v.length?v.join(','):'0')+'] -->');
  if (!tags?.length) return false;
  const fixed = String(msg.mes || '').replace(/\s+$/, '') + '\n' + tags.join('\n');
  msg.mes = fixed;
  if (Array.isArray(msg.swipes) && msg.swipes[msg.swipe_id ?? 0] !== undefined) msg.swipes[msg.swipe_id ?? 0] = fixed;
  try { SillyTavern.getContext().saveChat?.(); } catch {}
  return true;
}

// ─── Обработчик входящих сообщений ───────────────────────────────────────────
export async function onMessageReceived(syncUI, renderScoreLog, renderGroupNpcs, type) {
  if (!cfg().isEnabled) return;
  try {
    const chat = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext().chat : window.chat;
    if (!chat?.length) return;
    const msg = chat[chat.length-1]; if (!msg || msg.is_user || msg.is_system) return;
    const prior=branchRecord(chat,chat.length-1),tagMode=autoModeActive()&&autoScoreSource(prior,autoTagScoring())==='tags';
    const restored = type==='ls-force-review' ? false : restoreTagsFromStream(msg);
    let text = msg.mes || '';
    const d = chatLoveData();
    const c = cfg();
    const native=getNativeGroup();
    if(native)syncGroupRoster(d);
    if (restored) toast('info', 'Тег счёта был вырезан из поста после стриминга — Love Score вернул его из стрима.');

    // Рерол/свайп: то же сообщение перегенерировано — откатить эффект отклонённого
    // ответа к снимку «до сообщения», затем применить новый свайп от исходного счёта.
    // Снимки храним стеком по индексам сообщений — этот же стек даёт точный откат
    // при удалении сообщений в таверне (см. onMessageDeleted).
    const idx = chat.length - 1;
    if (autoModeActive() && idx < (d._autoFloor || 0)) {
      if (type === 'ls-force-review') toast('info', 'Это сообщение уже входит в исходное состояние. Дождись нового ответа персонажа.');
      return;
    }
    // continue дописывает ТОТ ЖЕ пост: считать надо его итоговый текст целиком,
    // иначе тег из первой части учитывается второй раз.
    const stack = d._msgSnapshots || (d._msgSnapshots = []);
    const existing = stack.find(e => e.idx === idx);
    if (existing) {
      restoreMsgSnapshot(d, c, existing.snap);   // снимок оставляем для следующих реролов
      existing.key = msgFp(msg);                 // обновить отпечаток под текущий свайп
    } else {
      const snap = takeMsgSnapshot(d, c);        // новое сообщение — фиксируем базу
      const at = stack.findIndex(e => e.idx === idx);
      if (at >= 0) stack[at]  = { idx, key: msgFp(msg), snap };
      else         stack.push({ idx, key: msgFp(msg), snap });
      if (stack.length > SNAP_CAP) stack.splice(0, stack.length - SNAP_CAP);
    }

    const liveS = {
      toast, pulse: pulseWidget, flip: flipWidget, refresh: refreshWidget, fx:playWidgetFx,
      syncUI, renderScoreLog, renderGroupNpcs,
    };
    // Режим тегов: сердечко двигается сразу, не дожидаясь пересмотра AI (он идёт после и очки не трогает).
    updateSignals(d,c,text,msg);
    if(c.heartSignals!==false)liveS.syncUI();
    if (tagMode) applyScoring(d, c, text, liveS, getAiMsgCount(), msg);

    if (autoModeActive()) {
      if (!await reviewAutoMessage(msg, d.score, {force:type === 'ls-force-review',scoreMode:tagMode?'tags':'review',scorePace:prior?.scorePace||c.autoSlowBurnPace})) { saveSettingsDebounced(); updatePromptInjection(); return; }
      if (SillyTavern.getContext().chat !== chat || chat[chat.length-1] !== msg || chatLoveData() !== d) return;
      text = msg.mes || '';
      const snapshot = stack.find(e => e.idx === idx);
      if (snapshot) snapshot.key = msgFp(msg);
    }

    // Применить теги поста к состоянию — с живыми сайд-эффектами (тосты, сердце, UI).
    liveS.freshReview=autoModeActive()&&branchRecord(chat,idx)!==prior;
    if(c.heartSignals!==false&&autoModeActive()){const checkpoint=branchRecord(chat,idx);if(checkpoint&&!checkpoint.local){reconcileSignals(d,checkpoint);liveS.syncUI();}}
    if (!tagMode) applyScoring(d, c, text, liveS, getAiMsgCount(), msg);
    for(const n of native?d.groupNpcs:[d,...(c.groupMode?d.groupNpcs:[])])if(n._livingReached&&n.score>=n.maxScore&&n._livingNotified!==n.maxScore&&n._livingMode!=='classic'&&!isPulse(n)){n._livingNotified=n.maxScore;toast('success',(n.name?n.name+': ':'')+'Сердце наполнено! В обзоре можно выбрать новый режим.');}
    // A verified, newly completed checkpoint is the only source of rare stars.
    if(autoModeActive()){
      const fresh=branchRecord(chat,idx);
      if(fresh!==prior&&prior?.breakthrough!==true&&fresh?.breakthrough===true&&fresh.evidence&&(tagMode||!fresh.delta)){
        refreshWidget();playWidgetFx(d.score,d.score,{msg,special:true});
      }
    }

    saveSettingsDebounced(); updatePromptInjection();
    if(type!=='ls-force-review'&&(native||c.groupMode)){
      const ran=await maybeAutoGroupDiary(chat,d);
      if(SillyTavern.getContext().chat!==chat||chatLoveData()!==d)return;
      if(ran){updatePromptInjection();syncUI();return;}
    }

  } catch(e) { toast('error', 'Ошибка: '+e.message); }
}

// ─── Листание свайпов ─────────────────────────────────────────────────────────
// Переключение на УЖЕ сгенерированный вариант не запускает генерацию, поэтому
// MESSAGE_RECEIVED не приходит — без этого счёт оставался от прежнего варианта
// и расходился с тем, что написано в видимом посте. Откатываем пост к снимку
// «до него» и применяем теги того варианта, который сейчас на экране.
export function onMessageSwiped(mesId, ui) {
  if (!cfg().isEnabled) return;
  try {
    const d = chatLoveData(), c = cfg();
    const chat = getChat();
    const idx = Number.isInteger(mesId) ? mesId : chat.length - 1;
    const msg = chat[idx];
    if (!msg || msg.is_user || msg.is_system || (autoModeActive()&&idx<(d._autoFloor||0))) return;
    const entry = (d._msgSnapshots || []).find(e => e.idx === idx);
    if (!entry) return;                        // базы нет — счёт этого поста не наш

    restoreMsgSnapshot(d, c, entry.snap);      // снять эффект варианта, который был на экране

    // Новый (ещё не сгенерированный) свайп: swipe_id уже за пределами массива,
    // а в mes лежит текст прошлого варианта — применять его нельзя. Счёт остаётся
    // на базе, новый вариант посчитает onMessageReceived.
    const pending = Array.isArray(msg.swipes) && (msg.swipe_id ?? 0) >= msg.swipes.length;
    if (!pending) {
      entry.key = msgFp(msg);
      updateSignals(d,c,msg.mes||'',msg);
      if(c.heartSignals!==false&&autoModeActive())reconcileSignals(d,branchRecord(chat,idx));
      applyScoring(d, c, msg.mes || '', {
        toast, pulse: pulseWidget, flip: flipWidget, refresh: refreshWidget,
        syncUI(){}, renderScoreLog(){}, renderMilestones(){}, renderGroupNpcs(){},
      }, getChat().slice(0, idx + 1).filter(m => m && !m.is_user).length, msg);
    }
    saveSettingsDebounced();
    updatePromptInjection();
    try { ui && ui(); } catch {}
  } catch (e) { toast('error', 'Ошибка свайпа: ' + e.message); }
}

// ─── Старт свайпа/рерола: показать AI базовый счёт ДО генерации ────────────────
// AI пишет в теге АБСОЛЮТНЫЙ счёт и отталкивается от числа, которое видит в инжекте.
// Свайп (в отличие от рерола-кнопки) не шлёт MESSAGE_DELETED, поэтому без этого
// инжект всё ещё показывает счёт ОТКЛОНЁННОГО варианта — и новый свайп считается
// поверх него (был 2 → стал 2.3 вместо ожидаемого от базы 1.5). Откатываем ТОЛЬКО
// показ счёта к снимку «до поста» и пересобираем инжект; текущее состояние не
// трогаем (его вернём сразу), чтобы отмена свайпа ничего не сдвинула. Реальный
// пересчёт счёта по новому варианту делает onMessageReceived (его existing-ветка).
export function onSwipeGenerationStart(type, dryRun) {
  if (dryRun || type !== 'swipe' || !cfg().isEnabled) return;
  try {
    const d = chatLoveData(), c = cfg();
    const idx = getChat().length - 1;
    if (idx < 0) return;
    const base = (d._msgSnapshots || []).find(e => e.idx === idx)?.snap;
    if (!base) return;                         // старый пост без снимка — базу не знаем, инжект не трогаем
    const cur = takeFullState(d);              // запомнить отклонённый вариант целиком
    restoreMsgSnapshot(d, c, base);            // временно — состояние «до поста»
    updatePromptInjection();                   // инжект увидит базовый счёт
    restoreFullState(d, cur);                  // вернуть как было (на случай отмены свайпа)
  } catch (e) { toast('error', 'Ошибка свайпа: ' + e.message); }
}

// ─── Откат при удалении сообщений в таверне ───────────────────────────────────
// Таверна шлёт MESSAGE_DELETED с НОВОЙ длиной чата (а не индексом удалённого) —
// и шлёт его же при удалении одного свайпа, когда длина вообще не меняется.
// Разбираем три случая:
// 1) Ни один отслеживаемый пост не пропал (удалили сообщение юзера, свайп, пост
//    ниже истории снимков) — счёт не наш, состояние не трогаем вообще.
// 2) Чистое усечение хвоста и есть снимок — точный откат по снимку «до поста»:
//    сохраняет всё, включая ручные правки.
// 3) Удаление в середине (сообщения сместились) или снимка нет (старый пост до
//    установки расширения) — пересчёт из тегов оставшихся постов.
export function onMessageDeleted(newLen, ui) {
  if (!cfg().isEnabled) return;
  try {
    const d = chatLoveData(), c = cfg();
    const chat = getChat();
    const stack = (d._msgSnapshots || []).slice().sort((a, b) => a.idx - b.idx);

    let cut = -1, shifted = false;
    for (let i = 0; i < stack.length; i++) {
      const e = stack[i];
      if (e.idx >= newLen) {
        // За концом чата. Это усечение хвоста только если пост действительно
        // исчез: при удалении в середине он жив и просто съехал влево.
        cut = i; shifted = fpIndexOf(chat, e.key) >= 0; break;
      }
      if (msgFp(chat[e.idx]) !== e.key) { cut = i; shifted = true; break; }  // сообщение сместилось
    }

    if (cut < 0) {
      // Из постов, которые вели счёт, не пропало ничего — откатывать нечего.
      updatePromptInjection();
      try { ui && ui(); } catch {}
      return;
    }

    if (!shifted) {
      restoreMsgSnapshot(d, c, stack[cut].snap);   // точный откат к состоянию «до удалённого поста»
      d._msgSnapshots = stack.slice(0, cut);
    } else {
      // A full replay would reinterpret Classic-era absolute scores as modern deltas
      // and lose imported baselines. Preserve totals if the original anchor is uncertain.
      d._msgSnapshots=stack.slice(0,cut);
      toast('warning','История изменилась в середине. Очки сохранены; при необходимости проверь связь через анализ истории.');
    }

    saveSettingsDebounced();
    updatePromptInjection();
    try { ui && ui(); } catch {}
  } catch (e) { toast('error', 'Ошибка отката: ' + e.message); }
}


