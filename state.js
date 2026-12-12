import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, toast, loveData, getCharKey, getCharName, getCharProfile } from './config.js';

// ─── Пресеты ─────────────────────────────────────────────────────────────────
export function snapshotCurrentData(name) {
  const d = loveData();
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name,
    createdAt: new Date().toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }),
    maxScore: d.maxScore,
    scoreChanges:         JSON.parse(JSON.stringify(d.scoreChanges         || [])),
    scaleInterpretations: JSON.parse(JSON.stringify(d.scaleInterpretations || [])),
    milestones:           JSON.parse(JSON.stringify((d.milestones || []).map(m => ({ ...m, done: false }))))
  };
}

// Keep legacy preset payloads; repair metadata instead of deleting unnamed presets.
export function isPresetRecord(p) {
  return p !== null && typeof p === 'object' && !Array.isArray(p);
}

export function presetList() {
  const c = cfg();
  let changed = false;
  if (!Array.isArray(c.presets)) {
    c.presets = c.presets == null ? [] : [c.presets];
    changed = true;
  }
  const used = new Set(c.presets.filter(isPresetRecord).map(p => String(p.id ?? '')));
  const seen = new Set();
  for (const p of c.presets) {
    if (!isPresetRecord(p)) continue;
    if (typeof p.name !== 'string' || !p.name.trim()) {
      p.name = 'Без названия';
      changed = true;
    }
    const id = typeof p.id === 'string' || typeof p.id === 'number' ? String(p.id) : '';
    if (!id.trim() || seen.has(id)) {
      let next;
      do { next = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); } while (used.has(next));
      p.id = next;
      used.add(next);
      changed = true;
    } else if (p.id !== id) {
      p.id = id;
      changed = true;
    }
    seen.add(p.id);
  }
  if (changed) saveSettingsDebounced();
  return c.presets;
}

export function savePreset(name) {
  if (!name.trim()) { toast('warning', 'Введи название пресета'); return; }
  const presets = presetList();
  const existing = presets.findIndex(p => isPresetRecord(p) && p.name === name.trim());
  const snap = snapshotCurrentData(name.trim());
  if (existing >= 0) presets[existing] = snap;
  else presets.push(snap);
  saveSettingsDebounced();
  toast('success', 'Пресет «' + name.trim() + '» сохранён');
}

export function applyPresetData(src, mode, sections) {
  const d = loveData();
  if (mode === 'replace') {
    if (sections.changes)    d.scoreChanges         = JSON.parse(JSON.stringify(src.scoreChanges         || []));
    if (sections.ranges)     d.scaleInterpretations = JSON.parse(JSON.stringify(src.scaleInterpretations || []));
    if (sections.milestones) d.milestones           = JSON.parse(JSON.stringify(src.milestones           || []));
    if (sections.maxScore)   { d.maxScore = src.maxScore || d.maxScore; cfg().maxScore = d.maxScore; }
  } else {
    if (sections.changes) {
      const existing = new Set(d.scoreChanges.map(x => x.delta+'|'+x.description));
      (src.scoreChanges||[]).forEach(x => { if(!existing.has(x.delta+'|'+x.description)) d.scoreChanges.push(JSON.parse(JSON.stringify(x))); });
    }
    if (sections.ranges) {
      const existing = new Set(d.scaleInterpretations.map(x => x.min+'|'+x.max));
      (src.scaleInterpretations||[]).forEach(x => { if(!existing.has(x.min+'|'+x.max)) d.scaleInterpretations.push(JSON.parse(JSON.stringify(x))); });
    }
    if (sections.milestones) {
      const existing = new Set(d.milestones.map(x => x.threshold));
      (src.milestones||[]).forEach(x => { if(!existing.has(x.threshold)) d.milestones.push(JSON.parse(JSON.stringify(x))); });
    }
  }
  saveSettingsDebounced();
}

export function loadPresetUI(src) {
  const mode     = document.querySelector('input[name=ls-load-mode]:checked')?.value || 'replace';
  const sections = {
    changes:    document.getElementById('ls-load-changes')?.checked    ?? true,
    ranges:     document.getElementById('ls-load-ranges')?.checked     ?? true,
    milestones: document.getElementById('ls-load-milestones')?.checked ?? true,
    maxScore:   document.getElementById('ls-load-maxscore')?.checked   ?? true
  };
  applyPresetData(src, mode, sections);
  toast('success', 'Пресет «' + src.name + '» применён (' + mode + ')');
}

export function deletePreset(id) {
  const c = cfg();
  c.presets = presetList().filter(p => !isPresetRecord(p) || p.id !== id);
  saveSettingsDebounced();
}

export function exportPresetJSON(src) {
  const blob = new Blob([JSON.stringify(src, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ls-preset-' + (src.name||'preset').replace(/[^a-zа-яё0-9_-]/gi,'_').slice(0,40) + '.json';
  a.click(); URL.revokeObjectURL(a.href);
  toast('success', 'Скачиваю «' + (src.name||'preset') + '.json»');
}

export function importPresetFromJSON(json) {
  try {
    const src = JSON.parse(json.trim());
    if (!isPresetRecord(src)) throw new Error('Ожидался объект пресета');
    if (typeof src.name !== 'string' || !src.name.trim()) src.name = 'Импорт ' + new Date().toLocaleTimeString('ru-RU');
    if (!src.id)   src.id   = Date.now().toString(36);
    if (!src.createdAt) src.createdAt = new Date().toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
    presetList().push(src);
    presetList();
    saveSettingsDebounced();
    toast('success', 'Пресет «' + src.name + '» импортирован');
  } catch(e) { toast('error', 'Неверный JSON: ' + e.message); }
}

export function autoSnapshot(reason) {
  const name = reason + ' ' + new Date().toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
  const presets = presetList();
  const autoSnaps = presets.filter(p => isPresetRecord(p) && p.name.startsWith('🔄'));
  if (autoSnaps.length >= 5) presets.splice(presets.indexOf(autoSnaps[0]), 1);
  presets.push(snapshotCurrentData('🔄 ' + name));
  saveSettingsDebounced();
}

// ─── Профиль персонажа ───────────────────────────────────────────────────────
// Те же правила/диапазоны/события/макс., что и в пресете, но привязаны к карточке:
// новый чат с этим персонажем стартует с ними, а не с дефолта.
export function saveCharProfile() {
  const key = getCharKey();
  if (!key) { toast('warning', 'Профиль привязывается к карточке персонажа — в группе или без персонажа его не создать'); return false; }
  const c = cfg();
  if (!c.characterProfiles) c.characterProfiles = {};
  const snap = snapshotCurrentData(getCharName() || key);
  c.characterProfiles[key] = { charName: getCharName(), updatedAt: snap.createdAt, maxScore: snap.maxScore,
    scoreChanges: snap.scoreChanges, scaleInterpretations: snap.scaleInterpretations, milestones: snap.milestones };
  saveSettingsDebounced();
  toast('success', 'Профиль «' + (getCharName() || key) + '» сохранён — новые чаты начнутся с этих правил');
  return true;
}

export function deleteCharProfile() {
  const key = getCharKey(); const c = cfg();
  if (!key || !c.characterProfiles?.[key]) return false;
  delete c.characterProfiles[key];
  saveSettingsDebounced();
  toast('success', 'Профиль персонажа удалён');
  return true;
}

export function applyCharProfileToCurrentChat() {
  const prof = getCharProfile();
  if (!prof) { toast('warning', 'У этого персонажа нет профиля'); return false; }
  applyPresetData(prof, 'replace', { changes: true, ranges: true, milestones: true, maxScore: true });
  toast('success', 'Профиль применён к этому чату');
  return true;
}
