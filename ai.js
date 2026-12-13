import * as WI from '../../../world-info.js';
import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, loveData, chatLoveData, MIN_SCORE, RELATION_TYPES, toast, escHtml, addToLog, reanchorSnapshots, getChatId } from './config.js';
import { _h2r }        from './heart.js';
import { autoSnapshot } from './state.js';
import { updatePromptInjection } from './prompt.js';

// ─── Персонаж ─────────────────────────────────────────────────────────────────
export function getCurrentCharacterCard() {
  try {
    const ctx = SillyTavern?.getContext?.(); if (!ctx) return null;
    if (ctx.characterId !== undefined && Array.isArray(ctx.characters)) return ctx.characters[ctx.characterId] ?? null;
    if (Array.isArray(ctx.characters) && ctx.characters.length > 0) return ctx.characters[0];
  } catch {} return null;
}
export function getCharacterAvatarUrl(char) {
  if (!char) return null;
  const av = char.avatar || (char.data && char.data.avatar);
  if (!av || av === 'none') return null;
  return '/characters/' + av;
}
export function updateCharPreview(char) {
  const img = document.getElementById('ls-char-avatar'), name = document.getElementById('ls-char-avatar-name');
  if (!img || !name) return;
  const url = getCharacterAvatarUrl(char);
  if (url) { img.src = url; img.classList.remove('ls-avatar-hidden'); img.onerror = () => img.classList.add('ls-avatar-hidden'); }
  else { img.classList.add('ls-avatar-hidden'); img.src = ''; }
  name.textContent = char?.name || '';
}
export function buildCharacterCardText(char) {
  if (!char) return ''; const parts = [], s = v => (typeof v === 'string' && v.trim()) ? v.trim() : null;
  if (s(char.name))        parts.push('Name: '+char.name.trim());
  if (s(char.description)) parts.push('Description:\n'+char.description.trim());
  if (s(char.personality)) parts.push('Personality:\n'+char.personality.trim());
  if (s(char.scenario))    parts.push('Scenario:\n'+char.scenario.trim());
  if (s(char.mes_example)) parts.push('Example dialogue:\n'+char.mes_example.trim());
  const d = char.data; if (d) {
    if (s(d.description) && d.description !== char.description) parts.push('Description:\n'+d.description.trim());
    if (s(d.personality) && d.personality !== char.personality) parts.push('Personality:\n'+d.personality.trim());
    if (s(d.scenario)    && d.scenario    !== char.scenario)    parts.push('Scenario:\n'+d.scenario.trim());
    if (s(d.character_note)) parts.push('Creator notes:\n'+d.character_note.trim());
    if (Array.isArray(d.tags) && d.tags.length) parts.push('Tags: '+d.tags.join(', '));
  }
  return parts.join('\n\n');
}

// ─── API: только профили Connection Manager таверны ──────────────────────────
// Расширение не хранит ни адрес, ни ключ, ни модель: всё берётся из выбранного
// профиля подключения, а запрос идёт через бэкенд таверны.
export function getConnectionProfiles() {
  try {
    const ctx = SillyTavern?.getContext?.();
    const list = ctx?.extensionSettings?.connectionManager?.profiles;
    return Array.isArray(list) ? list.filter(p => p && p.id && p.name) : [];
  } catch { return []; }
}
export function getSelectedProfile() {
  const id = cfg().genProfileId;
  return id ? (getConnectionProfiles().find(p => p.id === id) || null) : null;
}
export function isApiConfigured() { return !!getSelectedProfile(); }
export function apiConfigError() { return getSelectedProfile() ? '' : 'Выбери профиль подключения'; }

// AI requests: retain Classic's schemas; adapt the bounded JSON retry from 2.0.
const unsupportedPrefill = new Set(), unsupportedEffort = new Set();
const BLOCKED = /content[_ -]?filter|moderation|prohibited|safety|policy|blocked|refusal|refused/i;
const tokenLimit = (v, fallback) => Number.isFinite(+v) && +v >= 200 ? Math.min(16000, Math.round(+v)) : fallback;
const timeoutLimit = v => Math.max(20, Math.min(300, Number(v) || 180));
function errorChain(e) {
  const parts=[]; for(let n=0;e&&n<6;n++,e=e.cause) parts.push(String(e.message||e));
  return parts.join(' ');
}
function cleanAIText(raw) {
  return String(raw??'').replace(/\u2007/g,' ').replace(/[\u200b\u2060\ufeff]/g,'')
    .replace(/<(think|thinking|reasoning)(?:\s[^>]*)?>[\s\S]*?(?:<\/\1\s*>|$)/gi,'').trim()
    .replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
}
function inspectJSON(raw) {
  const s=cleanAIText(raw);
  try { const v=JSON.parse(s); if(v&&typeof v==='object'&&!Array.isArray(v))return {value:v,truncated:false}; } catch {}
  let start=-1,stack=[],str=false,esc=false,value=null;
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(start<0){if(c==='{'){start=i;stack=['{'];str=false;esc=false;}continue;}
    if(str){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')str=false;continue;}
    if(c==='"')str=true;
    else if(c==='{'||c==='[')stack.push(c);
    else if(c==='}'||c===']'){
      if(stack.pop()!==(c==='}'?'{':'[')){start=-1;stack=[];continue;}
      if(!stack.length){try{const v=JSON.parse(s.slice(start,i+1));if(v&&typeof v==='object'&&!Array.isArray(v))value=v;}catch{}start=-1;}
    }
  }
  const reasoningOnly=!s&&/<(?:think|thinking|reasoning)(?:\s|>)/i.test(String(raw??''));
  return {value,truncated:!value&&(start>=0||reasoningOnly)};
}
function readAIJSON(raw) {
  const result=inspectJSON(raw);
  if(!result.value)throw Error('ИИ не вернул полный JSON');
  return result.value;
}
function captureAIContext(){
  const chat=SillyTavern.getContext().chat, id=getChatId(), data=loveData(), profile=cfg().genProfileId;
  return ()=>{if(getChatId()!==id||loveData()!==data||SillyTavern.getContext().chat!==chat||cfg().genProfileId!==profile)throw Error('Чат или AI-профиль изменился — результат не применён');};
}
let aiRequestBusy=false;
export async function callLLM({system,user,temperature=0.7,maxTokens=1000,kind='generation',onProgress}) {
  const profile=getSelectedProfile();if(!profile)throw Error(apiConfigError());
  const svc=SillyTavern?.getContext?.()?.ConnectionManagerRequestService;
  if(!svc?.sendRequest)throw Error('Connection Manager недоступен — включи расширение Connection Manager или обнови таверну');
  if(aiRequestBusy)throw Error('Другой AI-запрос уже выполняется');
  const c=cfg(),assertCurrent=captureAIContext(),id=profile.id,timeout=timeoutLimit(c.genTimeoutSec);
  const retry=c.genRetryTrunc!==false, includePreset=c.genIncludePreset!==false;
  let usePrefill=c.genPrefill===true&&!unsupportedPrefill.has(id),useEffort=c.genNoThink===true&&!unsupportedEffort.has(id);
  const sys=system+(c.genNoThink===true?'\nReturn the requested JSON directly; keep any reasoning brief.':'');
  let budget=tokenLimit(kind==='analysis'?c.genAnalysisTokens:c.genMaxTokens,maxTokens);
  const started=Date.now();
  const notify=(label)=>{try{onProgress?.(label);}catch{}};
  async function send(){
    assertCurrent();let timer;
    const remaining=timeout*1000-(Date.now()-started);if(remaining<=0)throw Error('Время ожидания AI истекло');
    const messages=[{role:'system',content:sys},{role:'user',content:user}];
    if(usePrefill)messages.push({role:'assistant',content:'{'});
    const payload={temperature};if(useEffort)payload.reasoning_effort='min';
    const pending=Promise.resolve().then(()=>svc.sendRequest(id,messages,budget,{stream:false,extractData:true,includePreset,includeInstruct:false},payload));
    try{
      const res=await Promise.race([pending,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Время ожидания AI истекло')),remaining);})]);
      assertCurrent();
      const reason=String(res?.finish_reason??res?.finishReason??res?.choices?.[0]?.finish_reason??'');
      if(BLOCKED.test(reason))throw Error('AI-провайдер отклонил запрос');
      let raw=String(typeof res==='string'?res:(res?.content??res?.choices?.[0]?.message?.content??''));
      if(usePrefill&&raw.trim()){
        const body=cleanAIText(raw);if(/^"[^"]+"\s*:/.test(body))raw='{'+body;
      }
      return {raw,reason};
    }finally{clearTimeout(timer);}
  }
  aiRequestBusy=true;
  let retries=0,fallbacks=0;
  try{
    while(true){
      let response;
      try{response=await send();}
      catch(e){
        const root=errorChain(e);
        if(fallbacks>=2||BLOCKED.test(root))throw e;
        if(usePrefill&&/(prefill|assistant role|last message|last role|alternating|ending with a model|model turn|assistant message)/i.test(root)){
          unsupportedPrefill.add(id);usePrefill=false;fallbacks++;continue;
        }
        if(useEffort&&/(reasoning|thinking|effort)/i.test(root)&&/(unsupported|unrecognized|unknown|invalid|not supported|not allowed)/i.test(root)){
          unsupportedEffort.add(id);useEffort=false;fallbacks++;continue;
        }
        throw e;
      }
      const result=inspectJSON(response.raw);
      if(result.value){assertCurrent();return JSON.stringify(result.value);}
      if(BLOCKED.test(response.reason)||/^(?:i (?:can(?:not|'t)|am unable|must decline)|i'm sorry|sorry[,!]|не могу|извините)/i.test(cleanAIText(response.raw)))throw Error('AI-провайдер не вернул запрошенный JSON');
      if(retry&&retries===0&&budget<16000&&(result.truncated||/^(length|max_tokens|max_output_tokens)$/i.test(response.reason))){
        retries++;budget=Math.min(16000,budget*2);notify('Ответ оборван — повторяю с увеличенным лимитом токенов');continue;
      }
      if(result.truncated||/^(length|max_tokens|max_output_tokens)$/i.test(response.reason))throw Error('Ответ AI оборван — увеличь лимит токенов во вкладке AI');
      if(!response.raw.trim())throw Error('ИИ вернул пустой ответ');
      throw Error('ИИ не вернул полный JSON');
    }
  }finally{aiRequestBusy=false;}
}

export function getScopeFromUI() {
  const el = id => document.getElementById(id);
  return {
    changes:        el('ls-scope-changes')?.checked        ?? true,
    positiveRanges: el('ls-scope-pos-ranges')?.checked     ?? true,
    negativeRanges: el('ls-scope-neg-ranges')?.checked     ?? true,
    milestones:     el('ls-scope-milestones')?.checked     ?? true,
    suggestedMax:   el('ls-scope-max')?.checked            ?? true
  };
}

// ─── AI генерация ─────────────────────────────────────────────────────────────
export async function generateLoveScoreWithAI(charCard, scope, chatHistory='', opts={}) {
  const c = cfg();
  const d = loveData(), maxScore = d.maxScore || 100;
  // Верхняя граница для генерации СОБЫТИЙ (может быть больше maxScore — события можно тянуть выше)
  const msMax = Math.max(1, parseInt(opts.milestoneMax) || maxScore);
  const msCount = parseInt(opts.milestoneCount) || 0;
  const targetRt = (opts.relationType && opts.relationType !== 'neutral' && RELATION_TYPES[opts.relationType]) ? opts.relationType : null;
  const lang = c.genLang || 'ru', langLabel = lang === 'ru' ? 'Russian' : 'English';
  const userNotes = (c.genUserNotes || '').trim();
  const systemMsg = 'You are configuring a Love Score system for a text-based RPG. Reply with ONLY valid JSON — no explanations, no markdown, no code blocks.';
  const wantChanges = scope.changes, wantPosRange = scope.positiveRanges, wantNegRange = scope.negativeRanges, wantMs = scope.milestones, wantMax = scope.suggestedMax;
  let schemaLines = ['{'];
  if (wantMax)                        schemaLines.push('  "suggestedMax": '+maxScore+',');
  if (wantChanges)                    schemaLines.push('  "changes": [{"delta": 2, "text": "..."},{"delta": -10, "text": "..."}],');
  if (wantPosRange || wantNegRange) {
    const ex = [];
    if (wantNegRange) ex.push('{"min": -100, "max": -1, "text": "..."}');
    if (wantPosRange) ex.push('{"min": 0, "max": 20, "text": "..."}');
    schemaLines.push('  "ranges": ['+ex.join(',')+'],');
  }
  if (wantMs) schemaLines.push('  "milestones": [{"threshold": 15, "text": "..."}]');
  if(schemaLines.length>1) schemaLines[schemaLines.length-1]=schemaLines.at(-1).replace(/,$/,'');
  schemaLines.push('}');
  let rulesLines = ['RULES:'];
  if (wantChanges)  rulesLines.push('- changes: at least 6 items with varied positive and negative deltas');
  if (wantNegRange) rulesLines.push('- negative ranges (min:'+MIN_SCORE+' to max:-1): describe hostility, hatred, fear — no gaps');
  if (wantNegRange && c.coldStartEnabled) rulesLines.push('- COLD START is active (chats begin at '+(c.coldStartScore ?? -30)+'): frame the upper negative range (near 0) as a wary, guarded stranger — initial distrust and emotional distance, NOT hatred. Reserve real hostility for the deepest negative values.');
  if (wantPosRange) rulesLines.push('- positive ranges (min:0 to max:'+maxScore+'): describe attraction and love — no gaps');
  if (wantMs) {
    rulesLines.push('- milestones: '+(msCount>0 ? 'EXACTLY '+msCount : 'at least 6')+' POSITIVE thresholds only, ordered ascending by threshold.');
    rulesLines.push('- milestone thresholds MUST be spread evenly across the FULL range from low values (around 10-20) all the way up to '+msMax+'. Do NOT cluster them only at the bottom — include several late-game events in the upper half, and 1-2 climactic events near '+msMax+'. Deeper bonds unlock bigger, rarer events.');
  }
  if (wantMax)      rulesLines.push('- suggestedMax: suggest higher max (200-300) for cold/distant characters');
  if (targetRt) {
    const rt = RELATION_TYPES[targetRt];
    rulesLines.push('', 'TARGET RELATIONSHIP TYPE: '+rt.label+'.', 'Behavioral guide for this type: '+rt.genGuide,
      'CRITICAL: Every change rule, range description and milestone MUST embody THIS specific dynamic and its behavioral patterns. The result must read clearly DIFFERENT from generic affection — match the tone and patterns above precisely, not a neutral "they like you more" arc.');
  }
  rulesLines.push('- All text in '+langLabel);
  if (userNotes)    rulesLines.push('', 'SPECIAL USER INSTRUCTIONS (priority):', userNotes);
  const omitNote = (!wantChanges||!wantPosRange||!wantNegRange||!wantMs) ? 'NOTE: Only generate the fields listed in the schema.' : '';
  const hasHistory = chatHistory.trim().length > 0;
  const userMsg = [
    hasHistory ? 'Analyze the character card AND the real chat history to generate accurate love score rules.' : 'Analyze the character card and generate love score rules.',
    'Score range: '+MIN_SCORE+' to '+maxScore+'. Negative = hostility/hatred. Positive = love/affection.',
    '', 'CHARACTER CARD:', charCard, '',
    ...(hasHistory ? ['RECENT CHAT HISTORY (use this to ground all descriptions in the real dynamic):', chatHistory, ''] : []),
    ...(hasHistory ? ['IMPORTANT: Base all change descriptions, ranges and milestones on what actually happens in this chat.'] : []),
    omitNote,
    'Reply with STRICTLY valid JSON matching this schema exactly:', ...schemaLines, '',
    ...rulesLines
  ].filter(Boolean).join('\n');
  return await callLLM({ system:systemMsg, user:userMsg, temperature:0.7, maxTokens:Math.max(4000,Math.min(8000,msCount*180)), onProgress:opts.onProgress });
}

export function parseAIResponse(raw) {
  try {
    const p = readAIJSON(raw);
    const changes    = (p.changes    || []).filter(x => typeof x.delta === 'number' && x.text).map(x => ({ delta:x.delta, description:String(x.text).trim() }));
    const ranges     = (p.ranges     || []).filter(x => typeof x.min === 'number' && typeof x.max === 'number' && x.text).map(x => ({ min:x.min, max:x.max, description:String(x.text).trim() }));
    const milestones = (p.milestones || []).filter(x => typeof x.threshold === 'number' && x.text).sort((a,b) => a.threshold-b.threshold).map(x => ({ threshold:x.threshold, description:String(x.text).trim(), done:false }));
    return { changes, ranges, milestones, suggestedMax: p.suggestedMax || null, ok:true };
  } catch { return { changes:[], ranges:[], milestones:[], suggestedMax:null, ok:false }; }
}

export function getChatHistory(n) {
  try {
    const ctx = SillyTavern?.getContext?.();
    if (!ctx?.chat?.length) return '';
    const msgs = n > 0 ? ctx.chat.slice(-n) : ctx.chat;
    const charName = getCurrentCharacterCard()?.name || 'Персонаж';
    return msgs.map(m => { const who = m.is_user ? 'Игрок' : charName; return who+': '+(m.mes||'').trim().slice(0,500); }).join('\n\n');
  } catch { return ''; }
}

// ─── AI анализ ────────────────────────────────────────────────────────────────
export async function analyzeWithAI(charCard, chatHistory, onProgress) {
  const c = cfg();
  const d = loveData(), lang = c.genLang === 'ru';
  const systemMsg = 'You are an expert analyst for a text-based RPG relationship tracker. Reply ONLY with valid JSON, no markdown.';
  const userMsg = [
    'Analyze the relationship between the player and the character based on the chat history.',
    'Current love score: '+d.score+' (range: '+MIN_SCORE+' to '+d.maxScore+'). Negative=hostility, positive=affection.',
    '', 'CHARACTER CARD:', charCard, '', 'RECENT CHAT HISTORY:', chatHistory, '',
    'Reply in '+(lang?'Russian':'English')+' with STRICTLY valid JSON:',
    '{"suggestedScore":<integer>,"relationType":"<one of: romance|friendship|family|obsession|rival|platonic>","analysis":"<2-3 sentences>","reasoning":"<why this score>"}',
    'RULES: suggestedScore must be integer between '+MIN_SCORE+' and '+d.maxScore+'.',
  ].join('\n');
  return await callLLM({ system:systemMsg, user:userMsg, temperature:0.5, maxTokens:1200, kind:'analysis', onProgress });
}

export function parseAnalyzeResponse(raw) {
  try {
    const p = readAIJSON(raw);
    const validRT = Object.keys(RELATION_TYPES);
    return { suggestedScore: typeof p.suggestedScore === 'number' ? Math.round(p.suggestedScore) : null, relationType: validRT.includes(p.relationType) ? p.relationType : null, analysis: String(p.analysis||''), reasoning: String(p.reasoning||''), ok:true };
  } catch { return { suggestedScore:null, analysis:'', reasoning:'', ok:false }; }
}

// ─── Авто-регенерация ─────────────────────────────────────────────────────────
export function showAutoRegenStatus(text) {
  const box = document.getElementById('ls-autosuggest-result'); if (!box) return;
  box.style.display = 'block';
  box.innerHTML = '<div class="ls-as-title"><i class="fa-solid fa-rotate"></i>&nbsp;Авто-регенерация <button id="ls-as-close" class="menu_button ls-del-btn" style="float:right">✕</button></div>'
    + '<div style="font-size:12px;line-height:1.6;">'+text+'</div>';
  document.getElementById('ls-as-close')?.addEventListener('click', () => { box.style.display = 'none'; });
}

export async function autoRegenAll(syncUI) {
  const c = cfg();
  if (!isApiConfigured()) {
    toast('warning', '💫 Авто-реген: настрой API (профиль или Endpoint + API Key) в настройках AI');
    showAutoRegenStatus('⚠️ Не настроен API — выбери профиль или укажи Endpoint и API Key во вкладке «AI генерация»');
    return;
  }
  const allScope = { changes:true, positiveRanges:true, negativeRanges:true, milestones:true, suggestedMax:true };
  const msgN    = Math.max(0, parseInt(c.chatAnalysisMsgCount ?? 20));
  const history = msgN > 0 ? getChatHistory(msgN) : '';
  const useCard = c.genUseCard !== false;
  try { await refreshSelectedLorebooks(); } catch (e) { toast('warning', e.message); return; }
  const lbText  = getLorebookTextForGen();
  const hasLb   = lbText.trim().length > 0;
  if (!useCard && !hasLb) {
    toast('warning', '💫 Авто-реген: нет источника данных — включи карточку или выбери лорбук в AI');
    showAutoRegenStatus('⚠️ Нет источника — включи карточку персонажа или выбери записи лорбука');
    return;
  }
  let cardText = '';
  if (useCard) { const char = getCurrentCharacterCard(); if (char) { const ct = buildCharacterCardText(char); if (ct.trim()) cardText += ct; } }
  if (hasLb)  { if (cardText.trim()) cardText += '\n\n═══ LOREBOOK ═══\n\n'; cardText += lbText; }
  if (!cardText.trim()) {
    toast('warning', '💫 Авто-реген: карточка персонажа пустая');
    showAutoRegenStatus('⚠️ Карточка персонажа пустая — открой чат с персонажем');
    return;
  }
  toast('info', '💫 Авто-реген: обновляю правила...');
  showAutoRegenStatus('⏳ Авто-обновление правил...');
  try {
    autoSnapshot('Авто-реген');
    const raw    = await generateLoveScoreWithAI(cardText, allScope, history, {onProgress:t=>showAutoRegenStatus(escHtml(t))});
    const parsed = parseAIResponse(raw);
    if (!parsed.ok) { showAutoRegenStatus('⚠️ Не удалось разобрать ответ AI — попробуй снова'); toast('error', '💫 Авто-реген: ошибка разбора ответа AI'); return; }
    const d = loveData(); let updatedParts = [];
    if (parsed.changes.length)    { d.scoreChanges = parsed.changes; updatedParts.push('правил: '+parsed.changes.length); }
    if (parsed.ranges.length)     { d.scaleInterpretations = parsed.ranges; updatedParts.push('диапазонов: '+parsed.ranges.length); }
    if (parsed.milestones.length) { d.milestones = parsed.milestones; updatedParts.push('событий: '+parsed.milestones.length); }
    if (parsed.suggestedMax && parsed.suggestedMax !== d.maxScore) { d.maxScore = parsed.suggestedMax; c.maxScore = parsed.suggestedMax; updatedParts.push('макс: '+parsed.suggestedMax); }
    saveSettingsDebounced(); updatePromptInjection(); if (syncUI) syncUI();
    const srcParts = [];
    if (useCard && cardText.trim()) { try { srcParts.push(getCurrentCharacterCard()?.name || 'персонаж'); } catch {} }
    if (hasLb) srcParts.push(_getValidLbIds().length+' запис. лорбука');
    const summary = updatedParts.length ? ' ('+updatedParts.join(', ')+')' : '';
    showAutoRegenStatus('✅ Правила обновлены: '+escHtml(srcParts.join(' + '))+escHtml(summary));
    toast('success', '💫 Авто-реген: правила обновлены'+summary);
  } catch(e) {
    showAutoRegenStatus('⚠️ Ошибка авто-регена: '+escHtml(e.message));
    toast('error', '💫 Авто-реген: '+e.message.slice(0,80));
  }
}

export async function onAnalyzeClick(syncUI, renderScoreLog, renderMilestones) {
  const btn = document.getElementById('ls-analyze-btn'), status = document.getElementById('ls-analyze-status'), result = document.getElementById('ls-analyze-result');
  if (!btn || !status) return;
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Анализирую...';
  status.textContent = 'Запрос к API...'; if (result) result.style.display = 'none';
  try {
    const useCard = cfg().genUseCard !== false;
    await refreshSelectedLorebooks();
    const lbText  = getLorebookTextForGen();
    const hasLb   = lbText.trim().length > 0;
    if (!useCard && !hasLb) { status.textContent = 'Выбери хотя бы один источник (карточка или лорбук).'; return; }
    let cardText = '';
    if (useCard) { const char = getCurrentCharacterCard(); if (char) { const ct = buildCharacterCardText(char); if (ct.trim()) cardText += ct; } }
    if (hasLb)   { if (cardText.trim()) cardText += '\n\n═══ LOREBOOK ═══\n\n'; cardText += lbText; }
    if (!cardText.trim()) { status.textContent = 'Нет данных для анализа.'; return; }
    const n = parseInt(cfg().chatAnalysisMsgCount ?? 20);
    const history = getChatHistory(n); if (!history.trim()) { status.textContent = 'Нет сообщений в чате.'; return; }
    status.textContent = 'Анализирую '+n+' сообщений...';
    const assertCurrent = captureAIContext();
    const raw    = await analyzeWithAI(cardText, history, t=>status.textContent=t);
    const parsed = parseAnalyzeResponse(raw);
    if (!parsed.ok || parsed.suggestedScore === null) { status.textContent = raw.slice(0,150); return; }
    status.textContent = '';
    if (result) {
      const d = loveData(), diff = parsed.suggestedScore - d.score, diffStr = diff > 0 ? '+'+diff : String(diff);
      const _rtInfo = parsed.relationType ? RELATION_TYPES[parsed.relationType] : null;
      result.style.display = 'block';
      result.innerHTML =
        '<div class="ls-analyze-score">Рекомендуемый счёт: <strong>'+parsed.suggestedScore+'</strong>'
        +'<span style="opacity:.5;font-size:11px;margin-left:6px">(сейчас '+d.score+', '+(diff!==0?diffStr:'без изменений')+')</span></div>'
        +(_rtInfo ? '<div class="ls-analyze-reltype">'
          +'<span style="color:'+_rtInfo.color+';font-size:16px;"><i class="fa-solid '+(_rtInfo.icon||'fa-heart')+'"></i></span>'
          +'<span style="font-size:12px;margin-left:6px;opacity:.8;">'+escHtml(_rtInfo.label)+'</span>'
          +'<button class="menu_button" data-rt="'+parsed.relationType+'" id="ls-rt-confirm-btn" style="margin-left:8px;padding:2px 8px;font-size:11px;">Применить тип</button>'
          +'</div>' : '')
        +(parsed.analysis  ? '<div class="ls-analyze-text">'+escHtml(parsed.analysis)+'</div>'   : '')
        +(parsed.reasoning ? '<div class="ls-analyze-reason">'+escHtml(parsed.reasoning)+'</div>' : '')
        +'<button id="ls-analyze-apply" class="menu_button" style="margin-top:8px;width:100%"><i class="fa-solid fa-check"></i> Применить счёт '+parsed.suggestedScore+'</button>';
      document.getElementById('ls-rt-confirm-btn')?.addEventListener('click', function() {
        const d = loveData();
        try{assertCurrent();}catch(e){toast('warning',e.message);return;}
        d.relationType = this.dataset.rt || 'neutral';
        reanchorSnapshots(d, { relationType: d.relationType });
        saveSettingsDebounced(); if (syncUI) syncUI();
        toast('success', 'Тип: '+(RELATION_TYPES[this.dataset.rt]?.label || ''));
      });
      document.getElementById('ls-analyze-apply')?.addEventListener('click', () => {
        try{assertCurrent();}catch(e){toast('warning',e.message);return;}
        const d = loveData(), prev = d.score;
        d.score = Math.max(MIN_SCORE, Math.min(parsed.suggestedScore, d.maxScore));
        const delta = d.score - prev;
        if (delta !== 0) { addToLog(d, delta, 'AI анализ чата', true); reanchorSnapshots(d, { score: delta }); }
        saveSettingsDebounced(); updatePromptInjection(); if (syncUI) syncUI(); if (renderScoreLog) renderScoreLog();
        toast('success', 'Счёт установлен: '+d.score);
      });
    }
    toast('success', 'Анализ готов → '+parsed.suggestedScore);
  } catch(e) { status.textContent = e.message; toast('error', e.message); }
  finally { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-chart-line"></i> Анализировать чат'; }
}

export async function onGenerateClick(syncUI) {
  const btn = document.getElementById('ls-gen-btn'), status = document.getElementById('ls-gen-status');
  if (!btn || !status) return;
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Генерирую...'; status.textContent = 'Обращаюсь к API...';
  try {
    const scope = getScopeFromUI();
    if (!scope.changes && !scope.positiveRanges && !scope.negativeRanges && !scope.milestones) { status.textContent = 'Выбери хотя бы одну секцию.'; return; }
    autoSnapshot('До генерации');
    const useCard = cfg().genUseCard !== false;
    await refreshSelectedLorebooks();
    const lbText  = getLorebookTextForGen();
    const hasLb   = lbText.trim().length > 0;
    if (!useCard && !hasLb) { status.textContent = 'Выбери хотя бы один источник (карточка или лорбук).'; return; }
    let cardText = '', sourceNames = [];
    if (useCard) { const char = getCurrentCharacterCard(); if (char) { const ct = buildCharacterCardText(char); if (ct.trim()) { cardText += ct; sourceNames.push(char.name || 'персонаж'); } } }
    if (hasLb)   { if (cardText.trim()) cardText += '\n\n═══ LOREBOOK ═══\n\n'; cardText += lbText; sourceNames.push(_getValidLbIds().length+' запис. лорбука'); }
    if (!cardText.trim()) { status.textContent = 'Нет данных для генерации.'; return; }
    const _genMsgN   = parseInt(cfg().chatAnalysisMsgCount ?? 0);
    const _genHistory = _genMsgN > 0 ? getChatHistory(_genMsgN) : '';
    const _genRt = document.getElementById('ls-gen-reltype')?.value || loveData().relationType || '';
    status.textContent = _genHistory ? 'Читаю '+_genMsgN+' сообщ. + источник...' : 'Читаю источник...';
    const raw    = await generateLoveScoreWithAI(cardText, scope, _genHistory, { relationType: _genRt, onProgress:t=>status.textContent=t });
    const parsed = parseAIResponse(raw);
    if (!parsed.ok) { status.textContent = 'Ошибка разбора: '+raw.slice(0,120); return; }
    const d = loveData();
    if (parsed.changes.length > 0 && scope.changes) d.scoreChanges = parsed.changes;
    if (parsed.ranges.length > 0 && (scope.positiveRanges || scope.negativeRanges)) {
      if (scope.positiveRanges && scope.negativeRanges) d.scaleInterpretations = parsed.ranges;
      else if (scope.positiveRanges) d.scaleInterpretations = [...d.scaleInterpretations.filter(x=>x.max<0), ...parsed.ranges.filter(x=>x.min>=0)];
      else d.scaleInterpretations = [...parsed.ranges.filter(x=>x.max<0), ...d.scaleInterpretations.filter(x=>x.min>=0)];
    }
    if (parsed.milestones?.length > 0 && scope.milestones) d.milestones = parsed.milestones;
    if (parsed.suggestedMax && scope.suggestedMax && parsed.suggestedMax !== d.maxScore) { d.maxScore = parsed.suggestedMax; cfg().maxScore = parsed.suggestedMax; toast('info', 'Максимум изменён на '+parsed.suggestedMax); }
    saveSettingsDebounced(); updatePromptInjection(); if (syncUI) syncUI();
    status.textContent = 'Готово. Правил: '+parsed.changes.length+', диапазонов: '+parsed.ranges.length+', событий: '+parsed.milestones.length;
    toast('success', 'Сгенерировано: '+sourceNames.join(' + '));
  } catch(e) { status.textContent = 'Ошибка: '+(e.message||e); toast('error', e.message||e); }
  finally { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Сгенерировать'; }
}

// Собрать текст-источник (карточка + лорбук) по настройкам вкладки AI
async function gatherGenSource() {
  const useCard = cfg().genUseCard !== false;
  await refreshSelectedLorebooks();
  const lbText  = getLorebookTextForGen();
  const hasLb   = lbText.trim().length > 0;
  if (!useCard && !hasLb) return { error: 'Выбери источник (карточка или лорбук) во вкладке AI.' };
  let cardText = '', sourceNames = [];
  if (useCard) { const char = getCurrentCharacterCard(); if (char) { const ct = buildCharacterCardText(char); if (ct.trim()) { cardText += ct; sourceNames.push(char.name || 'персонаж'); } } }
  if (hasLb)   { if (cardText.trim()) cardText += '\n\n═══ LOREBOOK ═══\n\n'; cardText += lbText; sourceNames.push(_getValidLbIds().length+' запис. лорбука'); }
  if (!cardText.trim()) return { error: 'Нет данных для генерации.' };
  return { cardText, sourceNames };
}

// Отдельная генерация ТОЛЬКО романтических событий — правила/диапазоны/тип не трогаются.
// Можно задать верхний порог (msMax) больше текущего максимума: события растягиваются до него,
// а максимум при необходимости поднимается, чтобы события могли срабатывать.
export async function onGenerateEventsClick(syncUI) {
  const btn = document.getElementById('ls-gen-events-btn'), status = document.getElementById('ls-gen-events-status');
  if (!btn) return;
  const d = loveData();
  const msMax   = Math.max(10, parseInt(document.getElementById('ls-gen-events-max')?.value) || d.maxScore || 100);
  const msCount = Math.max(0,  parseInt(document.getElementById('ls-gen-events-count')?.value) || 0);
  const setStat = t => { if (status) status.textContent = t; };
  btn.disabled = true; const _btnHtml = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Генерирую...';
  setStat('Обращаюсь к API...');
  try {
    const src = await gatherGenSource();
    if (src.error) { setStat(src.error); return; }
    autoSnapshot('До генерации событий');
    // Чтобы события до msMax реально срабатывали, поднимаем максимум (но не понижаем)
    const _msgN = parseInt(cfg().chatAnalysisMsgCount ?? 0);
    const _history = _msgN > 0 ? getChatHistory(_msgN) : '';
    const _rt = document.getElementById('ls-gen-reltype')?.value || d.relationType || '';
    setStat('Генерирую события до '+msMax+'...');
    const scope  = { changes:false, positiveRanges:false, negativeRanges:false, milestones:true, suggestedMax:false };
    const raw    = await generateLoveScoreWithAI(src.cardText, scope, _history, { milestoneMax: msMax, milestoneCount: msCount, relationType: _rt, onProgress:setStat });
    const parsed = parseAIResponse(raw);
    if (!parsed.ok)               { setStat('Ошибка разбора: '+raw.slice(0,120)); return; }
    if (!parsed.milestones.length){ setStat('ИИ не вернул события — попробуй снова.'); return; }
    if (msMax > (d.maxScore || 0)) { d.maxScore = msMax; cfg().maxScore = msMax; toast('info', 'Максимум поднят до '+msMax+' (чтобы события срабатывали)'); }
    d.milestones = parsed.milestones;
    saveSettingsDebounced(); updatePromptInjection(); if (syncUI) syncUI();
    const top = parsed.milestones[parsed.milestones.length-1]?.threshold ?? msMax;
    setStat('Готово. Событий: '+parsed.milestones.length+' (до порога '+top+').');
    toast('success', 'События сгенерированы: '+parsed.milestones.length);
  } catch(e) { setStat('Ошибка: '+(e.message||e)); toast('error', e.message||e); }
  finally { btn.disabled = false; btn.innerHTML = _btnHtml; }
}

// ─── Генерация маршрутов (веток по типу отношений) ────────────────────────────
export async function generateRoutesWithAI(charCard, chatHistory='', onProgress) {
  const c = cfg();
  const lang = c.genLang || 'ru', langLabel = lang === 'ru' ? 'Russian' : 'English';
  const userNotes = (c.genUserNotes || '').trim();
  const types = Object.entries(RELATION_TYPES).filter(([k]) => k !== 'neutral');
  const guideBlock = types.map(([k,v]) => '- '+k+' ('+v.label+'): '+(v.genGuide || v.desc || '')).join('\n');
  const typeKeys = types.map(([k]) => k).join('|');
  const systemMsg = 'You are designing relationship "routes" (development branches) for a text-based RPG Love Score system. Reply with ONLY valid JSON — no explanations, no markdown, no code blocks.';
  const hasHistory = chatHistory.trim().length > 0;
  const userMsg = [
    'Design relationship development ROUTES for THIS specific character. A route is a distinct branch the relationship can take, each tied to one relationship type.',
    'For EACH relationship type listed below, write a route tailored to this character: a short evocative NAME and a 2-3 sentence DESCRIPTION of the tone, the character\'s behavior, and the stakes on that path. Each route must read clearly DIFFERENT in vibe — follow the behavioral guide for its type precisely (e.g. obsession must feel dark and suffocating, not like cozy romance).',
    '', 'RELATIONSHIP TYPES AND THEIR BEHAVIORAL GUIDES:', guideBlock, '',
    'CHARACTER CARD:', charCard, '',
    ...(hasHistory ? ['RECENT CHAT HISTORY (ground the routes in the real dynamic):', chatHistory, ''] : []),
    'Reply with STRICTLY valid JSON matching this schema exactly:',
    '{', '  "routes": [{"name": "...", "relationType": "<one of: '+typeKeys+'>", "description": "..."}]', '}',
    '', 'RULES:',
    '- Produce one route for EACH relationship type listed above (do not skip any).',
    '- relationType MUST be exactly one of these keys: '+typeKeys+'.',
    '- name and description written in '+langLabel+'.',
    ...(userNotes ? ['', 'SPECIAL USER INSTRUCTIONS (priority):', userNotes] : [])
  ].join('\n');
  return await callLLM({ system:systemMsg, user:userMsg, temperature:0.8, maxTokens:4000, onProgress });
}

export function parseRoutesResponse(raw) {
  try {
    const p = readAIJSON(raw);
    const valid = Object.keys(RELATION_TYPES);
    const routes = (p.routes || [])
      .filter(r => r && r.name && r.description && valid.includes(r.relationType))
      .map((r, i) => ({ id: Date.now().toString(36)+i+Math.random().toString(36).slice(2,5), name: String(r.name).trim(), relationType: r.relationType, description: String(r.description).trim() }));
    return { routes, ok:true };
  } catch { return { routes:[], ok:false }; }
}

export async function onGenerateRoutesClick(syncUI) {
  const btn = document.getElementById('ls-gen-routes-btn'), status = document.getElementById('ls-gen-routes-status');
  if (!btn) return;
  const setStat = t => { if (status) status.textContent = t; };
  btn.disabled = true; const _btnHtml = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Генерирую...';
  setStat('Обращаюсь к API...');
  try {
    const src = await gatherGenSource();
    if (src.error) { setStat(src.error); return; }
    autoSnapshot('До генерации маршрутов');
    const _msgN = parseInt(cfg().chatAnalysisMsgCount ?? 0);
    const _history = _msgN > 0 ? getChatHistory(_msgN) : '';
    setStat('Генерирую ветки по типам...');
    const raw    = await generateRoutesWithAI(src.cardText, _history, setStat);
    const parsed = parseRoutesResponse(raw);
    if (!parsed.ok)            { setStat('Ошибка разбора: '+raw.slice(0,120)); return; }
    if (!parsed.routes.length) { setStat('ИИ не вернул маршруты — попробуй снова.'); return; }
    const d = loveData();
    d.routes = parsed.routes;
    cfg().routesEnabled = true;
    saveSettingsDebounced(); updatePromptInjection(); if (syncUI) syncUI();
    setStat('Готово. Маршрутов: '+parsed.routes.length);
    toast('success', 'Маршруты сгенерированы: '+parsed.routes.length);
  } catch(e) { setStat('Ошибка: '+(e.message||e)); toast('error', e.message||e); }
  finally { btn.disabled = false; btn.innerHTML = _btnHtml; }
}

// ─── Лорбук ───────────────────────────────────────────────────────────────────
// Read the actual bindings, not the original character-card export.
function lorebookBinding() {
  const ctx = globalThis.SillyTavern?.getContext?.();
  if (!ctx) return { ctx:null, key:'', names:[] };
  const names = new Set();
  const add = name => { if (typeof name === 'string' && name.trim()) names.add(name); };
  const settings = WI.world_info || {};
  const chars = [];
  if (ctx.groupId != null && ctx.groupId !== '') {
    const group = ctx.groups?.find(g => String(g.id) === String(ctx.groupId));
    for (const avatar of group?.members || []) {
      const member = ctx.characters?.find(c => c.avatar === avatar);
      if (member) chars.push(member);
    }
  }
  if (!chars.length && ctx.characters?.[ctx.characterId]) chars.push(ctx.characters[ctx.characterId]);
  for (const char of chars) {
    add(char.data?.extensions?.world);
    const filename = char.avatar?.replace(/\.[^/.]+$/, '');
    if (filename) for (const extra of settings.charLore || []) {
      if (extra.name === filename) for (const name of extra.extraBooks || []) add(name);
    }
  }
  for (const name of WI.selected_world_info || settings.globalSelect || []) add(name);
  add(ctx.chatMetadata?.world_info);
  add(ctx.powerUserSettings?.persona_description_lorebook);
  let chat = '';
  try { chat = ctx.getCurrentChatId?.() ?? ''; } catch {}
  const books = [...names];
  return { ctx, names:books, key:JSON.stringify([ctx.groupId, ctx.characterId, chat, chars.map(c=>c.avatar), books]) };
}

let loreCache = { key:null, entries:[], failed:[] };
let lorePending = null;
let loreEpoch = 0;
export function getLorebooks() {
  return loreCache.key === lorebookBinding().key ? loreCache.entries : [];
}
export function invalidateLorebooks() {
  loreEpoch++;
  loreCache = { key:null, entries:[], failed:[] };
  lorePending = null;
}
export async function refreshLorebooks() {
  const binding = lorebookBinding();
  if (!binding.ctx) return [];
  if (lorePending?.key === binding.key) return lorePending.promise;
  const epoch = ++loreEpoch;
  const pending = { key:binding.key, promise:null };
  lorePending = pending;
  pending.promise = (async () => {
    const failed = [];
    const lists = await Promise.all(binding.names.map(async name => {
      try {
        const book = await WI.loadWorldInfo(name);
        if (!book?.entries || typeof book.entries !== 'object') throw new Error('Book unavailable');
        return Object.entries(book.entries).flatMap(([uid,e]) => {
          if (!e || typeof e !== 'object') return [];
          const rawKeys = e.key ?? e.keys ?? [];
          const keys = (Array.isArray(rawKeys) ? rawKeys : [rawKeys]).filter(k=>typeof k==='string' && k.trim());
          const label = (typeof e.comment==='string' && e.comment.trim()) || keys.join(', ') || ('Запись '+uid);
          return [{ source:name, label, content:typeof e.content==='string'?e.content:'', keys,
            id:'lb_'+encodeURIComponent(JSON.stringify([name,String(e.uid ?? e.id ?? uid)])) }];
        });
      } catch (error) {
        failed.push(name);
        console.warn('[Love Score] Cannot load lorebook:', name, error);
        return [];
      }
    }));
    if (epoch !== loreEpoch || lorebookBinding().key !== binding.key) return null;
    const entries = [...new Map(lists.flat().map(e=>[e.id,e])).values()];
    loreCache = { key:binding.key, entries, failed };
    return entries;
  })();
  try { return await pending.promise; }
  finally { if (lorePending === pending) lorePending = null; }
}

export async function ensureLorebooksForUI() {
  if (loreCache.key === lorebookBinding().key) return;
  if (await refreshLorebooks() !== null) _updateGenLbCounter();
}

export function refreshLorebookViews() {
  invalidateLorebooks();
  const scan = document.getElementById('ls-scan-result');
  if (scan) { scan.style.display='none'; scan.innerHTML=''; }
  const gen = document.getElementById('ls-gen-lb-panel');
  const npc = document.getElementById('ls-lorebook-picker');
  if (gen && gen.style.display !== 'none') void renderGenLorebookPicker();
  if (npc && npc.style.display !== 'none') void renderLorebookPicker();
  if (document.getElementById('ls-panel-inner')) void ensureLorebooksForUI();
}

async function refreshSelectedLorebooks() {
  if (!(cfg().genLorebookEntryIds || []).length) return;
  if (await refreshLorebooks() === null) throw new Error('Чат или лорбук изменился — повтори запрос.');
  if (loreCache.failed.length) throw new Error('Не удалось загрузить лорбуки: '+loreCache.failed.join(', '));
}

export function _getValidLbIds() {
  const saved = cfg().genLorebookEntryIds || [];
  if (!saved.length) return [];
  try { const available = new Set(getLorebooks().map(e => e.id)); return saved.filter(id => available.has(id)); }
  catch { return saved; }
}

export function _updateGenLbCounter() {
  const ids = _getValidLbIds();
  const lbl = document.getElementById('ls-gen-lb-count');
  if (lbl) lbl.textContent = ids.length ? `${ids.length} ${ids.length===1?'запись':ids.length<5?'записи':'записей'} выбрано` : '';
  const lbCard = document.getElementById('ls-src-lb-label');
  const lbCb   = document.getElementById('ls-gen-use-lb');
  if (lbCard && lbCb) { lbCard.classList.toggle('ls-src-active', ids.length > 0); lbCb.checked = ids.length > 0; }
  _syncSourceCards();
}

export function _syncSourceCards() {
  const useCard = document.getElementById('ls-gen-use-card');
  const cardLbl = document.getElementById('ls-src-card-label');
  if (useCard && cardLbl) cardLbl.classList.toggle('ls-src-active', useCard.checked);
  const ids   = _getValidLbIds();
  const lbLbl = document.getElementById('ls-src-lb-label');
  if (lbLbl) lbLbl.classList.toggle('ls-src-active', ids.length > 0);
  const nameEl = document.getElementById('ls-src-card-name');
  if (nameEl) { try { const ch = getCurrentCharacterCard(); nameEl.textContent = ch?.name || '—'; } catch { nameEl.textContent = '—'; } }
  const lbSub = document.getElementById('ls-src-lb-sub');
  if (lbSub) { if (ids.length > 0) lbSub.textContent = `${ids.length} ${ids.length===1?'запись':ids.length<5?'записи':'записей'}`; else lbSub.textContent = '—'; }
  const summary = document.getElementById('ls-source-summary');
  if (summary) {
    const cardOn = useCard?.checked, lbOn = ids.length > 0;
    if (!cardOn && !lbOn) {
      summary.innerHTML = '<span class="ls-source-summary-empty"><i class="fa-solid fa-triangle-exclamation" style="margin-right:5px;color:#f59e0b;opacity:.7;"></i>Выбери хотя бы один источник</span>';
    } else {
      let parts = [];
      if (cardOn) { try { const ch = getCurrentCharacterCard(); parts.push(`<span class="ls-src-tag ls-src-tag-card"><i class="fa-solid fa-address-card"></i>${escHtml(ch?.name||'Карточка')}</span>`); } catch { parts.push(`<span class="ls-src-tag ls-src-tag-card"><i class="fa-solid fa-address-card"></i>Карточка</span>`); } }
      if (lbOn)   parts.push(`<span class="ls-src-tag ls-src-tag-lb"><i class="fa-solid fa-book-bookmark"></i>${ids.length} ${ids.length===1?'запись':ids.length<5?'записи':'записей'}</span>`);
      summary.innerHTML = parts.length === 2 ? parts[0] + '<span class="ls-src-plus">+</span>' + parts[1] : parts[0];
    }
  }
}

export function getLorebookTextForGen() {
  const ids = _getValidLbIds();
  if (!ids.length) return '';
  const entries  = getLorebooks();
  const selected = entries.filter(e => ids.includes(e.id));
  if (!selected.length) return '';
  return selected.map(e => `[${e.label}]\n${e.content || ''}`).join('\n\n---\n\n');
}

export async function renderGenLorebookPicker() {
  const ct = document.getElementById('ls-gen-lb-list'); if (!ct) return;
  ct.textContent = 'Загрузка лорбуков…';
  const entries = await refreshLorebooks();
  if (entries === null || document.getElementById('ls-gen-lb-list') !== ct) return;
  if (loreCache.failed.length) toast('warning', 'Не удалось загрузить лорбуки: '+loreCache.failed.join(', '));
  const selected = new Set(cfg().genLorebookEntryIds || []);
  if (!entries.length) {
    _updateGenLbCounter();
    ct.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:20px 12px;opacity:.35;text-align:center;">
      <i class="fa-solid fa-book-open" style="font-size:22px;"></i>
      <div style="font-size:11px;font-style:italic;line-height:1.5;">Нет записей — подключи лорбук к персонажу</div>
    </div>`;
    return;
  }
  const groups = Object.create(null);
  entries.forEach(e => { (groups[e.source] || (groups[e.source] = [])).push(e); });
  ct.innerHTML = Object.entries(groups).map(([src, ents]) => {
    const srcLabel   = src === 'embedded' ? 'Встроенный лорбук' : src;
    const allChecked = ents.every(e => selected.has(e.id));
    return `<div class="ls-lb-group">
      <div class="ls-lb-group-title" style="display:flex;align-items:center;gap:0;">
        <i class="fa-solid fa-layer-group" style="margin-right:5px;font-size:9px;opacity:.4;"></i>${escHtml(srcLabel)}
        <div style="margin-left:auto;display:flex;gap:3px;">
          <button class="menu_button ls-gen-lb-sel-all ls-gen-lb-hbtn" data-src="${escHtml(src)}" title="Выбрать все в группе" style="${allChecked?'opacity:.3;':''}"><i class="fa-solid fa-check-double"></i></button>
          <button class="menu_button ls-gen-lb-sel-none ls-gen-lb-hbtn ls-del-btn" data-src="${escHtml(src)}" title="Снять все в группе"><i class="fa-solid fa-xmark"></i></button>
        </div>
      </div>
      ${ents.map(e => {
        const isChecked = selected.has(e.id);
        const preview   = (e.content || '').slice(0, 80).replace(/\n/g,' ');
        return `<label class="ls-gen-lb-entry${isChecked?' ls-gen-lb-checked':''}" title="${escHtml((e.keys||[]).join(', '))}">
          <input type="checkbox" class="ls-gen-lb-cb" data-lbid="${escHtml(e.id)}" data-src="${escHtml(src)}"${isChecked?' checked':''}>
          <div class="ls-gen-lb-check-icon"><i class="fa-solid fa-${isChecked?'square-check':'square'}" style="color:${isChecked?'#ff4466':'rgba(255,255,255,.15)'};font-size:13px;"></i></div>
          <div class="ls-gen-lb-info">
            <div style="font-size:11px;font-weight:600;color:var(--SmartThemeBodyColor,#ddd);display:flex;align-items:center;gap:4px;">
              <i class="fa-solid fa-feather-pointed" style="font-size:9px;opacity:.35;"></i>${escHtml(e.label)}
            </div>
            ${preview?`<div style="font-size:10px;opacity:.3;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;margin-top:1px;">${escHtml(preview)}${(e.content||'').length>80?'…':''}</div>`:''}
          </div>
        </label>`;
      }).join('')}
    </div>`;
  }).join('');
  _updateGenLbCounter();
  $(ct).off('change','.ls-gen-lb-cb').on('change','.ls-gen-lb-cb', function() {
    const id = this.dataset.lbid;
    const ids = new Set(cfg().genLorebookEntryIds || []);
    if (this.checked) ids.add(id); else ids.delete(id);
    cfg().genLorebookEntryIds = [...ids];
    saveSettingsDebounced(); _updateGenLbCounter();
    const icon = this.closest('.ls-gen-lb-entry')?.querySelector('.ls-gen-lb-check-icon i');
    if (icon) { icon.className = `fa-solid fa-${this.checked?'square-check':'square'}`; icon.style.color = this.checked ? '#ff4466' : 'rgba(255,255,255,.15)'; }
    this.closest('.ls-gen-lb-entry')?.classList.toggle('ls-gen-lb-checked', this.checked);
  });
  $(ct).off('click','.ls-gen-lb-sel-all').on('click','.ls-gen-lb-sel-all', function(ev) {
    ev.preventDefault();
    const src = this.dataset.src;
    const ids = new Set(cfg().genLorebookEntryIds || []);
    ct.querySelectorAll(".ls-gen-lb-cb").forEach(cb => { if (cb.dataset.src !== src) return; ids.add(cb.dataset.lbid); cb.checked = true; });
    cfg().genLorebookEntryIds = [...ids]; saveSettingsDebounced(); renderGenLorebookPicker();
  });
  $(ct).off('click','.ls-gen-lb-sel-none').on('click','.ls-gen-lb-sel-none', function(ev) {
    ev.preventDefault();
    const src = this.dataset.src;
    const ids = new Set(cfg().genLorebookEntryIds || []);
    ct.querySelectorAll(".ls-gen-lb-cb").forEach(cb => { if (cb.dataset.src !== src) return; ids.delete(cb.dataset.lbid); cb.checked = false; });
    cfg().genLorebookEntryIds = [...ids]; saveSettingsDebounced(); renderGenLorebookPicker();
  });
}

export async function renderLorebookPicker() {
  const ct = document.getElementById('ls-lorebook-picker-list'); if (!ct) return;
  ct.textContent = 'Загрузка лорбуков…';
  const entries = await refreshLorebooks();
  if (entries === null || document.getElementById('ls-lorebook-picker-list') !== ct) return;
  if (loreCache.failed.length) toast('warning', 'Не удалось загрузить лорбуки: '+loreCache.failed.join(', '));
  if (!entries.length) {
    ct.innerHTML = '<div class="ls-group-empty" style="padding:10px;"><i class="fa-solid fa-book-open" style="margin-right:6px;opacity:.4;"></i>Нет записей — убедись что у персонажа есть лорбук</div>';
    return;
  }
  const groups = Object.create(null);
  entries.forEach(e => { (groups[e.source] || (groups[e.source] = [])).push(e); });
  ct.innerHTML = Object.entries(groups).map(([src, ents]) =>
    `<div class="ls-lb-group">
      <div class="ls-lb-group-title"><i class="fa-solid fa-book" style="margin-right:5px;opacity:.5;"></i>${escHtml(src==='embedded'?'Встроенный лорбук':src)}</div>
      ${ents.map(e => `<div class="ls-lb-entry" data-lbid="${escHtml(e.id)}" title="${escHtml((e.keys||[]).join(', '))}">
        <div class="ls-lb-entry-name"><i class="fa-solid fa-feather" style="margin-right:5px;opacity:.35;font-size:10px;"></i>${escHtml(e.label)}</div>
        <div class="ls-lb-entry-preview">${escHtml((e.content||'').slice(0,80))}${(e.content||'').length>80?'…':''}</div>
        <button class="menu_button ls-lb-add-btn" data-lbid="${escHtml(e.id)}" title="Добавить в окружение"><i class="fa-solid fa-plus"></i></button>
      </div>`).join('')}
    </div>`
  ).join('');
  $(ct).off('click','.ls-lb-add-btn').on('click','.ls-lb-add-btn', async function(ev) {
    ev.stopPropagation();
    const id    = this.dataset.lbid;
    const latest = await refreshLorebooks();
    const entry = latest?.find(e=>e.id===id);
    if (!entry || !this.isConnected || this.disabled) { toast('warning', 'Лорбук изменился — открой список заново.'); return; }
    this.disabled = true;
    const firstName = (entry.keys||[]).find(k=>k.trim()) || entry.label || 'NPC';
    const npc = mkNpc({ name:firstName, nameEn:firstName, description:entry.content, fromLorebook:true, skipDescInject:true });
    const ld  = chatLoveData(); if (!ld.groupNpcs) ld.groupNpcs = [];
    ld.groupNpcs.push(npc);
    saveGroupNpcs(); renderGroupNpcs();
    const el = ct.querySelector(`[data-lbid="${id}"]`);
    if (el) { el.style.opacity = '.4'; this.innerHTML = '<i class="fa-solid fa-check"></i>'; this.disabled = true; }
    toast('success', escHtml(firstName)+' добавлен из лорбука');
  });
  $(ct).off('click','.ls-lb-entry').on('click','.ls-lb-entry', function(e) {
    if ($(e.target).closest('button').length) return;
    $(this).toggleClass('ls-lb-expanded');
  });
}

// ─── NPC Окружение ────────────────────────────────────────────────────────────
export function mkNpc(overrides={}) {
  return { id:Date.now().toString(36)+Math.random().toString(36).slice(2,5), name:'NPC', nameEn:'', relationType:'neutral', score:0, maxScore:100, avatarUrl:'', description:'', ...overrides };
}

export function groupNpcs() {
  const d = chatLoveData(); if (!d.groupNpcs) d.groupNpcs = []; return d.groupNpcs;
}

// Единая точка сохранения панели NPC. Всё, что сюда приходит, — ручная правка
// (добавление, счёт, тип, удаление), поэтому текущее состояние NPC становится
// новой базой снимков: откат свайпа больше не отменяет правки из панели.
export function saveGroupNpcs() {
  reanchorSnapshots(chatLoveData(), { npcsFromCurrent: true });
  saveSettingsDebounced(); updatePromptInjection();
}

export function localAvatarCards(){
  try{return (SillyTavern.getContext().characters||[]).filter(c=>c?.name&&c?.avatar&&c.avatar!=='none');}catch{return [];}
}
export function localCardImage(avatar){
  const av=typeof avatar==='string'?avatar.trim():'';
  return av&&av!=='none'?'/characters/'+encodeURIComponent(av):'';
}
export function npcAvatarSource(npc,cards=localAvatarCards()){
  const custom=String(npc?.avatarUrl||'');
  if(/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(custom)||/^https?:\/\//i.test(custom)||/^\/characters\//.test(custom))return custom;
  if(npc?.avatarCard&&cards.some(c=>c.avatar===npc.avatarCard))return localCardImage(npc.avatarCard);
  if(npc?.avatar&&npc.avatar!=='none')return localCardImage(npc.avatar);
  const norm=v=>String(v||'').trim().normalize('NFKC').toLowerCase();
  const names=new Set([norm(npc?.name),norm(npc?.nameEn)].filter(Boolean));
  const matches=[...new Set(cards.filter(c=>names.has(norm(c.name))).map(c=>c.avatar))];
  return matches.length===1?localCardImage(matches[0]):'';
}
function renderNpcAvatarPicker(npc,host,query=''){
  const q=query.trim().toLowerCase();
  const cards=localAvatarCards().filter(c=>!q||c.name.toLowerCase().includes(q)||c.avatar.toLowerCase().includes(q));
  const list=host.querySelector('.ls-avatar-results');if(!list)return;
  list.innerHTML=cards.slice(0,60).map(c=>'<button type="button" class="ls-avatar-choice" data-nid="'+escHtml(npc.id)+'" data-avatar="'+escHtml(c.avatar)+'" title="'+escHtml(c.avatar)+'"><span class="ls-hero-avatar"><i class="fa-solid fa-user"></i><img loading="lazy" src="'+escHtml(localCardImage(c.avatar))+'" alt="" onerror="this.style.display=\'none\'"></span><span>'+escHtml(c.name)+'</span></button>').join('')||'<div class="ls-hint">Карточки не найдены</div>';
  if(cards.length>60)list.insertAdjacentHTML('beforeend','<div class="ls-hint">Уточни имя в поиске</div>');
}

export function renderGroupNpcs() {
  const ct = document.getElementById('ls-group-list'); if (!ct) return;
  const npcs = groupNpcs();
  if (!npcs.length) { ct.innerHTML = '<div class="ls-group-empty"><i class="fa-solid fa-user-slash" style="margin-right:6px;"></i>Окружение пустое</div>'; return; }
  ct.innerHTML = npcs.map(npc => {
    const rt = RELATION_TYPES[npc.relationType||'neutral'] || RELATION_TYPES.neutral;
    const [r,g,b] = _h2r(rt.color);
    const scoreColor = npc.score < 0 ? '#4ec900' : rt.color;
    const avatar=npcAvatarSource(npc);
    const avInner=avatar?`<img class="ls-npc-av-img" src="${escHtml(avatar)}" alt="" onerror="this.style.display='none'">`:'<div class="ls-npc-av-ph"><i class="fa-solid fa-user"></i></div>';
    const rtBtns = Object.entries(RELATION_TYPES).map(([k,v]) => {
      return `<span class="ls-npc-rt-btn ls-rt-${k}${npc.relationType===k?' ls-rt-active':''}" data-nid="${npc.id}" data-rt="${k}" title="${v.label}" style="color:${v.color}"><i class="fa-solid ${v.icon||'fa-heart'}"></i></span>`;
    }).join('');
    const isNeg = npc.score < 0;
    const barBaseColor = isNeg ? '#4ec900' : rt.color;
    const barDeepColor = isNeg ? '#1a5500' : rt.deep;
    const [br,bg,bb] = _h2r(barBaseColor);
    const [dr,dg,db] = _h2r(barDeepColor);
    let barHTML;
    if (!isNeg) {
      const pct = Math.max(0,Math.min(100,(npc.score/Math.max(1,npc.maxScore))*100)).toFixed(1);
      barHTML = `<div class="ls-npc-bar-fill" style="width:${pct}%;background:linear-gradient(90deg,rgba(${br},${bg},${bb},.12) 0%,rgba(${br},${bg},${bb},.82) 65%,rgba(${dr},${dg},${db},1) 100%);box-shadow:0 0 6px rgba(${br},${bg},${bb},.4);"></div>`;
    } else {
      const pct = Math.max(0,Math.min(100,(Math.abs(npc.score)/100)*100)).toFixed(1);
      barHTML = `<div class="ls-npc-bar-neg" style="width:${pct}%;background:linear-gradient(270deg,rgba(${br},${bg},${bb},.12) 0%,rgba(${br},${bg},${bb},.82) 65%,rgba(${dr},${dg},${db},1) 100%);box-shadow:0 0 6px rgba(${br},${bg},${bb},.4);"></div>`;
    }
    return `<div class="ls-npc-card" data-nid="${npc.id}" style="border-color:rgba(${r},${g},${b},.15);">
      <div class="ls-npc-top">
        <div class="ls-npc-av-wrap ls-npc-av-click" data-nid="${npc.id}" title="Выбрать аватар из таверны" style="border-color:rgba(${r},${g},${b},.35);">
          ${avInner}<div class="ls-npc-av-overlay"><i class="fa-solid fa-camera"></i></div>
        </div>
        <div class="ls-npc-body">
          <div class="ls-npc-names">
            <input class="ls-npc-name" type="text" value="${escHtml(npc.name)}" data-nid="${npc.id}" placeholder="Имя...">
            <input class="ls-npc-name-en" type="text" value="${escHtml(npc.nameEn||npc.name)}" data-nid="${npc.id}" placeholder="EN name" title="Имя для инжекта в промпт (англ.)">
          </div>
          <div class="ls-npc-meta">
            <div class="ls-npc-rt-row">${rtBtns}</div>
            <span class="ls-npc-rt-label" style="color:${rt.color};">${escHtml(rt.label)}</span>
            <span class="ls-npc-sep">·</span>
            <div class="ls-npc-score-row">
              <button class="menu_button ls-npc-adj-btn ls-npc-dec" data-nid="${npc.id}"><i class="fa-solid fa-minus"></i></button>
              <span class="ls-npc-score-val" style="color:${scoreColor};">${npc.score}</span>
              <span class="ls-npc-score-sep">/</span>
              <input class="ls-npc-score-max" type="number" value="${npc.maxScore}" data-nid="${npc.id}" min="1" max="999" title="Макс. очки">
              <button class="menu_button ls-npc-adj-btn ls-npc-inc" data-nid="${npc.id}"><i class="fa-solid fa-plus"></i></button>
            </div>
          </div>
        </div>
        <button class="menu_button ls-npc-del-btn" data-nid="${npc.id}" title="Убрать из окружения"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="ls-npc-bar-wrap">${barHTML}</div>
      <div class="ls-avatar-picker" hidden><div class="ls-avatar-picker-head"><input type="search" class="text_pole ls-avatar-search" placeholder="Поиск карточки…" aria-label="Поиск карточки"><button type="button" class="menu_button ls-avatar-close" title="Закрыть"><i class="fa-solid fa-xmark"></i></button></div><div class="ls-avatar-results"></div><div class="ls-actions"><button type="button" class="menu_button ls-avatar-auto" data-nid="${escHtml(npc.id)}">Авто</button><button type="button" class="menu_button ls-avatar-upload" data-nid="${escHtml(npc.id)}"><i class="fa-solid fa-upload"></i> Из файла</button></div></div>
      <div class="ls-npc-fields">
        ${npc.fromLorebook ? `<label class="ls-npc-lb-toggle" title="Описание уже есть в лорбуке — повторный инжект не нужен">
          <input type="checkbox" class="ls-npc-skip-desc" data-nid="${npc.id}" ${npc.skipDescInject?'checked':''}>
          <span style="font-size:10px;opacity:.55;"><i class="fa-solid fa-book" style="margin-right:3px;color:#a78bfa;"></i>Описание из лорбука — не дублировать в промпт</span>
        </label>` : ''}
        <textarea class="ls-npc-field ls-npc-desc" data-nid="${npc.id}" rows="2" placeholder="Описание / характер для промпта…" ${npc.skipDescInject?'style="opacity:.3;pointer-events:none;"':''}>${escHtml(npc.description||'')}</textarea>
        <div class="ls-npc-rival-row">
          <label class="ls-npc-rival-toggle" title="Конкурент за внимание главного персонажа: его рост давит на твой счёт">
            <input type="checkbox" class="ls-npc-rival" data-nid="${npc.id}" ${npc.isRival?'checked':''}>
            <span style="font-size:11px;${npc.isRival?'color:#e0795a;':'opacity:.6;'}">⚔ Соперник за внимание</span>
          </label>
          <span class="ls-npc-pressure-wrap" style="${npc.isRival?'':'display:none;'}">
            <span style="font-size:11px;opacity:.55;white-space:nowrap;">− давление</span>
            <input type="number" class="ls-npc-pressure ls-num-input" data-nid="${npc.id}" min="0" max="5" step="0.1" style="width:50px;" value="${npc.pressure ?? 0.5}" title="Сколько вычитается из твоего счёта за каждый +1 соперника">
            <span style="font-size:11px;opacity:.55;">за +1</span>
          </span>
        </div>
      </div>
    </div>`;
  }).join('');
  bindGroupNpcEvents();
}

function bindGroupNpcEvents() {
  const ct = document.getElementById('ls-group-list'); if (!ct) return;
  const save = () => saveGroupNpcs();
  const npc  = id => groupNpcs().find(n => n.id === id);
  $(ct).off('input','.ls-npc-name').on('input','.ls-npc-name', function() { const n=npc(this.dataset.nid); if(n){n.name=this.value;save();} });
  $(ct).off('input','.ls-npc-name-en').on('input','.ls-npc-name-en', function() { const n=npc(this.dataset.nid); if(n){n.nameEn=this.value;save();} });
  $(ct).off('input','.ls-npc-desc').on('input','.ls-npc-desc', function() { const n=npc(this.dataset.nid); if(n){n.description=this.value;save();} });
  $(ct).off('change','.ls-npc-skip-desc').on('change','.ls-npc-skip-desc', function() {
    const n=npc(this.dataset.nid); if(!n) return;
    n.skipDescInject=this.checked; save();
    const card=ct.querySelector(`.ls-npc-card[data-nid="${this.dataset.nid}"]`);
    const ta=card?.querySelector('.ls-npc-desc');
    if(ta) ta.style.cssText=this.checked?'opacity:.3;pointer-events:none;':'';
    toast('info', this.checked?'Описание не будет дублироваться в промпт':'Описание включено в промпт');
  });
  $(ct).off('change','.ls-npc-score-max').on('change','.ls-npc-score-max', function() { const n=npc(this.dataset.nid); if(n){n.maxScore=Math.max(1,parseInt(this.value)||100);save();renderGroupNpcs();} });
  $(ct).off('click','.ls-npc-rt-btn').on('click','.ls-npc-rt-btn', function() { const n=npc(this.dataset.nid); if(!n) return; n.relationType=this.dataset.rt; save(); renderGroupNpcs(); });
  $(ct).off('change','.ls-npc-rival').on('change','.ls-npc-rival', function() { const n=npc(this.dataset.nid); if(!n) return; n.isRival=this.checked; if(n.pressure==null) n.pressure=0.5; save(); renderGroupNpcs(); toast('info', this.checked?'⚔ '+(n.name||'NPC')+' — соперник за внимание':'Соперник снят'); });
  $(ct).off('change','.ls-npc-pressure').on('change','.ls-npc-pressure', function() { const n=npc(this.dataset.nid); if(!n) return; n.pressure=Math.max(0,parseFloat(this.value)||0.5); save(); });
  $(ct).off('click','.ls-npc-inc').on('click','.ls-npc-inc', function() { const n=npc(this.dataset.nid); if(!n) return; n.score=Math.min(n.score+1,n.maxScore); save(); renderGroupNpcs(); });
  $(ct).off('click','.ls-npc-dec').on('click','.ls-npc-dec', function() { const n=npc(this.dataset.nid); if(!n) return; n.score=Math.max(n.score-1,MIN_SCORE); save(); renderGroupNpcs(); });
  $(ct).off('click','.ls-npc-del-btn').on('click','.ls-npc-del-btn', function() { const d=chatLoveData(); d.groupNpcs=(d.groupNpcs||[]).filter(n=>n.id!==this.dataset.nid); save(); renderGroupNpcs(); });
  $(ct).off('click','.ls-npc-av-click').on('click','.ls-npc-av-click',function(){
    const n=npc(this.dataset.nid),picker=this.closest('.ls-npc-card')?.querySelector('.ls-avatar-picker');if(!n||!picker)return;
    const show=picker.hidden;
    ct.querySelectorAll('.ls-avatar-picker').forEach(p=>p.hidden=true);
    if(show){picker.hidden=false;const search=picker.querySelector('.ls-avatar-search');if(search)search.value='';renderNpcAvatarPicker(n,picker);}
  });
  $(ct).off('input','.ls-avatar-search').on('input','.ls-avatar-search',function(){
    const card=this.closest('.ls-npc-card'),n=npc(card?.dataset.nid),picker=this.closest('.ls-avatar-picker');if(n&&picker)renderNpcAvatarPicker(n,picker,this.value);
  });
  $(ct).off('click','.ls-avatar-close').on('click','.ls-avatar-close',function(){this.closest('.ls-avatar-picker').hidden=true;});
  $(ct).off('click','.ls-avatar-choice,.ls-avatar-auto').on('click','.ls-avatar-choice,.ls-avatar-auto',function(){
    const n=npc(this.dataset.nid);if(!n)return;
    const av=this.dataset.avatar;if(av&&!localAvatarCards().some(c=>c.avatar===av))return;
    if(av)n.avatarCard=av;else delete n.avatarCard;
    n.avatarUrl='';save();renderGroupNpcs();
  });
  $(ct).off('click','.ls-avatar-upload').on('click','.ls-avatar-upload', function() {
    const nid = this.dataset.nid;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => {
      const file = inp.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = e => { const n=groupNpcs().find(x=>x.id===nid); if(!n) return; n.avatarUrl=e.target.result; delete n.avatarCard; save(); renderGroupNpcs(); };
      reader.readAsDataURL(file);
    };
    inp.click();
  });
}

// ─── Сканирование NPC ─────────────────────────────────────────────────────────
function _lbEntryPersonScore(entry) {
  const text  = ((entry.content||'')+' '+(entry.label||'')).toLowerCase();
  const label = (entry.label||'').trim();
  const nonPersonWords = ['город','улица','район','здание','страна','регион','область','посёлок','деревня','столица','агентство','организация','компания','корпорация','завод','предприятие','учреждение','военная часть','подразделение','спецслужба','ведомство','министерство','штаб','оружие','предмет','артефакт','место','локация','объект','city','town','village','country','region','district','building','location','place','agency','organization','company','corporation','institution','facility','headquarters','military unit','department','ministry','weapon','item','artifact','object'];
  for (const w of nonPersonWords) { if (text.includes(w)) return -10; }
  if (/^[А-ЯA-Z]{2,5}$/.test(label)) return -10;
  let score = 0;
  const ruPronouns = ['он ','она ','его ','её ','ему ','ей ','им ','ним ','него ','неё ']; for (const p of ruPronouns) { if (text.includes(p)) { score += 3; break; } }
  const enPronouns = [' he ',' she ',' his ',' her ',' him '];                            for (const p of enPronouns) { if (text.includes(p)) { score += 3; break; } }
  const ruRoles = ['врач','доктор','офицер','агент','детектив','генерал','майор','капитан','директор','владелец','хозяин','сотрудник','боец','охранник','телохранитель','персонаж','мужчина','женщина','девушка','парень','мужик','старик','старуха','ребёнок']; for (const r of ruRoles) { if (text.includes(r)) { score += 4; break; } }
  const enRoles = ['doctor','officer','agent','detective','general','major','captain','director','owner','staff','guard','bodyguard','character','man','woman','girl','guy'];            for (const r of enRoles) { if (text.includes(r)) { score += 4; break; } }
  if (/^[А-ЯЁA-Z][а-яёa-z]+ [А-ЯЁA-Z][а-яёa-z]+/.test(label)) score += 5;
  const personalDetails = ['лет','года','лет,','возраст','внешность','характер','личность','years old','appearance','personality','trait','born']; for (const d of personalDetails) { if (text.includes(d)) { score += 2; break; } }
  return score;
}

export async function scanChatForNpcs() {
  const box = document.getElementById('ls-scan-result'); if (!box) return;
  box.style.display='block'; box.textContent='Загрузка лорбуков…';
  const entries = await refreshLorebooks();
  if (entries === null || document.getElementById('ls-scan-result') !== box) return;
  if (loreCache.failed.length) toast('warning', 'Не удалось загрузить лорбуки: '+loreCache.failed.join(', '));
  const ld   = chatLoveData();
  const existingNames = new Set((ld.groupNpcs||[]).map(n => (n.name||'').toLowerCase().trim()));
  if (!entries.length) { box.style.display='block'; box.innerHTML='<i class="fa-solid fa-circle-info" style="margin-right:5px;opacity:.5;"></i>Нет записей в лорбуке.'; return; }
  let chatText = '';
  try { const ctx=SillyTavern?.getContext?.(); if(ctx?.chat?.length) chatText=ctx.chat.map(m=>(m.mes||'')).join('\n').toLowerCase(); } catch {}
  if (!chatText.trim()) { box.style.display='block'; box.innerHTML='<i class="fa-solid fa-circle-info" style="margin-right:5px;opacity:.5;"></i>Нет сообщений в чате для поиска.'; return; }
  const found = entries.filter(e => {
    const name = ((e.keys||[]).find(k=>k.trim()) || e.label || '').toLowerCase().trim();
    if (!name || existingNames.has(name)) return false;
    const mentionedInChat = (e.keys||[e.label]).some(k => k.trim() && chatText.includes(k.trim().toLowerCase()));
    if (!mentionedInChat) return false;
    return _lbEntryPersonScore(e) > 0;
  }).sort((a,b) => _lbEntryPersonScore(b) - _lbEntryPersonScore(a));
  box.style.display = 'block';
  if (!found.length) { box.innerHTML='<i class="fa-solid fa-check" style="margin-right:5px;color:#6ee86e;"></i>Персонажей из лорбука в чате не найдено (или все уже добавлены).'; return; }
  box.innerHTML = '<div style="font-size:10px;font-weight:600;letter-spacing:.5px;text-transform:uppercase;opacity:.45;margin-bottom:6px;"><i class="fa-solid fa-user-group" style="margin-right:4px;"></i>Персонажи в чате — добавить в окружение?</div>'
    + found.map(e => {
      const name    = (e.keys||[]).find(k=>k.trim()) || e.label || 'NPC';
      const preview = (e.content||'').slice(0,60).trim();
      return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-top:1px solid rgba(255,255,255,.05);">
        <div style="flex:1;min-width:0;">
          <div style="font-size:12px;font-weight:600;color:var(--SmartThemeBodyColor,#eee);">${escHtml(name)}</div>
          ${preview?`<div style="font-size:10px;opacity:.4;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;">${escHtml(preview)}…</div>`:''}
        </div>
        <button class="menu_button ls-scan-add-btn" data-lbid="${escHtml(e.id)}" style="flex-shrink:0;padding:3px 9px!important;font-size:11px!important;"><i class="fa-solid fa-plus"></i> Добавить</button>
      </div>`;
    }).join('');
  $(box).off('click','.ls-scan-add-btn').on('click','.ls-scan-add-btn', async function() {
    const id    = this.dataset.lbid;
    const latest = await refreshLorebooks();
    const entry = latest?.find(e=>e.id===id);
    if (!entry || !this.isConnected || this.disabled) { toast('warning', 'Лорбук изменился — открой список заново.'); return; }
    this.disabled = true;
    const firstName = (entry.keys||[]).find(k=>k.trim()) || entry.label || 'NPC';
    const npc = mkNpc({ name:firstName, nameEn:firstName, description:entry.content, fromLorebook:true, skipDescInject:true });
    const ld2 = chatLoveData(); if (!ld2.groupNpcs) ld2.groupNpcs = [];
    ld2.groupNpcs.push(npc);
    saveGroupNpcs(); renderGroupNpcs();
    this.closest('div[style]').remove();
    toast('success', escHtml(firstName)+' добавлен из лорбука');
    if (!box.querySelector('.ls-scan-add-btn')) { box.innerHTML='<i class="fa-solid fa-check" style="margin-right:5px;color:#6ee86e;"></i>Все найденные персонажи добавлены!'; }
  });
}
