import * as WI from '../../../world-info.js';
import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, chatLoveData, MIN_SCORE, RELATION_TYPES, toast, escHtml, reanchorSnapshots, getChatId } from './config.js';
import { appearanceColors, _h2r, refreshWidget }        from './heart.js';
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

const FIGURE_RULE = 'Use FIGURE SPACE (U+2007) between words inside the string values only. Keep JSON keys, separators, numbers and structure unchanged.';
const PREAMBLES = ['Sure.', 'Sure,', 'Okay.', 'Okay,', 'Understood.', 'Understood,', 'Here is the result:', "Here's the result:", 'Here is the output:', "Here's the output:", 'The result is:', 'Конечно.', 'Хорошо.', 'Вот результат:'];
const _noPrefill = new Set();   // профили, которые не принимают финальное сообщение ассистента
function rootMsg(e) { let cur = e, m = '', n = 0; while (cur && n++ < 6) { m = String(cur?.message || cur) || m; cur = cur?.cause; } return m; }
function stripPreamble(t) {
  let out = String(t || '').trimStart(), ch = true;
  while (ch) { ch = false; for (const p of PREAMBLES) if (out.toLowerCase().startsWith(p.toLowerCase())) { out = out.slice(p.length).trimStart(); ch = true; } }
  return out;
}
// prefill: начало ответа (последнее сообщение ассистента); figureSpaces: просить U+2007 между словами;
// noThink: просить не рассуждать (подсказка в промпте + reasoning_effort «min», который таверна переводит под провайдера).
// Возвращает всегда полный текст (prefill + продолжение). Если провайдер отвергает префилл или reasoning_effort,
// запрос повторяется без него, и для этого профиля параметр больше не шлётся.
const _noEffort = new Set();
const NO_THINK_RULE = 'Do not use extended reasoning. Answer immediately with the JSON object only.';
export async function callLLM({ system, user, temperature = 0.7, maxTokens = 1000, includePreset = true, prefill = '', figureSpaces = false, noThink = false }) {
  const err = apiConfigError(); if (err) throw new Error(err);
  const svc = SillyTavern?.getContext?.()?.ConnectionManagerRequestService;
  if (!svc?.sendRequest) throw new Error('Connection Manager недоступен — включи расширение Connection Manager или обнови таверну');
  const id = getSelectedProfile().id;
  const sys = system + (figureSpaces ? '\n\n' + FIGURE_RULE : '') + (noThink ? '\n\n' + NO_THINK_RULE : '');
  let usePf = !!prefill && !_noPrefill.has(id), useEff = !!noThink && !_noEffort.has(id);
  const send = async () => {
    const messages = [{ role:'system', content:sys }, { role:'user', content:user }];
    if (usePf) messages.push({ role:'assistant', content:prefill });
    const payload = { temperature }; if (useEff) payload.reasoning_effort = 'min';
    const res = await svc.sendRequest(id, messages, maxTokens, { stream:false, extractData:true, includePreset, includeInstruct:false }, payload);
    return typeof res === 'string' ? res : (res?.content ?? '');
  };
  const BLOCK = /(prohibited|moderation|safety|policy|blocked|content filter)/i;
  let text, sentWithPf = usePf, tries = 0;
  for (let attempt = 0; ; attempt++) {  tries = attempt;
    sentWithPf = usePf;
    try { text = await send(); break; }
    catch (e) {
      const root = rootMsg(e);
      if (attempt >= 2 || BLOCK.test(root)) throw e;
      if (usePf && /(assistant|message|messages|role|alternat|last\s+message|prefill|conversation|model\s+turn|ending with a model|turn are not supported)/i.test(root)) { _noPrefill.add(id); usePf = false; continue; }
      if (useEff && /(reasoning|thinking|effort|unsupported|unrecognized|unknown|invalid)/i.test(root)) { _noEffort.add(id); useEff = false; continue; }
      throw e;
    }
  }
  globalThis.__lsLastCall = { prefill: sentWithPf, effort: useEff, retries: tries };   // для диагностики
  if (!String(text).trim()) throw new Error('ИИ вернул пустой ответ');
  text = String(text);
  if (sentWithPf) {
    text = stripPreamble(text);
    if (!/^\s*[\[{]/.test(text)) text = prefill.trim() + text;   // модель продолжила — склеиваем; ответила целиком — оставляем
  }
  return text;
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

export async function refreshSelectedLorebooks() {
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
  saveSettingsDebounced(); updatePromptInjection(); refreshWidget();
}

// Card images stay in SillyTavern; avatarCard is cosmetic, not group identity.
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
  document.dispatchEvent(new CustomEvent('ls-heroes-view'));
  const ct = document.getElementById('ls-group-list'); if (!ct) return;
  const npcs = groupNpcs();
  if (!npcs.length) { ct.innerHTML = '<div class="ls-group-empty"><i class="fa-solid fa-user-slash" style="margin-right:6px;"></i>Окружение пустое</div>'; return; }
  const openIds=new Set([...ct.querySelectorAll('.ls-npc-options[open]')].map(e=>e.dataset.nid));
  ct.innerHTML = npcs.map(npc => {
    const rt = RELATION_TYPES[npc.relationType||'neutral'] || RELATION_TYPES.neutral;
    const [r,g,b] = _h2r(rt.color);
    const palette=appearanceColors(),scoreColor=npc.score<0?palette.blue:palette.rose;
    const avatar=npcAvatarSource(npc);
    const avInner=avatar?`<img class="ls-npc-av-img" src="${escHtml(avatar)}" alt="" onerror="this.style.display='none'">`:'<div class="ls-npc-av-ph"><i class="fa-solid fa-user"></i></div>';
    const rtBtns = Object.entries(RELATION_TYPES).map(([k,v]) => {
      return `<span class="ls-npc-rt-btn ls-rt-${k}${npc.relationType===k?' ls-rt-active':''}" data-nid="${npc.id}" data-rt="${k}" title="${v.label}" style="color:${v.color}"><i class="fa-solid ${v.icon||'fa-heart'}"></i></span>`;
    }).join('');
    const isNeg = npc.score < 0;
    const barBaseColor=scoreColor;
    const barDeepColor=scoreColor;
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
          <div class="ls-npc-compact-name">${escHtml(npc.name||'NPC')}</div>
          <div class="ls-npc-compact-sub">${escHtml(rt.label)}</div>
        </div>
        <div class="ls-npc-compact-score" style="color:${scoreColor}">${escHtml(String(npc.score))}<small>/${escHtml(String(npc.maxScore))}</small></div>
      </div>
      <div class="ls-npc-bar-wrap">${barHTML}</div>
      <div class="ls-avatar-picker" hidden><div class="ls-avatar-picker-head"><input type="search" class="text_pole ls-avatar-search" placeholder="Поиск карточки…" aria-label="Поиск карточки"><button type="button" class="menu_button ls-avatar-close" title="Закрыть"><i class="fa-solid fa-xmark"></i></button></div><div class="ls-avatar-results"></div><div class="ls-actions"><button type="button" class="menu_button ls-avatar-auto" data-nid="${escHtml(npc.id)}">Авто</button><button type="button" class="menu_button ls-avatar-upload" data-nid="${escHtml(npc.id)}"><i class="fa-solid fa-upload"></i> Из файла</button></div></div>
      <details class="ls-fold ls-npc-options" data-nid="${escHtml(npc.id)}"${openIds.has(String(npc.id))?' open':''}><summary>Параметры персонажа</summary><div class="ls-npc-fields">          <div class="ls-npc-names">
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
<div class="ls-actions"><button class="menu_button ls-npc-del-btn" data-nid="${npc.id}" title="Убрать из окружения"><i class="fa-solid fa-xmark"></i> Убрать</button></div>
        ${npc.fromLorebook ? `<label class="ls-npc-lb-toggle" title="Описание уже есть в лорбуке — повторный инжект не нужен">
          <input type="checkbox" class="ls-npc-skip-desc" data-nid="${npc.id}" ${npc.skipDescInject?'checked':''}>
          <span style="font-size:10px;opacity:.55;"><i class="fa-solid fa-book" style="margin-right:3px;color:#a78bfa;"></i>Описание из лорбука — не дублировать в промпт</span>
        </label>` : ''}
        <textarea class="ls-npc-field ls-npc-desc" data-nid="${npc.id}" rows="2" placeholder="Описание / характер для промпта…" ${npc.skipDescInject?'style="opacity:.3;pointer-events:none;"':''}>${escHtml(npc.description||'')}</textarea>
      </div></details>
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
  $(ct).off('click','.ls-npc-rt-btn').on('click','.ls-npc-rt-btn', function() { const n=npc(this.dataset.nid); if(!n) return; n.relationType=this.dataset.rt;n.relationshipContext={...n.relationshipContext,locked:true}; save(); renderGroupNpcs(); });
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
    const nid = this.dataset.nid,chatId=getChatId();
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => {
      const file=inp.files?.[0];if(!file)return;
      if(!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)||file.size>12*1024*1024){toast('warning','Выбери PNG, JPEG, WebP или GIF до 12 МБ');return;}
      const url=URL.createObjectURL(file),img=new Image();
      img.onload=()=>{
        try{
          if(getChatId()!==chatId)return;
          const n=groupNpcs().find(x=>x.id===nid);if(!n)return;
          const canvas=document.createElement('canvas'),s=Math.min(1,256/Math.max(img.naturalWidth,img.naturalHeight));
          canvas.width=Math.max(1,Math.round(img.naturalWidth*s));canvas.height=Math.max(1,Math.round(img.naturalHeight*s));
          canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
          n.avatarUrl=canvas.toDataURL('image/webp',.86);delete n.avatarCard;save();renderGroupNpcs();

        }catch{toast('warning','Не удалось сохранить аватар');}finally{URL.revokeObjectURL(url);}
      };
      img.onerror=()=>{URL.revokeObjectURL(url);toast('warning','Не удалось открыть изображение');};
      img.src=url;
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
