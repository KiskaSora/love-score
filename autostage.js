// Стадии отношений для авто-режима (чистые функции, без зависимостей).
// Считаются по доле очков от максимума; цвет сердечка и подпись в шапке следуют стадии.
export const AUTO_STAGES = [
  { id: 'tense',   label: 'Напряжение',      icon: 'fa-snowflake',    color: '#a1a8b4', deep: '#6c7484' },
  { id: 'meet',    label: 'Знакомство',      icon: 'fa-hand',         color: '#91b2d0', deep: '#627f9d' },
  { id: 'watch',   label: 'Присматривается', icon: 'fa-eye',          color: '#a8bcb4', deep: '#6f9084' },
  { id: 'near',    label: 'Сближение',       icon: 'fa-link',         color: '#d5b698', deep: '#a08467' },
  { id: 'trust',   label: 'Доверие',         icon: 'fa-handshake',    color: '#d7a1af', deep: '#a66e82' },
  { id: 'bond',    label: 'Привязанность',   icon: 'fa-heart',        color: '#ce91a4', deep: '#a65f78' },
  { id: 'intimate',label: 'Близость',        icon: 'fa-heart-circle-check', color: '#c77d91', deep: '#96516a' },
];
export function autoStage(score, max) {
  const r = (Number(score) || 0) / Math.max(1, Number(max) || 100);
  const i = r < 0 ? 0 : r < 0.10 ? 1 : r < 0.25 ? 2 : r < 0.45 ? 3 : r < 0.65 ? 4 : r < 0.85 ? 5 : 6;
  return AUTO_STAGES[i];
}
export function autoStageOn(c) { return c?.autoSlowBurn === true && !c?.groupMode; }
// Куда ставить очки, когда уровень отношений выбирают вручную: середина стадии (для «Напряжения» — небольшой минус).
const MID = [-0.1, 0.05, 0.175, 0.35, 0.55, 0.75, 0.92];
export function stagePoint(i, max) { const m = Math.max(1, Number(max) || 100); return Math.round(m * MID[i] * 10) / 10; }
