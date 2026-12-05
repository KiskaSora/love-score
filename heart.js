import { isPulse, pulseText, pulseData, pulseHeartText } from './living-bonds.js';
import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, loveData, RELATION_TYPES, escHtml, fmtScore, getTrend, getNativeGroup, getChat, getChatId, findNativeNpc } from './config.js';
import { tr as i18nTr } from './i18n.js';
import { autoStage, autoStageOn } from './autostage.js';
import { isBoutique, boutiqueSVG, playBoutique, BOUTIQUE_CSS, pulseHeartSVG } from './heart-fx.js';


export const APPEARANCE_PALETTES = Object.freeze({
  pastel:{rose:'#ce91a4',blue:'#91b2d0',sage:'#b5c8a9',sand:'#d5b698',muted:'#a1a8b4'},
  dark:{rose:'#a96579',blue:'#7794b1',sage:'#849d79',sand:'#b38f70',muted:'#858c9b'},
  classic:{rose:'#ff4466',blue:'#5b8fd6',sage:'#69d66b',sand:'#e8923a',muted:'#a1a8b4'}
});
export function appearancePalette(value=cfg().appearancePalette){
  return Object.hasOwn(APPEARANCE_PALETTES,value)?value:'pastel';
}
export function appearanceColors(value=cfg().appearancePalette){return APPEARANCE_PALETTES[appearancePalette(value)];}
export function applyAppearance(){
  const c=cfg(),root=document.documentElement,p=appearancePalette();
  root.dataset.lsPalette=p;
  root.classList.toggle('ls-no-glow',c.widgetGlow===false);
  root.classList.toggle('ls-hide-chat-heart',c.widgetVisible===false||!c.isEnabled);
  root.classList.toggle('ls-hide-dashboard-heart',c.dashboardHeart===false);
}
export function paletteHeartColor(score,max,rt='neutral',value=cfg().appearancePalette,automatic=autoStageOn(cfg())){
  const p=appearancePalette(value),colors=appearanceColors(p);
  if(p==='classic'&&!automatic)return null; // original type colors in classic mode
  if(automatic){
    const id=autoStage(score,max).id;
    const map={tense:'muted',meet:'blue',watch:'sage',near:'sand',trust:'rose',bond:'rose',intimate:'rose'};
    return p==='pastel'?autoStage(score,max).color:colors[map[id]];
  }
  if(score<0)return colors.blue;
  return colors[({friendship:'blue',family:'sage',platonic:'sage',rival:'sand',neutral:'muted',hostile:'blue'})[rt]||'rose'];
}

// ─── Цветовые хелперы ────────────────────────────────────────────────────────
// A relationship's hue is independent of its numerical progress.
// Classic retains the original relation colors; other palettes stay muted.
export function relationshipHeartColor(type='neutral',value=cfg().appearancePalette){
 const p=appearancePalette(value),c=appearanceColors(p);
 if(p==='classic')return (RELATION_TYPES[type]||RELATION_TYPES.neutral).color;
 const map={neutral:c.muted,romance:c.rose,friendship:c.blue,family:c.sage,platonic:c.sage,rival:c.sand,obsession:p==='dark'?'#98516a':'#a75b73',hostile:p==='dark'?'#607786':'#718b98',alliance:p==='dark'?'#668c92':'#8cb9bf',mentorship:c.sand,business:c.blue,unrequited:p==='dark'?'#a16e86':'#c987a0',former:p==='dark'?'#8a7482':'#b09aa3',feud:p==='dark'?'#944d59':'#ae4659',custom:c.muted};
 return Object.hasOwn(map,type)?map[type]:c.muted;
}
export function storyHeartColors(score,max,type,palette=cfg().appearancePalette){
 return {outline:relationshipHeartColor(type,palette),fill:paletteHeartColor(score,max,type,palette,true)||appearanceColors(palette).muted};
}
export function _h2r(hex) {
  const h = hex.replace('#','');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}
export function _lerpHex(a, b, t) {
  const [r1,g1,b1] = _h2r(a), [r2,g2,b2] = _h2r(b);
  return '#' + [r1+t*(r2-r1), g1+t*(g2-g1), b1+t*(b2-b1)].map(v => Math.round(v).toString(16).padStart(2,'0')).join('');
}

// ─── Цвета сердца (SVG стиль) ─────────────────────────────────────────────────
export function heartColor(score, max, rt='neutral') {
  const themed=paletteHeartColor(score,max,rt);if(themed)return themed;
  const _t = RELATION_TYPES[rt] || RELATION_TYPES.neutral;
  const r  = Math.max(0, Math.min(1, Math.abs(score) / (score >= 0 ? max : 100)));
  if (score >= 0) {
    if (r <= 0.5) return _lerpHex('#ffffff', _t.color, Math.max(r * 2, 0.1));
    return _lerpHex(_t.color, _t.deep, (r - 0.5) * 2);
  } else {
    const negPeak = (rt === 'hostile') ? '#0a8c3a' : '#4ec900';
    const negDeep = (rt === 'hostile') ? '#041a0a' : '#050f00';
    if (r <= 0.5) return _lerpHex('#ffffff', negPeak, Math.max(r * 2, 0.1));
    return _lerpHex(negPeak, negDeep, (r - 0.5) * 2);
  }
}

export function heartStroke(score, rt='neutral', max=loveData().maxScore||100) {
  const themed=paletteHeartColor(score,max,rt);if(themed){const [ar,ag,ab]=_h2r(themed);return `rgba(${ar},${ag},${ab},.55)`;}
  if (score >= 0) {
    const r = Math.max(0, Math.min(1, score / Math.max(1,max)));
    if (r < 0.15) return 'rgba(200,200,200,.35)';
    const [r1,g1,b1] = _h2r((RELATION_TYPES[rt] || RELATION_TYPES.romance).color);
    return `rgba(${r1},${g1},${b1},.5)`;
  }
  const r = Math.abs(score) / 100;
  if (r >= 0.75) return 'rgba(5,25,0,.95)';
  if (r >= 0.40) return 'rgba(20,90,0,.85)';
  return 'rgba(80,200,0,.6)';
}

// ─── Цвета сердца (Blur стиль) ────────────────────────────────────────────────
export function heartColorRgba(score, max, rt='neutral') {
  const themed=paletteHeartColor(score,max,rt);if(themed){const [ar,ag,ab]=_h2r(themed);return `rgba(${ar},${ag},${ab},${0.15+Math.max(0,Math.min(1,Math.abs(score)/(score<0?100:Math.max(1,max))))*.85})`;}
  const t     = RELATION_TYPES[rt] || RELATION_TYPES.neutral;
  const ratio = Math.max(0, Math.min(1, Math.abs(score) / (score >= 0 ? max : 100)));
  if (rt === 'hostile') {
    const [r,g,b] = _h2r('#0a8c3a');
    return `rgba(${r},${g},${b},${0.15 + ratio * 0.85})`;
  }
  if (score >= 0) {
    const [r,g,b] = _h2r(t.color);
    return `rgba(${r},${g},${b},${0.15 + ratio * 0.85})`;
  } else {
    const [r,g,b] = _h2r('#4ec900');
    return `rgba(${r},${g},${b},${0.15 + ratio * 0.85})`;
  }
}

// ─── Построение SVG сердца ────────────────────────────────────────────────────
export const HEART_P = 'M50,85 C50,85 8,58 8,32 C8,16 20,6 34,6 C43,6 49,11 50,16 C51,11 57,6 66,6 C80,6 92,16 92,32 C92,58 50,85 50,85 Z';

export function buildTipHTML(rt) {
  const rtInfo   = RELATION_TYPES[rt] || RELATION_TYPES.neutral;
  const interp   = null;
  const descText = interp?.description?.trim() || '';
  return '<div id="ls-status-tip">'
    + '<div class="ls-tip-type" style="color:' + rtInfo.color + ';">' + escHtml(i18nTr(rtInfo.label)) + '</div>'
    + (descText ? '<div class="ls-tip-desc">' + escHtml(i18nTr(descText)) + '</div>' : '')
    + '</div>';
}

export function buildHeartSVG(score, max, rt='neutral') {
  const isNeg = score < 0;
  const col = heartColor(score, max, rt), stroke = heartStroke(score, rt, max);
  let fillY, fillH, tr = '';
  if (!isNeg) {
    const r = Math.max(0, Math.min(1, score / max));
    fillY = (95*(1-r)).toFixed(2); fillH = (95*r).toFixed(2);
  } else {
    const r = Math.max(0, Math.min(1, Math.abs(score)/100));
    fillY = '0'; fillH = (95*r).toFixed(2); tr = 'transform="rotate(180,50,47.5)"';
  }
  const sval = fmtScore(score);
  const _slen = sval.replace('-','').length;
  const fs = _slen >= 4 ? '12' : (_slen >= 3 ? '14' : '17');
  return '<svg viewBox="0 0 100 95" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;overflow:visible;">'
    + '<defs><clipPath id="ls-hclip"><path ' + tr + ' d="' + HEART_P + '"/></clipPath></defs>'
    + '<path ' + tr + ' d="' + HEART_P + '" fill="rgba(22,10,16,.88)" stroke="' + stroke + '" stroke-width="2.5"/>'
    + '<rect x="0" y="0" width="100" height="95" clip-path="url(#ls-hclip)" fill="'+(RELATION_TYPES[rt]||RELATION_TYPES.neutral).color+'" opacity="0.13"/>'
    + '<rect id="ls-heart-fill" x="0" y="' + fillY + '" width="100" height="' + fillH + '" clip-path="url(#ls-hclip)" fill="' + col + '" opacity="0.92"/>'
    + '<text id="ls-score-main" x="50" y="43" text-anchor="middle" dominant-baseline="middle" fill="white" font-size="' + fs + '" font-weight="700" font-family="system-ui,sans-serif">' + escHtml(sval) + '</text>'
    + '<text id="ls-score-denom" x="50" y="62" text-anchor="middle" dominant-baseline="middle" fill="rgba(255,255,255,.6)" font-size="10" font-family="system-ui,sans-serif">/' + escHtml(String(max)) + '</text>'
    + '</svg>' + buildTipHTML(rt);
}

// ─── Построение Blur сердца ───────────────────────────────────────────────────
export const BLUR_HEART_P = 'M50 88 C50 88 6 56 6 30 C6 14 18 4 32 4 C42 4 48 10 50 15 C52 10 58 4 68 4 C82 4 94 14 94 30 C94 56 50 88 50 88 Z';

export function buildBlurHeart(score, max, rt='neutral') {
  const isNeg = score < 0, isHostile = rt === 'hostile';
  const shouldFlip = isNeg || isHostile;
  const color  = heartColorRgba(score, max, rt);
  const rtInfo = RELATION_TYPES[rt] || RELATION_TYPES.neutral;
  const sz     = cfg().widgetSize || 64;
  const blur   = Math.max(3, Math.min(7, Math.round(sz * 0.06)));
  const tr     = shouldFlip ? ` transform="rotate(180,50,46)"` : '';
  const interp = null;
  const descText = interp?.description?.trim() || '';
  return `<div class="ls-heart-wrap">
    <div class="ls-heart-blur" style="filter:blur(${blur}px)">
      <svg viewBox="0 0 100 92" xmlns="http://www.w3.org/2000/svg">
        <path d="${BLUR_HEART_P}"${tr} fill="${color}"/>
      </svg>
    </div>
    <div class="ls-heart-score">
      <span class="ls-heart-num">${fmtScore(score)}</span>
      <span class="ls-heart-denom">/${max}</span>
    </div>
    <div class="ls-tip">
      <div class="ls-tip-type" style="color:${rtInfo.color}">${escHtml(i18nTr(rtInfo.label))}</div>
      ${descText ? `<div class="ls-tip-desc">${escHtml(i18nTr(descText))}</div>` : ''}
    </div>
  </div>`;
}

// ─── Виджет ───────────────────────────────────────────────────────────────────
export function applyWidgetSize(sz) {
  const w = document.getElementById('ls-widget'); if (!w) return;
  w.style.width  = sz + 'px';
  w.style.height = Math.round(sz * 0.94) + 'px';
}

export function clamp(val, lo, hi) { return Math.max(lo, Math.min(hi, val)); }

// A native group has no shared romantic score. Display the last identifiable speaker.
export function widgetRelationshipView(d=loveData(),group=getNativeGroup(),chat=getChat()){
  const npcs=d.groupNpcs||[];
  if(!group){
    // A single card needs no redundant label. With tracked NPCs, identify the
    // main card by its actual name, not a generic placeholder.
    if(!cfg().groupMode||!npcs.some(n=>typeof n?.name==='string'&&n.name.trim()))return {data:d,label:''};
    let name='';
    try{
      const ctx=SillyTavern.getContext(), id=ctx.characterId;
      if(id!=null&&id!=='')name=String(ctx.characters?.[id]?.name||'').trim();
    }catch{}
    return {data:d,label:name};
  }
  const members=group.members||[];
  let npc=null;
  for(let i=chat.length-1;i>=0&&!npc;i--){
    const m=chat[i];if(!m||m.is_user||m.is_system)continue;
    npc=findNativeNpc(npcs,members,m.name,m.original_avatar);
  }
  if(!npc){for(const m of members){npc=findNativeNpc(npcs,members,m.name,m.avatar);if(npc)break;}}
  if(!npc)return {data:{score:0,maxScore:Math.max(1,d.maxScore||100),relationType:'neutral',scoreLog:[]},label:'Группа',empty:true};
  return {data:{...npc,scoreLog:(d.scoreLog||[]).filter(e=>String(e.npcId)===String(npc.id)).map(({npcId,...e})=>e)},label:members.length>1?(npc.name||'Персонаж'):''};
}
export function updateWidgetGlow(rt, isNeg, d=widgetRelationshipView().data) {
  const c = cfg();
  if(c.widgetGlow===false){document.documentElement.style.setProperty('--ls-glow','none');document.documentElement.style.setProperty('--ls-hover-glow','none');return;}
  let r, g, b;
  const themed=paletteHeartColor(d.score,d.maxScore||100,rt);
  if(themed){[r,g,b]=_h2r(themed);}
  else if (isNeg) { [r,g,b] = [60,220,60]; }
  else { [r,g,b] = _h2r((RELATION_TYPES[rt] || RELATION_TYPES.neutral).color); }
  document.documentElement.style.setProperty('--ls-glow',       `drop-shadow(0 4px 14px rgba(${r},${g},${b},.3))`);
  document.documentElement.style.setProperty('--ls-hover-glow', `drop-shadow(0 6px 22px rgba(${r},${g},${b},.55))`);
}

const rendered=new WeakMap();
const played=new WeakMap();
export function renderBoutique(style,d,id='widget'){
 if(isPulse(d)){const p=pulseData(d);return pulseHeartSVG(style,p,appearanceColors()[p.color],relationshipHeartColor(d.relationType),id);}
 return boutiqueSVG(style,d.score,d.maxScore,heartColor(d.score,d.maxScore,d.relationType),{id,display:fmtScore(d.score),water:cfg().heartFx!==false&&cfg().heartFxWater===true});
}
export function playWidgetFx(before,after,{special=false,npcId=null,msg=null}={}){
 const c=cfg(),w=document.getElementById('ls-widget');
 if(!isBoutique(c.heartStyle)||!c.isEnabled||c.widgetVisible===false||!w)return false;
 const view=widgetRelationshipView();if(view.empty||(npcId!=null&&String(view.data.id)!==String(npcId))||(npcId==null&&getNativeGroup()))return false;
 if(msg){const key=JSON.stringify([getChatId(),msg.swipe_id??0,msg.mes,npcId,special,before,after]);const seen=played.get(msg)||new Set();if(seen.has(key))return false;seen.add(key);played.set(msg,seen);}
 return playBoutique(w.querySelector('.ls-bt'),{before,after,max:view.data.maxScore,special,settings:c,format:fmtScore});
}
export function _renderWidgetContent(w) {
  if (!w) return;
  const view=widgetRelationshipView(), d=view.data, c=cfg();
  applyAppearance();
  const style = c.heartStyle || 'svg';
  const signature=JSON.stringify([getChatId(),style,d.id,d.score,d.maxScore,d.relationType,view.label,view.empty,c.appearancePalette,c.heartFx,c.heartFxWater,c.showTrend,getTrend(d),c.widgetSize,d._livingMode,d._livingPulse]);
  if(isBoutique(style)&&rendered.get(w)===signature&&w.querySelector('.ls-bt')){updateWidgetGlow(d.relationType||'neutral',d.score<0,d);return;}
  rendered.set(w,signature);
  if(isBoutique(style)){
    if(!document.getElementById('ls-boutique-css')&&!document.getElementById('ls-styles')){const css=document.createElement('style');css.id='ls-boutique-css';css.textContent=BOUTIQUE_CSS;document.head.appendChild(css);}
    w.innerHTML=renderBoutique(style,d)+buildTipHTML(d.relationType||'neutral');
    updateWidgetGlow(d.relationType||'neutral',d.score<0,d);
  } else if(isPulse(d)){
    const p=pulseData(d);w.innerHTML=pulseHeartSVG(style,p,appearanceColors()[p.color],relationshipHeartColor(d.relationType),'widget')+buildTipHTML(d.relationType||'neutral');updateWidgetGlow(d.relationType||'neutral',false,d);
  } else if (style === 'blur') {
    w.innerHTML = buildBlurHeart(d.score, d.maxScore, d.relationType || 'neutral');
    w.style.filter = '';
    updateWidgetGlow(d.relationType||'neutral',d.score<0,d);
  } else {
    w.innerHTML = buildHeartSVG(d.score, d.maxScore, d.relationType || 'neutral');
    updateWidgetGlow(d.relationType || 'neutral', d.score < 0,d);
  }
  if(isPulse(d)){const num=w.querySelector('#ls-score-main,.ls-heart-num');if(num)num.textContent=pulseHeartText(d);const den=w.querySelector('#ls-score-denom,.ls-heart-denom');if(den)den.textContent='';}
  if(view.label){
    const label=document.createElement('span');label.className='ls-widget-character';label.textContent=view.label;w.appendChild(label);
    w.setAttribute('aria-label',view.empty?'Группа: пока нет данных':view.label+' '+(isPulse(d)?'пульс '+pulseText(d):fmtScore(d.score)+' / '+d.maxScore));
  }else w.setAttribute('aria-label',isPulse(d)?'Пульс '+pulseText(d):'Love Score '+fmtScore(d.score)+' / '+d.maxScore);
  if(view.empty){const n=w.querySelector('#ls-score-main,.ls-heart-num');if(n)n.textContent='—';const den=w.querySelector('#ls-score-denom,.ls-heart-denom');if(den)den.textContent='';}
  // Стрелка направления (тренд последних изменений)
  if (c.showTrend!==false) {
    const tr = isPulse(d)?pulseData(d).history.at(-1)?.delta||null:getTrend(d);
    if (tr !== null) w.appendChild(buildTrendArrow(tr, c.widgetSize || 64));
  }
}

// ─── Стрелка тренда: мягкий SVG-бейдж со скруглёнными углами и свечением ───────
export function buildTrendArrow(tr, sz) {
  const dir   = tr > 0 ? 'up' : tr < 0 ? 'down' : 'flat';
  const color = tr > 0 ? '#69d66b' : tr < 0 ? '#ff6b6b' : '#b8b8c0';
  const px    = clamp(Math.round((sz || 64) * 0.30), 13, 22);
  // Скруглённый треугольник — за счёт жирной обводки с round-стыками; ровень — мягкое тире.
  const shape = dir === 'up'
      ? '<path d="M11 5 L17.5 16 L4.5 16 Z" stroke-width="3.4" stroke-linejoin="round"/>'
    : dir === 'down'
      ? '<path d="M11 17 L17.5 6 L4.5 6 Z" stroke-width="3.4" stroke-linejoin="round"/>'
      : '<rect x="4" y="9.4" width="14" height="3.2" rx="1.6"/>';
  const a = document.createElement('div');
  a.className = 'ls-trend-arrow ls-trend-' + dir;
  a.style.width = a.style.height = px + 'px';
  a.style.setProperty('--ls-trend-col', color);
  a.innerHTML = '<span class="ls-trend-inner"><svg viewBox="0 0 22 22" xmlns="http://www.w3.org/2000/svg">' + shape + '</svg></span>';
  return a;
}

// onActivate — колбэк открытия панели (обычно openLoveScorePanel). Передаётся
// из createWidget, чтобы не делать циклический импорт heart.js ↔ ui.js.
export function makeDraggable(w, onActivate) {
  let drag = false, moved = false, grabX = 0, grabY = 0;
  let lastTap = 0, tipTimer = null;
  w.addEventListener('pointerdown', e => {
    const r = w.getBoundingClientRect(); grabX = e.clientX-r.left; grabY = e.clientY-r.top;
    drag = true; moved = false; w.setPointerCapture(e.pointerId);
    w.style.transition = 'none'; e.preventDefault();
  });
  w.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = Math.abs(e.clientX-(w.getBoundingClientRect().left+grabX));
    const dy = Math.abs(e.clientY-(w.getBoundingClientRect().top+grabY));
    if (!moved && (dx>4||dy>4)) moved = true;
    if (!moved) return;
    w.style.left = clamp(e.clientX-grabX, 8, window.innerWidth-w.offsetWidth-8)+'px'; w.style.right = 'auto';
    w.style.top  = clamp(e.clientY-grabY, 8, window.innerHeight-w.offsetHeight-8)+'px'; w.style.bottom = 'auto';
    e.preventDefault();
  });
  w.addEventListener('pointerup', () => {
    if (!drag) return; drag = false;
    w.style.transition = 'filter .2s ease,transform .35s ease'; w.style.filter = '';
    if (moved) { cfg().widgetPos = { top: w.style.top, left: w.style.left }; saveSettingsDebounced(); return; }
    // Тап без движения: различаем одиночный и двойной по интервалу (≈320 мс).
    // Одинаково работает на мыши и тач-экране, т.к. всё на pointer-событиях.
    const now = Date.now();
    if (now - lastTap < 320) {
      lastTap = 0; clearTimeout(tipTimer); w.classList.remove('ls-show-tip');
      if (cfg().openOnDblClick !== false && typeof onActivate === 'function') onActivate();
    } else {
      lastTap = now;
      // Одиночный тап — временно показать подсказку (тач-эквивалент наведения).
      w.classList.add('ls-show-tip');
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => w.classList.remove('ls-show-tip'), 2600);
    }
  });
}

// Колбэк открытия панели запоминаем: виджет может понадобиться пересоздать
// (например, если его снесло из DOM), а колбэк туда уже никто не передаст.
let _onActivate = null;

// Сохранённая позиция могла быть выставлена на другом размере окна (другое
// устройство, поворот экрана, свёрнутое окно) — без клампа сердце оказывается
// за краем и выглядит как «пропало». Держим его в видимой области всегда.
function applySavedPos(w, sz) {
  const c = cfg();
  if (c.widgetPos?.top == null) return;
  const st = parseFloat(c.widgetPos.top), sl = parseFloat(c.widgetPos.left);
  const maxTop  = Math.max(8, window.innerHeight - Math.round(sz * .94) - 8);
  const maxLeft = Math.max(8, window.innerWidth  - sz - 8);
  w.style.top  = clamp(isNaN(st) ? 100 : st, 8, maxTop)  + 'px';
  w.style.left = clamp(isNaN(sl) ? 18  : sl, 8, maxLeft) + 'px';
  w.style.bottom = 'auto'; w.style.right = 'auto';
}

let _viewportBound = false;
function bindViewportGuard() {
  if (_viewportBound) return;
  _viewportBound = true;
  let t = null;
  const onResize = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const w = document.getElementById('ls-widget'); if (!w) return;
      applySavedPos(w, cfg().widgetSize || 64);
    }, 150);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
}

export function createWidget(onActivate) {
  if (typeof onActivate === 'function') _onActivate = onActivate;
  if (document.getElementById('ls-widget') || !document.body) return;
  const d = widgetRelationshipView().data, c = cfg();
  const w = document.createElement('div'); w.id = 'ls-widget';
  w.style.setProperty('display',c.isEnabled&&c.widgetVisible!==false?'block':'none','important');
  _renderWidgetContent(w);
  document.body.appendChild(w);
  const sz = c.widgetSize || 64; applyWidgetSize(sz);
  updateWidgetGlow(d.relationType || 'neutral', d.score < 0,d);
  applySavedPos(w, sz);
  makeDraggable(w, _onActivate);
  bindViewportGuard();
}

export function refreshWidget() {
  const c = cfg();
  let w = document.getElementById('ls-widget');
  if (!w) { createWidget(); w = document.getElementById('ls-widget'); if (!w) return; }  // виджет снесло из DOM — вернуть
  w.style.setProperty('display',c.isEnabled&&c.widgetVisible!==false?'block':'none','important');
  _renderWidgetContent(w);
  applyWidgetSize(c.widgetSize||64);
  applySavedPos(w,c.widgetSize||64);
}

export function pulseWidget() {
  if(isBoutique(cfg().heartStyle))return;
  const w = document.getElementById('ls-widget'); if (!w||cfg().widgetVisible===false) return;
  w.classList.remove('ls-beat','ls-flip'); void w.offsetWidth;
  w.classList.add('ls-beat');
  w.addEventListener('animationend', () => w.classList.remove('ls-beat'), { once: true });
}

export function flipWidget() {
  if(isBoutique(cfg().heartStyle))return;
  const w = document.getElementById('ls-widget'); if (!w||cfg().widgetVisible===false) return;
  w.classList.remove('ls-beat','ls-flip'); void w.offsetWidth;
  w.classList.add('ls-flip');
  w.addEventListener('animationend', () => { w.classList.remove('ls-flip'); refreshWidget(); }, { once: true });
}

