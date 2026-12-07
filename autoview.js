import { effectiveRelationship, relationshipLabel } from './relationship-model.js';
import { isPulse, pulseText, weather, setLivingMode, signalView, effectiveAgreement, pulseData } from './living-bonds.js';
import { livingModeHTML, LIVING_CSS } from './living-ui.js';
// Интерфейс автоматического слоубёрна: карточка режима, быстрый старт, «Профиль и память»,
// лента оценок, песочница, статус на сердечке, простой вид. Данные берёт из метаданных чата и настроек.
import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, chatLoveData, getChatId, getNativeGroup, toast, escHtml, RELATION_TYPES } from './config.js';
import { getConnectionProfiles, buildCharacterCardText, getCurrentCharacterCard, getLorebookTextForGen, npcAvatarSource } from './ai.js';
import { autoModeActive, forceAutoProfile, previewAutoReview, suggestMaxScore, getAutoReviewStatus, reviewGroupDiary, groupDiaryTargets, isGroupDiaryBusy, getGroupAutoStatus, configureGroupAuto } from './slowburn-observer.js';
import { latestReview, reviewedRecord, redact, reviewInterval, relationshipState, stepScoreCap, tagCaps, BIG_COOLDOWN, branchRecord, parseScoreTag, autoScoreSource, characterReply, groupDiaryStates, GROUP_DIARY_LIMIT, initiativeStatus, configureInitiative, heartMemoryEnabled, heartMemoryScope, changeHeartMemory, managedHeartMemories, runDiagnosticChecks } from './slowburn-core.js';
import { historyImportHTML, relationshipOverviewHTML, captureHistoryInput, handleHistoryAction, heartMemoryHTML, signalReportHTML } from './historyview.js';
import { relationshipSettingsHTML, captureRelationshipInput, changeRelationshipSelection, handleRelationshipAction } from './relationshipview.js';
import { autoStage, AUTO_STAGES, stagePoint } from './autostage.js';
import { refreshWidget, paletteHeartColor, applyAppearance, appearanceColors } from './heart.js';
import { updatePromptInjection, getCurrentInjection } from './prompt.js';
import { renderStoryCore, storyCoreClick, storyCoreChange, STORY_CORE_CSS } from './storycore.js';

const $id = id => document.getElementById(id);
const chatArr = () => { try { return SillyTavern.getContext().chat || []; } catch { return []; } };
const ico = (n, extra = '') => `<i class="fa-solid ${n}"${extra ? ` style="${extra}"` : ''}></i>`;
let _editing = false, _sandboxHtml = '', _status = { state: 'idle', text: '' }, _stTimer = null, _busy = {};
let _srcCache = { at: 0, len: 0 }, _maxHtml = '';

// ─── Разметка, которую вставляет ui.js ────────────────────────────────────────
export function autoCardHTML(c, hintsHtml = '') {
  return `<div class="ls-autocard">
    <div class="ls-autocard-top">
      <div class="ls-autocard-ic">${ico('fa-hourglass-half')}</div>
      <div class="ls-autocard-t"><strong>Развитие отношений</strong><small>Темп выбираешь ты</small></div>
    </div>
    <div id="ls-auto-blocked"></div>
    <div class="ls-development-options">
      <select id="ls-auto-pace" style="display:none"><option value="slow"${!['very_slow','balanced','fast','free'].includes(c.autoSlowBurnPace)?' selected':''}>Медленный</option><option value="very_slow"${c.autoSlowBurnPace==='very_slow'?' selected':''}>Очень медленный</option><option value="balanced"${c.autoSlowBurnPace==='balanced'?' selected':''}>Умеренный</option><option value="fast"${c.autoSlowBurnPace==='fast'?' selected':''}>Быстрый</option><option value="free"${c.autoSlowBurnPace==='free'?' selected':''}>Свободный</option></select>
      <div class="ls-seg" id="ls-score-seg"><button type="button" data-ls-act="scoremode" data-v="tags">Каждый ответ</button><button type="button" data-ls-act="scoremode" data-v="review">По пересмотру AI</button></div>
      <div class="ls-seg" id="ls-pace-seg"><button type="button" data-ls-act="pace" data-v="very_slow">Очень медленный</button><button type="button" data-ls-act="pace" data-v="slow">Медленный</button><button type="button" data-ls-act="pace" data-v="balanced">Умеренный</button><button type="button" data-ls-act="pace" data-v="fast">Быстрый</button><button type="button" data-ls-act="pace" data-v="free">Свободный</button></div>
      <div id="ls-pace-scale" class="ls-pace-scale"></div>
      <div class="ls-setup-row ls-solo-review-interval"><label for="ls-auto-interval">Пересмотр AI</label><select id="ls-auto-interval" class="ls-num-input"><option value="10">Раз в 10 ответов</option><option value="15">Раз в 15 ответов</option><option value="20">Раз в 20 ответов</option><option value="30">Раз в 30 ответов</option><option value="50">Раз в 50 ответов</option></select></div>
      <div class="ls-chips" id="ls-auto-chips"></div>
      <div class="ls-statusline" id="ls-auto-statusline"></div>
      <label class="checkbox_label" style="margin-top:8px"><input type="checkbox" id="ls-simple-view"><span>Простой вид: только главное</span></label>
      <details class="ls-adv"><summary>Если оценки не приходят</summary>
        <label class="checkbox_label" style="margin-top:6px"><input type="checkbox" id="ls-auto-prefill"><span>Префилл ответа</span></label>
        <div class="ls-hint">Запрос заканчивается началом JSON, модель его продолжает. Помогает, когда она отказывается или пишет лишнее. Если провайдер префилл не принимает, он отключится для него сам.</div>
        <label class="checkbox_label"><input type="checkbox" id="ls-auto-nothink"><span>Без размышлений</span></label>
        <div class="ls-hint">Просит модель не рассуждать и отвечать сразу, оценка выходит быстрее и дешевле. Не у всех провайдеров срабатывает: надёжнее выбрать в AI-профиле модель без режима «thinking».</div>
        <label class="checkbox_label"><input type="checkbox" id="ls-auto-figspaces"><span>Фигурные пробелы</span></label>
        <div class="ls-hint">Модель ставит особый пробел (U+2007) между словами в тексте оценки, расширение возвращает обычные.</div>
        <div class="ls-setup-row" style="margin-top:8px"><label for="ls-auto-timeout">Ждать ответ</label><select id="ls-auto-timeout" class="ls-num-input"><option value="45">45 с</option><option value="90">90 с</option><option value="180">180 с</option><option value="300">300 с</option></select></div>
        <div class="ls-hint">Для моделей, которые долго «размышляют».</div>
        <div class="ls-setup-row" style="margin-top:8px"><label for="ls-auto-tok-profile">Лимит ответа: профиль</label><input type="number" id="ls-auto-tok-profile" class="ls-num-input" min="200" max="16000" step="100" placeholder="3000"></div>
        <div class="ls-setup-row"><label for="ls-auto-tok-review">Лимит ответа: оценка</label><input type="number" id="ls-auto-tok-review" class="ls-num-input" min="200" max="16000" step="100" placeholder="2000"></div>
        <div class="ls-setup-row"><label for="ls-auto-tok-history">Лимит ответа: история</label><input type="number" id="ls-auto-tok-history" class="ls-num-input" min="200" max="16000" step="100" placeholder="3000"></div>
        <div class="ls-hint">Максимум токенов, которые модель может выдать за один запрос (рассуждения тоже считаются). Если видишь «ответ обрезан» — увеличь. Пусто — по умолчанию (в подсказке). От 200 до 16000.</div>
        <label class="checkbox_label"><input type="checkbox" id="ls-auto-retry"><span>Повторять с удвоенным лимитом, если ответ обрезан</span></label>
      </details>
      <details class="ls-adv"><summary>Как это работает</summary><div class="ls-hint">Очки не открывают близость. Число сообщений само по себе не начисляет баллы.</div>${hintsHtml}</details>
    </div>
  </div>`;
}
// Опасная зона во вкладке «Хранилище»: сбросить этот чат или удалить данные всех чатов
export function storageDangerHTML() {
  return `<div class="ls-danger"><div class="ls-section-title">${ico('fa-triangle-exclamation', 'color:#e8923a')} Удаление данных</div>
    <div class="ls-hint">Оба действия нельзя отменить. Каждое нужно нажать дважды.</div>
    <div class="ls-actions">
      <button type="button" class="menu_button" data-ls-act="wipe-chat">${ico('fa-eraser')} Сбросить этот чат</button>
      <button type="button" class="menu_button" data-ls-act="wipe-all">${ico('fa-trash-can')} Удалить данные всех чатов</button></div>
    <div class="ls-hint">«Сбросить этот чат»: очки, история, профиль и память этого чата начнутся с нуля. «Удалить всё»: то же для всех чатов. Настройки расширения и пресеты остаются. Оценки внутри старых сообщений таверна хранит сама, но расширение их больше не учитывает.</div></div>`;
}
// ─── Диагностика во вкладке «Отладка»: отчёт без ключей, адресов и текста истории ───
const EXT_VERSION = '2.0.0-beta.31';
let diagnosticChecks=null;
const renderFaults=new Set();
export function diagHTML() {
  return `<div class="ls-diag"><div class="ls-section-title" style="margin-top:0">Диагностика</div>
    <div class="ls-hint">Отчёт собирает настройки, состояние чата и журнал запросов. По умолчанию без текста истории, имён героев и подробностей ошибок провайдера. Дополнительные фрагменты могут содержать личные данные — проверь отчёт перед отправкой.</div>
    <label class="checkbox_label"><input type="checkbox" id="ls-diag-head"><span>Включить подробности ошибок и начало ответа (может содержать личные данные)</span></label>
    <div class="ls-actions"><button type="button" class="menu_button" data-ls-act="diag-test">${ico('fa-list-check')} Самопроверка</button></div><div id="ls-diag-test-result" class="ls-hint" role="status">Проверки не запускались</div>
    <div class="ls-actions"><button type="button" class="menu_button" data-ls-act="diag-copy">${ico('fa-copy')} Скопировать отчёт</button>
      <button type="button" class="menu_button" data-ls-act="diag-save">${ico('fa-download')} Скачать .txt</button>
      <button type="button" class="menu_button" data-ls-act="diag-clear">${ico('fa-broom')} Очистить журнал</button></div>
    <details class="ls-adv"><summary>Показать отчёт</summary><textarea id="ls-diag-text" class="text_pole" rows="12" readonly style="width:100%;font-size:11px"></textarea></details></div>`;
}
const yn = v => v ? 'да' : 'нет';
function replyStatus(m) {
  if (reviewedRecord(m)?.local) return 'локально, без AI-запроса';
  if (reviewedRecord(m)) return 'пересмотрен AI';
  if (m.extra?.lsAutoUnverified === m.mes) return 'оценка не получена';
  if (m.extra?.lsAutoReviews?.[m.swipe_id ?? 0]) return 'текст правили после оценки';
  return 'нет оценки';
}
export function buildReport() {
  const c = cfg(), d = chatLoveData(), chat = chatArr(), L = [];
  let ctx = {}; try { ctx = SillyTavern.getContext(); } catch {}
  const prof = getConnectionProfiles().find(p => p.id === c.genProfileId);
  let pr = null; try { pr = ctx.extensionSettings?.connectionManager?.profiles?.find(x => x.id === c.genProfileId); } catch {}
  L.push('Love Score · отчёт для диагностики', `Версия расширения: ${EXT_VERSION}`, `Создан: ${new Date().toLocaleString('ru')}`,
    `Браузер: ${navigator.userAgent}`, `Окно: ${window.innerWidth}×${window.innerHeight}`, '',
    '— Настройки —', `Love Score включён: ${yn(c.isEnabled)}`, `Движок: 2.0 · темп: ${c.autoSlowBurnPace || 'slow'}`,
    `Авто-режим действует в этом чате: ${yn(autoModeActive())}`, `Режим окружения: ${yn(c.groupMode)} · групповой чат: ${yn(getNativeGroup())}`,
    `Префилл: ${yn(c.autoPrefill)} · фигурные пробелы: ${yn(c.autoFigureSpaces)} · без размышлений: ${yn(c.autoNoThink)} · ожидание: ${c.autoTimeoutSec || 90} с`,
    `Простой вид: ${yn(c.simpleView)}`, '',
    '— AI-профиль —', `Выбран: ${prof ? 'да' : 'нет'}${c.autoDiagReply&&pr ? ` · API: ${pr.api || '?'} · модель: ${pr.model || '?'} · пресет: ${pr.preset || '—'}` : ''}`, '',
    '— Чат —', `Сообщений: ${chat.length}`, `Очки: ${d.score} из ${d.maxScore} · стадия: ${autoStage(d.score, d.maxScore).label}`,
    `Профиль характера: ${d._autoProfile?.text ? `есть (${d._autoProfile.text.length} симв.${d._autoProfile.manual ? ', правка вручную' : ''})` : 'нет'} · стартовое описание: ${d._autoStartNote ? d._autoStartNote.length + ' симв.' : 'нет'} · сброс памяти на сообщении: ${d._autoFloor ?? '—'}`);
  const g=getNativeGroup(),targets=groupDiaryTargets(d),states=groupDiaryStates(d,chat,targets),gs=getGroupAutoStatus(d,chat),ins=initiativeStatus(chat,d._initiative);
  const solo=relationshipState(d,chat).record,archives=(g||c.groupMode)?targets.map(n=>managedHeartMemories(d,chat,states.get(n.id),heartMemoryScope(n))):[managedHeartMemories(d,chat,solo)];
  L.push('', '— Механики —', `Палитра: ${['pastel','dark','classic'].includes(c.appearancePalette)?c.appearancePalette:'pastel'} · сердце в чате: ${yn(c.widgetVisible!==false)} · в обзоре: ${yn(c.dashboardHeart!==false)} · свечение: ${yn(c.widgetGlow!==false)}`,
    `Герои: ${targets.length} · действующие досье: ${states.size} · автоанализ: ${yn(gs.enabled)} · интервал: ${gs.interval} · осталось: ${gs.remaining} · занят: ${yn(gs.busy)}`,
    `Последний групповой анализ: ${['ok','error','work','interrupted'].includes(gs.last?.status)?gs.last.status:'—'} · обновлено: ${Number(gs.last?.updated)||0}/${Number(gs.last?.total)||0}`,
    `Память сердца: ${yn(heartMemoryEnabled(d))} · событий: ${archives.reduce((n,a)=>n+a.length,0)} · закреплено: ${archives.reduce((n,a)=>n+a.filter(e=>e.pinned).length,0)}`,
    `Инициатива: ${yn(ins.enabled)} · шанс: ${ins.enabled?ins.chance:0}% · ходов: ${ins.count}`,`Ошибки перерисовки: ${renderFaults.size?[...renderFaults].join(', '):'нет за текущую сессию'}`,
    `Самопроверка: ${diagnosticChecks?diagnosticChecks.filter(t=>t.ok).length+'/'+diagnosticChecks.length:'не запускалась'}`, ...(diagnosticChecks||[]).filter(t=>!t.ok).map(t=>'  FAIL: '+t.label),'');
  const ai = []; for (let i = chat.length - 1; i >= 0 && ai.length < 5; i--) if (characterReply(chat[i])) ai.push(`  №${i + 1}, свайп ${(chat[i].swipe_id ?? 0) + 1}, ${(chat[i].mes || '').length} симв.: ${replyStatus(chat[i])}`);
  L.push('Последние ответы персонажа:', ...(ai.length ? ai : ['  нет']), '');
  const u = d._autoUsage, l = d._autoLast;
  L.push('— Расход (оценка по длине текста) —', u ? `Оценок: ${u.reviews} · профилей: ${u.profiles} · проб: ${u.previews} · ошибок: ${u.fails} · ≈${u.inTok + u.outTok} ток.` : 'Запросов не было',
    l ? `Последний запрос: ${KIND[l.kind] || l.kind} · ${l.ok ? 'OK' : 'ОШИБКА'+(c.autoDiagReply?': '+(l.error||''):'')} · ${(l.ms / 1000).toFixed(1)} с` : '', '', '— Журнал запросов (старые сверху) —');
  const log = (c._autoDiag || []).slice(-30);
  if (!log.length) L.push('пусто');
  for (const e of log) {
    L.push(`${new Date(e.t).toLocaleTimeString('ru')} ${KIND[e.kind] || e.kind} · ${e.ok ? 'OK' : 'ОШИБКА'}${e.ms ? ` · ${(e.ms / 1000).toFixed(1)} с` : ''}${e.inTok != null ? ` · ≈${e.inTok}→${e.outTok} ток.` : ''}${e.reply ? ` · ответ: ${e.reply}` : ''}`
      + `\n    режим: префилл ${yn(e.mode?.prefill)}, фиг. пробелы ${yn(e.mode?.figspaces)}, без размышлений ${yn(e.mode?.nothink)}`
      + (e.call ? ` · ушло: префилл ${yn(e.call.prefill)}, effort ${yn(e.call.effort)}, повторов ${e.call.retries ?? 0}` : '')
      + (c.autoDiagReply&&e.error ? `\n    ошибка: ${e.error}` : '') + (c.autoDiagReply&&e.note ? `\n    ${e.note}` : '') + (c.autoDiagReply&&e.head ? `\n    начало ответа: ${e.head}` : ''));
  }
  return redact(L.join('\n'));
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); return ok; }
}
function renderDiag() {
  const ta = $id('ls-diag-text'); if (ta) ta.value = buildReport();
  const h = $id('ls-diag-head'); if (h) h.checked = cfg().autoDiagReply === true;
  const result=$id('ls-diag-test-result');if(result&&diagnosticChecks){result.textContent='Самопроверка: '+diagnosticChecks.filter(t=>t.ok).length+'/'+diagnosticChecks.length+' · '+(diagnosticChecks.every(t=>t.ok)?'успешно':'есть ошибки');}
}
export function autoProfilePaneHTML() { return '<div id="ls-profile-pane"></div>'; }

// ─── Состояние классов панели ─────────────────────────────────────────────────
export function applyAutoClasses() {
  const c = cfg(), on = autoModeActive();
  document.querySelectorAll('.ls-panel-inner').forEach(r => {
    r.classList.toggle('ls-auto-on', on);
    r.classList.remove('ls-collapsed');   // кнопки сворачивания шапки больше нет
    r.classList.toggle('ls-simple', !!c.simpleView&&!getNativeGroup()&&!c.groupMode);
    r.classList.toggle('ls-native-group',!!getNativeGroup());
    r.classList.toggle('ls-story-group',!!getNativeGroup()||c.groupMode);

    const act = r.querySelector('.ls-nav-tab.active');
    if (act && getComputedStyle(act).display === 'none') r.querySelector('.ls-nav-tab[data-tab="overview"]')?.click();
  });
}

// ─── Карточка режима: темп, шкала, чипы ───────────────────────────────────────
function renderAutoCard() {
  const c = cfg(), d = chatLoveData(), pace = ['very_slow','balanced','fast','free'].includes(c.autoSlowBurnPace)?c.autoSlowBurnPace:'slow';
  document.querySelectorAll('#ls-pace-seg button').forEach(b => b.classList.toggle('on', b.dataset.v === pace));
  const group=!!getNativeGroup()||c.groupMode,tagsMode=group||c.autoScoreMode!=='review';
  document.querySelectorAll('#ls-score-seg button').forEach(b=>{b.classList.toggle('on',b.dataset.v===(tagsMode?'tags':'review'));b.disabled=group&&b.dataset.v==='review';});
  const sv = $id('ls-simple-view'); if (sv) sv.checked = !!c.simpleView;
  const bl = $id('ls-auto-blocked');
  if(bl)bl.innerHTML=group?'<div class="ls-hint">В группах пока доступны только очки за каждый ответ. AI-пересмотр меняет эмоции и память, но не очки. Настрой автоанализ в Обзоре.</div>':!c.isEnabled?'<div class="ls-hint">Love Score выключен.</div>':'';
  const pf = $id('ls-auto-prefill'); if (pf) pf.checked = c.autoPrefill === true;
  const nt = $id('ls-auto-nothink'); if (nt) nt.checked = c.autoNoThink === true;
  const fs = $id('ls-auto-figspaces'); if (fs) fs.checked = c.autoFigureSpaces === true;
  for (const [el, k] of [['ls-auto-tok-profile', 'autoTokProfile'], ['ls-auto-tok-review', 'autoTokReview'], ['ls-auto-tok-history', 'autoTokHistory']]) {
    const n = $id(el); if (n && document.activeElement !== n) n.value = +c[k] >= 200 ? String(Math.min(16000, Math.round(+c[k]))) : '';
  }
  const rt = $id('ls-auto-retry'); if (rt) rt.checked = c.autoRetryTrunc !== false;
  const to = $id('ls-auto-timeout'); if (to) to.value = String([45, 90, 180, 300].includes(+c.autoTimeoutSec) ? +c.autoTimeoutSec : 90);
  const iv = $id('ls-auto-interval'); if (iv) { const n=reviewInterval(c.autoReviewInterval); if(![...iv.options].some(o=>+o.value===n))iv.add(new Option(`Раз в ${n} ответов`,String(n))); iv.value=String(n); }
  const sc = $id('ls-pace-scale');
  if (sc) {
    const iv0 = reviewInterval(c.autoReviewInterval), mx = d.maxScore || 100;
    if (tagsMode) {
      const capOf = p => tagCaps(p, mx).cap, top = capOf('free'), big = tagCaps(pace, mx).big;
      const row = (v, label) => `<div class="ls-pace-row${v === pace ? ' on' : ''}"><span>${label}</span><div class="ls-pace-track"><i style="width:${Math.round(capOf(v) / top * 100)}%"></i></div><b>до +${capOf(v)}</b></div>`;
      sc.innerHTML = row('very_slow', 'Очень медленный') + row('slow', 'Медленный') + row('balanced', 'Умеренный') + row('fast', 'Быстрый') + row('free','Свободный')
        + `<details class="ls-fold"><summary>Как начисляются очки</summary><div class="ls-hint">Модель ставит скрытый тег очков после каждого ответа по правилам из инжекта: за ответ до +${capOf(pace)}, чаще 0 или меньше. Редкий поворот — до +${big} не чаще раза в ${BIG_COOLDOWN} ответов, падение до −${big}. Больше расширение не засчитает. Пересмотр AI раз в ${iv0} ответов обновляет только память, границы и шкалы, очки не меняет.</div></details>`;
    } else {
      const capOf = (p, b) => stepScoreCap(p, iv0, mx, b), top = capOf('free', false);
      const row = (v, label) => `<div class="ls-pace-row${v === pace ? ' on' : ''}"><span>${label}</span><div class="ls-pace-track"><i style="width:${Math.round(capOf(v, false) / top * 100)}%"></i></div><b>до +${capOf(v, false)}</b></div>`;
      const fast = Math.ceil(mx / capOf(pace, false)) * iv0;
      sc.innerHTML = row('very_slow', 'Очень медленный') + row('slow', 'Медленный') + row('balanced', 'Умеренный') + row('fast', 'Быстрый') + row('free','Свободный')
        + `<details class="ls-fold"><summary>Как начисляются очки</summary><div class="ls-hint">Очки двигаются вслед за шкалами чувств, доверия и готовности только при пересмотре: за пересмотр — до +${capOf(pace, false)}, часто меньше или 0. Прорыв — до +${capOf(pace, true)}. При самом быстром росте максимум (${mx}) достигается примерно за ${fast} ответов, обычно дольше.</div></details>`;
    }
  }
  const ch = $id('ls-auto-chips'); if (!ch) return;
  const prof = getConnectionProfiles().find(p => p.id === c.genProfileId), u = d._autoUsage;
  const avg = u?.reviews ? Math.round((u.inTok + u.outTok) / Math.max(1, u.reviews + u.profiles + u.previews)) : 0;
  const chip = (cls, icon, t) => `<span class="ls-chip ${cls}">${ico(icon)} ${escHtml(t)}</span>`;
  ch.innerHTML = [
    ...(group?[]:[d._autoProfile?.text ? chip('ok', 'fa-circle-check', d._autoProfile.manual ? 'Профиль: правка вручную' : 'Профиль готов') : chip('w', 'fa-circle-exclamation', 'Профиль не создан')]),
    prof ? chip('p', 'fa-plug', 'AI: ' + prof.name) : chip('w', 'fa-plug-circle-xmark', 'AI-профиль не выбран'),
    chip('', 'fa-coins', avg ? `≈${avg} ток. на редкий запрос` : 'обычный ход — без отдельного AI'),
    group?chip('', 'fa-users', 'Анализ героев — в Обзоре'):chip('', 'fa-clock', `До пересмотра: ${getAutoReviewStatus().remaining} ответов`),
  ].join('');
}

// ─── Быстрый старт ────────────────────────────────────────────────────────────
function renderWizard() {
  const host = $id('ls-auto-wizard'); if (!host) return;
  const c = cfg(), d = chatLoveData(), profiles = getConnectionProfiles();
  const s1 = !!c.genProfileId && profiles.some(p => p.id === c.genProfileId), s3 = !!d._autoProfile?.text;
  if (getNativeGroup() || c.groupMode || c.autoWizardHidden || (s1 && s3)) { host.innerHTML = ''; return; }
  const n = (done, i) => `<span class="ls-wiz-n${done ? ' done' : ''}">${done ? ico('fa-check') : i}</span>`;
  const opts = '<option value="">— выбрать —</option>' + profiles.map(p => `<option value="${escHtml(p.id)}"${p.id === c.genProfileId ? ' selected' : ''}>${escHtml(p.name)}</option>`).join('');
  host.innerHTML = `<div class="ls-wizard">
    <div class="ls-wiz-h">${ico('fa-wand-magic-sparkles')}<strong>Быстрый старт</strong><button type="button" class="ls-wiz-x" data-ls-act="wiz-hide" title="Скрыть">${ico('fa-xmark')}</button></div>
    <div class="ls-wiz-step">${n(s1, 1)}<div><b>Выбери AI-профиль</b>
      ${profiles.length ? `<select id="ls-wiz-profile" class="ls-num-input">${opts}</select>` : '<small class="ls-warn">Профилей подключения нет: включи Connection Manager в таверне.</small>'}</div></div>
    <div class="ls-wiz-step">${n(s3, 2)}<div><b>Профиль характера</b><small>1 AI-запрос</small>
      ${s3 ? '' : `<button type="button" class="menu_button" data-ls-act="prof-make"${s1 ? '' : ' disabled'}>${ico(_busy.make ? 'fa-circle-notch fa-spin' : 'fa-user-pen')} Создать профиль</button>`}</div></div>
  </div>`;
}

// ─── Обзор: «сейчас в игре», песочница, расход ────────────────────────────────
const KIND = { reviews: 'Пересмотр отношений', profiles: 'Профиль', previews: 'Пробная оценка' };
function usageLine(d) {
  const l = d._autoLast, u = d._autoUsage;
  let h = '';
  if (l) h += l.ok
    ? `<span>${ico('fa-circle-check', 'color:#69d66b')} ${KIND[l.kind] || 'Запрос'}: ${(l.ms / 1000).toFixed(1)} с · ≈${l.tok} ток.</span>`
    : `<span>${ico('fa-triangle-exclamation', 'color:#e8923a')} ${KIND[l.kind] || 'Запрос'}: ${escHtml(l.error || 'ошибка')}</span>`;
  if (u) h += `<span>${ico('fa-coins')} В этом чате: ${u.reviews} оценок, ${u.profiles} профилей${u.previews ? `, ${u.previews} проб` : ''} · ≈${(u.inTok + u.outTok).toLocaleString('ru')} ток.${u.fails ? ` · ошибок: ${u.fails}` : ''}</span>`;
  return h || '<span>Запросов пока не было</span>';
}
// Последний ответ персонажа не оценён (ошибка, таймаут, режим включили позже): показать причину и кнопку повтора
function retryBlock(d) {
  const last=chatArr().at(-1);
  if(!autoModeActive()||!last||last.is_user||last.is_system||last.extra?.lsAutoUnverified!==last.mes)return '';
  const err=d._autoLast?.kind==='reviews'&&!d._autoLast.ok?d._autoLast.error:'';
  return `<div class="ls-retry"><b>${ico('fa-triangle-exclamation')} Оценка не получена</b>
    <div class="ls-hint">Прежние границы сохранены.</div>
    ${err?`<details class="ls-fold"><summary>Причина ошибки</summary><div class="ls-pre">${escHtml(err)}</div></details>`:''}
    <div class="ls-actions"><button type="button" class="menu_button" data-ls-act="retry"${_status.state==='work'?' disabled':''}>${ico('fa-rotate')} Повторить оценку (AI)</button></div></div>`;
}
let _injectOpen=false, _injectChat=null;
function injectionPaneHTML() {
  if (_injectChat !== getChatId()) { _injectChat=getChatId(); _injectOpen=false; }
  const p=getCurrentInjection(),text=p?.text||'';
  const role=['Система','Пользователь','Ассистент'][p?.role]||'Система';
  return `<details class="ls-adv" id="ls-current-injection"${_injectOpen?' open':''}><summary>Текущий инжект</summary>
    <div class="ls-hint">Подсказка Love Score, установленная для основного запроса. Просмотр, обновление и копирование не вызывают AI.</div>
    ${p?`<div class="ls-hint">${role} · глубина ${p.depth} · ${text.length} симв.${p.enabled?'':' · расширение выключено'}</div>`:'<div class="ls-hint">Подсказка для этого чата ещё не установлена. Нажми «Обновить».</div>'}
    <div class="ls-pre" style="max-height:320px;overflow:auto;overflow-wrap:anywhere">${escHtml(text||'Пусто')}</div>
    <div class="ls-actions"><button type="button" class="menu_button" data-ls-act="inject-refresh"><i class="fa-solid fa-rotate"></i> Обновить</button><button type="button" class="menu_button" data-ls-act="inject-copy"${text?'':' disabled'}><i class="fa-solid fa-copy"></i> Копировать</button></div></details>`;
}
let overviewChat=null,overviewEpoch=0;
function syncOverviewContext(){
  const id=getChatId();if(overviewChat!==id){overviewChat=id;overviewEpoch++;_sandboxHtml='';_maxHtml='';_editing=false;_injectOpen=false;}
  return overviewEpoch;
}
function livingHTML(n,record,group=false){
 const id=group===true?String(n.id):'',attr=' data-ls-living-id="'+escHtml(id)+'"';
 const sel=(key,values,current)=>'<select '+attr+' data-ls-living="'+key+'">'+values.map(([k,v])=>'<option value="'+k+'"'+(current===k?' selected':'')+'>'+v+'</option>').join('')+'</select>';
 let h=group===true||group==='main'?livingModeHTML(n,record,cfg(),id):'';
 if(group&&cfg().heartStrings!==false){const a=n._bondAgreement||{},observed=effectiveAgreement(n,record);h+='<details class="ls-fold" data-ls-fold="boundaries"><summary>Формат отношений</summary><div class="ls-hint">По истории: '+escHtml(({accepted:'согласен',refused:'не согласен',conditional:'с условиями',discussing:'обсуждается',withdrawn:'отозвал согласие'})[observed.consent]||'не установлено')+' · '+escHtml(({known:'знает',unknown:'не знает',suspect:'подозревает'})[observed.awareness]||'осведомлённость не установлена')+'</div><label>Предпочтение '+sel('preference',[['auto','По характеру'],['exclusive','Моногамия'],['conditional','Готов обсуждать'],['poly','Полиамория'],['open','Открытая связь'],['indifferent','Не требует исключительности']],a.preference||'auto')+'</label><label>Знание о других '+sel('awareness',[['story','По сюжету'],['unknown','Не знает'],['suspect','Подозревает'],['known','Знает']],a.awareness||'story')+'</label><label>Договорённость '+sel('consent',[['auto','По сюжету'],['unknown','Не обсуждалось'],['discussing','Обсуждается'],['accepted','Согласен'],['conditional','С условиями'],['refused','Не согласен'],['withdrawn','Отозвал согласие']],a.consent||'auto')+'</label><label>Ревность '+sel('jealousy',[['auto','По характеру'],['low','Слабая'],['medium','Умеренная'],['high','Сильная']],a.jealousy||'auto')+'</label><input class="text_pole" maxlength="160" placeholder="Условия (необязательно)" value="'+escHtml(a.conditions||'')+'" '+attr+' data-ls-living="conditions"></details>';}
 return h;
}
function livingChange(el){
 const k=el?.dataset?.lsLiving;if(!k)return false;
 const d=chatLoveData(),id=el.dataset.lsLivingId,n=id?(d.groupNpcs||[]).find(x=>String(x.id)===id):d;if(!n)return true;
 if(k==='mode'||k==='raise'){if(k==='mode'&&!el.value)return true;if(!setLivingMode(n,k==='raise'?'raise':el.value,el.value)){toast('warning','Укажи новый максимум выше текущего.');return true;}}
 else if(['preference','awareness','consent','conditions','jealousy'].includes(k)){n._bondAgreement={...n._bondAgreement,[k]:String(el.value).slice(0,160)};}else return false;
 if(k==='mode'||k==='raise')for(const e of d._msgSnapshots||[]){const snap=id?e.snap?.groupNpcs?.find(x=>String(x.id)===id):e.snap;if(snap){snap._livingPulse=n._livingPulse??null;snap._livingReached=n._livingReached??null;snap._livingHistory=structuredClone(n._livingHistory??null);if(isPulse(n))snap.score=n.score;}}
 saveSettingsDebounced();updatePromptInjection();refreshWidget();autoviewSync();document.dispatchEvent(new CustomEvent('ls-living-mode-changed'));return true;
}
function renderOverview() {
  const host = $id('ls-story-manual-tools'), overview=$id('ls-auto-overview'); if (!host||!overview) return;
  const d = chatLoveData(), st = autoStage(d.score, d.maxScore), last = latestReview(chatArr(), d._autoFloor || 0);
  // Preserve text edits, but let a focused select reveal its dependent fields.
  const focused = document.activeElement;
  if (focused?.id === 'ls-start-note' || (focused?.matches?.('input,textarea') && (focused.id?.startsWith('ls-history-') || focused.id?.startsWith('ls-relation-')))) return;
  const c = cfg(), curIdx = AUTO_STAGES.indexOf(st);
  const id=getChatId(),same=host.dataset.lsChat===String(id);host.dataset.lsChat=String(id);syncOverviewContext();
  const openIds=new Set(same?[...host.querySelectorAll('details[id][open]')].map(e=>e.id):[]);
  const oldSetup=same?host.querySelector('#ls-overview-setup'):null;
  const setupOpen=!!oldSetup?.open;
  const setup = `<details id="ls-overview-setup" class="ls-setup ls-overview-setup"${setupOpen?' open':''}><summary>${ico('fa-sliders')} Ручные параметры отношений</summary><div class="ls-overview-setup-body">
    <div class="ls-setup-t">${ico('fa-ruler-horizontal')} Порог (максимум очков): ${escHtml(String(d.maxScore))}</div>
    <div class="ls-actions" style="margin:6px 0"><button type="button" class="menu_button" data-ls-act="max-ai"${_busy.max ? ' disabled' : ''}>${ico(_busy.max ? 'fa-circle-notch fa-spin' : 'fa-wand-magic-sparkles')} Подобрать максимум (AI)</button></div>
    <div id="ls-max-result">${_maxHtml}</div>
    <details id="ls-overview-scale" class="ls-adv"><summary>Ручная шкала очков</summary><div class="ls-hint">Условные стадии меняют только число. Они не определяют чувства и готовность к близости.</div>
    <div class="ls-hint" style="margin:2px 0 6px">Текущий прогресс: ${escHtml(String(d.score))} из ${escHtml(String(d.maxScore))}. Выбор кнопки ниже вручную изменит очки.</div>
    <div class="ls-stages">${AUTO_STAGES.map((s, i) => `<button type="button" class="ls-stagebtn${i === curIdx ? ' on' : ''}" style="--c:${s.color}" data-ls-act="set-stage" data-i="${i}">${ico(s.icon)}<span>${s.label}</span></button>`).join('')}</div>
    </details><textarea id="ls-start-note" class="text_pole" rows="2" maxlength="400" placeholder="Заметка об отношениях (необязательно)">${escHtml(d._autoStartNote || '')}</textarea></div></details>`;

  const retry=retryBlock(d);
  const lastChange=d.scoreLog?.[0], latest=chatArr().findLast(characterReply),latestIndex=chatArr().lastIndexOf(latest);
  const rec=latestIndex>=0?branchRecord(chatArr(),latestIndex):null;
  const tagMode=autoScoreSource(rec,c.autoScoreMode!=='review')==='tags';
  const trackedReply=latestIndex>=Math.max(d._autoFloor||0,d._autoLocalStart??0)&&latestIndex>=0;
  const tag=trackedReply&&tagMode?parseScoreTag(latest.mes):null;
  const scoreStatus=trackedReply&&tagMode?(tag?(tag.delta===0?'Последний ответ: 0 очков любви (LS). Эмоции B считаются отдельно.':'Последний ответ: тег LS получен; изменение ограничено выбранным темпом.'):'Нет тега счёта — модель не прислала оценку. Можно использовать режим «По пересмотру AI».'):'';
  const latestScore=lastChange||scoreStatus?`<div class="ls-dossier-score">${lastChange?`<div class="ls-dossier-score-line"><span>Последнее ненулевое изменение</span><strong class="${lastChange.delta>0?'up':lastChange.delta<0?'dn':''}">${escHtml((lastChange.delta>0?'+':'')+String(lastChange.delta))}</strong></div>${lastChange.reason?`<div class="ls-pre">${escHtml(lastChange.reason)}</div>`:''}`:''}${scoreStatus?`<div class="ls-score-tag-status${tag?'':' missing'}">${ico(tag?'fa-circle-check':'fa-circle-exclamation')} ${scoreStatus}</div>`:''}</div>`:'';

  const lastMessage=chatArr().at(-1),canRetry=autoModeActive()&&lastMessage&&!lastMessage.is_user&&!lastMessage.is_system;
  const overviewOpen=new Set(same?[...overview.querySelectorAll('details[id][open]')].map(e=>e.id):[]);
  overview.innerHTML=(!getNativeGroup()&&c.groupMode?livingHTML(d,relationshipState(d,chatArr()).record,'main'):'')+relationshipOverviewHTML()+(isPulse(d)?'':latestScore);
  for(const item of overview.querySelectorAll('details[id]'))if(overviewOpen.has(item.id))item.open=true;
  host.innerHTML = `<details class="ls-fold" id="ls-story-manual"><summary>${ico('fa-pen')} Ручные настройки связи</summary>${relationshipSettingsHTML()}${historyImportHTML({manualOnly:true})}${setup}<label class="checkbox_label"><input type="checkbox" id="ls-heart-signals" ${c.heartSignals!==false?'checked':''}> Живые эмоции</label><label class="checkbox_label"><input type="checkbox" id="ls-heart-desires" ${c.heartDesires!==false?'checked':''}> Желания сердца</label><label class="checkbox_label"><input type="checkbox" id="ls-heart-desires-hidden" ${c.heartDesiresHidden!==false?'checked':''}> Скрывать сюрпризы</label><label class="ls-setup-row">Частота инициативы <select id="ls-heart-desire-pace">${[['rare','Редко'],['natural','По ситуации'],['active','Чаще']].map(([k,t])=>`<option value="${k}"${(c.heartDesirePace||'natural')===k?' selected':''}>${t}</option>`).join('')}</select></label><label class="checkbox_label"><input type="checkbox" id="ls-heart-strings" ${c.heartStrings!==false?'checked':''}> Договорённости в группе</label></details>`
    + `<details class="ls-fold ls-tools" id="ls-overview-tools"><summary>${ico('fa-flask')} Проверка последнего ответа и расход токенов</summary>${retry}
    <div class="ls-actions">${canRetry&&!retry?`<button type="button" class="menu_button" data-ls-act="retry"${_status.state==='work'?' disabled':''}>${ico('fa-rotate')} Переоценить (AI)</button>`:''}
    <button type="button" class="menu_button" data-ls-act="sandbox"${_busy.sandbox?' disabled':''}>${ico(_busy.sandbox?'fa-circle-notch fa-spin':'fa-flask')} Пробная оценка (AI)</button></div>
    <div id="ls-sandbox-result">${_sandboxHtml}</div>
    <details class="ls-fold" id="ls-overview-usage"><summary>Расход токенов</summary><div class="ls-usage">${usageLine(d)}</div></details>${injectionPaneHTML()}</details>`;
  for(const item of host.querySelectorAll('details[id]'))if(openIds.has(item.id))item.open=true;
  if(_busy.sandbox||_sandboxHtml||retry)host.querySelector('#ls-overview-tools').open=true;
  const sl = $id('ls-auto-statusline'); if (sl) sl.innerHTML = statusHtml();
}
function statusHtml() {
  const m = { work: [ico('fa-circle-notch fa-spin', 'color:#a855f7'), _status.text === 'profiles' ? 'Создаю профиль…' : _status.text === 'previews' ? 'Пробная оценка…' : 'Оцениваю ответ…'],
    ok: [ico('fa-circle-check', 'color:#69d66b'), 'Готово'], error: [ico('fa-triangle-exclamation', 'color:#e8923a'), 'Ошибка: ' + escHtml(_status.text || '')] }[_status.state];
  return m ? `${m[0]} ${m[1]}` : '';
}

// ─── Лента оценок (с отметками правки / отката) ───────────────────────────────
export function renderAutoLog() {
  const host = $id('ls-auto-log'); if (!host) return;
  const chat = chatArr(), items = [];
  const olderOpen = !!host.querySelector('#ls-older-scores')?.open;
  const reviewOpen = !!host.querySelector('#ls-review-log')?.open;
  const opened = new Set([...host.querySelectorAll('details.ls-reason-expand[open]')].map(e=>e.dataset.reasonKey));
  const reasonHTML=(reason,key)=>{
    const value=String(reason||'Модель не указала причину').trim()||'Модель не указала причину';
    const safe=escHtml(value);
    if(value.length<=80)return '<p class="ls-reason-full">'+safe+'</p>';
    return '<details class="ls-reason-expand" data-reason-key="'+escHtml(key)+'"'+(opened.has(key)?' open':'')+'><summary><span class="ls-reason-preview">'+safe+'</span><span class="ls-reason-more">Подробнее</span><span class="ls-reason-less">Свернуть</span></summary><p class="ls-reason-full">'+safe+'</p></details>';
  };
  for (let i = chat.length - 1; i >= 0 && items.length < 30; i--) {
    const m = chat[i]; if (!m || m.is_user || reviewedRecord(m)?.local) continue;
    const sw = m.swipe_id ?? 0, rec = m.extra?.lsAutoReviews?.[sw], ok = reviewedRecord(m);
    let kind = ok ? 'ok' : (m.extra?.lsAutoUnverified === m.mes ? 'fail' : (rec ? 'edit' : ''));
    if (!kind) continue;
    const swTag = sw > 0 ? `<span class="ls-badge">свайп ${sw + 1}</span>` : '';
    const idx = `<span class="ls-badge n">№${i + 1}</span>`;
    if (kind === 'ok') {
      const dl = rec.delta, cls = rec.breakthrough ? 'big' : dl > 0 ? 'up' : dl < 0 ? 'dn' : 'z', sg = rec.scoreMode==='tags'||dl===0?'AI':(dl>0?'+':'')+dl;
      items.push(`<div class="ls-alog"><span class="ls-d ${cls}">${escHtml(sg)}</span><div class="ls-alog-body">${reasonHTML(rec.reason,'review-'+i+'-'+sw)}<div class="ls-alog-meta">${rec.breakthrough ? '<span class="ls-badge b">ПРОРЫВ</span>' : ''}${swTag}${idx}</div>${rec.breakthrough && rec.evidence ? `<q>«${escHtml(rec.evidence)}»</q>` : ''}</div></div>`);
    } else if (kind === 'edit') {
      items.push(`<div class="ls-alog"><span class="ls-d z">${ico('fa-pen')}</span><div class="ls-alog-body"><p>Текст правили</p><div class="ls-alog-meta">${swTag}${idx}</div><small>Оценка к старому тексту не учитывается</small></div></div>`);
    } else {
      const why = i === chat.length - 1 && chatLoveData()._autoLast?.kind === 'reviews' && !chatLoveData()._autoLast.ok ? ' · ' + escHtml(chatLoveData()._autoLast.error || '') : '';
      items.push(`<div class="ls-alog"><span class="ls-d z">${ico('fa-triangle-exclamation', 'color:#e8923a')}</span><div class="ls-alog-body"><p>Оценка не получена</p><div class="ls-alog-meta">${swTag}${idx}</div><small>Очки не начислены, текст остался как есть${why}</small></div></div>`);
    }
  }
  const changes=(chatLoveData().scoreLog||[]).map((e,i)=>{
    const delta=Number(e.delta)||0,cls=delta>0?'up':delta<0?'dn':'z';
    return `<div class="ls-alog"><span class="ls-d ${cls}">${escHtml((delta>0?'+':'')+String(delta))}</span><div class="ls-alog-body">${e.npcName?'<div class="ls-alog-name">'+escHtml(e.npcName)+'</div>':''}${reasonHTML(e.reason,'score-'+String(e.date||'')+'-'+String(e.npcId||'')+'-'+i)}<div class="ls-alog-meta"><small>${escHtml(e.date||'')}${e.manual&&!/^вручную$/i.test(String(e.reason||'').trim())?' · Вручную':''}</small></div></div></div>`;
  });
  host.innerHTML = (changes.length?changes.slice(0,30).join(''):'<div class="ls-hint">Пока нет изменений</div>')
    + (changes.length>30?`<details class="ls-fold" id="ls-older-scores"${olderOpen?' open':''}><summary>Более ранние записи (${changes.length-30})</summary>${changes.slice(30).join('')}</details>`:'')
    + `<details class="ls-fold" id="ls-review-log"${reviewOpen?' open':''}><summary>Пересмотры AI</summary>`
    + (items.length ? items.join('') : '<div class="ls-hint" style="opacity:.5">Пока нет оценок</div>')+'</details>'
    + `<details class="ls-fold"><summary>Как сохраняются оценки</summary><div class="ls-hint">При смене свайпа или удалении поста очки откатываются.</div></details>`;
}

// ─── Вкладка «Профиль и память» ───────────────────────────────────────────────
const LABELS = { 'bond style':['Как формируется привязанность','fa-fingerprint'], 'earns closeness':['Что действительно сближает','fa-key'], 'shows care':['Как проявляет заботу','fa-heart'], 'pulls away':['Что заставляет отдаляться','fa-shield-halved'], motives: ['Мотивы', 'fa-bullseye'], boundaries: ['Границы', 'fa-ban'], obstacles: ['Препятствия', 'fa-mountain'],
  'earns trust': ['Как заслужить доверие', 'fa-key'], initiatives: ['Маленькие инициативы', 'fa-seedling'], 'premature closeness': ['Если слишком быстро', 'fa-hourglass-half'] };
function parseProfile(text) {
  const blocks = []; let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*(bond style|earns closeness|shows care|pulls away|motives|boundaries|obstacles|earns trust|initiatives|premature closeness)\s*:\s*(.*)$/i);
    if (m) { cur = { k: m[1].toLowerCase(), v: m[2] }; blocks.push(cur); }
    else if (line.trim()) { if (cur) cur.v += ' ' + line.trim(); else { cur = { k: '', v: line.trim() }; blocks.push(cur); } }
  }
  return blocks;
}
const bandWord = {
  feelings: v => v < 2 ? 'холодные' : v < 4 ? 'осторожные' : v < 6 ? 'тёплые' : v < 8 ? 'сильные' : 'глубокие',
  trust: v => v < 2 ? 'почти нет' : v < 4 ? 'хрупкое' : v < 6 ? 'растёт' : v < 8 ? 'крепкое' : 'полное',
  readiness: v => v < 2 ? 'пока рано' : v < 4 ? 'осторожно' : v < 6 ? 'возможно' : v < 8 ? 'вероятно' : 'открыто',
};
function sourceLen() {
  const now = Date.now(); if (now - _srcCache.at < 5000) return _srcCache.len;
  let len = 0; try { len = (buildCharacterCardText(getCurrentCharacterCard()) + '\n' + getLorebookTextForGen()).length; } catch { len = 0; }
  _srcCache = { at: now, len }; return len;
}
function renderProfile() {
  const host = $id('ls-profile-pane'); if (!host || _editing) return;
  const d=chatLoveData(),p=d._autoProfile;
  let h='';
  if (p?.text) {
    const blocks=parseProfile(p.text), individual=blocks.filter(b=>['bond style','earns closeness','shows care','pulls away'].includes(b.k));
    h += '<div class="ls-pbox"><h4>'+ico('fa-fingerprint')+' Индивидуальный характер связи</h4><div class="ls-hint">'+(individual.length?'Эти особенности учитываются в поведении и оценке поступков, но не гарантируют романтику.':'Обнови профиль, чтобы добавить индивидуальные особенности. Старый профиль сохранён.')+'</div></div>';
    for (const b of blocks) {
      const [title, icon] = LABELS[b.k] || ['Профиль', 'fa-id-card'];
      const parts = b.v.split(/;\s*/).map(s => s.trim()).filter(Boolean);
      h += `<div class="ls-pbox"><h4>${ico(icon)} ${title}</h4>${b.k ? `<div class="ls-chips">${parts.map(s => `<span class="ls-chip">${escHtml(s)}</span>`).join('')}</div>` : `<div class="ls-pre">${escHtml(b.v)}</div>`}</div>`;
    }
  } else h += `<div class="ls-pbox"><div class="ls-hint" style="margin:0">Профиль ещё не создан.</div></div>`;
  const len = sourceLen(), pct = Math.min(100, Math.round(len / 240));
  h += `<div class="ls-section-title">Источники</div><div class="ls-meter"><div class="l"><span>Карточка и выбранный лорбук</span><span>${len.toLocaleString('ru')} / 24 000 симв.</span></div><div class="ls-bar"><span style="width:${pct}%;background:${len > 24000 ? '#e8923a' : '#69d66b'}"></span></div></div>`;
  if (len > 24000) h += '<div class="ls-hint ls-warn">Лишнее будет обрезано при создании профиля.</div>';
  h += `<div class="ls-actions">
    <button type="button" class="menu_button" data-ls-act="prof-make"${_busy.make ? ' disabled' : ''}>${ico(_busy.make ? 'fa-circle-notch fa-spin' : 'fa-rotate')} ${p?.text ? 'Обновить профиль' : 'Создать профиль'}</button>
    <button type="button" class="menu_button" data-ls-act="prof-edit"${p?.text ? '' : ' disabled'}>${ico('fa-pen')} Править вручную</button>
    <button type="button" class="menu_button" data-ls-act="mem-reset">${ico('fa-rotate-left')} Сбросить память</button></div>`;
  h += `<div class="ls-statusline"><span>${ico('fa-clock')} ${p?.manual ? 'Правка вручную' : p?.at ? 'Обновлён ' + new Date(p.at).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Не создан'}</span><span>${ico('fa-layer-group')} ${(p?.text || '').length} / 1800 симв.</span></div>`;
  host.innerHTML = h;
}
function renderEditor() {
  const host = $id('ls-profile-pane'), p = chatLoveData()._autoProfile; if (!host || !p) return;
  host.innerHTML = `<div class="ls-section-title" style="margin-top:0">Правка профиля</div>
    <div class="ls-hint">Пока включена ручная правка, профиль не перезаписывается сам. Кнопка «Вернуть автоматический» снимет защиту.</div>
    <textarea id="ls-prof-text" class="text_pole" rows="10" maxlength="1800" style="width:100%">${escHtml(p.text)}</textarea>
    <div class="ls-actions"><button type="button" class="menu_button" data-ls-act="prof-save">${ico('fa-check')} Сохранить</button>
    <button type="button" class="menu_button" data-ls-act="prof-cancel">${ico('fa-xmark')} Отмена</button>
    ${p.manual ? `<button type="button" class="menu_button" data-ls-act="prof-auto">${ico('fa-wand-magic-sparkles')} Вернуть автоматический</button>` : ''}</div>`;
}

// ─── Шапка: стадия и цвет ─────────────────────────────────────────────────────
export function autoviewDash() {
  if (!autoModeActive()) return;
  const d = chatLoveData(), st = autoStage(d.score, d.maxScore);
  const chip = $id('ls-dash-chip'); if (chip) { chip.textContent = isPulse(d)?(Number(d._livingPulse||0)===0?'Равновесие':pulseText(d)+' · '+weather(d)):`Прогресс: ${d.score} / ${d.maxScore}`; chip.title = relationshipState(d,chatArr()).record?.summary || 'Очки не определяют близость'; chip.style.color = isPulse(d)?appearanceColors()[pulseData(d).color]:paletteHeartColor(d.score,d.maxScore,d.relationType)||st.color; }
  const heart = $id('ls-dash-heart'); if (heart) heart.style.setProperty('--ls-dash-col',isPulse(d)?appearanceColors()[pulseData(d).color]:paletteHeartColor(d.score,d.maxScore,d.relationType)||st.color);
}


let heroChat=null,heroSelected=new Set();
export function selectDiaryHeroes(previous,ids,action,limit=GROUP_DIARY_LIMIT){
  const allowed=[...new Set(ids.map(String))],valid=new Set(allowed);
  const result=new Set([...previous].map(String).filter(id=>valid.has(id)).slice(0,limit));
  if(action==='clear')return new Set();
  if(action==='all')return new Set(allowed.slice(0,limit));
  if(action?.id!=null){
    const id=String(action.id);if(!action.checked)result.delete(id);
    else if(valid.has(id)&&result.size<limit)result.add(id);
  }
  return result;
}
function updateHeroSelection(){
  const host=$id('ls-overview-heroes');if(!host)return;
  const busy=isGroupDiaryBusy(),full=heroSelected.size>=GROUP_DIARY_LIMIT;
  host.querySelectorAll('.ls-hero-select').forEach(input=>{input.checked=heroSelected.has(input.value);input.disabled=busy||(!input.checked&&full);});
  const b=host.querySelector('[data-ls-act="hero-review-batch"]');
  if(b){b.disabled=busy||!heroSelected.size;b.textContent=busy?'Анализ…':'Анализ (AI) · '+heroSelected.size+'/'+GROUP_DIARY_LIMIT;}
  host.querySelectorAll('[data-ls-act="heroes-select"],[data-ls-act="heroes-clear"]').forEach(b=>b.disabled=busy);
}
function renderInitiative(){
 const host=$id('ls-initiative-panel');if(!host)return;
 const d=chatLoveData(),s=initiativeStatus(chatArr(),d._initiative),id=String(getChatId());
 const open=host.dataset.lsChat===id&&host.querySelector('details')?.open;host.dataset.lsChat=id;
 const labels={rare:'Редкая',natural:'Естественная',active:'Активная'},chances={rare:8,natural:15,active:25};
 host.innerHTML='<section class="ls-initiative-box"><button type="button" class="ls-look-toggle" data-ls-act="initiative-toggle" role="switch" aria-checked="'+s.enabled+'">'+ico('fa-seedling')+'<span>Инициатива персонажей</span><span class="ls-look-track" aria-hidden="true"><i></i></span></button>'+
 (s.enabled?'<div class="ls-initiative-caption">'+(cfg().isEnabled?labels[s.pace]+' · '+s.chance+'% на ответ':'Love Score выключен')+'</div><details class="ls-fold"'+(open?' open':'')+'><summary>Частота</summary><div class="ls-seg ls-initiative-seg">'+Object.entries(labels).map(([v,label])=>'<button type="button" data-ls-act="initiative-pace" data-v="'+v+'" aria-pressed="'+(s.pace===v)+'" class="'+(s.pace===v?'on':'')+'">' +label+' · '+chances[v]+'%</button>').join('')+'</div><div class="ls-hint">Герой может проявить инициативу, если это уместно. Без дополнительных AI-запросов и наград за собственные действия.</div></details>':'')+'</section>'+'<section class="ls-initiative-box"><button type="button" class="ls-look-toggle" data-ls-act="memory-toggle" role="switch" aria-checked="'+heartMemoryEnabled(d)+'">'+ico('fa-book-heart')+'<span>Память сердца</span><span class="ls-look-track" aria-hidden="true"><i></i></span></button><div class="ls-initiative-caption">'+(heartMemoryEnabled(d)?'Архив событий включён':'Архив выключен · записи сохранены')+'</div></section>';
}

function renderOverviewHeroes(){
  const host=$id('ls-overview-heroes');if(!host)return;
  const d=chatLoveData(),g=getNativeGroup(),id=getChatId();
  const same=heroChat===id; if(!same){heroChat=id;heroSelected=new Set();}
  if(!g&&!cfg().groupMode){host.innerHTML='';return;}
  const npcs=groupDiaryTargets(d),states=groupDiaryStates(d,chatArr(),npcs,{display:true}),busy=isGroupDiaryBusy(d);
  heroSelected=selectDiaryHeroes(heroSelected,npcs.map(n=>n.id),null);
  const opened=new Set(same?[...host.querySelectorAll('details[data-nid][open]')].map(e=>e.dataset.nid):[]);
  const innerOpened=new Set(same?[...host.querySelectorAll('details[data-ls-fold][open]')].map(e=>e.closest('[data-nid]')?.dataset.nid+':'+e.dataset.lsFold):[]);
  const analysisOpen=same&&host.querySelector('.ls-hero-analysis')?.open;
  const settingsOpen=same&&host.querySelector('.ls-group-auto-options')?.open;
  const gs=getGroupAutoStatus(d,chatArr()),last=gs.last;
  const autoLabel=!gs.enabled?'Выключен':!cfg().isEnabled?'Love Score выключен':!gs.hasProfile?'Выбери AI-профиль':gs.busy?'Анализ…':gs.due?'Ожидает активных героев':'До анализа: '+gs.remaining;
  const meter=(r,k,label,col)=>{
    const v=r?.meters?.[k],known=typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10;
    return `<div class="ls-dossier-meter" style="--ls-meter-color:var(--ls-${col})"><div class="ls-meter-caption"><span>${label}</span><b>${known?Math.round(v*10)+'%':'—'}</b></div><div class="ls-meter-track"><span style="width:${known?v*10:0}%"></span></div></div>`;
  };
  const part=(title,v)=>v?`<div class="ls-diary-part"><small>${title}</small><div class="ls-pre">${escHtml(v)}</div></div>`:'';
  host.innerHTML=`<section class="ls-dossier ls-hero-list"><div class="ls-dossier-heading"><span class="ls-dossier-icon">${ico('fa-users')}</span><h3>Персонажи</h3><span class="ls-hero-count">${npcs.length}</span></div>
    ${npcs.length?npcs.map(n=>{
      const av=npcAvatarSource(n),score=Number(n.score)||0,max=Math.max(1,Number(n.maxScore)||100),pct=Math.min(100,Math.abs(score)/(score<0?100:max)*100),rt=RELATION_TYPES[n.relationType]||RELATION_TYPES.neutral,r=cfg().heartSignals!==false?signalView(n,states.get(n.id)):states.get(n.id);
      return `<details class="ls-hero-diary" data-nid="${escHtml(n.id)}"${opened.has(String(n.id))?' open':''}><summary class="ls-hero-row"><span class="ls-hero-avatar">${ico('fa-user')}${av?`<img src="${escHtml(av)}" alt="" onerror="this.style.display='none'">`:''}</span><span class="ls-hero-info"><b>${escHtml(n.name||'NPC')}</b><small>${escHtml(relationshipLabel(effectiveRelationship(n,states.get(n.id))))}</small><span class="ls-hero-bar"><i style="width:${pct}%;background:var(--ls-${score<0?'blue':'rose'})"></i></span></span><strong style="color:var(--ls-${score<0?'blue':'rose'})">${escHtml(isPulse(n)?pulseText(n):String(score))}<small>${isPulse(n)?'пульс':'/'+max}</small><button type="button" class="ls-story-hero-quick" data-ls-act="story-core-open" data-nid="${escHtml(n.id)}" aria-label="AI-анализ: ${escHtml(n.name)}" title="Быстрый AI-анализ">${ico('fa-wand-magic-sparkles')} AI</button></strong>${ico('fa-chevron-down')}</summary>
      <div class="ls-hero-diary-body">${livingHTML(n,r,true)}${r?`<div class="ls-dossier-meters">${meter(r,'liking','Симпатия','rose')}${meter(r,'attraction','Притяжение','sand')}${meter(r,'attachment','Привязанность','sage')}${meter(r,'hurt','Обида','blue')}</div>${r._lsStale?'<div class="ls-hint">Последняя сохранённая оценка; история изменилась.</div>':''}${cfg().heartSignals!==false?signalReportHTML(n).replace(' id="ls-bond-report"',''):''}${part('Между вами сейчас',r.summary)}<details class="ls-fold" data-ls-fold="details"${innerOpened.has(n.id+':details')?' open':''}><summary>Подробнее об отношениях</summary>${part('Внутреннее противоречие',r.tension)}${part('Что изменилось',r.whatChanged)}${part('Память',r.memory)}${part('Личный барьер',r.barrier)}${!(isPulse(n)&&cfg().heartDesires!==false&&cfg().heartDesiresHidden!==false)?part('Возможный следующий шаг',r.next):''}${r.timeline?part('Хронология','Знакомы: '+(r.timeline.known||'не указано')+' · Вместе: '+(r.timeline.together||'не указано')):''}${r.attachmentProfile&&Object.values(r.attachmentProfile).some(Boolean)?`<details class="ls-fold" data-ls-fold="attachment"${innerOpened.has(n.id+':attachment')?' open':''}><summary>Индивидуальный характер связи</summary>${part('Как формируется привязанность',r.attachmentProfile.bondStyle)}${part('Что действительно сближает',r.attachmentProfile.earnsCloseness)}${part('Как проявляет заботу',r.attachmentProfile.showsCare)}${part('Что заставляет отдаляться',r.attachmentProfile.pullsAway)}</details>`:''}${r.emotionTags?.length?`<div class="ls-chips">${r.emotionTags.map(t=>`<span class="ls-chip">${escHtml(t)}</span>`).join('')}</div>`:''}${r.secretThought?`<details class="ls-fold" data-ls-fold="thought"${innerOpened.has(n.id+':thought')?' open':''}><summary>${ico('fa-eye')} Раскрыть тайную мысль</summary><div class="ls-hint">Возможная интерпретация AI</div><div class="ls-pre">${escHtml(r.secretThought)}</div></details>`:''}</details>${heartMemoryHTML(r,{group:true,npc:n,open:innerOpened.has(n.id+':memory')})}`:'<div class="ls-hint">Эмоции пока не оценены.</div>'}
      <div class="ls-actions"><button type="button" class="menu_button" data-ls-act="hero-open" data-nid="${escHtml(n.id)}">${ico('fa-sliders')} Параметры</button></div></div></details>`;
    }).join(''):'<div class="ls-hint">Пока нет персонажей</div>'}
    ${cfg().heartStrings!==false&&npcs.length>1?`<details class="ls-fold" id="ls-heartstrings-summary"><summary>Переплетение сердец</summary>${npcs.map(n=>`<div class="ls-hint">${escHtml(n.name)} · ${({'accepted':'Согласен','refused':'Не согласен','conditional':'С условиями','discussing':'Обсуждается','withdrawn':'Отозвал согласие'})[effectiveAgreement(n,states.get(n.id)).consent]||'Не обсуждалось'} · ${({'known':'Знает','unknown':'Не знает','suspect':'Подозревает'})[effectiveAgreement(n,states.get(n.id)).awareness]||'По сюжету'}</div>`).join('')}</details>`:''}<button class="menu_button ls-hero-manage" type="button" data-ls-act="heroes-manage">${ico('fa-user-gear')} Управление персонажами</button></section>`;
  updateHeroSelection();
}
async function runHeroReview(ids){
  if(isGroupDiaryBusy())return;
  try{
    const r=await reviewGroupDiary(ids);
    toast('success','Обновлено: '+r.updated+'/'+r.total+' героев');
  }catch(e){toast('warning',String(e.message||e));}
  finally{saveSettingsDebounced();updatePromptInjection();autoviewSync();}
}
 // ─── Общая перерисовка ────────────────────────────────────────────────────────
export function autoviewSync() {
  try {
    syncOverviewContext();
    const panel=$id('ls-panel-inner')||document.querySelector('.ls-panel-inner');
    const shell=panel?.closest('dialog')||panel?.closest('.popup')||panel?.closest('.ls-popup-wide');
    shell?.classList.add('ls-mobile-shell');
    for(const [name,fn] of [['appearance',applyAppearance],['classes',applyAutoClasses],['modes',renderAutoCard],['overview',renderOverview],['story-core',renderStoryCore],['initiative',renderInitiative],['heroes',renderOverviewHeroes],['log',renderAutoLog],['profile',renderProfile],['dashboard',autoviewDash],['diagnostics',renderDiag]]){
      try{fn();}catch(e){renderFaults.add(name);console.error('[LoveScore] '+name,e);}
    }
    const dst = $id('ls-dash-status'); if (dst) dst.innerHTML = statusHtml();
  } catch (e) { console.error('[LoveScore] autoview', e); }
}

// ─── События ──────────────────────────────────────────────────────────────────
async function makeProfile() {
  if (_busy.make) return; _busy.make = true; autoviewSync();
  try { const ok = await forceAutoProfile(); if (ok) toast('success', 'Профиль слоубёрна обновлён'); }
  catch (e) { toast('warning', e.message); }
  finally { _busy.make = false; _srcCache.at = 0; saveSettingsDebounced(); updatePromptInjection(); autoviewSync(); }
}
async function suggestMax() {
  if (_busy.max) return; const ticket=syncOverviewContext(),id=getChatId(); _busy.max = true; _maxHtml = ''; autoviewSync();
  try {
    const { max, reason } = await suggestMaxScore(); if(ticket!==overviewEpoch||id!==getChatId())return; const cur=chatLoveData().maxScore;
    _maxHtml = `<div class="ls-sbx"><b>${max === cur ? `AI советует оставить ${max}` : `AI советует порог ${max}`}</b><p>${escHtml(reason)}</p>`
      + `<div class="ls-actions" style="margin:6px 0 0">${max === cur ? '' : `<button type="button" class="menu_button" data-ls-act="max-apply" data-v="${max}">${ico('fa-check')} Поставить ${max}</button>`}<button type="button" class="menu_button" data-ls-act="max-dismiss">${ico('fa-xmark')} Закрыть</button></div></div>`;
  } catch (e) { if(ticket!==overviewEpoch||id!==getChatId())return; _maxHtml = `<div class="ls-sbx"><span class="ls-warn">${ico('fa-triangle-exclamation')} ${escHtml(e.message)}</span></div>`; }
  finally { _busy.max = false; autoviewSync(); }
}
async function sandbox() {
  if (_busy.sandbox) return; const ticket=syncOverviewContext(),id=getChatId(); _busy.sandbox = true; _sandboxHtml = ''; autoviewSync();
  try {
    const { result: r, ms, applied } = await previewAutoReview(); if(ticket!==overviewEpoch||id!==getChatId())return;
    const sg = (r.delta > 0 ? '+' : '') + r.delta;
    _sandboxHtml = `<div class="ls-sbx"><div class="ls-sbx-h"><b>Пробная оценка: ${escHtml(sg)}</b>${r.breakthrough ? '<span class="ls-badge b">ПРОРЫВ</span>' : ''}<span class="ls-sbx-ms">${(ms / 1000).toFixed(1)} с</span></div>
      <p>${escHtml(r.reason)}</p>${r.breakthrough && r.evidence ? `<q>«${escHtml(r.evidence)}»</q>` : ''}${r.next ? `<p class="ls-hint">Дальше: ${escHtml(r.next)}</p>` : ''}
      <div class="ls-hint">${applied != null ? `Реальная оценка этого поста: ${applied > 0 ? '+' : ''}${applied}. ` : ''}Ничего не записано, очки не менялись.</div></div>`;
  } catch (e) { if(ticket!==overviewEpoch||id!==getChatId())return; _sandboxHtml = `<div class="ls-sbx"><span class="ls-warn">${ico('fa-triangle-exclamation')} ${escHtml(e.message)}</span></div>`; }
  finally { _busy.sandbox = false; autoviewSync(); }
}
function onClick(e) {
  const b = e.target.closest?.('[data-ls-act]'); if (!b||b.disabled||!b.closest('.ls-panel-inner')) return;
  const c = cfg(), d = chatLoveData(), act = b.dataset.lsAct;
  if(act==='living-mode'||act==='living-raise'){e.preventDefault();const value=act==='living-raise'?b.closest('.ls-living-raise')?.querySelector('.ls-living-max')?.value:b.dataset.v;if(value!=null)livingChange({dataset:{lsLiving:act==='living-raise'?'raise':'mode',lsLivingId:b.dataset.lsLivingId||''},value});return;}
  if(storyCoreClick(b,e,autoviewSync))return;
  if (act === 'inject-refresh') { updatePromptInjection(); autoviewSync(); return; }
  if (act === 'inject-copy') { const text=getCurrentInjection()?.text; if(text)copyText(text).then(ok=>toast(ok?'success':'warning',ok?'Инжект скопирован':'Не удалось скопировать')); return; }
  if(act==='memory-toggle'){d._heartMemoryEnabled=!heartMemoryEnabled(d);saveSettingsDebounced();updatePromptInjection();autoviewSync();return;}
  if(act==='memory-pin'||act==='memory-delete'){
    const chat=chatArr(),nid=b.closest('.ls-hero-diary')?.dataset.nid,n=nid?groupDiaryTargets(d).find(x=>String(x.id)===nid):null;
    if(nid&&!n)return;
    const state=n?groupDiaryStates(d,chat).get(n.id):relationshipState(d,chat).record;
    const action=act==='memory-delete'?'delete':b.getAttribute('aria-pressed')==='true'?'unpin':'pin';
    if(action==='delete'&&!window.confirm('Удалить это воспоминание из архива?'))return;
    try{if(changeHeartMemory(d,chat,state,heartMemoryScope(n),Number(b.dataset.index),b.dataset.kind,action)){saveSettingsDebounced();updatePromptInjection();autoviewSync();}}catch(e){toast('warning',String(e.message||e));}return;
  }
  if(act==='initiative-toggle'||act==='initiative-pace'){
    configureInitiative(d,chatArr(),act==='initiative-toggle'?{enabled:d._initiative?.enabled!==true}:{pace:b.dataset.v});saveSettingsDebounced();updatePromptInjection();renderInitiative();return;
  }
  if(act==='group-auto-toggle'){if(!isGroupDiaryBusy()){configureGroupAuto(d,chatArr(),{enabled:d._groupAuto?.enabled!==true});saveSettingsDebounced();renderOverviewHeroes();}return;}
  if(act==='group-auto-profile'){const detail=$id('ls-story-connection');if(detail){detail.open=true;detail.scrollIntoView({block:'nearest'});}return;}
  if(act==='heroes-select'||act==='heroes-clear'){if(!isGroupDiaryBusy()){heroSelected=selectDiaryHeroes(heroSelected,groupDiaryTargets().map(n=>n.id),act==='heroes-select'?'all':'clear');updateHeroSelection();}return;}
  if(act==='hero-review-one'||act==='hero-review-batch'){storyCoreClick(b,e,autoviewSync,act==='hero-review-one'?[b.dataset.nid]:[...heroSelected]);return;}
  if(act==='hero-open'||act==='heroes-manage'){
    document.querySelector('.ls-nav-tab[data-tab="group"]')?.click();
    if(act==='hero-open'){const id=b.dataset.nid;setTimeout(()=>{const card=[...document.querySelectorAll('.ls-npc-card')].find(e=>e.dataset.nid===id);if(card){const details=card.querySelector('.ls-npc-options');if(details)details.open=true;card.scrollIntoView({block:'nearest'});}},100);}
    return;
  }
  if (act.startsWith('relation-')) { handleRelationshipAction(act); return; }
  if (act.startsWith('history-')) { handleHistoryAction(act); return; }
  if (act === 'scoremode') {
    if(getNativeGroup()||c.groupMode)return;
    c.autoScoreMode = b.dataset.v === 'review' ? 'review' : 'tags'; saveSettingsDebounced(); updatePromptInjection(); renderAutoCard(); autoviewSync();
  } else if (act === 'pace') {
    const sel = $id('ls-auto-pace'); if (sel) { sel.value = b.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    renderAutoCard();
  } else if (act === 'wiz-hide') { c.autoWizardHidden = true; saveSettingsDebounced(); renderWizard(); }
  else if (act === 'set-stage') {
    const i = +b.dataset.i, pt = stagePoint(i, d.maxScore), v = $id('ls-val');
    if (v) { v.value = pt; v.dispatchEvent(new Event('change', { bubbles: true })); }
    toast('info', `Уровень: ${AUTO_STAGES[i].label}. Очки: ${pt}`); autoviewSync();
  }
  else if (act === 'group-off') { const k = $id('ls-group-enabled'); if (k) { k.checked = false; k.dispatchEvent(new Event('change', { bubbles: true })); } autoviewSync(); }
  else if(act==='diag-test'){diagnosticChecks=runDiagnosticChecks();renderDiag();toast(diagnosticChecks.every(t=>t.ok)?'success':'warning','Самопроверка: '+diagnosticChecks.filter(t=>t.ok).length+'/'+diagnosticChecks.length);}
  else if (act === 'diag-copy') { copyText(buildReport()).then(ok => toast(ok ? 'success' : 'warning', ok ? 'Отчёт скопирован' : 'Не удалось скопировать: открой «Показать отчёт» и выдели текст вручную')); }
  else if (act === 'diag-save') {
    const a = document.createElement('a'), t = new Date(), p = n => String(n).padStart(2, '0');
    a.href = URL.createObjectURL(new Blob([buildReport()], { type: 'text/plain;charset=utf-8' }));
    a.download = `love-score-report-${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}.txt`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  else if (act === 'diag-clear') { cfg()._autoDiag = []; renderFaults.clear(); saveSettingsDebounced(); renderDiag(); toast('info', 'Журнал очищен'); }
  else if (act === 'retry') document.dispatchEvent(new CustomEvent('ls-auto-retry'));
  else if (act === 'max-ai') suggestMax();
  else if (act === 'max-apply') {
    const k = $id('ls-max'); if (k) { k.value = b.dataset.v; k.dispatchEvent(new Event('change', { bubbles: true })); }
    _maxHtml = ''; toast('info', 'Порог: ' + b.dataset.v); autoviewSync();
  }
  else if (act === 'max-dismiss') { _maxHtml = ''; autoviewSync(); }
  else if (act === 'prof-make') makeProfile();
  else if (act === 'sandbox') sandbox();
  else if (act === 'prof-edit') { _editing = true; renderEditor(); }
  else if (act === 'prof-cancel') { _editing = false; renderProfile(); }
  else if (act === 'prof-save') {
    const t = ($id('ls-prof-text')?.value || '').trim().slice(0, 1800);
    if (!t) { toast('warning', 'Профиль не может быть пустым'); return; }
    d._autoProfile = { key: d._autoProfile?.key || 'manual', text: t, manual: true, at: Date.now() };
    _editing = false; saveSettingsDebounced(); updatePromptInjection(); autoviewSync(); toast('success', 'Профиль сохранён');
  } else if (act === 'prof-auto') {
    if (d._autoProfile) d._autoProfile = { ...d._autoProfile, manual: false, key: '' };
    _editing = false; saveSettingsDebounced(); autoviewSync(); toast('info', 'Профиль обновится при следующей генерации');
  } else if (act === 'mem-reset') {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.innerHTML = ico('fa-triangle-exclamation') + ' Точно сбросить?'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.innerHTML = ico('fa-rotate-left') + ' Сбросить память'; } }, 3500); return; }
    delete d._autoBaseline; d._autoFloor = chatArr().length; saveSettingsDebounced(); updatePromptInjection(); autoviewSync(); toast('success', 'Память отношений сброшена. Очки не изменились.');
  } else if (act === 'wipe-chat' || act === 'wipe-all') {
    const label = act === 'wipe-chat' ? 'Сбросить этот чат' : 'Удалить данные всех чатов', icon = act === 'wipe-chat' ? 'fa-eraser' : 'fa-trash-can';
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.innerHTML = ico('fa-triangle-exclamation') + ' Точно? Нажми ещё раз'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.innerHTML = ico(icon) + ' ' + label; } }, 4000); return; }
    const store = cfg().chatLoveData || (cfg().chatLoveData = {});
    if (act === 'wipe-all') for (const k of Object.keys(store)) delete store[k]; else delete store[getChatId()];
    const fresh = chatLoveData(); fresh._autoFloor = chatArr().length;   // память по старым постам не подтягиваем
    saveSettingsDebounced(); updatePromptInjection(); refreshWidget(); _sandboxHtml = ''; autoviewSync();
    document.dispatchEvent(new CustomEvent('ls-data-reset'));
    toast('success', act === 'wipe-chat' ? 'Этот чат сброшен' : 'Данные всех чатов удалены');
  } else if (act === 'simple-toggle') {
    c.simpleView = !c.simpleView; saveSettingsDebounced(); applyAutoClasses();
    toast('info', c.simpleView ? 'Простой вид: остались только главное' : 'Полный вид');
  }
}
function onStatus(ev) {
  _status = ev.detail || { state: 'idle', text: '' };
  const w = $id('ls-widget'); if (w) { if (_status.state === 'idle') delete w.dataset.lsStatus; else w.dataset.lsStatus = _status.state; if (_status.state === 'error') w.title = _status.text || ''; }
  clearTimeout(_stTimer);
  if (_status.state === 'ok') _stTimer = setTimeout(() => { _status = { state: 'idle', text: '' }; const w2 = $id('ls-widget'); if (w2) delete w2.dataset.lsStatus; autoviewSync(); }, 3500);
  autoviewSync();
}
let _bound = false;
export function bindAutoView() {
  if (_bound) return; _bound = true;
  document.addEventListener('click', onClick);
  document.addEventListener('toggle', e => { if(e.target?.id==='ls-current-injection')_injectOpen=e.target.open; }, true);
  document.addEventListener('ls-auto-status', onStatus);
  document.addEventListener('ls-history-view', autoviewSync);
  document.addEventListener('ls-heroes-view',renderOverviewHeroes);
  document.addEventListener('ls-history-applied', () => { updatePromptInjection(); refreshWidget(); autoviewSync(); });
  document.addEventListener('ls-relationship-view', autoviewSync);
  document.addEventListener('ls-relationship-applied', () => { updatePromptInjection(); refreshWidget(); autoviewSync(); });
  document.addEventListener('input', e => {
    captureRelationshipInput(e.target);
    captureHistoryInput(e.target);
    if (e.target?.id !== 'ls-start-note') return;
    chatLoveData()._autoStartNote = e.target.value.slice(0, 400); saveSettingsDebounced(); updatePromptInjection();
  });
  document.addEventListener('change', e => {
    if(livingChange(e.target))return;
    if(storyCoreChange(e.target,autoviewSync))return;
    if(e.target?.id==='ls-history-score-opt'){captureHistoryInput(e.target);return;}
    if (changeRelationshipSelection(e.target)) return;
    if(e.target?.classList?.contains('ls-hero-select')){if(!isGroupDiaryBusy())heroSelected=selectDiaryHeroes(heroSelected,groupDiaryTargets().map(n=>n.id),{id:e.target.value,checked:e.target.checked});updateHeroSelection();return;}
    const id = e.target?.id;
    if(id==='ls-heart-desire-pace'){cfg().heartDesirePace=['rare','natural','active'].includes(e.target.value)?e.target.value:'natural';saveSettingsDebounced();updatePromptInjection();return;}
    const livingToggle={'ls-heart-signals':'heartSignals','ls-heart-desires':'heartDesires','ls-heart-desires-hidden':'heartDesiresHidden','ls-heart-strings':'heartStrings'}[id];if(livingToggle){cfg()[livingToggle]=e.target.checked;saveSettingsDebounced();updatePromptInjection();autoviewSync();return;}
    if(id==='ls-group-auto-interval'){if(!isGroupDiaryBusy()){configureGroupAuto(chatLoveData(),chatArr(),{interval:e.target.value});saveSettingsDebounced();renderOverviewHeroes();}return;}
    if(id==='ls-auto-interval'){ cfg().autoReviewInterval=reviewInterval(e.target.value); saveSettingsDebounced(); autoviewSync(); return; }
    if (id === 'ls-auto-prefill' || id === 'ls-auto-figspaces' || id === 'ls-auto-nothink') { cfg()[id === 'ls-auto-prefill' ? 'autoPrefill' : id === 'ls-auto-nothink' ? 'autoNoThink' : 'autoFigureSpaces'] = e.target.checked; saveSettingsDebounced(); return; }
    if (id === 'ls-diag-head') { cfg().autoDiagReply = e.target.checked; if(!e.target.checked)for(const entry of cfg()._autoDiag||[])delete entry.head; saveSettingsDebounced();renderDiag();return; }
    if (id === 'ls-simple-view') { cfg().simpleView = e.target.checked; saveSettingsDebounced(); applyAutoClasses(); return; }
    const tokKey = { 'ls-auto-tok-profile': 'autoTokProfile', 'ls-auto-tok-review': 'autoTokReview', 'ls-auto-tok-history': 'autoTokHistory' }[id];
    if (tokKey) { const n = Math.round(+e.target.value); cfg()[tokKey] = n >= 200 ? Math.min(16000, n) : 0; e.target.value = cfg()[tokKey] || ''; saveSettingsDebounced(); return; }
    if (id === 'ls-auto-retry') { cfg().autoRetryTrunc = e.target.checked; saveSettingsDebounced(); return; }
    if (id === 'ls-auto-timeout') { cfg().autoTimeoutSec = +e.target.value; saveSettingsDebounced(); return; }
    if (!['ls-wiz-profile', 'ls-ov-profile'].includes(id)) return;
    cfg().genProfileId = e.target.value; saveSettingsDebounced();
    const s = $id('ls-gen-profile-select'); if (s) s.value = e.target.value;
    autoviewSync();
  });
}

// ─── Стили ────────────────────────────────────────────────────────────────────
const AUTO_CSS = LIVING_CSS + `
.ls-auto-on:not(.ls-reveal-manual) .ls-hide-auto{display:none!important}
.ls-panel-inner:not(.ls-auto-on) .ls-show-auto,.ls-panel-inner:not(.ls-auto-on) .ls-auto-only{display:none!important}
.ls-auto-on.ls-reveal-manual .ls-hide-auto{opacity:.5}
.ls-simple .ls-nav-tab[data-tab="group"],.ls-simple .ls-nav-tab[data-tab="debug"]{display:none!important}
.ls-dash{position:relative}
.ls-dash-spark{display:none!important}
.ls-dash-collapse{display:none!important}
.ls-section-title{display:flex;align-items:center;gap:8px}
.ls-section-title::before{content:"";width:3px;height:12px;border-radius:2px;background:#ff4466;flex:none}
@media (min-width:561px){
 .ls-popup-wide.popup{border-radius:20px!important;border:1px solid rgba(255,68,102,.28)!important;box-shadow:0 30px 80px rgba(0,0,0,.6),0 0 70px rgba(255,68,102,.10)!important}
 .ls-panel-inner{gap:12px}
 .ls-dash{padding:18px 20px;gap:18px;border-radius:18px;box-shadow:0 10px 34px rgba(255,68,102,.12);background:linear-gradient(135deg,rgba(255,45,85,.16),rgba(168,85,247,.09))}
 .ls-dash-heart{width:68px;height:62px}.ls-dash-score .hh-num{font-size:20px}.ls-dash-score .hh-den{font-size:9.5px}
 .ls-dash-title{font-size:19px}
 .ls-panel-inner .ls-nav{position:sticky;top:0;z-index:6;flex-wrap:wrap;overflow:visible;gap:5px;padding:7px;margin:0;border:1px solid rgba(255,255,255,.08);border-radius:16px;background:rgba(22,18,28,.82);backdrop-filter:blur(10px)}
 .ls-panel-inner .ls-nav-tab{border:0;border-radius:11px;padding:8px 12px;font-size:13px;flex:1 1 auto;justify-content:center}
 .ls-panel-inner .ls-nav-tab i{font-size:15px}
 .ls-panel-inner .ls-nav-tab.active{color:#fff;background:linear-gradient(135deg,rgba(255,68,102,.38),rgba(168,85,247,.28));box-shadow:0 0 0 1px rgba(255,68,102,.45) inset,0 4px 14px rgba(255,68,102,.18)}
 .ls-setup,.ls-now,.ls-autocard,.ls-wizard{border-radius:16px;padding:16px}
}
.ls-dash-status{font-size:11px;opacity:.85;display:block;margin-top:2px}
.ls-autocard{border:1px solid rgba(255,68,102,.35);background:linear-gradient(160deg,rgba(255,68,102,.10),rgba(168,85,247,.05));border-radius:14px;padding:14px;margin-bottom:10px}
.ls-autocard-top{display:flex;align-items:center;gap:10px}
.ls-autocard-ic{width:34px;height:34px;border-radius:10px;background:rgba(255,68,102,.2);display:grid;place-items:center;color:#ff4466;flex:none}
.ls-autocard-t{flex:1;min-width:0}.ls-autocard-t strong{display:block;font-size:14px}.ls-autocard-t small{opacity:.6;font-size:11.5px}
.ls-aswitch{position:relative;width:42px;height:24px;flex:none;margin:0;cursor:pointer}
.ls-aswitch input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}
.ls-aswitch span{position:absolute;inset:0;border-radius:20px;background:rgba(255,255,255,.18);transition:.2s}
.ls-aswitch span::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:.2s}
.ls-aswitch input:checked+span{background:#ff4466}.ls-aswitch input:checked+span::after{left:21px}
.ls-seg{display:flex;background:rgba(0,0,0,.3);border-radius:10px;padding:3px;margin:12px 0 10px}
.ls-seg button{flex:1;border:0;background:none;color:rgba(255,255,255,.6);padding:7px 4px;border-radius:8px;font-size:12px;cursor:pointer}
.ls-seg button.on{background:rgba(255,68,102,.28);color:#fff}
.ls-pace-row{display:flex;align-items:center;gap:8px;font-size:11.5px;opacity:.45;margin:3px 0}.ls-pace-row.on{opacity:1}
.ls-pace-row span{width:120px;flex:none}.ls-pace-row b{width:46px;text-align:right;font-weight:600}
.ls-pace-track{flex:1;height:6px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden}.ls-pace-track i{display:block;height:100%;background:#ff4466;border-radius:6px}
.ls-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}
.ls-chip{font-size:11.5px;padding:4px 9px;border-radius:20px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1)}
.ls-chip.ok i{color:#69d66b}.ls-chip.w i{color:#e8923a}.ls-chip.p{background:rgba(168,85,247,.14);border-color:rgba(168,85,247,.3)}
.ls-statusline{display:flex;gap:14px;flex-wrap:wrap;font-size:11.5px;opacity:.7;margin-top:8px}.ls-statusline:empty{display:none}
.ls-adv{margin-top:8px;font-size:12px}.ls-adv summary{cursor:pointer;opacity:.7}
.ls-locked{margin:0 0 12px;border:1px dashed rgba(255,255,255,.2);border-radius:12px;padding:10px 12px;display:flex;gap:10px;align-items:center;font-size:12.5px;opacity:.85}.ls-locked span{flex:1}
.ls-wizard{border:1px solid rgba(168,85,247,.4);background:rgba(168,85,247,.07);border-radius:14px;padding:12px;margin-bottom:12px}
.ls-wiz-h{display:flex;align-items:center;gap:8px;margin-bottom:8px}.ls-wiz-h i{color:#a855f7}.ls-wiz-h strong{flex:1}
.ls-wiz-x{background:none;border:0;color:inherit;opacity:.5;cursor:pointer}
.ls-wiz-step{display:flex;gap:10px;padding:7px 0;font-size:12.5px}.ls-wiz-step small{display:block;opacity:.6;margin:2px 0 6px}.ls-wiz-step .menu_button{margin-top:4px}
.ls-wiz-n{width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.12);display:grid;place-items:center;font-size:11px;flex:none}.ls-wiz-n.done{background:#2f9e44}
.ls-warn{color:#e8923a}
.ls-now{border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:12px;margin-bottom:12px;background:rgba(255,255,255,.03)}
.ls-stage{display:inline-flex;gap:6px;align-items:center;padding:4px 11px;border-radius:20px;font-size:12px;font-weight:600;color:var(--c);background:color-mix(in srgb,var(--c) 15%,transparent);border:1px solid color-mix(in srgb,var(--c) 40%,transparent)}
.ls-step{border-left:3px solid #ff4466;background:rgba(255,68,102,.08);border-radius:0 12px 12px 0;padding:9px 12px;font-size:13px;margin:10px 0}
.ls-step small{display:block;opacity:.6;font-size:10.5px;text-transform:uppercase;letter-spacing:.5px;margin-bottom:3px}
.ls-actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.ls-usage{display:flex;flex-direction:column;gap:3px;font-size:11.5px;opacity:.7;margin-top:6px}
.ls-sbx{border:1px solid rgba(168,85,247,.35);background:rgba(168,85,247,.07);border-radius:12px;padding:10px 12px;font-size:12.5px}
.ls-sbx p{margin:6px 0}.ls-sbx q,.ls-alog q{display:block;font-style:italic;opacity:.65;font-size:11.5px;quotes:none;margin-top:3px}
.ls-sbx-h{display:flex;align-items:center;gap:8px}.ls-sbx-ms{margin-left:auto;opacity:.55;font-size:11px}
.ls-alog{display:flex;gap:10px;padding:9px 0;border-top:1px solid rgba(255,255,255,.06)}
.ls-d{min-width:42px;height:26px;border-radius:8px;display:grid;place-items:center;font-size:12px;font-weight:700;flex:none;background:rgba(255,255,255,.08)}
.ls-d.up{background:rgba(105,214,107,.15);color:#69d66b}.ls-d.dn{background:rgba(232,90,90,.15);color:#e85a5a}.ls-d.big{background:linear-gradient(135deg,#ff4466,#a855f7);color:#fff}
.ls-alog{align-items:flex-start;min-width:0}
.ls-alog-body{flex:1;min-width:0;max-width:100%;overflow-wrap:anywhere}
.ls-alog p,.ls-alog .ls-reason-preview{margin:0;font-size:12.5px;line-height:1.55;white-space:normal;overflow-wrap:anywhere}
.ls-alog .ls-reason-full{display:block;max-height:none;overflow:visible;text-overflow:clip}
.ls-alog small{opacity:.65;font-size:11px}
.ls-alog-name{font-weight:600;font-size:12px;margin-bottom:3px}
.ls-alog-meta{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:5px}
.ls-alog-meta .ls-badge{margin:0;white-space:nowrap;position:static}
.ls-reason-expand{min-width:0}
.ls-reason-expand>summary{display:block;cursor:pointer;list-style:none;padding:0}
.ls-reason-expand>summary::-webkit-details-marker{display:none}
.ls-reason-preview{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.ls-reason-more,.ls-reason-less{display:block;font-size:11px;color:var(--ls-blue,var(--SmartThemeBodyColor,#ccc));margin-top:3px}
.ls-reason-less,.ls-reason-expand[open] .ls-reason-preview,.ls-reason-expand[open] .ls-reason-more{display:none}
.ls-reason-expand[open] .ls-reason-less{display:block;margin-bottom:4px}
.ls-badge{font-size:10px;padding:2px 7px;border-radius:10px;background:rgba(255,255,255,.1);margin-left:6px;font-weight:600}.ls-badge.b{background:rgba(168,85,247,.25);color:#d8b4fe}.ls-badge.n{opacity:.6}
.ls-meter{margin:10px 0}.ls-meter .l{display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px}.ls-meter .l span:last-child{opacity:.65}
.ls-bar{height:8px;border-radius:8px;background:rgba(255,255,255,.1);overflow:hidden}.ls-bar span{display:block;height:100%;border-radius:8px}
.ls-pbox{border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:rgba(255,255,255,.03)}
.ls-pbox h4{margin:0 0 6px;font-size:12.5px;display:flex;gap:7px;align-items:center}.ls-pbox h4 i{color:#ff4466}
.ls-danger{margin-top:18px;padding-top:6px;border-top:1px solid rgba(232,146,58,.35)}
.ls-setup{border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:12px;margin-bottom:12px;background:rgba(255,255,255,.03)}
.ls-setup-row{display:flex;align-items:center;gap:8px;margin-bottom:10px}.ls-setup-row label{white-space:nowrap;font-size:12.5px}.ls-setup-row select{flex:1;min-width:0}
.ls-setup-t{font-size:12.5px;font-weight:600}
.ls-stages{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:6px;margin-bottom:8px}
.ls-stagebtn{display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 4px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:inherit;font-size:11px;cursor:pointer;min-height:48px}
.ls-stagebtn i{color:var(--c);font-size:15px}.ls-stagebtn.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 18%,transparent)}
.ls-retry{border:1px solid rgba(232,146,58,.45);background:rgba(232,146,58,.08);border-radius:12px;padding:10px 12px;margin:10px 0;font-size:12.5px}
.ls-pre{white-space:pre-wrap;font-size:12px;opacity:.85;line-height:1.5;margin-top:6px}
#ls-widget[data-ls-status]::after{position:absolute;right:-3px;bottom:-3px;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font:900 11px/1 "Font Awesome 6 Free","Font Awesome 5 Free",sans-serif;color:#fff;border:2px solid rgba(20,16,26,.9);pointer-events:none;z-index:3}
#ls-widget[data-ls-status="work"]::after{content:"\\f1ce";background:#a855f7;animation:ls-spin 1s linear infinite}
#ls-widget[data-ls-status="ok"]::after{content:"\\f00c";background:#2f9e44}
#ls-widget[data-ls-status="error"]::after{content:"\\f071";background:#e8923a}
@keyframes ls-spin{to{transform:rotate(360deg)}}
@media (max-width:560px){
 dialog.ls-popup-wide{margin:auto 0 0 0!important;width:100vw!important;max-width:100vw!important;height:auto!important;max-height:92dvh!important;border-radius:18px 18px 0 0!important}
 .ls-popup-wide::before{content:"";display:block;width:38px;height:4px;border-radius:4px;background:rgba(255,255,255,.28);margin:8px auto 0}
 .ls-popup-wide .ls-panel-inner{display:flex;flex-direction:column}
 .ls-popup-wide .ls-nav{order:99;position:sticky;bottom:0;display:grid;grid-template-columns:repeat(4,1fr);overflow:visible;gap:0;padding:0;border-bottom:0;border-top:1px solid rgba(255,255,255,.1);background:var(--SmartThemeBlurTintColor,#1a1620);margin:6px 0 0;z-index:5}
 .ls-popup-wide .ls-nav-tab{flex-direction:column;justify-content:center;align-items:center;gap:3px;min-height:56px;padding:8px 2px;font-size:11px;border-bottom:0;border-top:2px solid transparent;text-align:center}
 .ls-popup-wide .ls-nav-tab i{font-size:19px}
 .ls-popup-wide .ls-nav-tab span{display:block}
 .ls-popup-wide .ls-nav-tab.active{border-top-color:#ff4466}
 .ls-pace-row span{width:92px}
}
@media (max-width:560px){
 dialog:has(.ls-panel-inner),.ls-mobile-shell{
  position:fixed!important;inset:auto 0 0!important;transform:none!important;
  box-sizing:border-box!important;width:calc(100dvw - 12px)!important;
  min-width:0!important;max-width:calc(100dvw - 12px)!important;
  height:auto!important;max-height:92dvh!important;margin:0 6px!important;
  padding:8px 12px max(12px,env(safe-area-inset-bottom))!important;
  border-radius:18px 18px 0 0!important;overflow-x:hidden!important;
  overflow-y:auto!important;overscroll-behavior:contain;scrollbar-width:none!important;
  -webkit-overflow-scrolling:touch;
 }
 dialog[open]:has(.ls-panel-inner){display:flex;flex-direction:column}
 dialog:has(.ls-panel-inner)::-webkit-scrollbar,.ls-mobile-shell::-webkit-scrollbar{width:0!important;height:0!important;display:none}
 .ls-mobile-shell .popup-body,.ls-mobile-shell .popup-content,
 .ls-mobile-shell .ls-popup-wide,.ls-mobile-shell .ls-panel-inner,
 dialog:has(.ls-panel-inner) .popup-body,dialog:has(.ls-panel-inner) .ls-panel-inner{
  box-sizing:border-box!important;width:100%!important;min-width:0!important;
  max-width:100%!important;height:auto!important;max-height:none!important;
  overflow:visible!important;flex:0 0 auto;padding:0!important;
 }
 .ls-mobile-shell .ls-panel-inner{display:flex;flex-direction:column;gap:10px}
 .ls-mobile-shell .ls-panel-inner>*,.ls-mobile-shell .ls-tab-content,
 .ls-mobile-shell .ls-pane,.ls-mobile-shell .ls-pbox,.ls-mobile-shell .ls-setup,.ls-mobile-shell .ls-now{
  box-sizing:border-box;min-width:0;max-width:100%;overflow-wrap:anywhere;
 }
 .ls-mobile-shell .ls-setup-row{flex-direction:column;align-items:stretch;gap:6px}
 .ls-mobile-shell .ls-setup-row label{white-space:normal}
 .ls-mobile-shell select,.ls-mobile-shell textarea,
 .ls-mobile-shell input.text_pole,.ls-mobile-shell input.ls-num-input{
  box-sizing:border-box!important;width:100%!important;min-width:0!important;
  max-width:100%!important;font-size:16px;min-height:42px;
 }
 .ls-mobile-shell textarea{min-height:76px;line-height:1.4;overflow-x:hidden;resize:vertical}
 .ls-mobile-shell .menu_button{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  box-sizing:border-box;min-width:0!important;width:auto!important;max-width:100%;
  min-height:42px;padding:9px 12px!important;line-height:1.3;font-size:14px;
  white-space:normal!important;word-break:normal;overflow-wrap:break-word;
  border:1px solid rgba(255,255,255,.15);border-radius:10px;
  background:rgba(255,255,255,.06);color:inherit;
 }
 .ls-mobile-shell .ls-actions{flex-direction:column;align-items:stretch;gap:8px}
 .ls-mobile-shell .ls-actions>.menu_button{width:100%!important;flex:none}
 .ls-mobile-shell .ls-nav{
  box-sizing:border-box;width:100%;min-width:0;order:99;position:sticky;bottom:0;
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));overflow:visible;
  background:var(--SmartThemeBlurTintColor,#1a1620);margin:12px 0 0;z-index:5;
 }
 .ls-mobile-shell .ls-nav .ls-nav-tab{
  width:100%!important;min-width:0!important;min-height:56px;
  flex-direction:column;gap:3px;padding:8px 2px!important;font-size:11px;
 }
 .ls-mobile-shell .ls-chip,.ls-mobile-shell .ls-stage{max-width:100%;overflow-wrap:anywhere}
 /* FIX: верх контента не обрезается; скроллится только .popup-content, кнопка «Закрыть» всегда внизу */
 dialog:has(.ls-panel-inner),.ls-mobile-shell{
  overflow:hidden!important;justify-content:flex-start!important;align-items:stretch!important;
  align-content:flex-start!important;padding:8px 12px max(10px,env(safe-area-inset-bottom))!important;
 }
 dialog:has(.ls-panel-inner) .popup-body,.ls-mobile-shell .popup-body{
  display:flex!important;flex-direction:column!important;justify-content:flex-start!important;
  flex:1 1 auto!important;min-height:0!important;max-height:100%!important;overflow:hidden!important;
 }
 dialog:has(.ls-panel-inner) .popup-content,.ls-mobile-shell .popup-content{
  flex:1 1 auto!important;min-height:0!important;max-height:none!important;
  overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain;
  -webkit-overflow-scrolling:touch;
 }
 dialog:has(.ls-panel-inner) .popup-controls,.ls-mobile-shell .popup-controls{flex:0 0 auto!important;margin-top:6px}
}
/* beta.13: four primary destinations, one overflow menu, no duplicated controls. */
.ls-nav-more,.ls-mod-expand{display:none}
.ls-nav-extra{display:contents}
.ls-overview-setup>summary{cursor:pointer;font-weight:600;list-style-position:inside}
.ls-overview-setup-body{padding-top:10px}
@media(min-width:561px){
 .ls-nav-tab[data-tab="overview"]{order:0}.ls-nav-tab[data-tab="modes"]{order:1}
 .ls-nav-tab[data-tab="profile"]{order:2}.ls-nav-tab[data-tab="rules"]{order:3}
 .ls-nav-tab[data-tab="ai"]{order:4}.ls-nav-tab[data-tab="group"]{order:5}
 .ls-nav-tab[data-tab="presets"]{order:6}.ls-nav-tab[data-tab="debug"]{order:7}.ls-nav-tab[data-tab="storage"]{order:8}
}
@media(max-width:560px){
 .ls-panel-inner{--ls-mobile-ink:var(--SmartThemeBodyColor,#eee);--ls-mobile-accent:var(--SmartThemeQuoteColor,#ff4466);--ls-mobile-bg:var(--SmartThemeBlurTintColor,#1e1e22);gap:8px!important;min-width:0}
 .ls-panel-inner .ls-nav{order:0!important;position:sticky!important;top:0!important;bottom:auto!important;display:flex!important;flex-wrap:wrap;align-items:stretch;gap:3px!important;padding:4px!important;margin:0 0 4px!important;overflow:visible!important;border:1px solid color-mix(in srgb,var(--ls-mobile-ink) 16%,transparent);border-radius:11px;background:var(--ls-mobile-bg)!important;backdrop-filter:blur(16px);z-index:10}
 .ls-panel-inner .ls-nav>.ls-nav-tab,.ls-panel-inner .ls-nav-more{box-sizing:border-box;display:flex;flex:1 1 0;min-width:0!important;width:auto!important;min-height:44px!important;flex-direction:column;justify-content:center;align-items:center;gap:3px;padding:5px 2px!important;font:inherit;font-size:10px!important;line-height:1.2;color:var(--ls-mobile-ink);opacity:.8;background:transparent;border:0!important;border-radius:8px;text-align:center;white-space:normal;cursor:pointer}
 .ls-panel-inner .ls-nav>.ls-nav-tab i,.ls-panel-inner .ls-nav-more i{font-size:16px}
 .ls-panel-inner .ls-nav-tab span,.ls-panel-inner .ls-nav-more span{display:block!important;max-width:100%;overflow-wrap:anywhere}
 .ls-panel-inner .ls-nav .active,.ls-panel-inner .ls-nav-more[aria-expanded="true"]{opacity:1;color:var(--ls-mobile-ink);background:color-mix(in srgb,var(--ls-mobile-accent) 22%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ls-mobile-accent) 45%,transparent)}
 .ls-panel-inner .ls-nav-extra{display:none;flex:0 0 100%;min-width:0;gap:3px;border-top:1px solid color-mix(in srgb,var(--ls-mobile-ink) 14%,transparent);padding-top:4px}
 .ls-panel-inner .ls-nav.ls-menu-open .ls-nav-extra{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
 .ls-panel-inner .ls-nav-extra .ls-nav-tab{box-sizing:border-box;min-width:0!important;width:auto!important;min-height:42px!important;flex-direction:row;align-items:center;justify-content:flex-start;gap:7px;padding:7px 8px!important;font-size:12px;line-height:1.2;white-space:normal;color:var(--ls-mobile-ink);border:0!important;border-radius:8px}
 .ls-panel-inner .ls-nav-extra .ls-nav-tab i{font-size:14px;flex:none}
 .ls-panel-inner .ls-dash{padding:9px 11px;gap:10px;background:color-mix(in srgb,var(--ls-mobile-ink) 5%,transparent)}
 .ls-panel-inner .ls-dash-heart{width:44px;height:40px}
 .ls-panel-inner .ls-dash-title{font-size:14px;margin-bottom:3px}
 .ls-panel-inner .ls-dash-chip{font-size:11px;padding:2px 7px;max-width:100%}
 .ls-panel-inner .ls-tab-pane{min-width:0;max-width:100%;overflow-wrap:anywhere}
 .ls-panel-inner .ls-hint{opacity:.82;font-size:12px;line-height:1.4}
 .ls-panel-inner .ls-row{gap:6px;min-width:0}
 .ls-panel-inner .ls-row>input.ls-num-input[type="number"]{width:auto!important;min-width:48px!important;max-width:94px!important;flex:0 1 74px;min-height:38px!important}
 .ls-panel-inner .ls-row>input[type="range"]{min-width:60px;max-width:100%}
 .ls-panel-inner .ls-row>select,.ls-panel-inner .ls-row>input.ls-api-field{min-width:0;max-width:100%}
 .ls-panel-inner .ls-rel-type-row{flex-wrap:wrap;gap:6px}
 .ls-panel-inner .ls-rel-type-btn{width:32px;height:32px}
 .ls-panel-inner .ls-mod-grid{column-count:1}
 .ls-panel-inner .ls-mod-card{margin-bottom:6px}
 .ls-panel-inner .ls-mod-head{padding:9px 10px;gap:8px;align-items:center}
 .ls-panel-inner .ls-mod-desc{opacity:.75;font-size:11px}
 .ls-panel-inner .ls-mod-expand{display:none;align-items:center;gap:7px;min-height:40px;width:calc(100% - 20px);margin:0 10px 6px;padding:5px 8px;box-sizing:border-box;font:inherit;font-size:12px;color:var(--ls-mobile-ink);background:transparent;border:1px solid color-mix(in srgb,var(--ls-mobile-ink) 16%,transparent);border-radius:8px;cursor:pointer}
 .ls-panel-inner .ls-mod-card:has(>.ls-mod-toggle:checked)>.ls-mod-expand{display:flex}
 .ls-panel-inner .ls-mod-chevron{margin-left:auto;font-size:10px}
 .ls-panel-inner .ls-mod-expanded .ls-mod-chevron{transform:rotate(180deg)}
 .ls-panel-inner .ls-mod-card:not(.ls-mod-expanded)>.ls-mod-body{display:none!important}
 .ls-panel-inner .ls-mod-body{margin:0 10px 9px;padding-top:7px}
 .ls-panel-inner .ls-pbox,.ls-panel-inner .ls-setup,.ls-panel-inner .ls-now{padding:9px 10px;margin-bottom:7px}
 .ls-panel-inner .ls-actions{display:flex!important;flex-flow:row wrap!important;align-items:stretch!important;gap:5px!important;margin:7px 0}
 .ls-panel-inner .ls-actions>.menu_button{flex:1 1 105px!important;width:auto!important;min-height:40px!important;padding:6px 8px!important;font-size:12px!important;white-space:normal!important;line-height:1.25}
 .ls-panel-inner .ls-history-actions>[data-ls-act="history-ai"],.ls-panel-inner .ls-history-actions>[data-ls-act="history-apply"]{flex:1 0 100%!important}
 .ls-panel-inner .ls-history-actions>[data-ls-act="history-dismiss"]{background:transparent;border-color:transparent}
 .ls-panel-inner .ls-history-actions .ls-history-cost{display:block;font-size:11px;opacity:.8}
 .ls-panel-inner .ls-history-actions>[data-ls-act="history-ai"]{flex-wrap:wrap;column-gap:5px}
 .ls-panel-inner .ls-setup-row{flex-wrap:wrap;gap:5px!important;margin-bottom:7px}
 .ls-panel-inner .ls-setup-row label{white-space:normal}
 .ls-panel-inner .ls-setup-row select,.ls-panel-inner .ls-setup-row input{min-width:0!important;max-width:100%!important}
}

/* beta.14: pastel accents, native theme background, compact relationship dossier. */
.ls-panel-inner{--ls-rose:#ce91a4;--ls-blue:#91b2d0;--ls-sage:#b5c8a9;--ls-sand:#d5b698;--ls-ink:var(--SmartThemeBodyColor,#e9e4e6);--ls-line:color-mix(in srgb,var(--ls-ink) 15%,transparent);--ls-surface:color-mix(in srgb,var(--ls-ink) 4%,transparent);--ls-mobile-accent:var(--ls-rose)}
.ls-panel-inner .ls-dash,.ls-panel-inner .ls-autocard,.ls-panel-inner .ls-wizard{background:linear-gradient(125deg,color-mix(in srgb,var(--ls-rose) 13%,transparent),color-mix(in srgb,var(--ls-blue) 6%,transparent));border:1px solid color-mix(in srgb,var(--ls-rose) 32%,transparent);box-shadow:none}
.ls-panel-inner .ls-nav{background:var(--SmartThemeBlurTintColor,#212126);border-color:var(--ls-line)}
.ls-panel-inner .ls-nav-tab.active,.ls-panel-inner .ls-nav-more.active,.ls-panel-inner .ls-nav-more[aria-expanded="true"]{color:var(--ls-ink);background:color-mix(in srgb,var(--ls-rose) 21%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ls-rose) 40%,transparent)}
.ls-panel-inner .ls-dash-title .fa-heart,.ls-panel-inner .ls-pbox h4 i,.ls-panel-inner .ls-autocard-ic,.ls-panel-inner .ls-wiz-h i{color:var(--ls-rose)}
.ls-panel-inner .ls-autocard-ic,.ls-panel-inner .ls-chip.p{background:color-mix(in srgb,var(--ls-rose) 15%,transparent);border-color:color-mix(in srgb,var(--ls-rose) 30%,transparent)}
.ls-panel-inner .ls-section-title::before,.ls-panel-inner .ls-aswitch input:checked+span,.ls-panel-inner .ls-pace-track i{background:var(--ls-rose)}
.ls-panel-inner .ls-seg button.on{background:color-mix(in srgb,var(--ls-rose) 27%,transparent);color:var(--ls-ink)}
.ls-panel-inner .ls-step{border-left-color:var(--ls-sage);background:color-mix(in srgb,var(--ls-sage) 8%,transparent)}
.ls-panel-inner .ls-pbox,.ls-panel-inner .ls-setup{background:var(--ls-surface);border-color:var(--ls-line)}
.ls-panel-inner .ls-hint{opacity:.82;line-height:1.4}
.ls-panel-inner .ls-fold{box-sizing:border-box;min-width:0;margin:6px 0;padding:0 10px;border:1px solid var(--ls-line);border-radius:11px;background:var(--ls-surface)}
.ls-panel-inner .ls-fold>summary,.ls-panel-inner .ls-overview-setup>summary{display:flex;align-items:center;gap:8px;min-height:40px;padding:3px 0;cursor:pointer;font-size:13px;font-weight:600;list-style:none;color:var(--ls-ink)}
.ls-panel-inner .ls-fold>summary::-webkit-details-marker,.ls-panel-inner .ls-overview-setup>summary::-webkit-details-marker{display:none}
.ls-panel-inner .ls-fold>summary::after,.ls-panel-inner .ls-overview-setup>summary::after{content:"";width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);margin:0 3px 4px auto;opacity:.65;flex:none}
.ls-panel-inner .ls-fold[open]>summary::after,.ls-panel-inner .ls-overview-setup[open]>summary::after{transform:rotate(225deg);margin-bottom:0}
.ls-panel-inner .ls-fold[open]{padding-bottom:8px}
.ls-panel-inner .ls-fold>summary i,.ls-panel-inner .ls-overview-setup>summary i{color:var(--ls-rose);flex:none}
.ls-panel-inner .ls-dossier{box-sizing:border-box;min-width:0;padding:13px;border:1px solid color-mix(in srgb,var(--ls-rose) 35%,transparent);border-radius:15px;background:linear-gradient(150deg,color-mix(in srgb,var(--ls-rose) 8%,transparent),var(--ls-surface));margin:0 0 8px;overflow-wrap:anywhere}
.ls-dossier-heading{display:flex;align-items:center;gap:9px;margin-bottom:8px}
.ls-dossier-heading h3{margin:0;font-size:15px;font-weight:650}
.ls-dossier-icon{width:29px;height:29px;border-radius:9px;display:grid;place-items:center;color:var(--ls-rose);background:color-mix(in srgb,var(--ls-rose) 17%,transparent);flex:none}
.ls-dossier-summary{font-size:14px;line-height:1.5;margin:0 0 12px;white-space:pre-wrap}
.ls-dossier-meters{display:grid;gap:9px;margin:0 0 10px}
.ls-meter-caption{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;margin-bottom:4px}
.ls-meter-caption span{min-width:0}.ls-meter-caption i{color:var(--ls-meter-color);margin-right:3px}.ls-meter-caption b{font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:500;opacity:.85}
.ls-meter-track{height:5px;border-radius:8px;background:color-mix(in srgb,var(--ls-ink) 12%,transparent);overflow:hidden}.ls-meter-track span{height:100%;display:block;border-radius:inherit;background:var(--ls-meter-color)}
.ls-dossier-next{background:color-mix(in srgb,var(--ls-sage) 9%,transparent);border-left:2px solid var(--ls-sage);padding:8px 10px;border-radius:0 9px 9px 0;margin:9px 0;font-size:13px;line-height:1.45}
.ls-dossier-next small{display:block;color:var(--ls-sage);font-size:11px;margin-bottom:3px}
.ls-dossier-detail{padding:7px 0;border-top:1px solid var(--ls-line)}.ls-dossier-detail h4{font-size:12px;margin:0}.ls-dossier-detail h4 i{color:var(--ls-blue)}
.ls-dossier-footer{display:flex;align-items:center;gap:6px;font-size:11px;opacity:.8;margin-top:8px}.ls-dossier-footer i{color:var(--ls-blue)}
.ls-compact-history{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;margin:6px 0;padding:6px 9px;border:1px solid var(--ls-line);border-radius:10px}.ls-compact-history span{min-width:0}.ls-compact-history span i{color:var(--ls-sage)}
.ls-panel-inner .ls-relationship-card:not(:has([data-ls-act="relation-save"])){display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px}.ls-panel-inner .ls-relationship-card:not(:has([data-ls-act="relation-save"])) h4{margin:0}.ls-panel-inner .ls-relationship-card:not(:has([data-ls-act="relation-save"])) .ls-chips{flex:1;margin:0;min-width:100px}.ls-panel-inner .ls-relationship-card:not(:has([data-ls-act="relation-save"])) .ls-actions{margin:0;flex:0 0 auto}
.ls-panel-inner .ls-overview-setup:not([open]){padding-top:2px;padding-bottom:2px}
.ls-panel-inner #ls-auto-log>.ls-section-title{display:none}
.ls-panel-inner .ls-d.up{background:color-mix(in srgb,var(--ls-sage) 20%,transparent);color:var(--ls-sage)}.ls-panel-inner .ls-d.dn{background:color-mix(in srgb,var(--ls-rose) 20%,transparent);color:var(--ls-rose)}.ls-panel-inner .ls-d.big{background:linear-gradient(135deg,#a4657c,#926d59);color:white}
@media(max-width:560px){
 .ls-panel-inner{--ls-mobile-accent:var(--ls-rose)}
 .ls-panel-inner .ls-dossier{padding:11px}
 .ls-panel-inner .ls-dossier-summary{font-size:13px}
 .ls-panel-inner .ls-dossier-meters{gap:7px}
 .ls-panel-inner .ls-compact-history .menu_button{min-height:38px;padding:5px 9px!important;font-size:12px}
 .ls-panel-inner .ls-relationship-card:not(:has([data-ls-act="relation-save"])) .ls-actions>.menu_button{min-height:36px!important;flex:0 0 auto!important}
}

/* beta.15: small live scoring status; review history is separate. */
.ls-dossier-score{margin:0 0 8px;padding:8px 11px;border:1px solid var(--ls-line);border-radius:11px;background:var(--ls-surface)}
.ls-dossier-score-line{display:flex;align-items:center;justify-content:space-between;font-size:12px;gap:8px}
.ls-dossier-score-line strong{font-size:15px;font-variant-numeric:tabular-nums}
.ls-dossier-score-line .up{color:var(--ls-sage)}.ls-dossier-score-line .dn{color:var(--ls-rose)}
.ls-score-tag-status{font-size:11px;color:var(--ls-sage);margin-top:4px}.ls-score-tag-status.missing{color:var(--ls-sand)}
.ls-log-heading{font-size:12px;font-weight:600;margin:7px 0}
#ls-pace-seg button{min-width:0;white-space:normal;line-height:1.25}

/* beta.16: optional emotional depth, compact by default. */
.ls-extra-meters{padding:5px 0 2px}
.ls-dossier-tension{border-left:2px solid var(--ls-rose);background:color-mix(in srgb,var(--ls-rose) 7%,transparent);padding:8px 10px;margin:8px 0;border-radius:0 9px 9px 0;font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.ls-dossier-tension small{display:block;color:var(--ls-rose);font-size:11px;margin-bottom:3px}

/* Native groups use member cards, not the legacy single-heart summary. */
.ls-native-group .ls-dash-heart,.ls-native-group .ls-dash-chip,.ls-native-group .ls-dash-spark,.ls-native-group #ls-sparkline-section,.ls-native-group [data-pane="overview"]>.ls-hide-auto,.ls-native-group [data-pane="overview"]>.ls-fold{display:none!important}

.ls-panel-inner .ls-npc-options{margin:6px 8px 8px}
.ls-panel-inner .ls-npc-rt-row{flex-wrap:wrap}
.ls-panel-inner .ls-npc-names{flex-wrap:wrap;min-width:0}
.ls-panel-inner .ls-npc-names input{min-width:0;max-width:100%}
@media(max-width:560px){.ls-panel-inner .ls-npc-meta{flex-wrap:wrap}.ls-panel-inner .ls-npc-body{min-width:0}.ls-panel-inner .ls-npc-top{gap:6px;padding:8px}.ls-panel-inner .ls-npc-score-row{flex-wrap:wrap}}

/* beta.18: theme-aware appearance, compact diary and hero cards */
:root[data-ls-palette="dark"] .ls-panel-inner{--ls-rose:#a96579;--ls-blue:#7794b1;--ls-sage:#849d79;--ls-sand:#b38f70;--ls-muted:#858c9b}
:root[data-ls-palette="classic"] .ls-panel-inner{--ls-rose:#ff4466;--ls-blue:#5b8fd6;--ls-sage:#69d66b;--ls-sand:#e8923a;--ls-muted:#a1a8b4}
:root[data-ls-palette="pastel"] .ls-panel-inner{--ls-muted:#a1a8b4}
:root.ls-no-glow #ls-widget,:root.ls-no-glow #ls-widget:hover,:root.ls-no-glow #ls-widget .ls-trend-arrow,:root.ls-no-glow .ls-dash-heart,:root.ls-no-glow .ls-dash-trend{filter:none!important}
:root.ls-no-glow .ls-heart-blur{filter:none!important}
:root.ls-no-glow .ls-npc-bar-fill,:root.ls-no-glow .ls-npc-bar-neg{box-shadow:none!important}
.ls-panel-inner .ls-palette-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:6px 0 10px}
.ls-palette-choice{min-width:0;display:flex;flex-direction:column;align-items:center;gap:5px;min-height:54px;padding:7px 3px;border:1px solid var(--ls-line);border-radius:9px;color:var(--ls-ink);background:var(--ls-surface);font:inherit;font-size:12px;cursor:pointer}
.ls-palette-choice.on{border-color:var(--ls-rose);background:color-mix(in srgb,var(--ls-rose) 12%,transparent)}
.ls-palette-dots{display:flex;gap:3px}.ls-palette-dots i{width:11px;height:11px;border-radius:50%;display:block}
.ls-look-toggles{display:grid;gap:4px;margin:7px 0}
.ls-look-toggle{display:flex;align-items:center;gap:8px;min-height:38px;padding:2px 4px;font-size:13px;cursor:pointer}.ls-look-toggle i{color:var(--ls-rose);width:18px;text-align:center}.ls-look-toggle span{flex:1}
.ls-look-toggle input{appearance:none!important;-webkit-appearance:none!important;position:relative;width:35px!important;height:20px!important;border-radius:12px!important;background:color-mix(in srgb,var(--ls-ink) 18%,transparent)!important;border:0!important;flex:none;cursor:pointer}
.ls-look-toggle input::before{content:"";position:absolute;top:3px;left:3px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform .15s}
.ls-look-toggle input:checked{background:var(--ls-rose)!important}.ls-look-toggle input:checked::before{transform:translateX(15px)}
.ls-look-toggle input:focus-visible{outline:2px solid var(--ls-blue);outline-offset:2px}
.ls-diary .ls-dossier-meters{gap:9px}.ls-diary .ls-meter-caption{font-size:13px}.ls-diary .ls-meter-track{height:5px}
.ls-diary-part{margin:11px 0;overflow-wrap:anywhere}.ls-diary-part>small{display:block;color:var(--ls-ink);opacity:.65;font-size:12px;margin-bottom:5px}.ls-diary-part>.ls-pre{font-size:14px;line-height:1.55;white-space:pre-wrap}
.ls-panel-inner .ls-diary-details{padding:0;border:0;background:transparent}.ls-panel-inner .ls-diary-details[open]>summary{border-bottom:1px solid var(--ls-line);margin-bottom:5px}
.ls-panel-inner .ls-secret-thought>summary{justify-content:center}.ls-panel-inner .ls-secret-thought>summary::after{margin-left:auto}
.ls-hero-count{margin-left:auto;opacity:.65;font-size:12px}
.ls-hero-row{display:flex;align-items:center;gap:9px;width:100%;text-align:left;color:var(--ls-ink);font:inherit;padding:9px 0;background:none;border:0;border-bottom:1px solid var(--ls-line);cursor:pointer;min-width:0}
.ls-hero-avatar{position:relative;width:42px;height:42px;border-radius:10px;display:grid;place-items:center;overflow:hidden;background:var(--ls-surface);color:var(--ls-blue);flex:none}.ls-hero-avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ls-hero-info{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}.ls-hero-info b{font-size:13px;overflow-wrap:anywhere}.ls-hero-info small{font-size:11px;opacity:.65}.ls-hero-bar{height:4px;background:var(--ls-line);border-radius:5px;overflow:hidden}.ls-hero-bar i{display:block;height:100%;border-radius:5px}
.ls-hero-row>strong{font-size:14px;white-space:nowrap}.ls-hero-row>strong small,.ls-npc-compact-score small{display:block;font-size:10px;opacity:.65}.ls-hero-row>i{font-size:10px;opacity:.6}.ls-hero-manage{width:100%;margin-top:8px}
.ls-npc-compact-name{font-weight:600;font-size:14px;overflow-wrap:anywhere}.ls-npc-compact-sub{font-size:12px;opacity:.7}.ls-npc-compact-score{font-size:17px;font-weight:600;text-align:right;white-space:nowrap}
.ls-npc-options .ls-npc-del-btn{position:static;width:auto;height:auto}
.ls-panel-inner .ls-locked{padding:7px 10px;font-size:12px}
@media(max-width:560px){.ls-panel-inner .ls-appearance .ls-row{flex-wrap:wrap}.ls-panel-inner .ls-palette-choice{min-height:52px}.ls-diary-part>.ls-pre{font-size:14px}.ls-panel-inner .ls-nav{position:relative!important;top:auto!important}}

/* Avatar picker uses existing local card files; no copies for linked images. */
.ls-avatar-picker[hidden],.ls-dash-avatar[hidden]{display:none!important}
.ls-dash-avatar{position:relative;width:44px;height:44px;flex:none;border-radius:10px;overflow:hidden;display:grid;place-items:center;background:var(--ls-surface);color:var(--ls-blue)}
.ls-dash-avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ls-avatar-picker{padding:9px;margin:6px 8px;border:1px solid var(--ls-line);border-radius:10px;background:var(--ls-surface)}
.ls-avatar-picker-head{display:flex;align-items:center;gap:6px}.ls-avatar-picker-head input{min-width:0;flex:1}
.ls-avatar-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin:7px 0;max-height:240px;overflow:auto;overscroll-behavior:contain}
.ls-avatar-choice{display:flex;align-items:center;gap:7px;min-width:0;padding:5px;border:1px solid var(--ls-line);border-radius:8px;background:transparent;color:var(--ls-ink);font:inherit;text-align:left;cursor:pointer}
.ls-avatar-choice>span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.ls-avatar-choice .ls-hero-avatar{width:32px;height:32px;border-radius:7px}
@media(max-width:560px){.ls-dash-avatar{width:36px;height:36px}.ls-avatar-results{max-height:200px}}

.ls-hero-diary>summary{list-style:none}.ls-hero-diary>summary::-webkit-details-marker{display:none}
.ls-hero-diary[open]>summary>i:last-child{transform:rotate(180deg)}
.ls-hero-diary-body{padding:10px 0 7px;border-bottom:1px solid var(--ls-line);min-width:0}
.ls-hero-selection{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px;padding:5px 0;max-height:180px;overflow:auto}
.ls-hero-selection label{min-width:0;font-size:12px;overflow-wrap:anywhere}
.ls-hero-diary-body .ls-actions>.menu_button{flex:1}

/* Native button switches, insulated from Tavern checkbox pseudo-elements. */
.ls-panel-inner .ls-look-toggle{appearance:none!important;-webkit-appearance:none!important;width:100%;border:0!important;background:transparent!important;box-shadow:none!important;text-shadow:none!important;display:flex;align-items:center;gap:8px;min-height:44px;padding:4px 3px;color:var(--ls-ink);font:inherit;font-size:13px;text-align:left;cursor:pointer;touch-action:manipulation}
.ls-panel-inner .ls-look-toggle>i{flex:none;color:var(--ls-rose);width:18px;text-align:center}
.ls-panel-inner .ls-look-toggle>span:not(.ls-look-track){flex:1}
.ls-panel-inner .ls-look-toggle .ls-look-track{display:block;position:relative;flex:0 0 36px;width:36px;height:21px;border-radius:20px;background:color-mix(in srgb,var(--ls-ink) 18%,transparent);border:1px solid var(--ls-line);pointer-events:none;box-sizing:border-box}
.ls-panel-inner .ls-look-toggle .ls-look-track>i{position:absolute;display:block;top:3px;left:3px;width:13px;height:13px;border-radius:50%;background:#fff;transform:none;transition:transform .15s;pointer-events:none}
.ls-panel-inner .ls-look-toggle[aria-checked="true"] .ls-look-track{background:var(--ls-rose);border-color:var(--ls-rose)}
.ls-panel-inner .ls-look-toggle[aria-checked="true"] .ls-look-track>i{transform:translateX(15px)}
.ls-panel-inner .ls-look-toggle:focus-visible,.ls-panel-inner .ls-palette-choice:focus-visible{outline:2px solid var(--ls-blue);outline-offset:2px}
.ls-panel-inner .ls-palette-choice{touch-action:manipulation;box-shadow:none!important;text-shadow:none!important}
.ls-look-style{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin:6px 0}
.ls-look-style .ls-palette-choice{min-height:38px;justify-content:center}
.ls-look-preview{min-height:76px;display:flex;align-items:center;justify-content:center;gap:14px;padding:9px;margin:4px 0 7px;border-radius:10px;background:var(--ls-surface);border:1px solid var(--ls-line)}
.ls-preview-heart{position:relative;display:block;flex:none}.ls-preview-heart>svg{width:100%;height:100%;display:block}
.ls-look-preview[data-glow="true"] .ls-preview-heart{filter:drop-shadow(0 0 9px color-mix(in srgb,var(--ls-preview-col) 65%,transparent))}
.ls-look-preview[data-style="blur"] .ls-preview-heart>svg{opacity:.82}
.ls-preview-trend{position:absolute;right:-4px;top:0;color:var(--ls-sage);font-size:12px}.ls-preview-chart{width:68px;color:var(--ls-rose)}.ls-preview-chart svg{width:100%;height:auto}.ls-preview-hidden{font-size:12px;opacity:.7}
:root.ls-no-glow #ls-widget,:root.ls-no-glow #ls-widget *,:root.ls-no-glow .ls-dash-heart,:root.ls-no-glow .ls-dash-trend{filter:none!important;box-shadow:none!important;text-shadow:none!important}

.ls-panel-inner .ls-hero-picks{gap:5px;margin:4px 0}
.ls-panel-inner .ls-hero-picks>.menu_button{flex:1;min-width:0;font-size:12px}
.ls-panel-inner .ls-hero-selection label:has(input:disabled){opacity:.55}

.ls-panel-inner .ls-group-auto-head{border:1px solid var(--ls-line);border-radius:11px;padding:4px 9px;margin:6px 0 8px;background:var(--ls-surface)}
.ls-panel-inner .ls-group-auto-state{font-size:11px;opacity:.8;padding:0 3px 6px}
.ls-panel-inner .ls-group-auto-options{margin:0 0 5px}
.ls-panel-inner .ls-group-interval{display:flex;align-items:center;gap:7px;font-size:12px}
.ls-panel-inner .ls-group-interval select{width:auto;min-width:55px;min-height:36px}
.ls-panel-inner .ls-group-auto-head button:disabled{opacity:.55}

.ls-panel-inner .ls-heart-memory>summary{gap:7px}
.ls-memory-count{font-size:11px;font-weight:400;opacity:.7;margin-left:auto}
.ls-panel-inner .ls-heart-memory>summary::after{margin-left:4px}
.ls-memory-list{max-height:300px;overflow:auto;overscroll-behavior:contain}
.ls-memory-entry{display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--ls-line)}
.ls-memory-icon{display:grid;place-items:center;flex:0 0 25px;height:25px;border-radius:8px;background:var(--ls-surface);font-size:12px}
.ls-memory-text{flex:1;min-width:0;font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.ls-memory-text>small{display:block;font-size:10px;opacity:.65;margin-bottom:3px}
.ls-memory-source{font-size:11px;opacity:.8;margin-top:3px}
.ls-memory-source>summary{cursor:pointer;min-height:26px;display:flex;align-items:center}
.ls-memory-source q{display:block;padding:5px 0 5px 7px;border-left:1px solid var(--ls-line)}

:root.ls-hide-chat-heart #ls-widget{display:none!important;visibility:hidden!important;pointer-events:none!important}
:root.ls-hide-dashboard-heart .ls-dash-heart>svg{visibility:hidden}
:root.ls-hide-dashboard-heart .ls-dash-heart{filter:none!important}
:root.ls-hide-dashboard-heart .ls-dash-score .hh-num{color:var(--ls-ink);text-shadow:none}
:root.ls-hide-dashboard-heart .ls-dash-score .hh-den{color:var(--ls-ink);opacity:.65}
.ls-panel-inner .ls-heart-quick{flex:none;display:grid;place-items:center;min-width:36px;min-height:36px;border:1px solid var(--ls-line);border-radius:9px;background:var(--ls-surface);color:var(--ls-rose);cursor:pointer;touch-action:manipulation;box-shadow:none}
.ls-panel-inner .ls-heart-quick[aria-pressed="false"]{color:var(--ls-muted,#a1a8b4)}
.ls-panel-inner .ls-initiative-box{margin:6px 0 8px;padding:4px 10px;border:1px solid var(--ls-line);border-radius:11px;background:var(--ls-surface)}
.ls-initiative-caption{font-size:11px;opacity:.8;padding:0 3px 6px}
.ls-panel-inner .ls-initiative-seg button{min-width:0;white-space:normal;line-height:1.2;font-size:12px}
.ls-panel-inner .ls-initiative-box .ls-fold{margin-bottom:5px}
@media(max-width:560px){.ls-panel-inner .ls-dash{gap:7px}.ls-panel-inner .ls-heart-quick{min-width:32px;min-height:36px}}

.ls-panel-inner .ls-memory-entry{flex-wrap:wrap}
.ls-panel-inner .ls-memory-text{flex:1 1 120px}
.ls-memory-actions{display:flex;gap:4px;flex:none;align-items:flex-start}
.ls-panel-inner .ls-memory-actions .menu_button{min-width:36px;min-height:36px;margin:0;padding:5px;border-radius:8px;touch-action:manipulation}
.ls-memory-pin[aria-pressed="true"]{color:var(--ls-sand)!important;border-color:var(--ls-sand)!important}
.ls-memory-delete{opacity:.7}.ls-memory-delete:hover{opacity:1;color:var(--ls-rose)}

/* beta.28: stable mobile sheet; one scroll area, real dismiss controls. */
.ls-sheet-ready::before{display:none!important;content:none!important}
.ls-sheet-bar{position:relative;display:flex;align-items:center;justify-content:center;flex:0 0 42px;min-height:42px;width:100%;box-sizing:border-box;z-index:11}
.ls-sheet-bar button{appearance:none;-webkit-appearance:none;display:grid;place-items:center;min-height:40px;border:0!important;background:transparent!important;box-shadow:none!important;text-shadow:none!important;color:var(--SmartThemeBodyColor,#eee);cursor:pointer;touch-action:manipulation;padding:0!important}
.ls-sheet-handle{width:100%;max-width:180px}
.ls-sheet-handle span{display:block;width:40px;height:4px;border-radius:4px;background:currentColor;opacity:.5;pointer-events:none}
.ls-sheet-x{position:absolute;right:0;top:0;width:44px;font-size:18px}
.ls-sheet-bar button:focus-visible{outline:2px solid var(--ls-blue,#91b2d0);outline-offset:-3px;border-radius:8px}
@media(max-width:560px){
 dialog.ls-sheet-ready[open],.ls-fallback-modal.ls-sheet-ready{
  display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:flex-start!important;
  box-sizing:border-box!important;position:fixed!important;inset:auto 6px var(--ls-sheet-bottom,0px) 6px!important;
  width:calc(100vw - 12px)!important;max-width:calc(100vw - 12px)!important;
  height:var(--ls-sheet-height,90dvh)!important;max-height:var(--ls-sheet-height,90dvh)!important;min-height:0!important;
  margin:0!important;padding:4px 12px max(10px,env(safe-area-inset-bottom))!important;
  transform:none!important;border-radius:18px 18px 0 0!important;overflow:hidden!important;
 }
 dialog.ls-sheet-ready .popup-body{display:flex!important;flex-direction:column!important;flex:1 1 0%!important;min-height:0!important;max-height:100%!important;height:auto!important;overflow:hidden!important}
 dialog.ls-sheet-ready .popup-content,.ls-fallback-modal.ls-sheet-ready>.ls-popup-root{
  flex:1 1 0%!important;min-height:0!important;max-height:none!important;height:auto!important;overflow-y:auto!important;overflow-x:hidden!important;
  overscroll-behavior:contain;-webkit-overflow-scrolling:touch;
 }
 dialog.ls-sheet-ready .popup-controls,.ls-fallback-modal.ls-sheet-ready>.ls-fallback-close{display:none!important}
 .ls-sheet-ready .ls-panel-inner{padding-bottom:8px!important}
 .ls-fallback-overlay:has(>.ls-sheet-ready){overflow:hidden!important;padding:0!important}
}

@media(max-width:560px){#ls-pace-seg{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}#ls-pace-seg button{min-width:0;white-space:normal}}

`;
export function injectAutoStyles() {
  if ($id('ls-autoview-styles')) return;
  const s = document.createElement('style'); s.id = 'ls-autoview-styles'; s.textContent = AUTO_CSS + STORY_CORE_CSS; document.head.appendChild(s);
}
