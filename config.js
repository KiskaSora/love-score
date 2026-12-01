import { saveSettingsDebounced, chat_metadata } from '../../../../script.js';
import { extension_settings }    from '../../../extensions.js';
import { tr }                    from './i18n.js';
import { EXTRA_RELATION_TYPES } from './relationship-model.js';

// ─── Константы ────────────────────────────────────────────────────────────────
export const EXT_NAME   = 'love-score';
export const PROMPT_KEY = EXT_NAME + '_injection';
export const MIN_SCORE  = -100;

// ─── Настройки по умолчанию ───────────────────────────────────────────────────
export const defaultSettings = {
  autoSlowBurn: true, autoSlowBurnPace: 'slow', autoReviewInterval: 15, autoScoreMode: 'tags',
  isEnabled: true, maxScore: 100, gradualProgression: true,
  // ── Hardcore-режим ──
  hardcoreMode: false,          // главный флаг режима
  hardcorePositiveCap: 0.5,     // макс. прирост за один ответ («труд»)
  hardcoreNegativeMult: 2.0,    // множитель штрафов (ошибки бьют больнее)
  hardcoreDecayEnabled: true,   // очки «остывают» при простое
  hardcoreDecayPerStep: 0.3,    // на сколько остывают за один шаг decay
  hardcoreDecayInterval: 3,     // через сколько ходов без прогресса срабатывает decay
  hardcoreBreakthroughCD: 10,   // кулдаун breakthrough в сообщениях
  // ── Холодный старт ──
  coldStartEnabled: false,      // новые чаты начинаются в минусе
  coldStartScore: -30,          // стартовое значение (стена недоверия)
  // ── Шрамы ──
  scarsEnabled: false,          // память о крупных обидах
  scarThreshold: 10,            // падение на сколько и больше оставляет шрам
  scarHealMargin: 30,           // на сколько выше точки обиды нужно подняться, чтобы зажил (0 = навсегда)
  // ── Отображение ──
  showTrend: true,              // стрелка направления у сердечка
  showSparkline: true,          // мини-график истории очков
  openOnDblClick: true,         // двойной тап/клик по сердечку открывает панель (ПК и телефон)
  // ── Подача инжекта ──
  hideRules: false,             // не показывать боту правила/дельты/майлстоны — только поведение и счёт
  injectTone: 'strict',         // тон инжекта: 'strict' | 'hints' | 'monologue'
  injectDepth: 0,               // глубина инжекта в чате (IN_CHAT): 0 = вплотную к ответу; выше = дальше вверх по истории (слабее фиксация reasoning-моделей)
  scoreReason: true,            // AI добавляет короткое обоснование в тег [LOVE_SCORE:X:причина] — пишется в лог истории
  restoreStreamTag: true,       // если тег был виден при стриминге, а в итоговом посте пропал (trim/regex) — вернуть его из стрима
  injectRole: 'system',         // роль сообщения-инжекта: 'system' | 'user' | 'assistant' (часть моделей/пресетов лучше слушается user)
  quietScoring: true,           // подсчёт — «тихая» служебная операция: не размышлять/не считать вслух в reasoning, тег только в конце видимого ответа
  // ── Streak и импульс события ──
  streakEnabled: true,          // серия положительных ответов даёт бонус
  streakNeeded: 3,              // сколько подряд плюсовых ответов активируют стрик
  streakMult: 1.5,             // множитель к следующему приросту (обычный режим)
  momentumEnabled: true,        // эхо после крупного сдвига
  momentumThreshold: 8,         // |дельта| от которой включается импульс
  momentumTurns: 2,             // сколько ходов держится заметка в промпте
  // ── Маршруты и соперник ──
  arcsEnabled: false,           // [legacy] деление истории на нарративные арки (мигрирует в routesEnabled)
  routesEnabled: false,         // ветки развития по типу отношений
  rivalEnabled: false,          // [legacy] одиночный соперник (мигрирует в NPC с isRival)
  rivalPressure: 0.5,           // дефолтное давление соперника на счёт за каждый его +1
  widgetPos: null, widgetSize: 64, heartStyle: 'svg', appearancePalette: 'pastel', widgetGlow: true, widgetVisible: true, dashboardHeart: true,
  lastCheckedMessageId: null, chatLoveData: {},
  genProfileId: '', genLang: 'ru', genUserNotes: '',
  genScope: { changes: true, positiveRanges: true, negativeRanges: true, milestones: true, suggestedMax: true },
  chatAnalysisMsgCount: 20,
  milestoneMinMsgs: 6,          // событие не чаще раза в N ответов ИИ (0 = без гейта)
  stripOldTags: true,           // вырезать теги из старых постов в исходящем промпте
  keepTagMsgs: 3,               // сколько последних постов оставить с тегами (как образец)
  scaleCompact: false,          // слать боту только соседние диапазоны шкалы, а не все сразу
  presets: [],
  autoSuggestEnabled: false,
  autoSuggestInterval: 20,
  _autoSuggestMsgCounter: 0,
  groupMode: false,
  groupNpcs: [],
  genLorebookEntryIds: [],
  genUseCard: true,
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
  score: 0, maxScore: 100, relationType: 'neutral', scoreLog: [],
  // ── Hardcore runtime (per-chat) ──
  _hcStaleCounter: 0,           // ходов подряд без положительного прогресса
  _hcBreakthroughCD: 0,         // оставшийся кулдаун breakthrough
  _autoBigCD: 0,                // авто-слоубёрн (теги): ответов до следующего крупного поворота
  _coldStarted: false,          // чат начался с «холодного старта» (стена недоверия)
  _streakCount: 0,              // подряд идущих положительных ответов
  _momentumTurns: 0,            // сколько ходов ещё держится импульс события
  _momentumDir: 0,             // направление импульса: 1 рост, -1 падение
  _msgSnapshots: [],            // стек снимков «до сообщения» по индексам — откат при рероле/свайпе и удалении
  arcs: [],                     // [legacy] нарративные арки: { id, name, min, max, description }
  routes: [],                   // маршруты-ветки: { id, name, relationType, description }
  _currentRoute: null,          // id текущего маршрута (по типу отношений)
  rival: null,                  // [legacy] одиночный соперник — мигрирует в groupNpcs
  groupNpcs: [],                // окружение: NPC, среди них могут быть соперники (isRival)
  scars: [],                    // шрамы: { id, text, atScore, delta, date, healed }
  _lastMilestoneAiMsgIdx: -1,   // на каком по счёту ответе ИИ сработал последний майлстоун (-1 = ещё не срабатывал) — гейт темпа
  scoreChanges: [
    { delta: 1,   description: '' }, { delta: 2,   description: '' },
    { delta: -1,  description: '' }, { delta: -2,  description: '' },
    { delta: -5,  description: '' }, { delta: -10, description: '' }
  ],
  scaleInterpretations: [
    { min: 0,    max: 10,  description: '' }, { min: 11, max: 30,  description: '' },
    { min: 31,   max: 50,  description: '' }, { min: 51, max: 70,  description: '' },
    { min: 71,   max: 85,  description: '' }, { min: 86, max: 95,  description: '' },
    { min: 96,   max: 100, description: '' },
    { min: -30,  max: -1,  description: '' }, { min: -70, max: -31, description: '' },
    { min: -100, max: -71, description: '' }
  ],
  milestones: [
    { threshold: 15, description: 'Сделай комплимент или небольшой знак внимания.', done: false },
    { threshold: 30, description: 'Предложи встретиться или провести время вместе.', done: false },
    { threshold: 50, description: 'Сделай подарок или особый жест.',                done: false },
    { threshold: 65, description: 'Впервые открыто признайся в чувствах.',          done: false },
    { threshold: 80, description: 'Заговори о серьёзных отношениях.',               done: false },
    { threshold: 90, description: 'Сделай предложение руки и сердца.',              done: false },
    { threshold: 97, description: 'Заговори о совместном будущем.',                 done: false }
  ]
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
// Ключ — файл аватара карточки (стабилен при переименовании). В группах профиля нет.
export function getCharKey() {
  try {
    const x = SillyTavern?.getContext?.() ?? {};
    if (x.groupId) return null;
    return x.characters?.[x.characterId]?.avatar || null;
  } catch { return null; }
}
export function getCharName() {
  try { const x = SillyTavern?.getContext?.() ?? {}; return x.characters?.[x.characterId]?.name || ''; }
  catch { return ''; }
}
export function getCharProfile() {
  const k = getCharKey();
  return k ? (cfg().characterProfiles?.[k] || null) : null;
}
function applyCharProfileToFresh(fresh) {
  const prof = getCharProfile(); if (!prof) return;
  const cl = v => JSON.parse(JSON.stringify(v || []));
  if (prof.scoreChanges?.length)         fresh.scoreChanges         = cl(prof.scoreChanges);
  if (prof.scaleInterpretations?.length) fresh.scaleInterpretations = cl(prof.scaleInterpretations);
  if (prof.milestones?.length)           fresh.milestones           = cl(prof.milestones).map(m => ({ ...m, done: false }));
  if (prof.maxScore)                     fresh.maxScore             = Math.max(1, parseInt(prof.maxScore, 10) || fresh.maxScore);
}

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
  return changed;
}

export function ensureLDFields(d) {
  const mk = mkLoveData();
  if (!d.scoreChanges)         d.scoreChanges         = mk.scoreChanges;
  if (!d.scaleInterpretations) d.scaleInterpretations = mk.scaleInterpretations;
  if (!d.milestones)           d.milestones           = mk.milestones;
  if (!d.scoreLog)             d.scoreLog             = [];
  if (d.maxScore == null)      d.maxScore             = mk.maxScore;
  if (!d.relationType)         d.relationType         = 'neutral';
  if (d._hcStaleCounter == null)   d._hcStaleCounter   = 0;
  if (d._hcBreakthroughCD == null) d._hcBreakthroughCD = 0;
  if (d._autoBigCD == null)        d._autoBigCD        = 0;
  if (d._coldStarted == null)      d._coldStarted      = false;
  if (d._streakCount == null)      d._streakCount      = 0;
  if (d._momentumTurns == null)    d._momentumTurns    = 0;
  if (d._momentumDir == null)      d._momentumDir      = 0;
  if (!Array.isArray(d._msgSnapshots)) d._msgSnapshots    = [];
  if (!d.arcs)                     d.arcs              = [];
  if (!d.routes)                   d.routes            = [];
  if (d._currentRoute === undefined) d._currentRoute   = null;
  if (d.rival === undefined)       d.rival             = null;
  if (!d.groupNpcs)                d.groupNpcs         = [];
  if (!d.scars)                    d.scars             = [];
  if (d._lastMilestoneAiMsgIdx === undefined) d._lastMilestoneAiMsgIdx = -1;

  // ── Миграция: арки (по диапазону счёта) → маршруты (по типу отношений) ──
  if (!d._routesMigrated) {
    if ((d.arcs || []).length && !d.routes.length)
      d.routes = d.arcs.map(a => ({ id: a.id, name: a.name || '', relationType: 'romance', description: a.description || '' }));
    // правила: условие по арке → условие по маршруту (id сохранён при миграции)
    (d.scoreChanges || []).forEach(r => { if (r.arc && !r.route) { r.route = r.arc; delete r.arc; } });
    d._routesMigrated = true;
  }

  // ── NPC: поля соперника по умолчанию ──
  (d.groupNpcs || []).forEach(n => { if (n.isRival == null) n.isRival = false; if (n.pressure == null) n.pressure = (cfg().rivalPressure ?? 0.5); });

  // ── Миграция: одиночный соперник → NPC окружения с флагом isRival ──
  if (!d._rivalMigrated) {
    if (d.rival && (d.rival.name || '').trim()) {
      d.groupNpcs.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        name: d.rival.name, nameEn: d.rival.name, relationType: 'rival',
        score: d.rival.score || 0, maxScore: d.maxScore || 100, avatarUrl: '',
        description: d.rival.note || '', isRival: true, pressure: (cfg().rivalPressure ?? 0.5)
      });
      cfg().groupMode = true; // соперник теперь живёт в окружении — включаем режим
    }
    d.rival = null;
    d._rivalMigrated = true;
  }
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
export const SNAP_SCALARS = ['score','_coldStarted','_hcStaleCounter','_hcBreakthroughCD','_autoBigCD',
  '_streakCount','_momentumTurns','_momentumDir','relationType','_currentRoute','_lastMilestoneAiMsgIdx'];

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
  snap.milestones = (d.milestones || []).map(m => ({ threshold: m.threshold, done: !!m.done }));
  snap.scars      = (d.scars      || []).map(s => ({ id: s.id, healed: !!s.healed }));
  snap.groupNpcs  = (d.groupNpcs  || []).map(n => ({ id: n.id, score: n.score, relationType: n.relationType, _autoBigCD:n._autoBigCD??0 }));
  snap._autoSuggestMsgCounter = c._autoSuggestMsgCounter || 0;
  return snap;
}

// Снимки старого формата (полные клоны массивов) продолжают работать — отличаем
// их по полям, которых в компактном слепке нет.
const _isFullMiles = a => a.some(x => x && x.description !== undefined);
const _isFullScars = a => a.some(x => x && x.text        !== undefined);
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

  // События: возвращаем только флаг done и только тем, что снимок знал.
  // Добавленные после поста события и их статусы остаются нетронутыми.
  if (Array.isArray(snap.milestones)) {
    if (_isFullMiles(snap.milestones)) d.milestones = structuredClone(snap.milestones);
    else {
      const was = new Map(snap.milestones.map(m => [m.threshold, !!m.done]));
      (d.milestones || []).forEach(m => { if (was.has(m.threshold)) m.done = was.get(m.threshold); });
    }
  }

  // Шрамы: снимаем те, что появились из тегов отката; записанные вручную живут дальше.
  if (Array.isArray(snap.scars)) {
    if (_isFullScars(snap.scars)) d.scars = structuredClone(snap.scars);
    else {
      const was = new Map(snap.scars.map(s => [s.id, !!s.healed]));
      d.scars = (d.scars || []).filter(s => was.has(s.id) || s.manual);
      d.scars.forEach(s => { if (was.has(s.id)) s.healed = was.get(s.id); });
    }
  }

  // NPC: откатываем только счёт и тип у тех, кто был в снимке. Имена, описания,
  // аватары и добавленные позже NPC не трогаем.
  if (Array.isArray(snap.groupNpcs)) {
    if (_isFullNpcs(snap.groupNpcs)) d.groupNpcs = structuredClone(snap.groupNpcs);
    else {
      const was = new Map(snap.groupNpcs.map(n => [n.id, n]));
      (d.groupNpcs || []).forEach(n => {
        const w = was.get(n.id);
        if (w) { n.score = w.score; n.relationType = w.relationType; if('_autoBigCD'in w)n._autoBigCD=w._autoBigCD; }
      });
    }
  }

  c._autoSuggestMsgCounter = snap._autoSuggestMsgCounter || 0;
}

// Полный слепок изменяемого состояния — для КОРОТКОГО круга «отложить → вернуть»
// в памяти (см. onSwipeGenerationStart). В отличие от снимка сообщения хранит всё
// целиком, поэтому возврат ничего не теряет. В настройки не пишется.
const FULL_KEYS = [...SNAP_SCALARS, 'scoreLog', 'scars', 'milestones', 'groupNpcs'];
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
    if (patch.milestone) {
      const m = (s.milestones || []).find(x => x.threshold === patch.milestone.threshold);
      if (m) m.done = !!patch.milestone.done;
    }
    if (patch.milestonesAll !== undefined) (s.milestones || []).forEach(m => { m.done = !!patch.milestonesAll; });
    if (patch.scarDrop)   s.scars = (s.scars || []).filter(x => x.id !== patch.scarDrop);
    if (patch.scarHealed) {
      const sc = (s.scars || []).find(x => x.id === patch.scarHealed.id);
      if (sc) sc.healed = !!patch.scarHealed.healed;
    }
    // Панель NPC — целиком ручная зона: после правки текущее состояние и есть база.
    if (patch.npcsFromCurrent && Array.isArray(s.groupNpcs) && !_isFullNpcs(s.groupNpcs))
      s.groupNpcs = (d.groupNpcs || []).map(n => ({ id: n.id, score: n.score, relationType: n.relationType, _autoBigCD:n._autoBigCD??0 }));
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
      if (c.coldStartEnabled) {
        fresh.score = Math.max(MIN_SCORE, Math.min(0, c.coldStartScore ?? -30));
        fresh._coldStarted = true;
      }
      applyCharProfileToFresh(fresh);   // профиль персонажа (если есть) заменяет дефолтные правила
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
function isPristineChatData(d, defMiles) {
  if (d.relationshipContext || d._autoBaseline || d._autoProfile || d._autoStartNote || d._groupDiary?.length || d._groupAuto?.enabled || d._initiative?.enabled || d._heartMemoryEnabled===false || d._heartMemoryOverrides?.length) return false;
  return (d.score ?? 0) === 0 &&
    !(d.scoreLog      || []).length && !(d.scars || []).length &&
    !(d.groupNpcs     || []).length && !(d.routes || []).length && !(d.arcs || []).length &&
    !(d._msgSnapshots || []).length &&
    (!d.relationType || d.relationType === 'neutral') &&
    !(d.scoreChanges         || []).some(x => (x.description || '').trim()) &&
    !(d.scaleInterpretations || []).some(x => (x.description || '').trim()) &&
    JSON.stringify(d.milestones || []) === defMiles;
}

export function pruneEmptyChatData() {
  const c = cfg();
  const store = c?.chatLoveData; if (!store) return 0;
  const defMiles = JSON.stringify(mkLoveData().milestones);
  const cur = getChatId();
  let removed = 0;
  for (const [id, d] of Object.entries(store)) {
    if (id === cur || !d) continue;
    if (isPristineChatData(d, defMiles)) { delete store[id]; removed++; }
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
  const defMiles = JSON.stringify(mkLoveData().milestones);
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
      pristine: isPristineChatData(d, defMiles),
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

export function getActiveInterp() {
  const d = loveData();
  return (d.scaleInterpretations || []).find(ip => d.score >= ip.min && d.score <= ip.max) ?? null;
}

export function getPendingMilestones() {
  const d = loveData();
  return (d.milestones || []).filter(m => !m.done && d.score >= m.threshold);
}

// manual = запись сделана человеком из панели, а не разбором тегов поста. Такие
// записи переживают откат свайпа/удаления (см. restoreMsgSnapshot).
export function addToLog(d, delta, reason, manual = false) {
  if (!d.scoreLog) d.scoreLog = [];
  const sign = delta >= 0 ? '+' : '';
  d.scoreLog.unshift({
    delta, sign: sign + delta, reason: reason || '',
    score: roundScore(d.score),                                                  // счёт ПОСЛЕ изменения — для истории/экспорта
    date: new Date().toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }),
    ...(manual ? { manual: true } : {}),
  });
  if (d.scoreLog.length > LOG_CAP) d.scoreLog.length = LOG_CAP;
}

// ─── Тренд и история (реконструкция из scoreLog) ──────────────────────────────
export function getTrend(d) {
  const log = d.scoreLog || [];
  if (!log.length) return null;
  const recent = log.slice(0, 3).reduce((a, e) => a + (e.delta || 0), 0);
  return recent > 0 ? 1 : recent < 0 ? -1 : 0;
}

export function getScoreHistory(d, max = 14) {
  const log = d.scoreLog || [];
  const pts = [roundScore(d.score)];
  let cur = d.score;
  for (let i = 0; i < log.length && pts.length <= max; i++) {
    cur = roundScore(cur - (log[i].delta || 0));
    pts.push(cur);
  }
  return pts.reverse();   // от старых к новым
}

// ─── Арки и условные правила ──────────────────────────────────────────────────
// Активный маршрут — ветка, чей тип совпадает с текущим типом отношений
export function getCurrentRoute(d) {
  const routes = (d.routes || []).filter(r => r.name && r.name.trim());
  if (!routes.length) return null;
  const rt = d.relationType || 'neutral';
  return routes.find(r => r.relationType === rt) || null;
}

// Условие правила выполнено для данного счёта/маршрута?
export function ruleConditionMet(rule, score, routeId) {
  if (rule.minScore != null && score < rule.minScore) return false;
  if (rule.maxScore != null && score > rule.maxScore) return false;
  if (rule.route && rule.route !== routeId) return false;
  return true;
}

// Найти правило, чья дельта совпадает И условие выполнено (по счёту, к которому правило применяется)
export function findMatchingRule(d, delta, scoreForCheck) {
  const route = getCurrentRoute(d);
  const routeId = route ? route.id : null;
  return (d.scoreChanges || []).find(r =>
    r.delta === delta && (r.description || '').trim() && ruleConditionMet(r, scoreForCheck, routeId)
  );
}

// ─── Шрамы ────────────────────────────────────────────────────────────────────
export function getActiveScars(d) {
  return (d.scars || []).filter(s => !s.healed);
}

// manual = шрам записан человеком из панели, а не тегом поста. Пересчёт из чата
// такие шрамы не воспроизводит, поэтому он их сохраняет (см. recomputeFromChat).
export function addScar(d, text, delta, manual = false) {
  if (!d.scars) d.scars = [];
  d.scars.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    text: String(text || '').trim().slice(0, 120) || 'Глубокая обида',
    atScore: roundScore(d.score),
    delta: roundScore(delta || 0),
    date: new Date().toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    healed: false,
    manual: !!manual,
  });
  if (d.scars.length > 30) d.scars.length = 30;
  return d.scars[0];
}

