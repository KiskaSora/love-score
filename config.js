import { livingSnapshot, restoreLiving, LIVING_RUNTIME, ensureAliases } from './living-bonds.js';
import { saveSettingsDebounced, chat_metadata } from '../../../../script.js';
import { extension_settings }    from '../../../extensions.js';
import { tr }                    from './i18n.js';
import { EXTRA_RELATION_TYPES } from './relationship-model.js';

// ─── Константы ────────────────────────────────────────────────────────────────
export const EXT_NAME   = 'love-score';
export const PROMPT_KEY = EXT_NAME + '_injection';
export const MIN_SCORE  = -100;

// ─── Настройки по умолчанию ───────────────────────────────────────────────────
// Existing Classic settings are deliberately left in the saved object, but not read by this engine.
export const defaultSettings = {
  autoSlowBurnPace:'slow',autoReviewInterval:15,autoScoreMode:'tags',
  isEnabled:true,maxScore:100,
  showTrend:true,showSparkline:true,openOnDblClick:true,
  injectDepth:0,restoreStreamTag:true,injectRole:'system',
  widgetPos:null,widgetSize:64,heartStyle:'svg',appearancePalette:'pastel',
  widgetGlow:true,widgetVisible:true,dashboardHeart:true,
  heartFx:true,heartFxEcho:true,heartFxCold:true,heartFxSpecial:true,heartFxDelta:true,heartFxWater:false,
  chatLoveData:{},genProfileId:'',stripOldTags:true,keepTagMsgs:3,
  groupMode:false,genLorebookEntryIds:[]
};

// ─── Типы отношений ───────────────────────────────────────────────────────────
export const RELATION_TYPES = {
  neutral:    { label: 'Нейтрально',   color: '#d0d0d0', deep: '#888888', icon: 'fa-circle-half-stroke',  desc: 'Тип не определён. Отношения только начинаются.' },
  romance:    { label: 'Романтика',    color: '#ff2d55', deep: '#c0002a', icon: 'fa-heart',               desc: 'Влюблённость, страсть, нежность. Особая привязанность.',
    genGuide: 'Mutual, reciprocal romantic affection. Patterns: building trust, shared vulnerability, tenderness, playful flirtation, supporting the partner\'s autonomy, mild jealousy that resolves through honesty. Growth feels safe and freely chosen by both. Milestones: first dates, confessions, physical intimacy, commitment, talk of a shared future. Tone: warm, hopeful, tender.' },
  friendship: { label: 'Дружба',       color: '#ff9d2e', deep: '#b35000', icon: 'fa-hand-holding-heart',  desc: 'Тепло, забота и доверие без романтики.',
    genGuide: 'Warm camaraderie WITHOUT romance or physical desire. Patterns: banter, inside jokes, loyalty, showing up in hard times, mutual respect, comfortable silence. Never flirtatious or sexual. Milestones: trust tests, shared adventures, deep honest talks, becoming each other\'s go-to person. Tone: easy, loyal, playful.' },
  family:     { label: 'Семья',        color: '#f0c000', deep: '#8a6c00', icon: 'fa-people-roof',          desc: 'Глубокая привязанность как к близкому человеку.',
    genGuide: 'Protective, nurturing bond like close kin. Patterns: caretaking, unconditional support, gentle scolding out of worry, pride, sacrifice, a sense of belonging. No romance. Milestones: being trusted with responsibility, being defended, being welcomed "home", being treated as one of their own. Tone: protective, steady, warm.' },
  platonic:   { label: 'Платоника',    color: '#00c49a', deep: '#006655', icon: 'fa-dove',                desc: 'Духовная близость и взаимопонимание без физики.',
    genGuide: 'Deep spiritual and intellectual closeness WITHOUT physical desire. Patterns: profound mutual understanding, soul-level conversations, shared values and ideas, the calm intimacy of two minds meeting. Milestones: mutual revelations, being truly "seen", intellectual or creative communion. Tone: serene, profound, cerebral.' },
  rival:      { label: 'Соперник',     color: '#2979ff', deep: '#003a99', icon: 'fa-hand-fist',           desc: 'Уважение через конкуренцию. Напряжённая динамика.',
    genGuide: 'Respect forged through competition. Patterns: challenges, taunts, grudging admiration, pushing each other to improve, crackling tension. Affection shows up as wanting the other at their best. Milestones: earning acknowledgment, a hard-won truce, fighting side by side, the rival admitting the player matters. Tone: charged, competitive, prideful.' },
  obsession:  { label: 'Одержимость',  color: '#a855f7', deep: '#5c00b0', icon: 'fa-heart-circle-bolt',   desc: 'Всепоглощающая фиксация. Тёмная, болезненная привязанность.',
    genGuide: 'An unhealthy fixation, distinct from trust and reciprocal love. Portray its established possessiveness, jealousy or fear of abandonment in character without treating them as proof of consent or affection. Positive progress means improved regard, respect or reduced harmful antagonism, never escalating control or deeper obsession. No forced reciprocation or automatic romance.' },
  hostile:    { label: 'Ненависть',    color: '#2e8b00', deep: '#050f00', icon: 'fa-heart-crack',         desc: 'Открытая ненависть и враждебность. Перевёрнутое сердце — символ ненависти.',
    genGuide: 'Established hatred and antagonism rooted in actual history. Positive progress ALWAYS means improved regard: reduced hostility, earned restraint, recognition or a possible truce. Deepening hatred, cruelty or fixation is negative progress. Improvement does not imply attraction, forgiveness, romantic intimacy or automatic violence. Preserve character-specific reasons and unresolved barriers.' },
  ...EXTRA_RELATION_TYPES,
};

// ─── Фабрика данных любви ─────────────────────────────────────────────────────
export const mkLoveData = () => ({
  score:0,maxScore:100,relationType:'neutral',scoreLog:[],
  _autoBigCD:0,_msgSnapshots:[],groupNpcs:[]
});

// ─── Аксессоры ────────────────────────────────────────────────────────────────
export const cfg = () => extension_settings[EXT_NAME];

export function toast(type, msg) {
  try { if (typeof toastr !== 'undefined') toastr[type]?.(tr(msg), 'Love Score', { timeOut: 4500, positionClass: 'toast-top-center' }); } catch {}
}

export function getChatId() {
  try { const x = SillyTavern?.getContext?.() ?? {}; return x.chatId ?? x.chat_metadata?.chat_id ?? '__global__'; }
  catch { return '__global__'; }
}

// ─── Профили персонажей ──────────────────────────────────────────────────────
// ─── Нативные группы таверны ─────────────────────────────────────────────────
export function getNativeGroup() {
  try {
    const x = SillyTavern?.getContext?.() ?? {};
    if (!x.groupId) return null;
    const g = (x.groups || []).find(g => String(g.id) === String(x.groupId)); if (!g) return null;
    const off = new Set(g.disabled_members || []);
    const members = (g.members || []).filter(a => !off.has(a)).map(a => {
      const ch = (x.characters || []).find(c => c.avatar === a);
      return ch ? { name: ch.name, avatar: a } : null;
    }).filter(Boolean);
    return { id: g.id, members };
  } catch { return null; }
}

const _lc = v => String(v || '').trim().toLowerCase();
export function npcMatches(n, name, avatar) {
  if(avatar&&n.avatar)return n.avatar===avatar;
  return !!(name&&(_lc(n.name)===_lc(name)||_lc(n.nameEn)===_lc(name)));
}

// Identity: a native card is identified by its avatar filename, never by a
// display name when two cards share that name. Legacy entries may be adopted only
// when both the roster name and the unbound saved entry are unambiguous.
export function findNativeNpc(npcs,members,name,avatar){
  const cards=Array.isArray(members)?members:[];
  const list=Array.isArray(npcs)?npcs:[];
  if(avatar){
    if(!cards.some(m=>m.avatar===avatar))return null;
    const matches=list.filter(n=>n.avatar===avatar);
    return matches.length===1?matches[0]:null;
  }
  const matches=cards.filter(m=>_lc(m.name)===_lc(name));
  if(!name||matches.length!==1)return null;
  const found=list.filter(n=>n.avatar===matches[0].avatar);
  return found.length===1?found[0]:null;
}
export function findNamedNpc(npcs,name){
  if(!String(name||'').trim())return null;
  const matches=(npcs||[]).filter(n=>npcMatches(n,name));
  return matches.length===1?matches[0]:null;
}
// Авто-ростер: участники нативной группы становятся NPC со своим счётом.
// Вышедших из группы не удаляем — данные не теряем. Возвращает true, если что-то добавили.
export function syncGroupRoster(d) {
  const g = getNativeGroup(); if (!g) return false;
  if (!d.groupNpcs) d.groupNpcs = [];
  let changed = false;
  for (const m of g.members) {
    const exact=d.groupNpcs.filter(n=>n.avatar===m.avatar);
    if(exact.length)continue;
    const legacy=d.groupNpcs.filter(n=>!n.avatar&&npcMatches(n,m.name));
    if(legacy.length===1&&g.members.filter(x=>_lc(x.name)===_lc(m.name)).length===1){
      legacy[0].avatar=m.avatar;changed=true;continue;
    }
    d.groupNpcs.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: m.name, nameEn: m.name,
      relationType: 'neutral', score: 0, maxScore: d.maxScore || 100, avatarUrl: '', description: '', avatar: m.avatar, auto: true });
    changed = true;
  }
  if(d.groupNpcs.length)ensureAliases(d);
  return changed;
}

export function ensureLDFields(d) {
  if(!Array.isArray(d.scoreLog))d.scoreLog=[];
  if(d.maxScore==null)d.maxScore=100;
  if(!d.relationType)d.relationType='neutral';
  if(d._autoBigCD==null)d._autoBigCD=0;
  if(!Array.isArray(d._msgSnapshots))d._msgSnapshots=[];
  if(!Array.isArray(d.groupNpcs))d.groupNpcs=[];
  if(d.groupNpcs.length)ensureAliases(d);
  return d;
}

// ─── Снимки состояния «до сообщения» (откат при свайпе/рероле, удалении, ветвлении) ─
// Снимок берётся ДО обработки сообщения, поэтому его восстановление возвращает счёт
// и все «включившиеся» эффекты (майлстоны, шрамы, тип, маршрут, стрик, импульс, NPC)
// к виду «как было до этого поста».
//
// В снимок кладётся ТОЛЬКО рантайм: скаляры + компактные слепки статусов
// (порог→done, id→healed, id→счёт NPC). Пользовательские данные — тексты событий,
// имена/описания/аватары NPC, сами шрамы — не копируются: иначе откат свайпа
// отменял бы правки, сделанные человеком уже после поста.
export const SNAP_SCALARS = ['score','_autoBigCD','relationType',...LIVING_RUNTIME];

// Глубина истории снимков на чат (на сколько сообщений можно откатиться).
export const SNAP_CAP = 20;

// Глубина лога изменений счёта на чат (для «Истории»).
export const LOG_CAP = 250;

// Текущий массив сообщений таверны.
export function getChat() {
  try { return (typeof SillyTavern?.getContext === 'function' ? SillyTavern.getContext().chat : window.chat) || []; }
  catch { return window.chat || []; }
}

// Сколько ответов ИИ уже было в чате — грубая, но надёжная мера «сколько реально
// прожито», не зависящая от того, как быстро скачет сам счёт. Используется гейтом
// темпа майлстоунов (см. buildPrompt / milestoneMinMsgs).
export function getAiMsgCount() {
  return getChat().filter(m => m && !m.is_user).length;
}

// Лёгкий «отпечаток» сообщения — отличить прежнее сообщение от пропавшего/сместившегося.
// send_date переживает редактирование текста (в отличие от длины).
export function msgFp(m) {
  if (!m) return '';
  return (m.is_user ? 'u' : 'a') + ':' + (m.send_date ?? ('L' + (m.mes || '').length));
}

export function takeMsgSnapshot(d, c) {
  const snap = {};
  for (const k of SNAP_SCALARS) snap[k] = structuredClone(d[k] ?? null);
  // История счёта: записи всегда добавляются в начало, поэтому хватает её длины.
  snap.logLen     = (d.scoreLog   || []).length;
  snap.groupNpcs  = (d.groupNpcs  || []).map(n => ({ id: n.id, score: n.score, relationType: n.relationType, _autoBigCD:n._autoBigCD??0,...livingSnapshot(n) }));
  return snap;
}

// Снимки старого формата (полные клоны массивов) продолжают работать — отличаем
// их по полям, которых в компактном слепке нет.
const _isFullNpcs  = a => a.some(x => x && x.name        !== undefined);

export function restoreMsgSnapshot(d, c, snap) {
  for (const k of SNAP_SCALARS) if (k in snap) d[k] = structuredClone(snap[k]);

  if (Array.isArray(snap.scoreLog))            d.scoreLog = structuredClone(snap.scoreLog);   // старый формат
  else if (typeof snap.logLen === 'number') {
    // Записи всегда добавляются в начало, значит «до поста» — это хвост нужной
    // длины. Всё, что появилось сверху, снимаем — кроме ручных записей: их
    // человек сделал уже после поста, и откат их отменять не должен.
    const log  = d.scoreLog || [];
    const at   = Math.max(0, log.length - snap.logLen);
    d.scoreLog = log.slice(0, at).filter(e => e && e.manual).concat(log.slice(at));
  }

  // NPC: откатываем только счёт и тип у тех, кто был в снимке. Имена, описания,
  // аватары и добавленные позже NPC не трогаем.
  if (Array.isArray(snap.groupNpcs)) {
    {
      const was = new Map(snap.groupNpcs.map(n => [n.id, n]));
      (d.groupNpcs || []).forEach(n => {
        const w = was.get(n.id);
        if (w) { n.score = w.score; n.relationType = w.relationType; if('_autoBigCD'in w)n._autoBigCD=w._autoBigCD; restoreLiving(n,w); }
      });
    }
  }

}

// Полный слепок изменяемого состояния — для КОРОТКОГО круга «отложить → вернуть»
// в памяти (см. onSwipeGenerationStart). В отличие от снимка сообщения хранит всё
// целиком, поэтому возврат ничего не теряет. В настройки не пишется.
const FULL_KEYS = [...SNAP_SCALARS, 'scoreLog', 'groupNpcs'];
export function takeFullState(d) {
  const b = {};
  for (const k of FULL_KEYS) b[k] = structuredClone(d[k] ?? null);
  return b;
}
export function restoreFullState(d, b) {
  for (const k of FULL_KEYS) if (k in b) d[k] = structuredClone(b[k]);
}

// ─── Переякоривание снимков после ручной правки ───────────────────────────────
// Снимок — это «состояние до поста». Когда человек правит счёт, тип, события,
// шрамы или NPC уже ПОСЛЕ поста, база устаревает, и откат свайпа/удаления вернул
// бы его правку назад. Патч точечно переносит правку во все снимки, чтобы они
// остались корректной базой. Поддерживает и снимки старого формата.
// patch: { score, clearLog, relationType, set, milestone:{threshold,done},
//          milestonesAll, scarDrop, scarHealed:{id,healed}, npcsFromCurrent }
export function reanchorSnapshots(d, patch = {}) {
  for (const e of d._msgSnapshots || []) {
    const s = e?.snap; if (!s) continue;
    if (patch.score)    s.score = roundScore((s.score || 0) + patch.score);
    if (patch.clearLog) { if (typeof s.logLen === 'number') s.logLen = 0; if (Array.isArray(s.scoreLog)) s.scoreLog = []; }
    if (patch.relationType) s.relationType = patch.relationType;
    if (patch.set) Object.assign(s, patch.set);
    // Панель NPC — целиком ручная зона: после правки текущее состояние и есть база.
    if (patch.npcsFromCurrent && Array.isArray(s.groupNpcs) && !_isFullNpcs(s.groupNpcs))
      s.groupNpcs = (d.groupNpcs || []).map(n => ({ id: n.id, score: n.score, relationType: n.relationType, _autoBigCD:n._autoBigCD??0,...livingSnapshot(n) }));
  }
}

export function chatLoveData() {
  const c = cfg();
  if (!c.chatLoveData) c.chatLoveData = {};
  const id = getChatId();
  if (!c.chatLoveData[id]) {
    const inherited = inheritBranchData(c, id);   // ветка чата наследует счёт родителя
    if (inherited) {
      c.chatLoveData[id] = inherited;
    } else {
      const fresh = mkLoveData();
      fresh.maxScore = Math.max(1, parseInt(c.maxScore, 10) || fresh.maxScore);   // новый чат наследует настроенный максимум
      c.chatLoveData[id] = fresh;
    }
  }
  return ensureLDFields(c.chatLoveData[id]);
}

// ─── Наследование love-данных при ветвлении чата (Create Branch) ──────────────
// У ветки в метаданных лежит main_chat — имя родительского чата (== ключ его
// love-данных). Без этого ветка получала бы пустой счёт (0) и всё «пропадало».
// Копируем состояние родителя и усекаем до точки ветвления.
function inheritBranchData(c, id) {
  try {
    const parentId = chat_metadata?.main_chat;
    if (!parentId || parentId === id) return null;
    const parent = c.chatLoveData?.[parentId];
    if (!parent) return null;
    const copy = structuredClone(parent);
    trimToBranchPoint(copy, c);
    return copy;
  } catch { return null; }
}

// Ветка = родитель, усечённый до N сообщений. Если точка ветвления попадает в
// сохранённую историю снимков — откатываем счёт/эффекты ровно к ней; если ветвление
// раньше истории (или истории нет) — оставляем текущее состояние родителя как есть
// (данные сохраняются, а первый же ответ в ветке заново заякорит счёт по тегу AI).
function trimToBranchPoint(d, c) {
  const stack = (d._msgSnapshots || []).slice().sort((a, b) => a.idx - b.idx);
  d._msgSnapshots = [];                         // ветка ведёт свою историю снимков с нуля
  if (!stack.length) return;
  const chat = getChat();
  const len = chat.length;                      // длина ветки = точка ветвления
  if (!len || stack[0].idx > len) return;       // ветвление раньше истории — данные родителя как есть
  for (let i = 0; i < stack.length; i++) {
    const e = stack[i];
    if (e.idx >= len || msgFp(chat[e.idx]) !== e.key) { restoreMsgSnapshot(d, c, e.snap); return; }
  }
}

export function loveData() { return chatLoveData(); }

// ─── Чистка нетронутых записей ───────────────────────────────────────────────
// Запись love-данных заводится при простом открытии чата, даже если счёт там
// никогда не вёлся, и такие записи копятся сотнями в settings.json. Удаляем
// только те, что дословно совпадают с дефолтом: нулевой счёт, пустые история,
// шрамы, NPC, маршруты и снимки, нетронутые правила, шкала и события. Всё, чего
// человек хоть раз коснулся, остаётся. Текущий чат не трогаем.
// Never auto-prune old or configured records, even if their visible score is zero.
function isPristineChatData(d) {
  if(!d||typeof d!=='object')return false;
  const fresh=mkLoveData();
  if(Object.keys(d).some(k=>!Object.hasOwn(fresh,k)))return false;
  return (d.score??0)===0&&(d.maxScore??100)===100&&
    (!d.relationType||d.relationType==='neutral')&&!(d._autoBigCD||0)&&
    !(d.scoreLog||[]).length&&!(d.groupNpcs||[]).length&&!(d._msgSnapshots||[]).length;
}

export function pruneEmptyChatData() {
  const c = cfg();
  const store = c?.chatLoveData; if (!store) return 0;
  const cur = getChatId();
  let removed = 0;
  for (const [id, d] of Object.entries(store)) {
    if (id === cur || !d) continue;
    if (isPristineChatData(d)) { delete store[id]; removed++; }
  }
  return removed;
}

// ─── Ручной обзор хранилища ────────────────────────────────────────────────
// Список всех записей chatLoveData (кроме текущего чата) со сводкой для UI:
// сколько там реально записано и сколько это занимает места. Сортировка —
// от самых «тяжёлых» записей к лёгким, чтобы в первую очередь показать то,
// что реально стоит почистить.
export function getChatStorageEntries() {
  const c = cfg();
  const store = c?.chatLoveData; if (!store) return [];
  const cur = getChatId();
  return Object.entries(store)
    .filter(([id, d]) => id !== cur && d)
    .map(([id, d]) => ({
      id,
      score: roundScore(d.score || 0),
      maxScore: d.maxScore || 100,
      relationType: d.relationType || 'neutral',
      logCount: (d.scoreLog   || []).length,
      scarsCount: (d.scars     || []).length,
      npcCount: (d.groupNpcs || []).length,
      routesCount: (d.routes  || []).length,
      pristine: isPristineChatData(d),
      sizeBytes: JSON.stringify(d).length,
    }))
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
}

// Удалить конкретные записи по id (текущий чат трогать нельзя — пропускаем).
export function deleteChatDataEntries(ids) {
  const c = cfg();
  const store = c?.chatLoveData; if (!store) return 0;
  const cur = getChatId();
  let removed = 0;
  for (const id of (ids || [])) {
    if (id === cur) continue;
    if (store[id]) { delete store[id]; removed++; }
  }
  return removed;
}

// ─── Утилиты ──────────────────────────────────────────────────────────────────
export function escHtml(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Округление счёта до 1 знака (hardcore оперирует дробями вроде +0.5)
export function roundScore(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

// Отображение счёта: целые — как есть, дробные — с одним знаком
export function fmtScore(n) {
  const r = roundScore(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

// manual = запись сделана человеком из панели, а не разбором тегов поста. Такие
// записи переживают откат свайпа/удаления (см. restoreMsgSnapshot).
export function addToLog(d, delta, reason, manual = false, npc = null) {
  if (!d.scoreLog) d.scoreLog = [];
  const sign = delta >= 0 ? '+' : '';
  d.scoreLog.unshift({
    delta, sign: sign + delta, reason: reason || '',
    score: roundScore(npc ? npc.score : d.score),
    ...(npc ? { npcId: String(npc.id), npcName: String(npc.name || 'NPC') } : {}),                                                  // счёт ПОСЛЕ изменения — для истории/экспорта
    date: new Date().toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }),
    ...(manual ? { manual: true } : {}),
  });
  if (d.scoreLog.length > LOG_CAP) d.scoreLog.length = LOG_CAP;
}

// ─── Тренд и история (реконструкция из scoreLog) ──────────────────────────────
export function getTrend(d) {
  const log = (d.scoreLog || []).filter(e => !e.npcId);
  if (!log.length) return null;
  const recent = log.slice(0, 3).reduce((a, e) => a + (e.delta || 0), 0);
  return recent > 0 ? 1 : recent < 0 ? -1 : 0;
}

export function getScoreHistory(d, max = 14) {
  const log = (d.scoreLog || []).filter(e => !e.npcId);
  const pts = [roundScore(d.score)];
  let cur = d.score;
  for (let i = 0; i < log.length && pts.length <= max; i++) {
    cur = roundScore(cur - (log[i].delta || 0));
    pts.push(cur);
  }
  return pts.reverse();   // от старых к новым
}
