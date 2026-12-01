import { saveSettingsDebounced, setExtensionPrompt, extension_prompt_types } from '../../../../script.js';
import { cfg, chatLoveData, loveData, RELATION_TYPES, MIN_SCORE, PROMPT_KEY, toast, addToLog, getActiveInterp, getPendingMilestones, roundScore, addScar, getActiveScars, getCurrentRoute, findMatchingRule, takeMsgSnapshot, restoreMsgSnapshot, takeFullState, restoreFullState, msgFp, getChat, getChatId, getAiMsgCount, getNativeGroup, npcMatches, findNativeNpc, findNamedNpc, syncGroupRoster, SNAP_CAP } from './config.js';
import { refreshWidget, pulseWidget, flipWidget } from './heart.js';
import { stripOldTagsFromMessages, stripOldTagsFromPrompt, LS_TAG_RE } from './tagstrip.js';

import { autoModeActive, autoTagScoring, buildAutoPrompt, reviewAutoMessage, maybeAutoGroupDiary } from './slowburn-observer.js';
import { reviewedRecord, branchRecord, tagStep, parseScoreTag, scoreTagText, autoScoreSource } from './slowburn-core.js';
import { tagRules, groupDiaryStates, groupDiaryCue, relationshipState, initiativeStatus, initiativeCue, characterReply, managedHeartState, heartMemoryScope } from './slowburn-core.js';
import { relationshipGuidance, initialColdStart } from './relationship-model.js';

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
function currentInitiative(d,chat,before,state,scope){
  const t=initiativeContext?.chatId===getChatId()?initiativeContext.type:'';
  if(['impersonate','continue','quiet'].includes(t))return '';
  return initiativeCue(initiativeStatus(chat,d._initiative,before),state,scope);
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
function speakerView(real, sp) {
  return Object.assign({}, real, {
    score: sp.score, maxScore: sp.maxScore || real.maxScore, relationType: sp.relationType || 'neutral',
    relationshipContext: {},
    scars: [], milestones: [], routes: [], _currentRoute: null,
    _momentumTurns: 0, _momentumDir: 0, _hcBreakthroughCD: 0, _coldStarted: false,
  });
}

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
      return '[GROUP LOVE SCORE] You are '+sp.name+'. Track ONLY your own bond with the player. Other characters have separate relationships. Card and lived history determine behavior; do not assume romance, consent or reciprocity.\n'+relationshipGuidance(d)+'\n'+groupDiaryCue(managedHeartState(real,selected,diaries.get(sp.id),heartMemoryScope(sp),{forPrompt:true}))+'\n'+currentInitiative(real,history,before,diaries.get(sp.id),'native')+'\n'+tagRules(sp.score,sp.maxScore,c.autoSlowBurnPace);
    }
    return '[GROUP LOVE SCORE] Track only the character speaking in this reply. After the narrative, outside reasoning, append one hidden signed change: <!-- [LOVE_SCORE:+0.1:short reason] --> or <!-- [LOVE_SCORE:0] -->. Never use another character’s score or an absolute total. Reward earned actions only; ordinary turns may be zero.'+'\n'+currentInitiative(real,history,before,null,'native');
  }
  const d  = sp ? speakerView(real, sp) : real;
  const changes  = (d.scoreChanges         || []).filter(x => x.description.trim());
  const interps  = (d.scaleInterpretations || []).filter(x => x.description.trim());
  const active   = sp ? ((d.scaleInterpretations || []).find(ip => d.score >= ip.min && d.score <= ip.max) ?? null) : getActiveInterp();
  const pending  = sp ? [] : getPendingMilestones();
  const hide = !!c.hideRules;
  const tone = c.injectTone || 'strict';

  let p = '[OOC: LOVE SCORE] Score: '+d.score+' / '+d.maxScore+' (min '+MIN_SCORE+').';
  p += '\n'+relationshipGuidance(d);
  if (d.score < 0) {
    if (initialColdStart(d)) p += '\nCold start: a wary stranger, trust not yet earned — distant and cautious, not cruel. Warmth must be earned.';
    else p += '\nNegative zone: conflict depth; use the selected states and history, without inferring hatred, fear or actions from the number alone.';
  }

  // Поведение под текущий счёт
  if (active?.description?.trim()) {
    const head  = tone === 'monologue' ? 'WHO I AM NOW' : 'BEHAVIOR';
    const frame = tone === 'monologue' ? ' — let it live in my voice and choices.'
                : tone === 'hints'     ? ' — let it guide how the character feels now.'
                : ' — portray strictly to this.';
    p += '\n\n'+head+' (score '+d.score+'): '+active.description.trim()+frame;
  }

  // Темп: число — не дедлайн. Не обгонять реально прожитую в чате историю —
  // тип отношений и здравый смысл важнее голого счёта (незнакомцы не женятся
  // просто потому что цифра позволяет).
  p += '\n\nPacing: the score sets the FEELING, not a deadline. Base how far things go on what has actually happened in the story so far — how much time, how many real scenes — not just the number. Never skip stages the relationship realistically implies (near-strangers don\'t confess love or propose marriage) even if the score would technically allow it.';

  // Маршрут
  if (c.routesEnabled) {
    const route = getCurrentRoute(d);
    if (route && (route.description || '').trim()) {
      const rtLabel = RELATION_TYPES[route.relationType]?.label || route.relationType;
      p += '\n\nROUTE "'+route.name.trim()+'" ['+rtLabel+']: '+route.description.trim()+' — let it define how closeness, distance and intent are expressed.';
    }
  }

  // Майлстоны (тег — в общем OUTPUT-блоке). Отдаём модели ТОЛЬКО ближайшее ещё
  // не пройденное событие — если счёт разом перескочил через несколько порогов
  // (крупный AI-анализ, ручная правка, откат и т.п.), не вываливаем разом
  // «сделай комплимент → признайся → сделай предложение» одним инжектом —
  // именно это и торопит модель со свадьбой после первой же встречи.
  //
  // Гейт темпа: событие также не всплывает раньше, чем пройдёт milestoneMinMsgs
  // ответов ИИ — и от начала чата, и с прошлого сработавшего события. Так «уже
  // 90 очков, но знакомы без году неделя» само по себе не даст события —
  // числу нужно ещё и реальное время в истории, а не только величина.
  const minMsgs  = Math.max(0, parseInt(c.milestoneMinMsgs, 10) || 0);
  const aiSoFar  = getAiMsgCount();
  const lastAt   = (d._lastMilestoneAiMsgIdx == null || d._lastMilestoneAiMsgIdx < 0) ? null : d._lastMilestoneAiMsgIdx;
  const paced    = minMsgs <= 0 || (aiSoFar >= minMsgs && (lastAt == null || (aiSoFar - lastAt) >= minMsgs));
  const nextMilestone = (pending.length && paced) ? pending.reduce((a, b) => a.threshold < b.threshold ? a : b) : null;
  if (nextMilestone) {
    const intro = tone === 'monologue' ? 'The next moment I feel pulled toward — only once the story has actually earned it:'
                : tone === 'hints'     ? 'The next moment ready to happen — only once the scene has genuinely built up to it:'
                : 'NEXT EVENT TO INITIATE — only once the story has genuinely built up to it, not at the first opportunity:';
    p += '\n\n'+intro;
    p += '\n- '+nextMilestone.description.trim()+(hide ? '' : ' ('+nextMilestone.threshold+')');
    if (pending.length > 1) p += '\n(There are '+(pending.length-1)+' further events already unlocked past this one — leave them for later, they follow once this one plays out and more story time passes.)';
  }


  if (!hide && changes.length) {
    const route0 = getCurrentRoute(d), routeId0 = route0 ? route0.id : null;
    const applicable = changes.filter(x => {
      if (x.minScore != null && d.score < x.minScore) return false;
      if (x.maxScore != null && d.score > x.maxScore) return false;
      if (x.route && x.route !== routeId0) return false;
      return true;
    });
    if (applicable.length) { p += '\n\nScore changes:'; applicable.forEach(x => {
      let cond = '';
      if (x.minScore != null || x.maxScore != null) cond = ' ['+(x.minScore!=null?'≥'+x.minScore:'')+(x.minScore!=null&&x.maxScore!=null?'..':'')+(x.maxScore!=null?'≤'+x.maxScore:'')+']';
      p += '\n'+(x.delta>=0?'+':'')+x.delta+': '+x.description.trim()+cond;
    }); }
  }
  if (!hide && interps.length) {
    // Компактный режим: не тащим в каждый инжект ВСЕ диапазоны с их описаниями —
    // только соседние с текущим счётом. Активный диапазон и так уже описан
    // отдельно в BEHAVIOR выше; полный список нужен модели редко, а токены жрёт
    // каждый раз одинаково, независимо от того, где реально находится счёт.
    let list = interps;
    if (c.scaleCompact) {
      const idx = interps.findIndex(x => d.score >= x.min && d.score <= x.max);
      list = idx < 0 ? interps : interps.slice(Math.max(0, idx - 1), idx + 2);
    }
    p += '\n\nScale:'; list.forEach(x => { p += '\n'+x.min+'..'+x.max+': '+x.description.trim()+((d.score>=x.min&&d.score<=x.max)?' <- NOW':''); });
  }

  // Шрамы (тег — в общем OUTPUT-блоке)
  if (c.scarsEnabled) {
    const scars = getActiveScars(d);
    if (scars.length) {
      p += '\n\nSCARS (old wounds that quietly color behavior — let them surface, don\'t forget):';
      scars.forEach(s => { p += '\n- '+s.text.trim()+' (at score '+s.atScore+')'; });
    }
  }

  // Импульс события
  if ((c.momentumEnabled !== false) && (d._momentumTurns || 0) > 0 && d._momentumDir !== 0) {
    p += d._momentumDir > 0
      ? '\n\nMomentum: something good just shifted — warmer, still glowing. Let it color this response.'
      : '\n\nMomentum: something painful just happened — shaken and guarded. Let it linger.';
  }

  // Hardcore / SlowBurn
  if (c.hardcoreMode) {
    const cap = c.hardcorePositiveCap ?? 0.5;
    if (hide) {
      p += '\n\nThis bond is hard to earn, easy to lose. The character stays guarded and slow to warm; only real effort, care or sacrifice moves them, carelessness cuts deep. Never warm up quickly or without reason.';
    } else {
      const head = tone === 'monologue' ? 'HARDCORE — my heart is hard to reach' : 'HARDCORE — love is hard-won';
      p += '\n\n'+head+': affection earned slowly through real effort, lost easily.';
      p += '\n• Max +'+cap+'/response. More only for genuine effort: real care, sacrifice, a kept promise, vulnerability.';
      p += '\n• Small talk / generic compliments = 0. Forced or tone-deaf behavior = negative. Penalties amplified (×'+(c.hardcoreNegativeMult ?? 2.0)+').';
      p += '\n• Guarded and skeptical until trust is truly earned.';
      p += '\n• Exception: a configured score-change rule applies its full delta.';
      if (c.hardcoreDecayEnabled) p += '\n• Without real progress the bond cools toward indifference — keep that drift.';
    }
  } else if (c.gradualProgression && !hide) {
    p += '\n\nSlowBurn: per-response change limited to -2..+2 (default 0). Exception: a configured score-change rule applies its full delta.';
  }

  // Группа / NPC: ростер (теги — в общем OUTPUT-блоке)
  const gc = cfg();
  const npcTagLines = [];
  if (gc.groupMode && (real.groupNpcs || []).length > 0) {
    const activeNpcs = real.groupNpcs.filter(n => n.name?.trim());
    if (activeNpcs.length && sp) {
      // Нативная группа, говорящий известен: полный блок только у него (счёт, поведение,
      // тип — выше), остальные одной строкой. Теги — обычные LOVE_SCORE/RELATION_TYPE,
      // при приёме поста они уходят в запись именно этого персонажа.
      p += '\n\n[GROUP] You are speaking as '+sp.name.trim()+'. The score, behavior and type above are THIS character\'s own bond with the player — track only yours.';
      if (sp.description?.trim() && !sp.skipDescInject) p += '\nAbout you: '+sp.description.trim().slice(0,250);
      const others = activeNpcs.filter(n => n !== sp);
      if (others.length) p += '\nOthers (for awareness only): '+others.map(n => {
        const rt = RELATION_TYPES[n.relationType||'neutral'] || RELATION_TYPES.neutral;
        return n.name.trim()+': '+rt.label+' '+n.score+'/'+n.maxScore+(n.isRival ? ' ⚔rival' : '');
      }).join('; ')+'.';
    } else if (activeNpcs.length) {
      const hasRival = activeNpcs.some(n => n.isRival);
      p += '\n\n[SURROUNDING CHARACTERS] Track each one\'s score with the player independently.';
      activeNpcs.forEach(n => {
        const rt = RELATION_TYPES[n.relationType||'neutral'] || RELATION_TYPES.neutral;
        const injName = (n.nameEn?.trim()) || n.name.trim();
        p += '\n- '+n.name.trim()+(injName !== n.name.trim() ? ' / '+injName : '')+': '+rt.label+' '+n.score+'/'+n.maxScore;
        if (n.isRival)   p += ' ⚔RIVAL (competes for the main character; their gains strain the player\'s standing)';
        if (n.score < 0) p += ' ⚠hostile';
        if (n.description?.trim() && !n.skipDescInject) p += ' — '+n.description.trim().slice(0,250);
      });
      const cues=activeNpcs.map(n=>({name:n.name,cue:groupDiaryCue(managedHeartState(real,selected,diaries.get(n.id),heartMemoryScope(n),{forPrompt:true}))})).filter(n=>n.cue).slice(0,6);
      if(cues.length)p+='\nIndividual emotional memory (not consent): '+cues.map(n=>n.name+': '+n.cue).join('\n').slice(0,1800);
      p += '\nRules: portray each by their score/type; warmth raises, cruelty lowers; update only NPCs who interact this scene';
      if (hasRival) p += '; rivals pull at the main character\'s loyalty';
      if (c.gradualProgression) p += '; SlowBurn caps ±2 per NPC';
      p += '.';
      const rtKeys = Object.keys(RELATION_TYPES).join('|');
      npcTagLines.push('<!-- [NPC_SCORE:EnglishName:X] -->  per changed NPC, EN name, X = new score');
      npcTagLines.push('<!-- [NPC_TYPE:EnglishName:key] -->  when an NPC\'s type becomes clear; key: '+rtKeys);
    }
  }

  // ── Единый OUTPUT-блок: все теги в самом конце ──
  const _rtKeys = Object.keys(RELATION_TYPES).join('|');
  const tags = [];
  const wantReason = c.scoreReason !== false;
  let scoreDesc = '  REQUIRED every single response, never omit it; current score is '+d.score+'; X = the new total score '+MIN_SCORE+'..'+d.maxScore+', or a signed change like +3 / -2'+(c.hardcoreMode ? ' (decimals ok, e.g. '+(roundScore(d.score + (c.hardcorePositiveCap ?? 0.5)))+')' : '');
  if (wantReason) scoreDesc += '; reason = a SHORT phrase (2-6 words) in the language of the conversation naming what caused the change — omit ":reason" if the score did not change';
  tags.push((wantReason ? '<!-- [LOVE_SCORE:X:reason] -->' : '<!-- [LOVE_SCORE:X] -->')+scoreDesc);
  if (d.relationshipContext?.locked) { /* User-selected bond is authoritative. */ }
  else if (d.relationType === 'neutral' || !d.relationType)
    tags.push('<!-- [RELATION_TYPE:key] -->  once type is evident; key: '+_rtKeys);
  else
    tags.push('<!-- [RELATION_TYPE:key] -->  if type changes; key: '+_rtKeys);
  if (pending.length > 0) tags.push('<!-- [MILESTONE:threshold] -->  per completed event');
  if (c.scarsEnabled && !sp) tags.push('<!-- [SCAR:short wound] -->  only on serious betrayal, cruelty or broken trust');
  if (c.hardcoreMode && !sp && (d._hcBreakthroughCD || 0) <= 0) tags.push('<!-- [HC_BREAKTHROUGH:N] -->  rare, story-defining jump (N e.g. 3-5); almost never');
  tags.push(...npcTagLines);
  const outHead = (c.quietScoring !== false)
    ? 'OUTPUT — silent bookkeeping, NOT part of the story. Do not think about, weigh, recalculate, justify or mention the score, these tags or this block in your reasoning/thinking; just write your reply in character, then append on the very last line only what applies. The LOVE_SCORE line is mandatory every time, even with no change — repeat the same number:'
    : 'OUTPUT — append at the very end, only what applies. The LOVE_SCORE line is mandatory every time, even with no change — repeat the same number:';
  p += '\n\nSIGN CONVENTION overrides any old inverted hatred rules: positive changes mean improved regard or reduced antagonism, never deeper hatred or fixation. Selected bond and states override generic romantic wording in old scale descriptions. A truce is not romance.';
  const initiative=currentInitiative(real,history,before,c.groupMode?null:relationshipState(real,history,before).record,c.groupMode?'npc':'solo');
  if(initiative)p+='\n\n'+initiative;
  p += '\n\n'+outHead+'\n'+tags.join('\n');

  return p;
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
function routeTagsToNpc(text, npc) {
  const nm = String(npc.nameEn || npc.name || '').replace(/[:\]]/g, '').trim(); if (!nm) return text;
  return text
    .replace(/<!--\s*\[LOVE_SCORE:([+-]?\d+(?:\.\d+)?)(?::[^\]]*)?\]\s*-->/gi, (_, v) => {
      const n = Math.round(parseFloat(v));
      return '<!-- [NPC_SCORE:'+nm+':'+(v[0] === '+' && n >= 0 ? '+' : '')+n+'] -->';
    })
    .replace(/<!--\s*\[RELATION_TYPE:(\w+)\]\s*-->/gi, (_, k) => '<!-- [NPC_TYPE:'+nm+':'+k+'] -->');
}

// Авто-слоубёрн, очки тегом модели: тег ставится после каждого ответа, значение режется потолком.
// Записи пересмотра (из режима «по пересмотру») в старых чатах по-прежнему учитываются.
function applyTagScore(d, c, text, S, msg) {
  const clampS = v => roundScore(Math.max(MIN_SCORE, Math.min(d.maxScore, v)));
  const rec = msg ? branchRecord(getChat(), getChat().indexOf(msg)) : null;
  const st = tagStep({ text, score: d.score, pace: rec?.scorePace||c.autoSlowBurnPace, maxScore: d.maxScore, bigCD: d._autoBigCD });
  d._autoBigCD = st.bigCD;
  if (st.delta !== 0) {
    const ov = d.score; d.score = clampS(ov + st.delta);
    if (d._coldStarted && d.score >= 0) d._coldStarted = false;
    const dl = roundScore(d.score - ov);
    if (dl !== 0) {
      addToLog(d, dl, st.reason || (st.clamped ? 'ограничено потолком' : ''));
      if ((ov >= 0 && d.score < 0) || (ov < 0 && d.score >= 0)) S.flip(); else S.pulse();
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
  author.score=roundScore(Math.max(MIN_SCORE,Math.min(author.maxScore,before+st.delta)));
  if(author.score!==before)S.renderGroupNpcs();
}
function applyScoring(d, c, text, S, aiIndex, msg) {
  const native=getNativeGroup();
  if(native){applyNativeGroupScore(d,c,text,S,msg,native);return;}
  const reviewed = msg ? branchRecord(getChat(), getChat().indexOf(msg)) : null;
  if (autoModeActive()&&autoScoreSource(reviewed,autoTagScoring())==='tags') { applyTagScore(d,c,text,S,msg); return; }
  if (msg?.extra?.lsAutoUnverified === msg?.mes) return;
  if (reviewed) {
    const before = d.score;
    d.score = roundScore(Math.max(MIN_SCORE, Math.min(d.maxScore, before + reviewed.delta)));
    if (d.score !== before) { addToLog(d, roundScore(d.score-before), reviewed.reason); S.pulse(); }
    S.refresh(); S.syncUI(); S.renderScoreLog();
    return; // Review delta is authoritative: no legacy streak/decay/rule bonuses.
  }
  // In automatic mode only validated checkpoints may change the score.
  // Accidental legacy tags and invalidated branch records have no authority.
  if (autoModeActive()) return;
  // Нативная группа: теги поста говорят про СВЯЗЬ ЭТОГО персонажа — переносим в его NPC-запись,
  // основной счёт не трогаем.
  if (c.groupMode && msg && getNativeGroup()) {
    const author = (d.groupNpcs || []).find(n => npcMatches(n, msg.name, msg.original_avatar));
    if (author) text = routeTagsToNpc(text, author);
  }
  // Счёт (необязательная причина после второго двоеточия: [LOVE_SCORE:47:признание сближает])
  // X — абсолютный счёт ('47') ИЛИ дельта с явным плюсом ('+3' = текущий +3). Модель часто
  // пишет именно дельту, особенно на большой глубине инжекта; поддержка '+' страхует подсчёт.
  const sm = text.match(/<!--\s*\[LOVE_SCORE:([+-]?\d+(?:\.\d+)?)(?::([^\]]*))?\]\s*-->/i);

  // Breakthrough (только в hardcore, только если кулдаун истёк)
  let breakthroughAmt = 0;
  if (c.hardcoreMode) {
    const bm = text.match(/<!--\s*\[HC_BREAKTHROUGH:([+-]?\d+(?:\.\d+)?)\]\s*-->/i);
    if (bm && (d._hcBreakthroughCD || 0) <= 0) breakthroughAmt = parseFloat(bm[1]) || 0;
  }

  if (sm) {
    const ov = d.score;
    const rawNum = sm[1];
    // Ведущий «+» — модель прислала ДЕЛЬТУ (изменение), а не абсолютный счёт.
    // «-N» оставляем абсолютом: отрицательный счёт валиден (MIN_SCORE), это не «минус N».
    let nv = rawNum[0] === '+' ? ov + parseFloat(rawNum) : parseFloat(rawNum);
    const aiReason = (sm[2] || '').replace(/\s+/g, ' ').trim().slice(0, 60);  // обоснование от AI (если есть)
    const rawDelta = nv - ov;
    // Стрик активен, если серия плюсов уже набрана в предыдущих ходах
    const streakActive = (c.streakEnabled !== false) && (d._streakCount || 0) >= Math.max(2, c.streakNeeded ?? 3);
    let streakFired = false;

    if (c.hardcoreMode) {
      let cap       = c.hardcorePositiveCap  ?? 0.5;
      const negMult = c.hardcoreNegativeMult ?? 2.0;
      const exactRule = findMatchingRule(d, rawDelta, ov);
      // Награда за стабильность: стрик разово поднимает кап (но не выше +1)
      if (streakActive && rawDelta > 0 && !exactRule && breakthroughAmt === 0) { cap = Math.max(cap, Math.min(1, cap * 2)); streakFired = true; }
      if (breakthroughAmt > 0) {
        nv = ov + breakthroughAmt;                       // редкий прорыв — обходит кап
        d._hcBreakthroughCD = c.hardcoreBreakthroughCD ?? 10;
      } else if (exactRule) {
        nv = ov + rawDelta;                              // заданное правило — полная дельта
      } else if (rawDelta > 0) {
        nv = ov + Math.min(rawDelta, cap);               // прирост обрезан до «труда» (с учётом стрика)
      } else if (rawDelta < 0) {
        nv = ov + rawDelta * negMult;                    // штраф усилен
      }
    } else if (c.gradualProgression) {
      const _sbRule = findMatchingRule(d, rawDelta, ov);
      if (!_sbRule) {
        let target = nv;
        if (streakActive && rawDelta > 0) { target = ov + rawDelta * (c.streakMult ?? 1.5); streakFired = true; }  // бонус за серию
        const md = 2; nv = Math.max(ov-md, Math.min(ov+md, target));   // SlowBurn-кап всё равно держит ±2
      }
    } else {
      // Без режима: стрик слегка усиливает прирост
      const _r = findMatchingRule(d, rawDelta, ov);
      if (!_r && streakActive && rawDelta > 0) { nv = ov + rawDelta * (c.streakMult ?? 1.5); streakFired = true; }
    }

    d.score = roundScore(Math.max(MIN_SCORE, Math.min(nv, d.maxScore)));
    if (d._coldStarted && d.score >= 0) d._coldStarted = false;  // доверие установлено — больше не «холодный незнакомец»
    const delta = roundScore(d.score - ov);
    if (delta !== 0) {
      const mr = findMatchingRule(d, rawDelta, ov) || findMatchingRule(d, delta, ov);
      let reason = aiReason || mr?.description?.slice(0,35) || '';   // приоритет — обоснование от AI
      if (breakthroughAmt > 0 && !reason) reason = '✦ прорыв';
      addToLog(d, delta, reason);
      const crossed = (ov >= 0 && d.score < 0) || (ov < 0 && d.score >= 0);
      if (crossed) S.flip(); else S.pulse();
    }

    // Hardcore: decay при простое + тик кулдауна breakthrough
    if (c.hardcoreMode) {
      if (delta > 0) {
        d._hcStaleCounter = 0;
      } else {
        d._hcStaleCounter = (d._hcStaleCounter || 0) + 1;
        if (c.hardcoreDecayEnabled && d.score > 0) {
          const interval = Math.max(1, c.hardcoreDecayInterval ?? 3);
          if (d._hcStaleCounter >= interval) {
            d._hcStaleCounter = 0;
            const before = d.score;
            d.score = roundScore(Math.max(0, d.score - (c.hardcoreDecayPerStep ?? 0.3)));
            const dec = roundScore(d.score - before);
            if (dec !== 0) { addToLog(d, dec, '❄ остывание'); S.pulse(); }
          }
        }
      }
      if (breakthroughAmt === 0 && d._hcBreakthroughCD > 0) d._hcBreakthroughCD = Math.max(0, d._hcBreakthroughCD - 1);
    }

    // Стрик: серия положительных ответов. Сработавший бонус «тратит» серию.
    if (c.streakEnabled !== false) {
      if (streakFired) {
        d._streakCount = 0;
        S.toast('success', '🔥 Серия! Бонус к близости');
      } else if (delta > 0) {
        d._streakCount = (d._streakCount || 0) + 1;
      } else if (delta < 0) {
        d._streakCount = 0;
      }
      // delta === 0 — серию не наращиваем, но и не рвём
    }

    // Импульс: крупный сдвиг оставляет эхо на несколько ходов
    if (c.momentumEnabled !== false) {
      const mthr = Math.max(1, c.momentumThreshold ?? 8);
      if (Math.abs(delta) >= mthr) {
        d._momentumTurns = Math.max(1, c.momentumTurns ?? 2);
        d._momentumDir = delta > 0 ? 1 : -1;
      } else if ((d._momentumTurns || 0) > 0) {
        d._momentumTurns -= 1;
        if (d._momentumTurns === 0) d._momentumDir = 0;
      }
    }

    // Шрамы: тег [SCAR:...] от AI, авто-шрам при крупном падении, заживление при восстановлении
    if (c.scarsEnabled) {
      let scarredThisTurn = false;
      [...text.matchAll(/<!--\s*\[SCAR:([^\]]+)\]\s*-->/gi)].forEach(st => {
        const t = st[1].trim();
        if (t) { const s = addScar(d, t, delta); S.toast('error', '🩹 Шрам: '+s.text.slice(0,50)); scarredThisTurn = true; }
      });
      const thr = Math.max(1, c.scarThreshold ?? 10);
      if (!scarredThisTurn && delta <= -thr) {
        const mrs = findMatchingRule(d, delta, ov) || (d.scoreChanges || []).find(r => r.delta === delta && (r.description||'').trim());
        const s = addScar(d, mrs?.description || ('Глубокая обида (−'+Math.abs(delta)+')'), delta);
        S.toast('error', '🩹 Шрам: '+s.text.slice(0,50));
      }
      const margin = c.scarHealMargin ?? 30;
      if (margin > 0) getActiveScars(d).forEach(s => {
        if (d.score >= s.atScore + margin) { s.healed = true; S.toast('success', '🩹 Шрам зажил: '+s.text.slice(0,45)); }
      });
    }

    S.refresh(); S.syncUI(); S.renderScoreLog();
  }

  // Майлстоны
  const msm = [...text.matchAll(/<!--\s*\[MILESTONE:(-?\d+)\]\s*-->/gi)];
  msm.forEach(mm => {
    const thr = parseInt(mm[1], 10);
    const ms  = (d.milestones || []).find(m => m.threshold === thr && !m.done);
    if (ms) {
      ms.done = true;
      if (typeof aiIndex === 'number') d._lastMilestoneAiMsgIdx = aiIndex;   // засечка для гейта темпа следующего события
      S.toast('success', 'Событие: '+ms.description.slice(0,55)); S.renderMilestones();
    }
  });

  // Тип отношений
  const rtm = text.match(/<!--\s*\[RELATION_TYPE:([\w]+)\]\s*-->/i);
  if (rtm && !d.relationshipContext?.locked) {
    const key = rtm[1].toLowerCase();
    if (RELATION_TYPES[key] && key !== d.relationType) {
      d.relationType = key;
      S.toast('info', 'Тип отношений: '+RELATION_TYPES[key].label);
      S.syncUI();
    }
  }

  // Маршруты: активная ветка зависит от типа отношений — сообщаем о смене
  if (c.routesEnabled) {
    const routeNow = getCurrentRoute(d);
    const routeNowId = routeNow ? routeNow.id : null;
    if (routeNowId !== d._currentRoute) {
      d._currentRoute = routeNowId;
      if (routeNow) S.toast('info', '🛤 Маршрут: ' + routeNow.name);
    }
  }

  // Групповой режим — парсинг NPC
  if (c.groupMode && (d.groupNpcs || []).length > 0) {
    const allNpcs = d.groupNpcs;
    let npcChanged = false;
    const clean=String(text||'').replace(/<(think|thinking|reasoning)(?:\s[^>]*)?>[\s\S]*?(?:<\/\1\s*>|$)/gi,'');
    const updates=new Map();
    for(const m of clean.matchAll(/<!--\s*\[NPC_SCORE:([^\]:]+):\s*([+-]?\d+(?:[.,]\d+)?)\s*\]\s*-->/gi)){
      const npc=findNamedNpc(allNpcs,m[1]);
      if(npc&&Number.isFinite(Number(m[2].replace(',','.'))))updates.set(npc.id,{npc,rawNpc:m[2].replace(',','.')});
    }
    updates.forEach(({npc,rawNpc})=>{
      const name=npc.name;
      if (npc) {
        const old = npc.score;
        const newScore = rawNpc[0] === '+' ? old + Number(rawNpc) : Number(rawNpc);
        const capped = c.gradualProgression ? Math.max(old - 2, Math.min(old + 2, newScore)) : newScore;
        npc.score = roundScore(Math.max(MIN_SCORE, Math.min(capped, npc.maxScore)));
        if (npc.score !== old) {
          const ndelta = npc.score - old;
          S.toast('info', (npc.name||name)+': '+(ndelta>0?'+':'')+ndelta+' → '+npc.score);
          npcChanged = true;
          // Соперник: его рост давит на основной счёт игрока
          if (npc.isRival && ndelta > 0) {
            const press = roundScore(ndelta * (npc.pressure ?? c.rivalPressure ?? 0.5));
            if (press > 0) {
              const before = d.score;
              d.score = roundScore(Math.max(MIN_SCORE, d.score - press));
              const applied = roundScore(d.score - before);
              if (applied !== 0) { addToLog(d, applied, '⚔ соперник: '+(npc.name||name).slice(0,20)); S.pulse(); S.refresh(); S.renderScoreLog(); }
            }
          }
        }
      }
    });
    const npcTypeMatches = [...clean.matchAll(/<!--\s*\[NPC_TYPE:([^\]:]+):([\w]+)\]\s*-->/gi)];
    npcTypeMatches.forEach(m => {
      const name = m[1].trim(), key = m[2].toLowerCase();
      const npc  = findNamedNpc(allNpcs,name);
      if (npc && RELATION_TYPES[key] && key !== npc.relationType) {
        npc.relationType = key;
        S.toast('info', (npc.name||name)+' → '+RELATION_TYPES[key].label);
        npcChanged = true;
      }
    });
    if (npcChanged) S.renderGroupNpcs();
  }
}

// Заглушки сайд-эффектов — для «тихого» пересчёта (без тостов и перерисовки).
const SILENT = { toast(){}, pulse(){}, flip(){}, refresh(){}, syncUI(){}, renderScoreLog(){}, renderMilestones(){}, renderGroupNpcs(){} };

// ─── Пересчёт состояния из тегов оставшихся постов ───────────────────────────
// Любой тег, который вообще влияет на состояние. Нет ни одного — пересчитывать
// не из чего, и трогать счёт нельзя (иначе ручной счёт превратится в ноль).
const ANY_LS_TAG   = /<!--\s*\[(?:LOVE_SCORE|RELATION_TYPE|MILESTONE|SCAR|HC_BREAKTHROUGH|NPC_SCORE|NPC_TYPE):/i;
const TYPE_LS_TAG  = /<!--\s*\[RELATION_TYPE:/i;
const LOVE_SCORE_TAG = /<!--\s*\[LOVE_SCORE:/i;

// Правки счёта, сделанные человеком (или разовым AI-анализом чата), а не разбором
// тегов поста. Пересчёт о них не знает, поэтому переносит их общей суммой.
// Записи до появления флага manual опознаём по причине.
const MANUAL_REASONS = ['вручную', 'ручные правки', 'AI анализ чата'];
// Холодный старт в сумму не входит — он воспроизводится базовым значением счёта.
const COLD_REASON = '❄ холодный старт';
function manualScoreOffset(d) {
  return roundScore((d.scoreLog || []).reduce((a, e) => {
    const reason = (e.reason || '').trim();
    if (reason === COLD_REASON) return a;
    return a + ((e.manual || MANUAL_REASONS.includes(reason)) ? (e.delta || 0) : 0);
  }, 0));
}

// Пересчитать счёт и состояние с нуля из тегов всех оставшихся постов AI.
// Не зависит от заранее сохранённых снимков — поэтому работает и в старых чатах
// (где постов до установки расширения снимков нет), и при удалении любого поста.
// Всё, что пересчёт воспроизвести не может (ручные правки счёта, свои события,
// свои шрамы, NPC без тегов, тип отношений, выставленный руками), сохраняется.
// Возвращает false, если пересчитывать было не из чего и состояние не тронуто.
function recomputeFromChat(d, c) {
  const chat = getChat();
  const aiMsgs = chat.filter(m => m && !m.is_user);

  // В чате нет ни одного тега — счёт ведут вручную (или теги стёрли при
  // редактировании). Обнулять нечего: сохраняем состояние, чиним только индексы.
  if (!aiMsgs.some(m => { const r=branchRecord(chat,chat.indexOf(m)); return (r&&!r.local)||(autoModeActive()?autoScoreSource(r,autoTagScoring())==='tags'&&!!parseScoreTag(m.mes):ANY_LS_TAG.test(m.mes||'')); })) { reindexSnapshots(d, chat); return false; }

  // Что пересчёт восстановить не сможет — забираем до сброса.
  const manual    = manualScoreOffset(d);
  const keepType  = aiMsgs.some(m => TYPE_LS_TAG.test(m.mes || '')) ? null : (d.relationType || null);
  const keepScars = (d.scars || []).filter(s => s.manual);
  // События и NPC, которых теги в чате не касаются, сбрасывать нельзя — их статус
  // мог проставить человек.
  const tagMiles = new Set(), tagNpcs = new Set();
  for (const m of aiMsgs) {
    const t = m.mes || '';
    for (const mm of t.matchAll(/<!--\s*\[MILESTONE:(-?\d+)\]\s*-->/gi)) tagMiles.add(parseInt(mm[1], 10));
    for (const nm of t.matchAll(/<!--\s*\[NPC_(?:SCORE|TYPE):([^\]:]+):/gi)) tagNpcs.add(nm[1].trim().toLowerCase());
    // Нативная группа: LOVE_SCORE/RELATION_TYPE автора поста уходят в его NPC — его тоже надо сбросить перед реплеем.
    if (c.groupMode && m.name && /<!--\s*\[(?:LOVE_SCORE|RELATION_TYPE):/i.test(t) && getNativeGroup()) tagNpcs.add(String(m.name).trim().toLowerCase());
  }

  // Сброс рантайма счёта в начальное (правила/шкалу/настройки/описания событий не трогаем).
  const coldBase = !!(c.coldStartEnabled && d._coldStarted);
  d.score = coldBase ? roundScore(Math.max(MIN_SCORE, Math.min(0, c.coldStartScore ?? -30))) : 0;
  d._coldStarted = coldBase;
  d.scoreLog = [];
  d._hcStaleCounter = 0; d._hcBreakthroughCD = 0; d._autoBigCD = 0;
  d._streakCount = 0; d._momentumTurns = 0; d._momentumDir = 0;
  d.relationType = 'neutral'; d._currentRoute = null;
  d.scars = [];
  d._lastMilestoneAiMsgIdx = -1;   // пересобирается по ходу реплея ниже
  (d.milestones || []).forEach(m => { if (tagMiles.has(m.threshold)) m.done = false; });
  if (c.groupMode) (d.groupNpcs || []).forEach(n => {
    const named = tagNpcs.has((n.nameEn || n.name || '').trim().toLowerCase())
               || tagNpcs.has((n.name   || '').trim().toLowerCase());
    if (named) { n.score = 0; n.relationType = 'neutral'; }
  });
  d._msgSnapshots = [];
  let aiIdx = 0;
  for (let i = 0; i < chat.length; i++) {
    const m = chat[i];
    if (!m || m.is_user) continue;
    aiIdx++;
    // Снимок «до сообщения» — чтобы свайп/рерол и последующие удаления работали точно.
    d._msgSnapshots.push({ idx: i, key: msgFp(m), snap: takeMsgSnapshot(d, c) });
    applyScoring(d, c, m.mes || '', SILENT, aiIdx, m);
  }
  if (d._msgSnapshots.length > SNAP_CAP) d._msgSnapshots.splice(0, d._msgSnapshots.length - SNAP_CAP);

  // Вернуть то, что теги не воспроизводят.
  if (keepType) d.relationType = keepType;
  if (keepScars.length) d.scars = (d.scars || []).concat(keepScars.filter(k => !(d.scars || []).some(s => s.text === k.text)));
  if (manual !== 0) {
    const before = d.score;
    d.score = roundScore(Math.max(MIN_SCORE, Math.min(d.score + manual, d.maxScore)));
    const applied = roundScore(d.score - before);
    if (applied !== 0) addToLog(d, applied, 'ручные правки', true);
  }
  return true;
}

// Индекс сообщения с таким отпечатком, начиная с from (порядок снимков совпадает
// с порядком сообщений, поэтому поиск идёт только вперёд).
function fpIndexOf(chat, key, from = 0) {
  for (let i = Math.max(0, from); i < chat.length; i++) if (msgFp(chat[i]) === key) return i;
  return -1;
}

// Пересадить снимки на новые индексы после сдвига сообщений; снимки постов,
// которых в чате больше нет, выбрасываем — якорем они уже не являются.
function reindexSnapshots(d, chat) {
  const stack = (d._msgSnapshots || []).slice().sort((a, b) => a.idx - b.idx);
  const out = [];
  let from = 0;
  for (const e of stack) {
    const at = fpIndexOf(chat, e.key, from);
    if (at < 0) continue;
    out.push({ ...e, idx: at });
    from = at + 1;
  }
  d._msgSnapshots = out;
}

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
  const auto=autoModeActive()||!!getNativeGroup();
  if(auto?!!parseScoreTag(msg.mes):(LOVE_SCORE_TAG.test(msg.mes||'')||!LOVE_SCORE_TAG.test(buf)))return false;
  const tag=auto?scoreTagText(buf):null;
  const tags = auto?(tag?[tag[0]]:[]):buf.match(new RegExp(LS_TAG_RE.source, 'gi'));
  if (!tags?.length) return false;
  const fixed = String(msg.mes || '').replace(/\s+$/, '') + '\n' + tags.join('\n');
  msg.mes = fixed;
  if (Array.isArray(msg.swipes) && msg.swipes[msg.swipe_id ?? 0] !== undefined) msg.swipes[msg.swipe_id ?? 0] = fixed;
  try { SillyTavern.getContext().saveChat?.(); } catch {}
  return true;
}

// ─── Обработчик входящих сообщений ───────────────────────────────────────────
export async function onMessageReceived(syncUI, renderScoreLog, renderMilestones, renderGroupNpcs, showAutoRegenStatus, autoRegenAll, type) {
  if (!cfg().isEnabled) return;
  try {
    const chat = typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext().chat : window.chat;
    if (!chat?.length) return;
    const msg = chat[chat.length-1]; if (!msg || msg.is_user || msg.is_system) return;
    const prior=branchRecord(chat,chat.length-1),tagMode=autoModeActive()&&autoScoreSource(prior,autoTagScoring())==='tags';
    const restored = type==='ls-force-review'||(autoModeActive()&&!tagMode) ? false : restoreTagsFromStream(msg);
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
      toast, pulse: pulseWidget, flip: flipWidget, refresh: refreshWidget,
      syncUI, renderScoreLog, renderMilestones, renderGroupNpcs,
    };
    // Режим тегов: сердечко двигается сразу, не дожидаясь пересмотра AI (он идёт после и очки не трогает).
    if (tagMode) applyScoring(d, c, text, liveS, getAiMsgCount(), msg);

    if (autoModeActive()) {
      if (!await reviewAutoMessage(msg, d.score, {force:type === 'ls-force-review',scoreMode:tagMode?'tags':'review',scorePace:prior?.scorePace||c.autoSlowBurnPace})) { saveSettingsDebounced(); updatePromptInjection(); return; }
      if (SillyTavern.getContext().chat !== chat || chat[chat.length-1] !== msg || chatLoveData() !== d) return;
      text = msg.mes || '';
      const snapshot = stack.find(e => e.idx === idx);
      if (snapshot) snapshot.key = msgFp(msg);
    }

    // Применить теги поста к состоянию — с живыми сайд-эффектами (тосты, сердце, UI).
    if (!tagMode) applyScoring(d, c, text, liveS, getAiMsgCount(), msg);

    // Модель не вписала тег счёта вообще — раньше это молча проходило мимо,
    // и юзер не понимал, почему очки не сдвинулись. Явно сигналим об этом.
    if (!native && !autoModeActive() && !LOVE_SCORE_TAG.test(text) && !reviewedRecord(msg)) {
      toast('warning', 'В ответе нет тега счёта — Love Score не обновился в этом посте.');
    }

    saveSettingsDebounced(); updatePromptInjection();
    if(type!=='ls-force-review'&&(native||c.groupMode)){
      const ran=await maybeAutoGroupDiary(chat,d);
      if(SillyTavern.getContext().chat!==chat||chatLoveData()!==d)return;
      if(ran){updatePromptInjection();syncUI();return;}
    }

    // Авто-регенерация правил (только живой путь)
    if (c.autoSuggestEnabled && !autoModeActive() && !native) {
      c._autoSuggestMsgCounter = (c._autoSuggestMsgCounter || 0) + 1;
      const interval = Math.max(5, parseInt(c.autoSuggestInterval) || 20);
      saveSettingsDebounced();
      if (c._autoSuggestMsgCounter >= interval) {
        c._autoSuggestMsgCounter = 0;
        saveSettingsDebounced();
        autoRegenAll();
      } else {
        const remaining = interval - c._autoSuggestMsgCounter;
        if (remaining <= 5 && remaining > 0) {
          showAutoRegenStatus('⏳ Авто-реген через '+remaining+' '+_pluralMsg(remaining)+'...');
        }
      }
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
      applyScoring(d, c, msg.mes || '', {
        toast, pulse: pulseWidget, flip: flipWidget, refresh: refreshWidget,
        syncUI(){}, renderScoreLog(){}, renderMilestones(){}, renderGroupNpcs(){},
      }, getChat().slice(0, idx + 1).filter(m => m && !m.is_user).length, msg);
      if (!getNativeGroup() && !autoModeActive() && !LOVE_SCORE_TAG.test(msg.mes || '') && !reviewedRecord(msg)) {
        toast('warning', 'В этом варианте свайпа нет тега счёта — Love Score не обновился.');
      }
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
    } else if(getNativeGroup()){
      const entry=stack[cut];
      const anchor=cut>0?fpIndexOf(chat,stack[cut-1].key):entry.idx===0?-1:fpIndexOf(chat,entry.key)-1;
      if(anchor>=-1&&(cut===0?entry.idx===0||fpIndexOf(chat,entry.key)>=0:anchor>=0)){
        const main=d.score,log=d.scoreLog;
        restoreMsgSnapshot(d,c,entry.snap);d.score=main;d.scoreLog=log;
        d._msgSnapshots=stack.slice(0,cut);
        for(let i=anchor+1;i<chat.length;i++){
          const m=chat[i];if(!m||m.is_user||m.is_system)continue;
          d._msgSnapshots.push({idx:i,key:msgFp(m),snap:takeMsgSnapshot(d,c)});
          applyScoring(d,c,m.mes||'',SILENT,0,m);
        }
        d._msgSnapshots=d._msgSnapshots.slice(-SNAP_CAP);
      }else{
        reindexSnapshots(d,chat);
        toast('warning','Не удалось безопасно пересчитать старую группу. Очки сохранены.');
      }
    } else {
      recomputeFromChat(d, c);                      // сдвиг индексов — пересчёт из чата
    }

    saveSettingsDebounced();
    updatePromptInjection();
    try { ui && ui(); } catch {}
  } catch (e) { toast('error', 'Ошибка отката: ' + e.message); }
}

function _pluralMsg(n) { return n===1?'сообщение':n<5?'сообщения':'сообщений'; }

