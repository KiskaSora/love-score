import { archiveHTML, renderArchive, bindArchive, ARCHIVE_CSS } from './archive-ui.js';
import { isPulse, pulseText, pulseData, pulseHeartText } from './living-bonds.js';
import { saveSettingsDebounced } from '../../../../script.js';
import { cfg, loveData, chatLoveData, MIN_SCORE, RELATION_TYPES, escHtml, toast, addToLog, roundScore, fmtScore, getScoreHistory, reanchorSnapshots, getChatStorageEntries, deleteChatDataEntries, pruneEmptyChatData, getNativeGroup, syncGroupRoster } from './config.js';
import { refreshWidget, pulseWidget, flipWidget, applyWidgetSize, _h2r, appearancePalette, appearanceColors, paletteHeartColor, applyAppearance, heartColor, heartStroke, HEART_P, renderBoutique, playWidgetFx } from './heart.js';
import { BOUTIQUE_STYLES, isBoutique, BOUTIQUE_CSS, playBoutique } from './heart-fx.js';
import { renderStoryCore } from './storycore.js';
import { updatePromptInjection, getCurrentInjection }            from './prompt.js';
import { ensureLorebooksForUI, renderGroupNpcs, renderGenLorebookPicker, _syncSourceCards, _updateGenLbCounter, getConnectionProfiles, scanChatForNpcs, renderLorebookPicker, mkNpc, saveGroupNpcs, getCurrentCharacterCard, updateCharPreview, _getValidLbIds, localCardImage } from './ai.js';
import { observeTree, tr } from './i18n.js';
import { autoCardHTML, autoProfilePaneHTML, storageDangerHTML, diagHTML, autoviewSync, autoviewDash, bindAutoView, renderAutoLog } from './autoview.js';

// ─── Стили ────────────────────────────────────────────────────────────────────
export function injectStyles() {
  if (document.getElementById('ls-styles')) return;
  const el = document.createElement('style');
  el.id = 'ls-styles';
  el.textContent = BOUTIQUE_CSS + ARCHIVE_CSS + `
/* ── Wand-menu popup ── */
.ls-wand-item{display:flex;align-items:center;gap:10px;cursor:pointer;}
.ls-wand-item .fa-heart{color:#ff4466;}
.ls-popup-root{text-align:left;max-width:100%;}
.ls-popup-title{font-size:18px;font-weight:600;margin:0 0 12px;display:flex;align-items:center;}
.ls-panel-inner{display:flex;flex-direction:column;gap:6px;}
/* Попап Love Score: широкий на ПК, на всю ширину на мобилке */
.ls-popup-wide.popup{--ls-popup-w:min(680px,92vw);width:var(--ls-popup-w)!important;max-width:96vw!important;margin-inline:auto;}
.ls-popup-wide .popup-content{width:100%;max-width:100%;max-height:78vh;overflow-y:auto;box-sizing:border-box;}
.ls-popup-wide .popup-body{width:100%;}
@media (max-width:600px){
  .ls-popup-wide.popup{--ls-popup-w:97vw;}
  .ls-popup-wide .popup-content{max-height:82vh;}
  .ls-popup-title{font-size:16px;}
}
.ls-fallback-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10000;display:flex;align-items:flex-start;justify-content:center;padding:24px 12px;overflow-y:auto;}
.ls-fallback-modal{position:relative;background:var(--SmartThemeBlurTintColor,#1e1e22);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:16px;width:min(680px,94vw);box-shadow:0 12px 48px rgba(0,0,0,.5);}
.ls-fallback-close{position:sticky;top:0;float:right;margin-bottom:6px;}
@media (max-width:600px){ .ls-fallback-modal{width:97vw;padding:12px;} }
/* ── Trend arrow & sparkline ── */
.ls-trend-arrow{
  position:absolute;top:-5%;right:2%;
  display:flex;align-items:center;justify-content:center;
  pointer-events:none;z-index:3;
  filter:drop-shadow(0 0 4px var(--ls-trend-col,#69d66b)) drop-shadow(0 1px 1.5px rgba(0,0,0,.55));
}
.ls-trend-arrow svg{width:100%;height:100%;display:block;overflow:visible;}
.ls-trend-arrow svg path{fill:var(--ls-trend-col,#69d66b);stroke:var(--ls-trend-col,#69d66b);}
.ls-trend-arrow svg rect{fill:var(--ls-trend-col,#69d66b);}
.ls-trend-inner{display:flex;width:100%;height:100%;animation:ls-trend-pop .5s cubic-bezier(.34,1.56,.64,1) both;}
.ls-trend-up .ls-trend-inner{animation:ls-trend-pop .5s cubic-bezier(.34,1.56,.64,1) both,ls-trend-bob-up 2.6s ease-in-out .5s infinite;}
.ls-trend-down .ls-trend-inner{animation:ls-trend-pop .5s cubic-bezier(.34,1.56,.64,1) both,ls-trend-bob-down 2.6s ease-in-out .5s infinite;}
@keyframes ls-trend-pop{0%{transform:scale(0)}100%{transform:scale(1)}}
@keyframes ls-trend-bob-up{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
@keyframes ls-trend-bob-down{0%,100%{transform:translateY(0)}50%{transform:translateY(2px)}}
#ls-sparkline-section{margin:6px 0 2px;}
#ls-sparkline{padding:2px 2px 0;}
.ls-sparkline-label{font-size:10px;opacity:.4;letter-spacing:.5px;text-transform:uppercase;margin-bottom:2px;}
/* ── Widget ── */
#ls-widget {
  position:fixed;top:100px;left:18px;bottom:auto;right:auto;
  width:64px;height:60px;cursor:grab;z-index:999999;
  user-select:none;touch-action:none;
  filter:var(--ls-glow,drop-shadow(0 4px 14px rgba(200,200,200,.25)));
  transition:filter .3s ease,transform .35s ease;
}
.ls-widget-character{position:absolute;top:100%;left:0;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none;text-align:center;font-size:10px;font-weight:600;line-height:15px;color:var(--SmartThemeBodyColor,#fff);text-shadow:0 1px 3px #000;}
#ls-widget:hover{filter:var(--ls-hover-glow,drop-shadow(0 6px 22px rgba(200,200,200,.5)));}
#ls-widget:active{cursor:grabbing;}
#ls-widget.ls-beat{animation:ls-hb .55s cubic-bezier(.36,1.8,.5,1) forwards;}
#ls-widget.ls-flip{animation:ls-flip-anim .55s ease forwards;}
@keyframes ls-hb{0%{transform:scale(1)}40%{transform:scale(1.30)}70%{transform:scale(.92)}100%{transform:scale(1)}}
@keyframes ls-flip-anim{0%{transform:scaleY(1)}35%{transform:scaleY(0) scale(1.15)}65%{transform:scaleY(0) scale(1.15)}100%{transform:scaleY(1)}}
#ls-heart-fill{transition:y .6s ease,height .6s ease,fill .5s ease;}
#ls-status-tip, .ls-tip{
  position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);
  background:rgba(18,18,22,.96);backdrop-filter:blur(12px);
  border:1px solid rgba(255,255,255,.1);border-radius:8px;
  padding:7px 11px;font-size:11px;line-height:1.5;color:rgba(255,255,255,.8);
  pointer-events:none;opacity:0;white-space:normal;text-align:center;
  max-width:210px;min-width:90px;transition:opacity .18s ease;z-index:1000000;
}
#ls-widget:hover #ls-status-tip, #ls-widget:hover .ls-tip{opacity:1;}
#ls-widget.ls-show-tip #ls-status-tip, #ls-widget.ls-show-tip .ls-tip{opacity:1;}
.ls-tip-type{font-weight:700;margin-bottom:3px;font-size:12px;}
.ls-tip-desc{font-size:10px;opacity:.75;line-height:1.45;}
.ls-heart-wrap{position:relative;width:100%;height:100%;}
.ls-heart-blur{position:absolute;inset:0;transition:filter .4s ease;}
.ls-heart-blur svg{display:block;width:100%;height:100%;overflow:visible;}
.ls-heart-blur path{transition:fill .5s ease;}
.ls-heart-score{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;z-index:2;}
.ls-heart-num{font-size:16px;font-weight:800;line-height:1;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.6),0 0 20px rgba(0,0,0,.3);}
.ls-heart-denom{font-size:9px;line-height:1;margin-top:1px;color:rgba(255,255,255,.6);text-shadow:0 1px 4px rgba(0,0,0,.5);}
.ls-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;}
.ls-section-title{font-size:11px;font-weight:600;letter-spacing:.6px;text-transform:uppercase;color:var(--SmartThemeBodyColor,#aaa);opacity:.55;margin:14px 0 5px;padding-bottom:4px;border-bottom:1px solid var(--border-color,rgba(255,255,255,.08));}
.ls-hint{font-size:11px;color:var(--SmartThemeBodyColor,#aaa);opacity:.4;line-height:1.5;margin-bottom:6px;}
.ls-num-input{background:var(--input-background-fill,rgba(255,255,255,.04));border:1px solid var(--border-color,rgba(255,255,255,.12));border-radius:4px;color:var(--SmartThemeBodyColor,#eee);padding:4px 6px;text-align:center;font-size:13px;transition:border-color .15s;}
.ls-num-input:focus{outline:none;border-color:var(--SmartThemeBodyColor,rgba(255,255,255,.4));}
.ls-range-input{background:var(--input-background-fill,rgba(255,255,255,.04));border:1px solid var(--border-color,rgba(255,255,255,.12));border-radius:4px;color:var(--SmartThemeBodyColor,#eee);padding:4px 6px;text-align:center;font-size:13px;width:68px;box-sizing:border-box;transition:border-color .15s;}
.ls-range-input:focus{outline:none;border-color:var(--SmartThemeBodyColor,rgba(255,255,255,.4));}
.ls-textarea-field{flex:1;min-width:140px;resize:vertical;background:var(--input-background-fill,rgba(255,255,255,.03));border:1px solid var(--border-color,rgba(255,255,255,.1));border-radius:4px;color:var(--SmartThemeBodyColor,#eee);padding:6px 8px;font-family:inherit;font-size:12px;line-height:1.55;box-sizing:border-box;min-height:72px;transition:border-color .15s;}
.ls-textarea-field:focus{outline:none;border-color:var(--SmartThemeBodyColor,rgba(255,255,255,.35));}
.ls-card{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;margin-bottom:6px;padding:8px;border-radius:6px;border:1px solid var(--border-color,rgba(255,255,255,.08));}
.ls-card-pos{background:rgba(255,180,200,.04);border-color:rgba(255,150,180,.15);}
.ls-card-neg{background:rgba(40,40,50,.3);border-color:rgba(80,80,100,.2);}
.ls-card-neu{background:var(--input-background-fill,rgba(255,255,255,.02));}
.ls-card-milestone{background:rgba(255,220,160,.04);border-color:rgba(220,180,120,.15);}
.ls-card-milestone.ls-done{opacity:.4;}
.ls-heart-box{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:44px;}
.ls-heart-icon{font-size:18px;line-height:1;display:block;}
.ls-heart-icon.ls-icon-pos{color:rgba(255,100,140,.85);filter:drop-shadow(0 0 4px rgba(255,80,120,.4));}
.ls-heart-icon.ls-icon-neg{color:rgba(110,110,155,.75);}
.ls-del-btn{padding:3px 7px!important;min-width:unset!important;align-self:flex-start;opacity:.35;transition:opacity .15s;}
.ls-del-btn:hover{opacity:.8;}
.ls-storage-armed{color:#ff4466!important;border-color:#ff4466!important;}
.ls-range-box{display:flex;flex-direction:column;align-items:center;gap:5px;min-width:148px;}
.ls-range-label{font-size:9px;font-weight:600;letter-spacing:.5px;text-transform:uppercase;color:var(--SmartThemeBodyColor,#aaa);opacity:.45;line-height:1;}
.ls-range-inner{display:flex;align-items:center;gap:6px;}
.ls-range-sep{opacity:.3;font-size:12px;}
.ls-add-btn{width:100%;margin-top:4px;opacity:.7;}
.ls-add-btn:hover{opacity:1;}
.ls-gen-events-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:4px 0 2px;}
#ls-active-state{margin-bottom:8px;padding:8px 10px;border-radius:6px;background:var(--input-background-fill,rgba(255,255,255,.03));border:1px solid var(--border-color,rgba(255,255,255,.1));font-size:12px;line-height:1.55;color:var(--SmartThemeBodyColor,#ccc);}
#ls-active-state strong{opacity:.7;}
input[type=range].ls-size-slider{flex:1;accent-color:var(--SmartThemeBodyColor,#aaa);}
.ls-rel-type-row{display:flex;gap:8px;align-items:center;margin-bottom:8px;padding:4px 0;flex-wrap:nowrap;}
.ls-rel-type-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;font-size:16px;cursor:pointer;opacity:.25;transition:opacity .15s,filter .15s,transform .15s;user-select:none;flex-shrink:0;}
.ls-rel-type-btn:hover{transform:translateY(-1px);}
.ls-rel-type-btn:hover{opacity:.6;}
.ls-rel-type-btn.ls-rt-active{opacity:1;filter:drop-shadow(0 2px 8px currentColor);}
.ls-rt-neutral{color:#c0c0c0}.ls-rt-romance{color:#ff2d55}.ls-rt-friendship{color:#ff9d2e}.ls-rt-family{color:#f0c000}.ls-rt-platonic{color:#00c49a}.ls-rt-rival{color:#2979ff}.ls-rt-obsession{color:#a855f7}.ls-rt-hostile{color:#2e8b00}
.ls-rel-type-label{font-size:11px;opacity:.45;color:var(--SmartThemeBodyColor,#aaa);margin-left:4px;min-width:70px;}
/* ── Кастомный селектор типа отношений ── */
.ls-rt-select{position:relative;display:inline-block;min-width:150px;}
.ls-rt-select.ls-rt-grow{flex:1;min-width:140px;}
.ls-rt-trigger{display:flex;align-items:center;gap:8px;width:100%;cursor:pointer;box-sizing:border-box;
  background:var(--input-background-fill,rgba(255,255,255,.04));border:1px solid var(--rt-col,rgba(255,255,255,.14));
  border-radius:6px;padding:5px 9px;font-size:12.5px;color:var(--SmartThemeBodyColor,#eee);
  transition:border-color .15s,box-shadow .15s,background .15s;text-align:left;}
.ls-rt-trigger:hover{border-color:var(--rt-col,rgba(255,255,255,.3));background:rgba(255,255,255,.06);}
.ls-rt-select.ls-rt-open .ls-rt-trigger{border-color:var(--rt-col,rgba(255,255,255,.4));box-shadow:0 0 0 2px color-mix(in srgb,var(--rt-col,#888) 22%,transparent);}
.ls-rt-trigger .ls-rt-ic{color:var(--rt-col,#aaa);font-size:14px;width:17px;text-align:center;flex-shrink:0;filter:drop-shadow(0 1px 3px color-mix(in srgb,var(--rt-col,#000) 45%,transparent));}
.ls-rt-trigger .ls-rt-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;}
.ls-rt-trigger .ls-rt-caret{font-size:10px;opacity:.45;transition:transform .18s;flex-shrink:0;}
.ls-rt-select.ls-rt-open .ls-rt-caret{transform:rotate(180deg);opacity:.8;}
.ls-rt-menu{position:absolute;top:calc(100% + 5px);left:0;min-width:100%;width:max-content;max-width:260px;z-index:10005;
  background:var(--SmartThemeBlurTintColor,#1c1c20);border:1px solid rgba(255,255,255,.12);border-radius:8px;
  padding:4px;box-shadow:0 10px 34px rgba(0,0,0,.55);display:none;flex-direction:column;gap:1px;
  max-height:288px;overflow-y:auto;backdrop-filter:blur(14px);}
.ls-rt-select.ls-rt-up .ls-rt-menu{top:auto;bottom:calc(100% + 5px);}
.ls-rt-select.ls-rt-open .ls-rt-menu{display:flex;animation:ls-rt-pop .14s ease;}
@keyframes ls-rt-pop{from{opacity:0;transform:translateY(-4px);}to{opacity:1;transform:translateY(0);}}
.ls-rt-opt{display:flex;align-items:center;gap:9px;padding:6px 9px;border-radius:5px;cursor:pointer;font-size:12.5px;
  color:var(--SmartThemeBodyColor,#ddd);transition:background .12s;white-space:nowrap;}
.ls-rt-opt:hover{background:color-mix(in srgb,var(--opt-col,#888) 18%,transparent);}
.ls-rt-opt .ls-rt-ic{color:var(--opt-col,#aaa);font-size:14px;width:17px;text-align:center;flex-shrink:0;}
.ls-rt-opt.ls-rt-sel{background:color-mix(in srgb,var(--opt-col,#888) 14%,transparent);font-weight:600;}
.ls-rt-opt.ls-rt-sel::after{content:"\\f00c";font-family:"Font Awesome 6 Free";font-weight:900;margin-left:auto;font-size:10px;color:var(--opt-col,#aaa);opacity:.85;}
.ls-preset-row{display:flex;align-items:flex-start;gap:8px;margin-bottom:5px;padding:7px 9px;border-radius:5px;background:var(--input-background-fill,rgba(255,255,255,.02));border:1px solid var(--border-color,rgba(255,255,255,.08));}
.ls-preset-row.ls-preset-snap{border-left:3px solid rgba(100,180,100,.35);opacity:.7;}
.ls-preset-info{flex:1;min-width:0;}
.ls-preset-name{font-size:12px;font-weight:600;color:var(--SmartThemeBodyColor,#eee);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.ls-preset-meta{font-size:10px;opacity:.35;margin-top:1px;}
.ls-preset-actions{display:flex;gap:4px;flex-shrink:0;}
.ls-preset-btn{padding:3px 7px!important;min-width:unset!important;font-size:11px!important;}
#ls-load-mode-box{padding:8px;border-radius:5px;background:var(--input-background-fill,rgba(255,255,255,.03));border:1px solid var(--border-color,rgba(255,255,255,.08));margin-bottom:8px;}
.ls-load-mode-row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:6px;}
.ls-load-checks{display:flex;gap:8px;flex-wrap:wrap;}
.ls-api-label{font-size:11px;color:var(--SmartThemeBodyColor,#aaa);opacity:.45;margin:6px 0 3px;display:block;}
.ls-api-field{width:100%;box-sizing:border-box;background:var(--input-background-fill,rgba(255,255,255,.04));border:1px solid var(--border-color,rgba(255,255,255,.1));border-radius:4px;color:var(--SmartThemeBodyColor,#eee);padding:5px 8px;font-size:12px;transition:border-color .15s;}
.ls-api-field:focus{outline:none;border-color:var(--SmartThemeBodyColor,rgba(255,255,255,.35));}
.ls-model-row{display:flex;gap:6px;align-items:center;margin-bottom:2px;}
.ls-model-row select{flex:1;background:var(--input-background-fill,rgba(255,255,255,.04));border:1px solid var(--border-color,rgba(255,255,255,.1));border-radius:4px;color:var(--SmartThemeBodyColor,#eee);padding:5px 8px;font-size:12px;}
.ls-refresh-btn{padding:5px 9px!important;min-width:unset!important;flex-shrink:0;}
.ls-refresh-btn.ls-loading i{animation:ls-spin .7s linear infinite;}
@keyframes ls-spin{to{transform:rotate(360deg)}}
.ls-scope-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin-bottom:8px;}
.ls-scope-item{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--SmartThemeBodyColor,#ccc);}
#ls-char-preview{display:flex;align-items:center;gap:10px;padding:8px 10px;margin:8px 0 4px;border-radius:6px;background:var(--input-background-fill,rgba(255,255,255,.03));border:1px solid var(--border-color,rgba(255,255,255,.08));}
#ls-char-avatar{width:44px;height:44px;border-radius:50%;object-fit:cover;border:2px solid var(--border-color,rgba(255,255,255,.2));flex-shrink:0;background:var(--input-background-fill,rgba(255,255,255,.06));transition:opacity .2s;box-shadow:0 2px 10px rgba(0,0,0,.4);}
#ls-char-avatar.ls-avatar-hidden{display:none;}
#ls-char-avatar-name{font-size:13px;font-weight:600;color:var(--SmartThemeBodyColor,#eee);opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px;}
#ls-gen-status{font-size:11px;color:var(--SmartThemeBodyColor,#aaa);opacity:.6;margin-top:5px;min-height:15px;line-height:1.4;}
.ls-log-clear{padding:2px 8px!important;min-width:unset!important;font-size:10px!important;opacity:.4;}
.ls-log-clear:hover{opacity:.8;}
#ls-debug-prompt{width:100%;box-sizing:border-box;min-height:140px;max-height:320px;overflow-y:auto;resize:vertical;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.07);border-radius:6px;color:rgba(180,255,180,.8);font-family:'Courier New',monospace;font-size:10px;line-height:1.6;padding:10px;white-space:pre-wrap;word-break:break-word;outline:none;}
.ls-debug-block{margin-bottom:12px;}
.ls-debug-label{font-size:10px;font-weight:700;letter-spacing:.7px;text-transform:uppercase;opacity:.35;margin-bottom:4px;display:flex;align-items:center;gap:6px;}
.ls-debug-label i{opacity:.7;}
.ls-debug-copy{padding:2px 8px!important;min-width:unset!important;font-size:10px!important;opacity:.4;margin-left:auto;}
.ls-debug-copy:hover{opacity:.9;}
.ls-debug-npc-state{display:flex;flex-direction:column;gap:4px;}
.ls-debug-npc-row{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:5px;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.05);font-size:11px;}
.ls-debug-npc-name{font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.ls-debug-npc-score{font-size:12px;font-weight:800;min-width:36px;text-align:right;}
.ls-debug-npc-rt{font-size:10px;opacity:.5;min-width:70px;}
.ls-debug-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px;}
.ls-debug-stat{display:flex;flex-direction:column;padding:6px 10px;background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.06);border-radius:5px;}
.ls-debug-stat-val{font-size:14px;font-weight:800;color:var(--SmartThemeBodyColor,#eee);}
.ls-debug-stat-key{font-size:9px;opacity:.35;text-transform:uppercase;letter-spacing:.5px;margin-top:1px;}
.ls-debug-refresh{font-size:11px!important;padding:4px 10px!important;min-width:unset!important;}
.ls-npc-card{position:relative;margin-bottom:8px;border-radius:10px;border:1px solid rgba(255,255,255,.08);overflow:hidden;background:rgba(255,255,255,.015);transition:border-color .2s,box-shadow .2s;}
.ls-npc-card:hover{border-color:rgba(255,255,255,.15);box-shadow:0 4px 20px rgba(0,0,0,.25);}
.ls-npc-av-wrap{position:relative;width:46px;height:46px;flex-shrink:0;cursor:pointer;border-radius:50%;overflow:hidden;border:2px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);box-shadow:0 2px 10px rgba(0,0,0,.4);transition:border-color .2s;}
.ls-npc-av-wrap:hover .ls-npc-av-overlay{opacity:1;}
.ls-npc-av-wrap:hover{border-color:rgba(255,255,255,.4);}
.ls-npc-av-img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;}
.ls-npc-av-ph{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:20px;color:rgba(255,255,255,.25);}
.ls-npc-av-overlay{position:absolute;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-size:13px;color:#fff;opacity:0;transition:opacity .15s;border-radius:50%;}
.ls-npc-top{display:flex;align-items:center;gap:10px;padding:10px 10px 8px 12px;}
.ls-npc-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;}
.ls-npc-names{display:flex;gap:6px;align-items:center;}
.ls-npc-name{font-size:13px;font-weight:700;color:var(--SmartThemeBodyColor,#eee);background:transparent;border:none;border-bottom:1px solid rgba(255,255,255,.08);outline:none;flex:1;min-width:0;padding:1px 2px;transition:border-color .15s;}
.ls-npc-name:focus{border-bottom-color:rgba(255,255,255,.35);}
.ls-npc-name-en{font-size:10px;color:rgba(255,255,255,.35);background:transparent;border:none;border-bottom:1px dashed rgba(255,255,255,.08);outline:none;width:80px;flex-shrink:0;padding:1px 2px;transition:border-color .15s;font-style:italic;}
.ls-npc-name-en:focus{border-bottom-color:rgba(255,255,255,.25);color:rgba(255,255,255,.6);}
.ls-npc-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.ls-npc-rt-row{display:flex;gap:3px;align-items:center;}
.ls-npc-rt-btn{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;font-size:11px;cursor:pointer;opacity:.18;transition:opacity .15s,filter .15s;flex-shrink:0;border-radius:50%;}
.ls-npc-rt-btn:hover{opacity:.5;}
.ls-npc-rt-btn.ls-rt-active{opacity:1;filter:drop-shadow(0 1px 5px currentColor);}
.ls-npc-rt-label{font-size:10px;font-weight:600;margin-left:3px;opacity:.8;}
.ls-npc-sep{opacity:.15;font-size:10px;}
.ls-npc-score-row{display:flex;align-items:center;gap:3px;margin-left:auto;flex-shrink:0;}
.ls-npc-adj-btn{width:20px;height:20px;padding:0!important;min-width:unset!important;font-size:10px!important;display:flex;align-items:center;justify-content:center;opacity:.6;}
.ls-npc-adj-btn:hover{opacity:1;}
.ls-npc-score-val{font-size:13px;font-weight:800;min-width:26px;text-align:center;}
.ls-npc-score-sep{font-size:10px;opacity:.25;}
.ls-npc-score-max{width:36px;font-size:10px;background:transparent;border:none;border-bottom:1px dashed rgba(255,255,255,.1);color:rgba(255,255,255,.4);outline:none;text-align:center;padding:0;}
.ls-npc-score-max:focus{border-bottom-color:rgba(255,255,255,.3);color:rgba(255,255,255,.7);}
.ls-npc-del-btn{opacity:.2;transition:opacity .15s;padding:3px 6px!important;min-width:unset!important;font-size:11px!important;flex-shrink:0;}
.ls-npc-del-btn:hover{opacity:.8;}
.ls-npc-bar-wrap{height:4px;background:rgba(255,255,255,.05);position:relative;overflow:hidden;}
.ls-npc-bar-fill{height:100%;transition:width .5s cubic-bezier(.4,0,.2,1),background .4s;}
.ls-npc-bar-neg{position:absolute;top:0;right:0;height:100%;transition:width .5s cubic-bezier(.4,0,.2,1);}
.ls-npc-fields{padding:6px 12px 10px;}
.ls-npc-field{width:100%;box-sizing:border-box;resize:vertical;background:transparent;border:none;border-top:1px solid rgba(255,255,255,.05);color:var(--SmartThemeBodyColor,#bbb);font-family:inherit;font-size:11px;line-height:1.55;padding:5px 0 0;min-height:32px;outline:none;opacity:.65;transition:opacity .15s;}
.ls-npc-field:focus{opacity:1;border-top-color:rgba(255,255,255,.18);}
.ls-npc-lb-toggle{display:flex;align-items:center;gap:5px;padding:4px 0 5px;border-bottom:1px solid rgba(255,255,255,.05);cursor:pointer;user-select:none;}
.ls-npc-lb-toggle input{cursor:pointer;accent-color:#a78bfa;}
.ls-npc-rival-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:6px 0 0;margin-top:5px;border-top:1px solid rgba(255,255,255,.05);}
.ls-npc-rival-toggle{display:flex;align-items:center;gap:5px;cursor:pointer;user-select:none;}
.ls-npc-rival-toggle input{cursor:pointer;accent-color:#e0795a;}
.ls-npc-pressure-wrap{display:flex;align-items:center;gap:5px;}
.ls-npc-add-row{display:flex;gap:6px;margin-bottom:8px;}
.ls-npc-add-row .menu_button{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;font-size:12px!important;}
#ls-lorebook-picker{background:rgba(0,0,0,.2);border:1px solid rgba(255,255,255,.08);border-radius:8px;overflow:hidden;margin-bottom:10px;max-height:320px;overflow-y:auto;}
.ls-lb-header{display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-bottom:1px solid rgba(255,255,255,.06);position:sticky;top:0;background:rgba(20,15,25,.95);backdrop-filter:blur(8px);z-index:2;}
.ls-lb-group{border-bottom:1px solid rgba(255,255,255,.05);}
.ls-lb-group:last-child{border-bottom:none;}
.ls-lb-group-title{font-size:10px;letter-spacing:.5px;text-transform:uppercase;opacity:.3;padding:6px 10px 4px;font-weight:600;}
.ls-lb-entry{display:grid;grid-template-columns:1fr auto;grid-template-rows:auto auto;gap:1px 8px;padding:7px 10px;cursor:pointer;border-top:1px solid rgba(255,255,255,.04);transition:background .12s;}
.ls-lb-entry:hover{background:rgba(255,255,255,.04);}
.ls-lb-entry-name{font-size:12px;font-weight:600;color:var(--SmartThemeBodyColor,#ddd);grid-row:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.ls-lb-entry-preview{font-size:10px;opacity:.35;line-height:1.4;grid-row:2;overflow:hidden;max-height:1.5em;transition:max-height .25s;}
.ls-lb-entry.ls-lb-expanded .ls-lb-entry-preview{max-height:12em;white-space:pre-wrap;opacity:.55;}
.ls-lb-add-btn{grid-row:1/3;align-self:center;width:24px!important;height:24px!important;padding:0!important;min-width:unset!important;font-size:11px!important;opacity:.45;flex-shrink:0;}
.ls-lb-add-btn:hover:not(:disabled){opacity:1;}
.ls-lb-add-btn:disabled{opacity:.2;cursor:default;}
.ls-group-empty{font-size:12px;opacity:.3;padding:16px;text-align:center;font-style:italic;}
.ls-sub-acc{margin-left:6px;}
.ls-sub-acc+.ls-sub-acc{margin-top:1px;}
.ls-sub-acc-header{padding-left:10px!important;font-size:12px!important;opacity:.78;}
.ls-sub-acc-header:hover{opacity:1;}
.ls-gen-lb-entry{display:flex;align-items:center;gap:8px;padding:6px 10px;cursor:pointer;border-top:1px solid rgba(255,255,255,.04);transition:background .12s;}
.ls-gen-lb-entry:hover{background:rgba(255,255,255,.04);}
.ls-gen-lb-entry input[type=checkbox]{cursor:pointer;accent-color:#a78bfa;flex-shrink:0;width:13px;height:13px;}
.ls-gen-lb-info{flex:1;min-width:0;}
.ls-source-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:6px 0 4px;}
.ls-source-card{position:relative;display:flex;flex-direction:column;border:1.5px solid rgba(255,255,255,.07);border-radius:10px;padding:11px 10px 10px 12px;cursor:pointer;transition:border-color .2s,background .2s,box-shadow .2s;background:rgba(255,255,255,.02);overflow:hidden;user-select:none;}
.ls-source-card:hover{border-color:rgba(255,68,102,.22);background:rgba(255,68,102,.03);}
.ls-source-card input[type=checkbox]{position:absolute;opacity:0;width:0;height:0;pointer-events:none;}
.ls-source-card.ls-src-active{border-color:rgba(255,68,102,.45);background:rgba(255,68,102,.05);box-shadow:0 0 14px rgba(255,68,102,.08) inset;}
.ls-source-card.ls-src-active .ls-source-icon{color:#ff4466;opacity:.9;}
.ls-source-card.ls-src-active .ls-source-check{opacity:1;transform:scale(1);}
.ls-source-card.ls-src-active .ls-source-card-title{color:#ff7a94;}
.ls-source-card-inner{display:flex;flex-direction:column;gap:3px;}
.ls-source-icon{font-size:16px;color:var(--SmartThemeBodyColor,#ccc);opacity:.25;margin-bottom:4px;transition:color .2s,opacity .2s;}
.ls-source-card-title{font-size:11px;font-weight:700;color:var(--SmartThemeBodyColor,#ddd);line-height:1.3;transition:color .2s;}
.ls-source-card-sub{font-size:10px;opacity:.35;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:13px;}
.ls-source-check{position:absolute;top:7px;right:8px;width:16px;height:16px;border-radius:50%;background:#ff4466;display:flex;align-items:center;justify-content:center;font-size:8px;color:#fff;opacity:0;transform:scale(.5);transition:opacity .18s,transform .18s;}
.ls-source-card-open{border-color:rgba(255,68,102,.4)!important;background:rgba(255,68,102,.05)!important;}
.ls-source-card-open .ls-source-icon{color:#ff4466!important;opacity:.8!important;}
.ls-source-summary{display:flex;align-items:center;gap:6px;padding:7px 10px;border-radius:8px;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.06);margin:4px 0 10px;min-height:32px;flex-wrap:wrap;}
.ls-source-summary-empty{font-size:11px;opacity:.28;font-style:italic;width:100%;text-align:center;}
.ls-src-tag{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:12px;font-size:10px;font-weight:600;white-space:nowrap;}
.ls-src-tag-card{background:rgba(255,68,102,.1);border:1px solid rgba(255,68,102,.25);color:#ff7a94;}
.ls-src-tag-lb{background:rgba(255,157,46,.08);border:1px solid rgba(255,157,46,.22);color:#ffb566;}
.ls-src-plus{font-size:13px;opacity:.3;font-weight:300;line-height:1;}
.ls-gen-lb-panel-header{display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-bottom:1px solid rgba(255,255,255,.06);position:sticky;top:0;background:rgba(12,8,18,.97);backdrop-filter:blur(10px);z-index:2;}
.ls-gen-lb-panel-title{font-size:10px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;opacity:.45;display:flex;align-items:center;}
.ls-gen-lb-hbtn{padding:2px 7px!important;font-size:10px!important;opacity:.45;transition:opacity .15s;}
.ls-gen-lb-hbtn:hover{opacity:.9;}
.ls-gen-lb-entry input[type=checkbox]{display:none;}
.ls-gen-lb-checked{background:rgba(255,68,102,.05);}
.ls-gen-lb-check-icon{flex-shrink:0;width:16px;display:flex;align-items:center;justify-content:center;}
/* ── Дашборд-шапка ── */
.ls-dash{position:relative;display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:12px;background:linear-gradient(135deg,rgba(255,45,85,.12),rgba(168,85,247,.06));border:1px solid rgba(255,255,255,.08);}
.ls-dash-collapse{position:absolute;top:7px;right:8px;width:22px;height:22px;border-radius:50%;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.25);color:rgba(255,255,255,.5);cursor:pointer;font-size:9px;display:flex;align-items:center;justify-content:center;padding:0;transition:color .15s,background .15s;}
.ls-dash-collapse:hover{color:#fff;background:rgba(0,0,0,.45);}
.ls-dash-heart{position:relative;width:52px;height:48px;flex-shrink:0;filter:drop-shadow(0 4px 14px color-mix(in srgb,var(--ls-dash-col,#ff2d55) 45%,transparent));transition:width .25s,height .25s,filter .4s;}
.ls-dash-heart svg{width:100%;height:100%;display:block;}
.ls-dash-heart svg path{fill:var(--ls-dash-col,#ff2d55);transition:fill .4s;}
.ls-dash-score{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;}
.ls-dash-score .hh-num{font-size:16px;font-weight:800;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.6);line-height:1;}
.ls-dash-score .hh-den{font-size:8.5px;color:rgba(255,255,255,.65);line-height:1;margin-top:1px;}
.ls-dash-trend{position:absolute;top:-3px;right:-5px;font-size:12px;filter:drop-shadow(0 0 5px currentColor);}
.ls-dash-info{flex:1;min-width:0;}
.ls-dash-title{font-size:17px;font-weight:700;display:flex;align-items:center;gap:8px;margin-bottom:6px;}
.ls-dash-title .fa-heart{color:#ff4466;}
.ls-dash-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:20px;font-size:12px;font-weight:600;color:#ff2d55;background:color-mix(in srgb,currentColor 13%,transparent);border:1px solid color-mix(in srgb,currentColor 35%,transparent);}
.ls-dash-spark{flex-shrink:0;width:116px;height:38px;opacity:.85;}
.ls-dash-spark svg{width:100%;height:100%;overflow:visible;}
.ls-panel-inner.ls-collapsed .ls-dash{padding:7px 12px;gap:9px;}
.ls-panel-inner.ls-collapsed .ls-dash-heart{width:30px;height:28px;}
.ls-panel-inner.ls-collapsed .ls-dash-score .hh-num{font-size:11px;}
.ls-panel-inner.ls-collapsed .ls-dash-score .hh-den{display:none;}
.ls-panel-inner.ls-collapsed .ls-dash-title{font-size:14px;margin-bottom:0;}
.ls-panel-inner.ls-collapsed .ls-dash-chip,.ls-panel-inner.ls-collapsed .ls-dash-spark,.ls-panel-inner.ls-collapsed .ls-dash-trend{display:none;}
.ls-panel-inner.ls-collapsed .ls-dash-collapse i{transform:rotate(180deg);}
/* ── Вкладки ── */
.ls-nav{display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:2px;}
.ls-nav::-webkit-scrollbar{display:none;height:0;}
.ls-nav-tab{display:flex;align-items:center;gap:7px;padding:9px 13px;cursor:pointer;font-size:12.5px;font-weight:600;color:rgba(255,255,255,.42);white-space:nowrap;border-bottom:2px solid transparent;transition:color .15s,border-color .15s,background .15s;border-radius:6px 6px 0 0;}
.ls-nav-tab i{font-size:13px;}
.ls-nav-tab:hover{color:rgba(255,255,255,.8);background:rgba(255,255,255,.03);}
.ls-nav-tab.active{color:#ff4466;border-bottom-color:#ff4466;}
.ls-tab-pane{display:none;}
.ls-tab-pane.active{display:block;animation:ls-fade .2s ease;}
@keyframes ls-fade{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
/* ── Карточки-модификаторы ── */
.ls-mod-grid{column-count:2;column-gap:9px;margin-bottom:4px;}
.ls-mod-card{position:relative;border:1.5px solid rgba(255,255,255,.08);border-radius:12px;background:rgba(255,255,255,.02);transition:border-color .2s,background .2s,box-shadow .2s;overflow:hidden;break-inside:avoid;margin-bottom:9px;}
.ls-mod-card>.ls-mod-toggle{position:absolute;opacity:0;width:0;height:0;pointer-events:none;}
.ls-mod-card:has(>.ls-mod-toggle:checked){border-color:var(--mc,rgba(255,68,102,.5));background:color-mix(in srgb,var(--mc,#ff4466) 7%,transparent);box-shadow:0 0 22px color-mix(in srgb,var(--mc,#ff4466) 9%,transparent) inset;}
.ls-mod-head{display:flex;align-items:flex-start;gap:10px;padding:13px 14px;cursor:pointer;margin:0;}
.ls-mod-ic{font-size:17px;opacity:.3;transition:.2s;flex-shrink:0;margin-top:1px;}
.ls-mod-card:has(>.ls-mod-toggle:checked) .ls-mod-ic{opacity:1;color:var(--mc);filter:drop-shadow(0 0 6px color-mix(in srgb,var(--mc) 50%,transparent));}
.ls-mod-txt{flex:1;min-width:0;}
.ls-mod-name{font-size:12.5px;font-weight:700;line-height:1.25;}
.ls-mod-card:has(>.ls-mod-toggle:checked) .ls-mod-name{color:var(--mc);}
.ls-mod-desc{font-size:10px;opacity:.4;line-height:1.45;margin-top:3px;}
.ls-switch{position:relative;width:34px;height:19px;border-radius:20px;background:rgba(255,255,255,.12);flex-shrink:0;transition:background .2s;margin-top:1px;}
.ls-mod-card:has(>.ls-mod-toggle:checked) .ls-switch{background:var(--mc);}
.ls-switch::after{content:"";position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:#fff;transition:transform .2s;box-shadow:0 1px 3px rgba(0,0,0,.4);}
.ls-mod-card:has(>.ls-mod-toggle:checked) .ls-switch::after{transform:translateX(15px);}
.ls-mod-body{margin:0 14px 13px;padding-top:11px;border-top:1px solid rgba(255,255,255,.08);font-size:11px;}
.ls-mod-body .ls-row{margin-bottom:7px;}
.ls-mod-body .ls-row:last-child{margin-bottom:0;}
.ls-mod-body .ls-hint{margin-bottom:7px;}
@media (max-width:560px){.ls-mod-grid{column-count:1;} .ls-nav-tab span{display:none;} .ls-dash-spark{display:none;}}
/* ── Скроллбары под тему (вместо системного белого) ── */
.ls-popup-wide .popup-content,.ls-fallback-overlay,.ls-rt-menu,#ls-lorebook-picker,#ls-gen-lb-panel,#ls-debug-prompt,.ls-textarea-field{scrollbar-width:thin;scrollbar-color:rgba(255,68,102,.4) transparent;}
.ls-popup-wide .popup-content::-webkit-scrollbar,.ls-fallback-overlay::-webkit-scrollbar,.ls-rt-menu::-webkit-scrollbar,#ls-lorebook-picker::-webkit-scrollbar,#ls-gen-lb-panel::-webkit-scrollbar,#ls-debug-prompt::-webkit-scrollbar,.ls-textarea-field::-webkit-scrollbar{width:9px;height:9px;}
.ls-popup-wide .popup-content::-webkit-scrollbar-track,.ls-fallback-overlay::-webkit-scrollbar-track,.ls-rt-menu::-webkit-scrollbar-track,#ls-lorebook-picker::-webkit-scrollbar-track,#ls-gen-lb-panel::-webkit-scrollbar-track,#ls-debug-prompt::-webkit-scrollbar-track,.ls-textarea-field::-webkit-scrollbar-track{background:transparent;}
.ls-popup-wide .popup-content::-webkit-scrollbar-thumb,.ls-fallback-overlay::-webkit-scrollbar-thumb,.ls-rt-menu::-webkit-scrollbar-thumb,#ls-lorebook-picker::-webkit-scrollbar-thumb,#ls-gen-lb-panel::-webkit-scrollbar-thumb,#ls-debug-prompt::-webkit-scrollbar-thumb,.ls-textarea-field::-webkit-scrollbar-thumb{background:rgba(255,68,102,.32);border-radius:8px;border:2px solid transparent;background-clip:padding-box;}
.ls-popup-wide .popup-content::-webkit-scrollbar-thumb:hover,.ls-fallback-overlay::-webkit-scrollbar-thumb:hover,.ls-rt-menu::-webkit-scrollbar-thumb:hover,#ls-lorebook-picker::-webkit-scrollbar-thumb:hover,#ls-gen-lb-panel::-webkit-scrollbar-thumb:hover,#ls-debug-prompt::-webkit-scrollbar-thumb:hover,.ls-textarea-field::-webkit-scrollbar-thumb:hover{background:rgba(255,68,102,.55);background-clip:padding-box;}
`;
  document.head.appendChild(el);
}

// ─── Хелперы UI ───────────────────────────────────────────────────────────────
export function acc(id, title, content, open=false) {
  return `<div class="inline-drawer ls-sub-acc" id="${id}">
    <div class="inline-drawer-toggle inline-drawer-header ls-sub-acc-header"><b>${title}</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
    <div class="inline-drawer-content"${open ? '' : ' style="display:none"'}>${content}</div>
  </div>`;
}

export function heartSvgMini(rt) {
  const rot = rt === 'hostile' ? 'transform:rotate(180deg);' : '';
  return `<svg viewBox="0 0 20 16" width="20" height="16" style="display:block;fill:currentColor;${rot}"><path d="M10,15.5 C10,15.5 1,9.5 1,4.5 C1,2 3,0.5 5.5,0.5 C7.5,0.5 9.2,2 10,3.5 C10.8,2 12.5,0.5 14.5,0.5 C17,0.5 19,2 19,4.5 C19,9.5 10,15.5 10,15.5Z"/></svg>`;
}

// FA-иконка типа отношений
export function rtIcon(rt, extra = '') {
  const t = RELATION_TYPES[rt] || RELATION_TYPES.neutral;
  return `<i class="fa-solid ${t.icon || 'fa-heart'}"${extra ? ' ' + extra : ''}></i>`;
}

// Кастомный селектор типа отношений (вместо нативного <select>).
// opts: { id, idx, auto, grow } — id/idx переносятся на скрытый input,
// change-событие которого слушают старые обработчики.
export function rtSelectHTML(curKey, opts = {}) {
  const { id = '', idx = null, auto = false, grow = false, inputCls = '' } = opts;
  const cur = (curKey && RELATION_TYPES[curKey]) ? RELATION_TYPES[curKey] : null;
  const curCol = cur ? cur.color : '#9a9a9a';
  const curIc  = cur ? `<i class="fa-solid ${cur.icon}"></i>` : '<i class="fa-solid fa-shuffle"></i>';
  const curLbl = cur ? cur.label : '— авто (по чату) —';
  const opt = (k, col, icHtml, lbl, sel) =>
    `<div class="ls-rt-opt${sel ? ' ls-rt-sel' : ''}" data-val="${k}" style="--opt-col:${col};"><span class="ls-rt-ic">${icHtml}</span><span>${escHtml(lbl)}</span></div>`;
  let menu = '';
  if (auto) menu += opt('', '#9a9a9a', '<i class="fa-solid fa-shuffle"></i>', '— авто (по чату) —', !curKey);
  Object.entries(RELATION_TYPES).filter(([k]) => k !== 'neutral')
    .forEach(([k, v]) => { menu += opt(k, v.color, `<i class="fa-solid ${v.icon}"></i>`, v.label, curKey === k); });
  const inputAttrs = `${id ? `id="${id}" ` : ''}${idx != null ? `data-idx="${idx}" ` : ''}`;
  return `<div class="ls-rt-select${grow ? ' ls-rt-grow' : ''}" style="--rt-col:${curCol};">
    <input type="hidden" class="ls-rt-value${inputCls ? ' ' + inputCls : ''}" ${inputAttrs}value="${curKey || ''}">
    <button type="button" class="ls-rt-trigger"><span class="ls-rt-ic">${curIc}</span><span class="ls-rt-name">${escHtml(curLbl)}</span><i class="fa-solid fa-chevron-down ls-rt-caret"></i></button>
    <div class="ls-rt-menu">${menu}</div>
  </div>`;
}

// ─── Панель настроек ──────────────────────────────────────────────────────────
export function settingsPanelHTML() {
  const c = cfg();
  const _profiles = getConnectionProfiles();
  const profOpts = '<option value="">-- выбери профиль --</option>' + _profiles.map(p => `<option value="${escHtml(p.id)}"${p.id===c.genProfileId?' selected':''}>${escHtml(p.name)}${p.model?' · '+escHtml(p.model):''}</option>`).join('');
  const lookSwitch=(id,key,icon,label)=>`<button type="button" class="ls-look-toggle" id="${id}" data-ls-look="${key}" role="switch" aria-checked="${key==='heartFxWater'?c[key]===true:c[key]!==false}"><i class="fa-solid ${icon}"></i><span>${label}</span><span class="ls-look-track" aria-hidden="true"><i></i></span></button>`;

  const groupContent = `
    <div id="ls-native-group-note" class="ls-pbox" style="display:none"><i class="fa-solid fa-users" style="color:var(--ls-blue,#91b2d0)"></i> Групповой чат · личные очки каждого героя</div>
    <div class="ls-row" id="ls-group-toggle-row"><label class="checkbox_label" for="ls-group-enabled"><input type="checkbox" id="ls-group-enabled"${c.groupMode?' checked':''}><span>Включить режим окружения</span></label></div>
    <details class="ls-fold"><summary>Как это работает</summary><div class="ls-hint">В группе каждый ответ меняет только счёт его автора. В одиночной карточке добавь NPC из лорбука или вручную. Данные раздельны по чатам.</div></details>
    <div id="ls-group-body" style="${c.groupMode||getNativeGroup()?'':'display:none'}">
      <div class="ls-npc-add-row">
        <button type="button" id="ls-npc-from-lorebook" class="menu_button"><i class="fa-solid fa-book-open"></i> Из лорбука</button>
        <button type="button" id="ls-npc-add-manual" class="menu_button"><i class="fa-solid fa-pen-to-square"></i> Создать вручную</button>
      </div>
      <div class="ls-npc-add-row" style="margin-top:0;margin-bottom:6px;">
        <button type="button" id="ls-npc-scan-chat" class="menu_button" style="flex:1;" title="Найти упомянутых NPC из лорбука в истории чата"><i class="fa-solid fa-magnifying-glass"></i> Найти NPC в чате</button>
      </div>
      <div id="ls-scan-result" style="display:none;margin-bottom:8px;padding:8px;border-radius:6px;background:rgba(167,139,250,.05);border:1px dashed rgba(167,139,250,.25);font-size:11px;line-height:1.6;color:var(--SmartThemeBodyColor,#ccc);"></div>
      <div id="ls-lorebook-picker" style="display:none;">
        <div class="ls-lb-header">
          <span style="font-size:11px;opacity:.5;"><i class="fa-solid fa-book-open" style="margin-right:4px;"></i>Выбери записи для добавления</span>
          <button type="button" id="ls-lb-close" class="menu_button" style="padding:2px 8px!important;font-size:11px!important;opacity:.5;"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div id="ls-lorebook-picker-list"></div>
      </div>
      <div id="ls-group-list"></div>
    </div>`;

  const overviewContent = () => `
    <section class="ls-story-shell" id="ls-story-shell">
      <div id="ls-story-core"></div>
      <div class="ls-story-settings">
        <details class="ls-fold" id="ls-story-development"><summary><i class="fa-solid fa-clock"></i> Автоанализ и темп</summary>
          ${autoCardHTML(c)}
          <div id="ls-initiative-panel"></div>
        </details>
        <details class="ls-fold" id="ls-story-connection"><summary><i class="fa-solid fa-plug"></i> Подключение ИИ</summary>${aiContent}</details>
        <details class="ls-fold ls-show-auto" id="ls-story-profile"><summary><i class="fa-solid fa-id-card"></i> Профиль характера</summary>${autoProfilePaneHTML()}</details>
        <div id="ls-story-manual-tools" class="ls-show-auto"></div>
        <details class="ls-fold ls-show-auto"><summary><i class="fa-solid fa-sliders"></i> Изменить очки вручную</summary><div class="ls-row">
      <span style="font-size:12px;opacity:.6;">Очки:</span>
      <input id="ls-val" type="number" step="any" class="ls-num-input" style="width:72px;">
      <span style="opacity:.3;">/</span>
      <input id="ls-max" type="number" min="1" class="ls-num-input" style="width:72px;">
      <button type="button" id="ls-reset-btn" class="menu_button">Сбросить</button>
    </div></details>
        <details class="ls-fold" id="ls-story-technical"><summary><i class="fa-solid fa-code"></i> Инжект и технические параметры</summary>${injectContent}</details>
        <label class="checkbox_label ls-story-enabled" for="ls-enabled"><input type="checkbox" id="ls-enabled"><span>Love Score включён</span></label>
      </div>
    </section>
    <div id="ls-overview-heroes"></div>
    <div id="ls-auto-overview" class="ls-show-auto"></div>
    <div id="ls-sparkline-section" style="display:none;">
      <div class="ls-sparkline-label">Динамика очков</div>
      <div id="ls-sparkline"></div>
    </div>
    <details class="ls-fold"><summary><i class="fa-solid fa-clock-rotate-left"></i> История оценок</summary>
    <div class="ls-actions"><button type="button" id="ls-log-clear" class="menu_button ls-log-clear">Очистить историю очков</button></div>
    <div id="ls-auto-log"></div></details>
`;

  // Развитие отношений и внешний вид
  const modesContent = `
    <details class="ls-fold ls-appearance" id="ls-appearance-panel" open><summary><i class="fa-solid fa-palette"></i> Внешний вид</summary>
    <div class="ls-palette-grid" role="group" aria-label="Палитра">
      ${[['pastel','Нежная'],['dark','Тёмная'],['classic','Классическая']].map(([key,label])=>{const p=appearanceColors(key);return `<button type="button" class="ls-palette-choice${appearancePalette()===key?' on':''}" data-ls-palette="${key}" aria-pressed="${appearancePalette()===key}"><span class="ls-palette-dots">${[p.rose,p.blue,p.sage,p.sand].map(v=>`<i style="background:${v}"></i>`).join('')}</span><span>${label}</span></button>`;}).join('')}
    </div>
    <div id="ls-look-preview" class="ls-look-preview" aria-label="Предпросмотр"></div>
    <div class="ls-look-toggles">
      ${lookSwitch('ls-widget-visible','widgetVisible','fa-heart','Сердечко в чате')}
      ${lookSwitch('ls-dashboard-heart','dashboardHeart','fa-chart-simple','Сердце в обзоре')}
      ${lookSwitch('ls-widget-glow','widgetGlow','fa-sun','Свечение')}
    </div>
    <div class="ls-row">
      <span style="font-size:12px;opacity:.6;white-space:nowrap;">Размер:</span>
      <input type="range" id="ls-size" min="36" max="128" step="4" class="ls-size-slider" style="flex:1;">
      <span id="ls-size-label" style="font-size:12px;min-width:36px;text-align:right;opacity:.5;">64px</span>
      <button type="button" id="ls-reset-pos" class="menu_button" title="Вернуть в угол">Позиция</button>
    </div>
    <div class="ls-look-style" role="group" aria-label="Стиль сердечка">
      ${Object.entries({svg:'Заливка',blur:'Размытое',...BOUTIQUE_STYLES}).map(([key,label])=>`<button type="button" class="ls-palette-choice" data-ls-heart-style="${key}" aria-pressed="${(c.heartStyle||'svg')===key}">${label}</button>`).join('')}
    </div>
    <details class="ls-fold ls-fx-settings"><summary>Heartbeat FX</summary>
      <div class="ls-look-toggles">
        ${lookSwitch('ls-fx-enabled','heartFx','fa-heart-pulse','Эффекты')}
        ${lookSwitch('ls-fx-echo','heartFxEcho','fa-heart','Эхо сердца')}
        ${lookSwitch('ls-fx-cold','heartFxCold','fa-snowflake','Холодное сердце')}
        ${lookSwitch('ls-fx-special','heartFxSpecial','fa-star','Особенный момент')}
        ${lookSwitch('ls-fx-delta','heartFxDelta','fa-plus-minus','Всплывающие очки')}
        ${lookSwitch('ls-fx-water','heartFxWater','fa-water','Живая вода')}
      </div>
      <div class="ls-hint">Для пяти новых дизайнов. Вода в покое расходует больше батареи; звёздочки только при подтверждённом прорыве.</div>
      <div class="ls-actions ls-fx-demo"><button type="button" class="menu_button" data-ls-fx-preview="echo">Эхо</button><button type="button" class="menu_button" data-ls-fx-preview="cold">Холод</button><button type="button" class="menu_button" data-ls-fx-preview="special">Момент</button></div>
    </details>
    <div class="ls-look-toggles">
      ${lookSwitch('ls-show-trend','showTrend','fa-arrow-trend-up','Стрелка тренда')}
      ${lookSwitch('ls-show-sparkline','showSparkline','fa-chart-line','График истории')}
      ${lookSwitch('ls-open-dblclick','openOnDblClick','fa-hand-pointer','Открывать двойным тапом')}
    </div>
    </details>`;
  const injectContent = `
    <div class="ls-row" style="gap:6px;align-items:center;">
      <span style="font-size:12px;opacity:.6;white-space:nowrap;">Глубина инжекта:</span>
      <input type="number" id="ls-inject-depth" class="ls-num-input" min="0" max="8" step="1" style="width:64px;">
      <span style="font-size:11px;opacity:.45;">0 = вплотную к ответу</span>
    </div>
    <div class="ls-row" style="gap:6px;align-items:center;">
      <span style="font-size:12px;opacity:.6;white-space:nowrap;">Роль инжекта:</span>
      <select id="ls-inject-role" class="ls-num-input" style="width:auto;flex:1;max-width:180px;">
        <option value="system">Система</option>
        <option value="user">Пользователь</option>
        <option value="assistant">Ассистент</option>
      </select>
    </div>
    <div class="ls-row" style="gap:8px;align-items:center;flex-wrap:wrap;"><label class="checkbox_label" for="ls-strip-tags"><input type="checkbox" id="ls-strip-tags"><span><i class="fa-solid fa-eraser" style="margin-right:6px;opacity:.85;"></i>Вырезать теги из старых постов (экономит токены; в самом чате они остаются)</span></label>
      <span style="font-size:12px;opacity:.75;">оставлять в последних</span>
      <input type="number" id="ls-keep-tags" class="ls-num-input" min="0" max="20" step="1" value="${cfg().keepTagMsgs ?? 3}" title="Сколько последних постов оставить с тегами как образец для модели" style="width:56px;">
      <span style="font-size:12px;opacity:.75;">постах</span></div>
    <div class="ls-row"><label class="checkbox_label" for="ls-restore-stream-tag"><input type="checkbox" id="ls-restore-stream-tag"><span><i class="fa-solid fa-rotate-left" style="margin-right:6px;opacity:.85;"></i>Вернуть потерянный тег из стрима</span></label></div>`;

  const aiContent = `
    <label class="ls-api-label">Профиль подключения</label>
    <div class="ls-model-row">
      <select id="ls-gen-profile-select">${profOpts}</select>
      <button type="button" id="ls-refresh-profiles" class="menu_button ls-refresh-btn" title="Обновить список профилей"><i class="fa-solid fa-sync"></i></button>
    </div>
    <div class="ls-hint">Берёт сохранённые подключения из Connection Manager таверны (API, ключ и модель уже настроены там). Ничего вводить не нужно. Если список пуст — создай профиль в Connection Manager.</div>
    <div class="ls-section-title" style="margin-top:10px;"><i class="fa-solid fa-database" style="margin-right:6px;opacity:.7;"></i>Источник данных</div>
    <div class="ls-hint">Карточка персонажа используется для анализа; лорбук можно подключить дополнительно.</div>
    <div class="ls-source-grid">
      <label class="ls-source-card" id="ls-src-card-label">
        <input type="checkbox" id="ls-gen-use-card" checked disabled>
        <div class="ls-source-card-inner"><i class="fa-solid fa-address-card ls-source-icon"></i><div class="ls-source-card-title">Карточка</div><div class="ls-source-card-sub" id="ls-src-card-name">&nbsp;</div></div>
        <div class="ls-source-check"><i class="fa-solid fa-check"></i></div>
      </label>
      <label class="ls-source-card" id="ls-src-lb-label">
        <input type="checkbox" id="ls-gen-use-lb"${(cfg().genLorebookEntryIds||[]).length>0?' checked':''} style="display:none">
        <div class="ls-source-card-inner"><i class="fa-solid fa-book-bookmark ls-source-icon"></i><div class="ls-source-card-title">Лорбук</div><div class="ls-source-card-sub" id="ls-src-lb-sub">&nbsp;</div></div>
        <div class="ls-source-check"><i class="fa-solid fa-check"></i></div>
      </label>
    </div>
    <div id="ls-gen-lb-panel" style="display:none;border:1px solid rgba(255,68,102,.15);border-radius:10px;overflow:hidden;margin:4px 0 6px;max-height:300px;overflow-y:auto;background:rgba(10,4,8,.4);backdrop-filter:blur(6px);">
      <div class="ls-gen-lb-panel-header">
        <span class="ls-gen-lb-panel-title"><i class="fa-solid fa-book-open" style="margin-right:6px;color:#ff4466;opacity:.7;"></i>Записи лорбука &nbsp;<span id="ls-gen-lb-count" style="font-weight:400;opacity:.5;text-transform:none;letter-spacing:0;"></span></span>
        <div style="display:flex;gap:4px;align-items:center;">
          <button type="button" id="ls-gen-lb-refresh" class="menu_button ls-gen-lb-hbtn" title="Обновить список"><i class="fa-solid fa-arrows-rotate"></i></button>
          <button type="button" id="ls-gen-lb-close" class="menu_button ls-gen-lb-hbtn" title="Свернуть"><i class="fa-solid fa-chevron-up"></i></button>
        </div>
      </div>
      <div id="ls-gen-lb-list"></div>
    </div>
    <div id="ls-source-summary" class="ls-source-summary"></div>
    <div id="ls-char-preview" style="margin-bottom:6px;"><img id="ls-char-avatar" class="ls-avatar-hidden" src="" alt=""><span id="ls-char-avatar-name" style="font-size:12px;opacity:.6;"></span></div>
`;

  const debugContent = `
    ${diagHTML()}
    <div class="ls-hint">Просмотр текущего состояния системы, активных инжектов и как они работают.</div>
    <div class="ls-row" style="justify-content:space-between;">
      <span style="font-size:12px;opacity:.5;"><i class="fa-solid fa-circle-info" style="margin-right:5px;"></i>Данные обновляются при открытии вкладки</span>
      <button type="button" id="ls-debug-refresh-btn" class="menu_button ls-debug-refresh"><i class="fa-solid fa-rotate"></i> Обновить</button>
    </div>
    <div id="ls-debug-content"></div>`;

  const storageContent = `${archiveHTML()}<details class="ls-fold ls-archive-maintenance"><summary>Управление хранилищем</summary>
    <div class="ls-hint">Love Score заводит отдельную запись на каждый чат, который вообще открывали — даже если счёт там ни разу не менялся. Со временем это раздувает настройки таверны. Текущий чат в списке не показывается — его не трогаем.</div>
    <div class="ls-row" style="gap:8px;flex-wrap:wrap;">
      <button type="button" id="ls-storage-prune-empty" class="menu_button"><i class="fa-solid fa-broom"></i> Почистить пустые записи</button>
      <button type="button" id="ls-storage-refresh" class="menu_button" title="Пересчитать список"><i class="fa-solid fa-rotate"></i></button>
    </div>
    <div id="ls-storage-summary" style="font-size:11px;opacity:.5;margin:6px 0;"></div>
    <div class="ls-row" style="gap:8px;">
      <label class="checkbox_label" style="margin:0;gap:5px;"><input type="checkbox" id="ls-storage-select-all"><span>Выбрать всё</span></label>
      <button type="button" id="ls-storage-delete-selected" class="menu_button" style="margin-left:auto;white-space:nowrap;" disabled>Удалить выбранное</button>
    </div>
    <div id="ls-storage-list" style="margin-top:6px;"></div>${storageDangerHTML()}</details>`;

  // Внутренность панели — дашборд-шапка + горизонтальные вкладки. Переиспользуется в попапе wand-меню.
  function panelInnerHTML() {
    return `<div id="ls-panel-inner" class="ls-panel-inner">
      <div class="ls-dash">
        <div class="ls-dash-heart" id="ls-dash-heart">
          <svg viewBox="0 0 20 18"><path d="M10,17 C10,17 1,10.5 1,5 C1,2.2 3,0.5 5.6,0.5 C7.7,0.5 9.2,2 10,3.6 C10.8,2 12.3,0.5 14.4,0.5 C17,0.5 19,2.2 19,5 C19,10.5 10,17 10,17Z"/></svg>
          <div class="ls-dash-score"><div class="hh-num" id="ls-dash-num">0</div><div class="hh-den" id="ls-dash-den">/100</div></div>
          <div class="ls-dash-trend" id="ls-dash-trend"></div>
        </div>
        <div class="ls-dash-avatar" id="ls-dash-avatar" hidden><i class="fa-solid fa-user"></i><img alt="" onerror="this.style.display='none'"></div>
        <div class="ls-dash-info">
          <div class="ls-dash-title"><i class="fa-solid fa-heart"></i> Love Score 2.0</div>
          <span class="ls-dash-chip" id="ls-dash-chip"></span>
          <span class="ls-dash-status" id="ls-dash-status"></span>
        </div>
        <div class="ls-dash-spark" id="ls-dash-spark"></div>
        <button type="button" class="ls-heart-quick" data-ls-look="widgetVisible" aria-pressed="${c.widgetVisible!==false}" title="Сердечко в чате" aria-label="Сердечко в чате"><i class="fa-solid ${c.widgetVisible!==false?'fa-eye':'fa-eye-slash'}"></i></button>
      </div>
      <button type="button" class="menu_button ls-story-quick" data-ls-act="story-core-open"><i class="fa-solid fa-wand-magic-sparkles"></i> <span>Быстрый AI-анализ</span></button>
      <div class="ls-nav" aria-label="Love Score">
        <div class="ls-nav-tab active" data-tab="overview" role="button" tabindex="0"><i class="fa-solid fa-chart-simple"></i><span>Обзор</span></div>
        <div class="ls-nav-tab" data-tab="modes" role="button" tabindex="0"><i class="fa-solid fa-palette"></i><span>Внешний вид</span></div>
        <div class="ls-nav-tab" data-tab="group" role="button" tabindex="0"><i class="fa-solid fa-users"></i><span>Герои</span></div>
        <button type="button" class="ls-nav-more" aria-expanded="false" aria-controls="ls-nav-extra"><i class="fa-solid fa-ellipsis"></i><span>Ещё</span></button>
        <div class="ls-nav-extra" id="ls-nav-extra">
          <div class="ls-nav-tab" data-tab="debug" role="button" tabindex="0"><i class="fa-solid fa-bug"></i><span>Отладка</span></div>
          <div class="ls-nav-tab" data-tab="storage" role="button" tabindex="0"><i class="fa-solid fa-database"></i><span>Архив</span></div>
        </div>
      </div>
      <div class="ls-tab-pane active" data-pane="overview">${overviewContent()}</div>
      <div class="ls-tab-pane" data-pane="modes">${modesContent}</div>
      <div class="ls-tab-pane" data-pane="group">${groupContent}</div>
      <div class="ls-tab-pane" data-pane="debug">${debugContent}</div>
      <div class="ls-tab-pane" data-pane="storage">${storageContent}</div>
    </div>`;
  }
  return { wrapper: `<div id="ls-settings-panel" class="extension-settings">
    <div class="inline-drawer">
      <div class="inline-drawer-toggle inline-drawer-header"><b><i class="fa-solid fa-heart" style="color:#ff4466;margin-right:6px;"></i>Love Score</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
      <div class="inline-drawer-content">${panelInnerHTML()}</div>
    </div>
  </div>`, inner: panelInnerHTML() };
}

// Контент для попапа wand-меню (без drawer-обёртки настроек)
export function panelPopupHTML() {
  return `<div id="ls-popup-root" class="ls-popup-root">${settingsPanelHTML().inner}</div>`;
}

// A viewport-sized sheet, independent of the currently visible tab.
export function sheetMetrics(width,height,visualHeight,visualTop=0){
  if(width>560)return null;
  const vh=Math.max(1,Math.min(height,Number.isFinite(visualHeight)&&visualHeight>0?visualHeight:height));
  return {height:Math.floor(vh*.90),bottom:Math.max(0,Math.round(height-vh-(Number(visualTop)||0)))};
}
export function outsideSheet(e,surface){
  if(e.target!==surface)return false;
  const r=surface.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom;
}
function bindSheetDismiss(surface,bar,close,isOutside){
  let start=null,closing=false;
  const requestClose=()=>{
    if(closing)return;
    closing=true;
    try{Promise.resolve(close()).catch(e=>{closing=false;console.error('[LoveScore] close panel',e);});}
    catch(e){closing=false;console.error('[LoveScore] close panel',e);}
  };
  const down=e=>{start=e.isPrimary!==false&&e.button===0&&isOutside(e)?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;};
  const cancel=()=>{start=null;};
  const click=e=>{
    const p=start;start=null;
    if(!p||!isOutside(e)||Math.hypot(e.clientX-p.x,e.clientY-p.y)>12)return;
    e.preventDefault();e.stopPropagation();requestClose();
  };
  surface.addEventListener('pointerdown',down);
  surface.addEventListener('pointercancel',cancel);
  surface.addEventListener('click',click);
  bar.addEventListener('click',e=>{
    if(!e.target.closest?.('[data-ls-dismiss]'))return;
    e.preventDefault();e.stopPropagation();requestClose();
  });
  return ()=>{surface.removeEventListener('pointerdown',down);surface.removeEventListener('pointercancel',cancel);surface.removeEventListener('click',click);};
}
function installSheet(shell,surface,close,isOutside){
  const bar=document.createElement('div');bar.className='ls-sheet-bar';
  const label=escHtml(tr('Закрыть панель'));
  bar.innerHTML='<button type="button" class="ls-sheet-handle" data-ls-dismiss aria-label="'+label+'" title="'+label+'"><span></span></button><button type="button" class="ls-sheet-x" data-ls-dismiss aria-label="'+label+'" title="'+label+'"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>';
  shell.prepend(bar);shell.classList.add('ls-sheet-ready');
  const fit=()=>{
    const vv=window.visualViewport,m=sheetMetrics(window.innerWidth,window.innerHeight,vv?.height,vv?.offsetTop);
    if(m){shell.style.setProperty('--ls-sheet-height',m.height+'px');shell.style.setProperty('--ls-sheet-bottom',m.bottom+'px');}
    else{shell.style.removeProperty('--ls-sheet-height');shell.style.removeProperty('--ls-sheet-bottom');}
  };
  fit();window.addEventListener('resize',fit);window.visualViewport?.addEventListener('resize',fit);window.visualViewport?.addEventListener('scroll',fit);
  const unbind=bindSheetDismiss(surface,bar,close,isOutside);
  return ()=>{unbind();window.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('scroll',fit);};
}

let _lsPopupOpen = false;
// Открыть панель Love Score в адаптивном попапе (wand-меню)
export async function openLoveScorePanel() {
  if (_lsPopupOpen) return;
  let ctx = null;
  try { ctx = (typeof SillyTavern !== 'undefined' && SillyTavern.getContext) ? SillyTavern.getContext() : null; } catch {}
  // Закрыть само wand-меню, если открыто
  try { $('#extensionsMenu').hide(); } catch {}

  if (ctx && ctx.Popup && ctx.POPUP_TYPE) {
    _lsPopupOpen = true;
    try {
      const popup = new ctx.Popup(panelPopupHTML(), ctx.POPUP_TYPE.TEXT, '', {
        wide: true, large: true, allowVerticalScrolling: true,
        okButton: tr('Закрыть'), cancelButton: false,
      });
      // Класс на корне попапа для наших медиа-стилей
      try { popup.dlg?.classList?.add('ls-popup-wide'); } catch {}
      // Use the host Popup completion path so the modal stack and promise are cleaned up.
      let cleanupSheet=null;
      if(popup.dlg)cleanupSheet=installSheet(popup.dlg,popup.dlg,()=>{
        if(typeof popup.completeAffirmative==='function')return popup.completeAffirmative();
        const ok=popup.dlg.querySelector('.popup-button-ok');if(ok)ok.click();else throw Error('Кнопка закрытия недоступна');
      },e=>outsideSheet(e,popup.dlg));
      // Контент в DOM — навешиваем обработчики и синхронизируем
      let initialized=false,observer=null,initTimer=null;
      const init=()=>{const root=document.getElementById('ls-popup-root');if(!root?.isConnected||initialized)return false;initialized=true;try{bindMainEvents();syncUI();observer=observeTree(root);}catch(e){console.error('[LoveScore] panel init',e);toast('warning','Ошибка панели: '+String(e.message||e));}return true;};
      try{
        const showing=popup.show();
        if(!init()){let tries=0;initTimer=setInterval(()=>{if(init()||++tries>=25)clearInterval(initTimer);},40);}
        await showing;
      }finally{clearInterval(initTimer);observer?.disconnect();cleanupSheet?.();}

    } finally { _lsPopupOpen = false; }
    return;
  }

  // Фолбэк без Popup API: своё модальное окно
  if (document.getElementById('ls-fallback-overlay')) return;
  const ov = document.createElement('div');
  ov.id = 'ls-fallback-overlay';
  ov.className = 'ls-fallback-overlay';
  ov.innerHTML = `<div class="ls-fallback-modal"><button type="button" class="ls-fallback-close menu_button"><i class="fa-solid fa-xmark" style="margin-right:5px;"></i>Закрыть</button>${panelPopupHTML()}</div>`;
  document.body.appendChild(ov);
  _lsPopupOpen = true;
  let observer=null,cleanupSheet=null;
  const close=()=>{cleanupSheet?.();observer?.disconnect();document.removeEventListener('keydown',escape);ov.remove();_lsPopupOpen=false;};
  const escape=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){e.preventDefault();close();}};
  const modal=ov.querySelector('.ls-fallback-modal');
  cleanupSheet=installSheet(modal,ov,close,e=>e.target===ov);
  document.addEventListener('keydown',escape);
  ov.querySelector('.ls-fallback-close')?.addEventListener('click',close);
  try { bindMainEvents(); syncUI(); observer=observeTree(ov); } catch(e){ console.error('[LoveScore]', e); toast('warning','Ошибка панели: '+String(e.message||e)); }
}

// ─── Рендер секций ────────────────────────────────────────────────────────────
export function renderScoreLog() { renderAutoLog(); }

export function renderSparkline() {
  const sec = document.getElementById('ls-sparkline-section'), ct = document.getElementById('ls-sparkline');
  const c = cfg(), d = loveData(), pts = isPulse(d)?pulseData(d).history.slice(-14).map(e=>e.value):getScoreHistory(d, 14);
  const show = (c.showSparkline !== false) && pts.length >= 2;
  if (sec) sec.style.display = show ? '' : 'none';
  if (!ct || !show) return;
  const W = 240, H = 46, pad = 5;
  let lo = isPulse(d)?-50:Math.min(...pts), hi = isPulse(d)?50:Math.max(...pts);
  if (lo === hi) { lo -= 1; hi += 1; }
  const rng = hi - lo;
  const X = i => (pad + i*(W-2*pad)/(pts.length-1)).toFixed(1);
  const Y = v => (H-pad - ((v-lo)/rng)*(H-2*pad)).toFixed(1);
  const path = pts.map((v,i) => (i?'L':'M')+X(i)+' '+Y(v)).join(' ');
  const up=pts[pts.length-1]>=pts[0],colors=appearanceColors(),col=up?colors.sage:colors.rose;
  let zero = '';
  if (lo < 0 && hi > 0) { const zy = Y(0); zero = '<line x1="'+pad+'" y1="'+zy+'" x2="'+(W-pad)+'" y2="'+zy+'" stroke="rgba(255,255,255,.16)" stroke-width="1" stroke-dasharray="3 3"/>'; }
  const last = pts[pts.length-1];
  ct.innerHTML = '<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:46px;overflow:visible;">'
    + zero
    + '<path d="'+path+'" fill="none" stroke="'+col+'" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>'
    + '<circle cx="'+X(pts.length-1)+'" cy="'+Y(last)+'" r="2.5" fill="'+col+'"/>'
    + '</svg>';
}

// Живая шапка-дашборд: счёт, тип, тренд, мини-график
export function renderHeaderDash() {
  const d = loveData(), c = cfg();
  const rt = RELATION_TYPES[d.relationType||'neutral'] || RELATION_TYPES.neutral;
  const portrait=document.getElementById('ls-dash-avatar');
  if(portrait){
    let char=null;try{const x=SillyTavern.getContext();if(!x.groupId&&x.characterId!=null&&x.characterId!=='')char=x.characters?.[x.characterId];}catch{}
    const url=localCardImage(char?.avatar),img=portrait.querySelector('img');
    portrait.hidden=!url;
    if(img&&url){if(img.getAttribute('src')!==url){img.style.display='';img.src=url;}img.alt=char?.name||'';}
    if(!url&&img)img.removeAttribute('src');
  }
  const num = document.getElementById('ls-dash-num'); if (num) num.textContent = isPulse(d)?pulseHeartText(d):fmtScore(d.score);
  const den = document.getElementById('ls-dash-den'); if (den) den.textContent = isPulse(d)?'':'/'+d.maxScore;
  const heart = document.getElementById('ls-dash-heart');
  if (heart) heart.style.setProperty('--ls-dash-col',isPulse(d)?appearanceColors()[pulseData(d).color]:paletteHeartColor(d.score,d.maxScore,d.relationType)|| (d.score<0?'#4ec900':rt.color));
  const chip = document.getElementById('ls-dash-chip');
  if (chip) { chip.innerHTML = '<i class="fa-solid '+(rt.icon||'fa-heart')+'"></i> '+escHtml(rt.label); chip.style.color = paletteHeartColor(d.score,d.maxScore,d.relationType)||rt.color; }
  const pts = isPulse(d)?pulseData(d).history.slice(-14).map(e=>e.value):getScoreHistory(d, 14);
  const tr = document.getElementById('ls-dash-trend');
  if (tr) {
    const diff = c.showTrend!==false&&pts.length>=2 ? pts[pts.length-1]-pts[pts.length-2] : 0;
    if (diff > 0)      { tr.innerHTML = '<i class="fa-solid fa-arrow-trend-up"></i>';   tr.style.color=appearanceColors().sage; tr.style.display = ''; }
    else if (diff < 0) { tr.innerHTML = '<i class="fa-solid fa-arrow-trend-down"></i>'; tr.style.color=appearanceColors().rose; tr.style.display = ''; }
    else tr.style.display = 'none';
  }
  const spark = document.getElementById('ls-dash-spark');
  if (spark) {
    if (c.showSparkline !== false && pts.length >= 2) {
      const W = 116, H = 38, pad = 4;
      let lo = isPulse(d)?-50:Math.min(...pts), hi = isPulse(d)?50:Math.max(...pts); if (lo === hi) { lo -= 1; hi += 1; }
      const rng = hi - lo;
      const X = i => (pad + i*(W-2*pad)/(pts.length-1)).toFixed(1);
      const Y = v => (H-pad - ((v-lo)/rng)*(H-2*pad)).toFixed(1);
      const line = pts.map((v,i) => X(i)+','+Y(v)).join(' ');
      const up=pts[pts.length-1]>=pts[0],colors=appearanceColors(),col=up?colors.sage:colors.rose;
      spark.innerHTML = '<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none"><polyline points="'+line+'" fill="none" stroke="'+col+'" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>';
      spark.style.display = '';
    } else { spark.innerHTML = ''; spark.style.display = 'none'; }
  }
  autoviewDash();
}

export function renderDebug(){
 const ct=document.getElementById('ls-debug-content');if(!ct)return;
 const c=cfg(),d=chatLoveData(),injection=getCurrentInjection(),prompt=injection?.text||'';
 ct.innerHTML='<div class="ls-debug-block"><div class="ls-debug-label">Движок 2.0</div><div class="ls-hint">Темп: '+escHtml(c.autoSlowBurnPace||'slow')+' · Очки: '+escHtml(fmtScore(d.score))+' / '+escHtml(String(d.maxScore))+'</div><div class="ls-hint">Старые правила, маршруты и модификаторы не исполняются.</div></div>'+
 '<details class="ls-fold"><summary>Текущий инжект (может содержать личные данные)</summary><div class="ls-hint">Фактически установленный промпт текущего чата; проверяй перед отправкой.</div><textarea id="ls-debug-prompt" readonly>'+escHtml(prompt||'Инжект ещё не установлен')+'</textarea><button type="button" class="menu_button" id="ls-debug-copy-prompt">Скопировать</button></details>';
 document.getElementById('ls-debug-copy-prompt')?.addEventListener('click',()=>navigator.clipboard?.writeText(prompt).then(()=>toast('success','Промпт скопирован')).catch(()=>{}));
}

function fmtBytes(n) {
  if (n < 1024) return n + ' Б';
  return (n / 1024).toFixed(1) + ' КБ';
}

function storageRowLabel(id) {
  // id чата — это его файл/ключ в таверне; показываем как есть, но обрезаем.
  const s = String(id || '');
  return s.length > 60 ? s.slice(0, 57) + '…' : s;
}

function updateStorageDeleteBtn() {
  const n = document.querySelectorAll('#ls-storage-list .ls-storage-check:checked').length;
  const btn = document.getElementById('ls-storage-delete-selected');
  if (!btn) return;
  btn.disabled = n === 0;
  btn.textContent = n ? ('Удалить выбранное (' + n + ')') : 'Удалить выбранное';
  btn.dataset.armed = '';
}

export function renderStorage() {
  renderArchive();const ct = document.getElementById('ls-storage-list'); if (!ct) return;
  const entries = getChatStorageEntries();
  const summary = document.getElementById('ls-storage-summary');
  const totalBytes = entries.reduce((s, e) => s + e.sizeBytes, 0);
  const pristineCount = entries.filter(e => e.pristine).length;
  if (summary) summary.textContent = entries.length
    ? ('Всего записей: ' + entries.length + ' · занимают ~' + fmtBytes(totalBytes) + (pristineCount ? (' · из них пустых: ' + pristineCount) : ''))
    : 'Кроме текущего чата записей нет';
  if (!entries.length) { ct.innerHTML = '<div style="font-size:11px;opacity:.3;padding:5px;">Пусто</div>'; updateStorageDeleteBtn(); return; }

  ct.innerHTML = entries.map(e => {
    const rt = RELATION_TYPES[e.relationType] || RELATION_TYPES.neutral;
    const bits = [];
    if (e.logCount)    bits.push(e.logCount + ' в истории');
    if (e.npcCount)     bits.push(e.npcCount + ' NPC');
    const meta = e.pristine ? 'пустая, счёт не менялся' : (bits.join(' · ') || 'счёт менялся');
    return '<div class="ls-preset-row'+(e.pristine?' ls-preset-snap':'')+'">'
      +'<label style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;cursor:pointer;">'
      +'<input type="checkbox" class="ls-storage-check" data-id="'+escHtml(e.id)+'">'
      +'<div class="ls-preset-info" style="min-width:0;">'
      +'<div class="ls-preset-name" title="'+escHtml(e.id)+'">'+escHtml(storageRowLabel(e.id))+'</div>'
      +'<div class="ls-preset-meta"><i class="fa-solid '+(rt.icon||'fa-heart')+'" style="margin-right:4px;color:'+rt.color+';"></i>'+escHtml(String(e.score))+'/'+escHtml(String(e.maxScore))+' · '+escHtml(meta)+'</div>'
      +'</div></label>'
      +'<div class="ls-preset-actions">'
      +'<button type="button" class="menu_button ls-preset-btn ls-del-btn ls-storage-del" data-id="'+escHtml(e.id)+'" title="Удалить"><i class="fa-solid fa-xmark"></i></button>'
      +'</div></div>';
  }).join('');

  $(ct).off('change', '.ls-storage-check').on('change', '.ls-storage-check', updateStorageDeleteBtn);
  $(ct).off('click', '.ls-storage-del').on('click', '.ls-storage-del', function() {
    const id = String($(this).data('id'));
    const removed = deleteChatDataEntries([id]);
    if (removed) { saveSettingsDebounced(); toast('success', 'Запись удалена'); }
    renderStorage();
  });
  updateStorageDeleteBtn();
}

document.addEventListener('ls-living-mode-changed',()=>{renderHeaderDash();renderSparkline();});
// ─── Синхронизация UI ─────────────────────────────────────────────────────────
export function syncUI() {
  const c = cfg(), d = loveData(), el = id => document.getElementById(id);
  const pace=el('ls-auto-pace');if(pace)pace.value=c.autoSlowBurnPace||'slow';
  const cb = el('ls-enabled'); if (cb) cb.checked = c.isEnabled;
  const v  = el('ls-val');     if (v)  v.value = d.score;
  const m  = el('ls-max');     if (m)  m.value = d.maxScore;
  const stt = el('ls-strip-tags'); if (stt) stt.checked = c.stripOldTags !== false;
  const rst = el('ls-restore-stream-tag'); if (rst) rst.checked = c.restoreStreamTag !== false;
  const idp = el('ls-inject-depth'); if (idp) idp.value = c.injectDepth ?? 0;
  const irl = el('ls-inject-role'); if (irl) irl.value = c.injectRole || 'system';
  const sz = el('ls-size'), lb = el('ls-size-label'); if (sz) { sz.value = c.widgetSize||64; if(lb) lb.textContent=(c.widgetSize||64)+'px'; }
  syncLookControls();
  updateCharPreview(getCurrentCharacterCard());
  renderSparkline();
  renderHeaderDash();
  const native=getNativeGroup(),groupBody=el('ls-group-body'),groupToggle=el('ls-group-toggle-row'),groupNote=el('ls-native-group-note');
  if(groupBody)groupBody.style.display=native||c.groupMode?'':'none';
  if(groupToggle)groupToggle.style.display=native?'none':'';
  if(groupNote)groupNote.style.display=native?'':'none';
  if(native&&syncGroupRoster(chatLoveData()))saveSettingsDebounced();
  if (c.groupMode||native) renderGroupNpcs();
  _updateGenLbCounter(); _syncSourceCards(); void ensureLorebooksForUI();
  refreshWidget();
  autoviewSync();
}


// Appearance actions are local, immediate, and independent of Tavern checkbox CSS.
// All settings are changed once through this allowlist; no scoring or AI is touched.
export function applyLookAction(c,key,value){
  if(['widgetVisible','dashboardHeart','widgetGlow','showTrend','showSparkline','openOnDblClick','heartFx','heartFxEcho','heartFxCold','heartFxSpecial','heartFxDelta','heartFxWater'].includes(key)){
    c[key]=key==='heartFxWater'?c[key]!==true:c[key]===false;return true;
  }
  if(key==='appearancePalette'&&['pastel','dark','classic'].includes(value)){c[key]=value;return true;}
  if(key==='heartStyle'&&(['svg','blur'].includes(value)||isBoutique(value))){c[key]=value;return true;}
  if(key==='widgetSize'&&Number.isFinite(Number(value))&&String(value).trim()){
    c[key]=Math.max(36,Math.min(128,Math.round(Number(value)/4)*4));return true;
  }
  if(key==='widgetPos'){c.widgetPos=null;return true;}
  return false;
}
function syncLookControls(root=document.getElementById('ls-panel-inner')){
  const c=cfg();applyAppearance();if(!root)return;
  root.querySelectorAll('[data-ls-look]').forEach(b=>{const on=b.dataset.lsLook==='heartFxWater'?c.heartFxWater===true:c[b.dataset.lsLook]!==false;if(b.classList.contains('ls-heart-quick')){b.setAttribute('aria-pressed',String(on));b.title=tr(on?'Скрыть сердечко':'Показать сердечко');b.setAttribute('aria-label',b.title);const i=b.querySelector('i');if(i)i.className='fa-solid '+(on?'fa-eye':'fa-eye-slash');}else b.setAttribute('aria-checked',String(on));});
  root.querySelectorAll('[data-ls-palette],[data-ls-heart-style]').forEach(b=>{
    const on=b.dataset.lsPalette?b.dataset.lsPalette===appearancePalette():b.dataset.lsHeartStyle===(c.heartStyle||'svg');
    b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
  });
  const sz=root.querySelector('#ls-size'),lb=root.querySelector('#ls-size-label'),size=c.widgetSize||64;
  if(sz&&document.activeElement!==sz)sz.value=String(size);if(lb)lb.textContent=size+'px';
  const p=root.querySelector('#ls-look-preview');if(!p)return;
  const d=loveData(),col=heartColor(d.score,d.maxScore,d.relationType),stroke=heartStroke(d.score,d.relationType),ratio=Math.max(0,Math.min(1,Math.abs(d.score)/(d.score<0?100:Math.max(1,d.maxScore))));
  const fillY=d.score<0?0:95*(1-ratio),flip=d.score<0?' transform="rotate(180 50 47.5)"':'';
  const shape='<path d="'+HEART_P+'"'+flip+' fill="'+col+'" opacity=".22" stroke="'+stroke+'" stroke-width="2.5"/>';
  const svg=isBoutique(c.heartStyle)?renderBoutique(c.heartStyle,d,'preview'):'<svg viewBox="0 0 100 95" aria-hidden="true"><defs><clipPath id="ls-look-clip"><path d="'+HEART_P+'"'+flip+'/></clipPath></defs>'+shape+
    '<rect x="0" y="'+fillY+'" width="100" height="'+95*ratio+'" fill="'+col+'" clip-path="url(#ls-look-clip)"/>'+
    '<text x="50" y="43" text-anchor="middle" fill="white" font-size="17" font-weight="700">'+escHtml(fmtScore(d.score))+'</text>'+
    '<text x="50" y="62" text-anchor="middle" fill="rgba(255,255,255,.7)" font-size="10">/'+escHtml(String(d.maxScore))+'</text></svg>';
  p.dataset.glow=String(c.widgetGlow!==false);p.dataset.style=c.heartStyle||'svg';p.style.setProperty('--ls-preview-col',col);
  p.innerHTML=c.widgetVisible===false?'<span class="ls-preview-hidden"><i class="fa-solid fa-eye-slash"></i> '+tr('Сердечко скрыто')+'</span>':
    '<span class="ls-preview-heart" style="width:'+size+'px;height:'+Math.round(size*.94)+'px">'+svg+(c.showTrend!==false?'<i class="fa-solid fa-arrow-trend-up ls-preview-trend"></i>':'')+'</span>'+
    (c.showSparkline!==false?'<span class="ls-preview-chart"><svg viewBox="0 0 100 24"><polyline points="0,19 24,13 44,17 65,7 83,10 100,3" fill="none" stroke="currentColor" stroke-width="2"/></svg></span>':'');
}
const lookBound=new WeakSet();
function bindPanelControls(root){
  if(!root||lookBound.has(root))return;lookBound.add(root);
  const apply=(key,value)=>{
    if(!applyLookAction(cfg(),key,value))return;
    // Keep visual state correct even if another renderer fails.
    try{saveSettingsDebounced();}catch(e){console.error('[LoveScore] save appearance',e);toast('warning','Не удалось сохранить настройки');}
    try{syncLookControls(root);}catch(e){console.error('[LoveScore] preview',e);}
    try{
      if(key==='widgetPos'){
        const w=document.getElementById('ls-widget');if(w){w.style.top='100px';w.style.left='18px';w.style.bottom='auto';w.style.right='auto';}
        toast('info',tr('Позиция сброшена'));
      }
      refreshWidget();renderHeaderDash();renderSparkline();renderStoryCore();
      if(key==='appearancePalette'&&(cfg().groupMode||getNativeGroup()))renderGroupNpcs();
    }catch(e){console.error('[LoveScore] refresh appearance',e);toast('warning','Не удалось обновить виджет: '+String(e.message||e));}
  };
  root.addEventListener('click',e=>{
    const b=e.target.closest?.('button');if(!b||!root.contains(b))return;
    // Buttons inside the Tavern popup form must never accidentally submit it.
    if(!b.hasAttribute('type'))b.type='button';
    if(b.dataset.lsFxPreview){
      e.preventDefault();e.stopImmediatePropagation();
      const c=cfg(),p=root.querySelector('#ls-look-preview .ls-preview-heart');if(!p||!isBoutique(c.heartStyle))return;
      const max=100,kind=b.dataset.lsFxPreview,before=kind==='cold'?.5:42,after=kind==='cold'?-.5:kind==='special'?43.8:42.3;
      p.innerHTML=renderBoutique(c.heartStyle,{score:after,maxScore:max,relationType:'romance'},'preview');
      playBoutique(p.querySelector('.ls-bt'),{before,after,max,special:kind==='special',settings:c,format:fmtScore});return;
    }
    const key=b.dataset.lsLook||(b.dataset.lsPalette?'appearancePalette':b.dataset.lsHeartStyle?'heartStyle':b.id==='ls-reset-pos'?'widgetPos':'');
    if(!key)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!b.disabled)apply(key,b.dataset.lsPalette||b.dataset.lsHeartStyle);
  },true);
  root.addEventListener('input',e=>{
    if(e.target?.id!=='ls-size')return;
    e.stopImmediatePropagation();apply('widgetSize',e.target.value);
  },true);
}

// ─── Основные события ─────────────────────────────────────────────────────────
export function bindMainEvents() {
  bindArchive(document.getElementById('ls-archive'),()=>{updatePromptInjection();syncUI();renderStorage();});
  bindPanelControls(document.getElementById('ls-panel-inner'));
  bindAutoView();
  if (!window._lsResetBound) { window._lsResetBound = true; document.addEventListener('ls-data-reset', () => { refreshWidget(); syncUI(); renderScoreLog(); renderStorage(); }); }
  $('#ls-auto-pace').off('change').on('change', function() { cfg().autoSlowBurnPace=this.value; saveSettingsDebounced(); updatePromptInjection(); });

  $('#ls-enabled').off('change').on('change', function() {
    cfg().isEnabled=this.checked; saveSettingsDebounced(); updatePromptInjection(); refreshWidget(); autoviewSync();
    toast('info', this.checked?'Love Score включён':'Love Score выключен — сердце скрыто, счёт не считается');
  });
  $('#ls-val').off('change').on('change', function() {
    const d=loveData(),prev=d.score; d.score=roundScore(Math.max(MIN_SCORE,Math.min(parseFloat(this.value)||0,d.maxScore)));
    const delta=roundScore(d.score-prev); if(delta!==0){addToLog(d,delta,'вручную',true);reanchorSnapshots(d,{score:delta});renderScoreLog();}
    saveSettingsDebounced(); updatePromptInjection(); refreshWidget(); autoviewSync();
    if(delta!==0)playWidgetFx(prev,d.score);
  });
  $('#ls-max').off('change').on('change', function() {
    const d=loveData(),c=cfg(); d.maxScore=Math.max(1,parseInt(this.value)||100); c.maxScore=d.maxScore;
    if(d.score>d.maxScore) d.score=d.maxScore; saveSettingsDebounced(); updatePromptInjection(); refreshWidget(); renderHeaderDash();renderStoryCore();
  });
  $('#ls-reset-btn').off('click').on('click', () => {
    // Сброс — такая же ручная правка: пишем в историю и переносим в снимки,
    // иначе первый же свайп/откат вернёт старый счёт.
    const d=loveData(), delta=roundScore(0-d.score); d.score=0;
    if(delta!==0){ addToLog(d,delta,'вручную',true); reanchorSnapshots(d,{score:delta}); }
    saveSettingsDebounced(); pulseWidget(); syncUI(); updatePromptInjection();
    if(delta!==0)playWidgetFx(-delta,0);
  });
  $('#ls-strip-tags').off('change').on('change', function() { cfg().stripOldTags=this.checked; saveSettingsDebounced(); toast('info', this.checked?'Старые теги вырезаются из промпта':'Старые теги снова уходят модели'); });
  $(document).off('change','#ls-keep-tags').on('change','#ls-keep-tags', function(){cfg().keepTagMsgs=Math.max(0,parseInt(this.value)||0);saveSettingsDebounced();});
  $('#ls-restore-stream-tag').off('change').on('change', function() { cfg().restoreStreamTag=this.checked; saveSettingsDebounced(); });
  $('#ls-inject-role').off('change').on('change', function() { cfg().injectRole=this.value; saveSettingsDebounced(); updatePromptInjection(); });
  $('#ls-inject-depth').off('input change').on('input change', function() {
    const v = Math.max(0, Math.min(8, parseInt(this.value, 10) || 0));
    cfg().injectDepth = v; this.value = v;
    saveSettingsDebounced(); updatePromptInjection();
  });
  $(document).off('click','#ls-log-clear').on('click','#ls-log-clear', () => { const d=loveData(); d.scoreLog=[]; reanchorSnapshots(d,{clearLog:true}); saveSettingsDebounced(); renderScoreLog(); });
  // AI events
  $(document).off('change','#ls-gen-profile-select').on('change','#ls-gen-profile-select', function(){cfg().genProfileId=this.value;saveSettingsDebounced();autoviewSync();});
  $(document).off('click','#ls-refresh-profiles').on('click','#ls-refresh-profiles', function(){
    const sel=document.getElementById('ls-gen-profile-select'); if(!sel) return;
    const list=getConnectionProfiles(), cur=cfg().genProfileId;
    sel.innerHTML='<option value="">-- выбери профиль --</option>';
    list.forEach(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.name+(p.model?' · '+p.model:'');if(p.id===cur)o.selected=true;sel.appendChild(o);});
    autoviewSync();
    toast(list.length?'success':'warning', list.length?('Профилей: '+list.length):'Профили не найдены — создай их в Connection Manager');
  });
  $(document).off('click','#ls-src-lb-label').on('click','#ls-src-lb-label', function(ev){
    ev.preventDefault();
    const panel=document.getElementById('ls-gen-lb-panel'); if(!panel) return;
    const isOpen=panel.style.display!=='none';
    if(isOpen){panel.style.display='none';this.classList.remove('ls-source-card-open');}
    else{panel.style.display='block';this.classList.add('ls-source-card-open');renderGenLorebookPicker();}
  });
  $(document).off('click','#ls-gen-lb-close').on('click','#ls-gen-lb-close', function(){
    const panel=document.getElementById('ls-gen-lb-panel'),lbLbl=document.getElementById('ls-src-lb-label');
    if(panel) panel.style.display='none'; if(lbLbl) lbLbl.classList.remove('ls-source-card-open');
  });
  $(document).off('click','#ls-gen-lb-refresh').on('click','#ls-gen-lb-refresh', async function(){await renderGenLorebookPicker();});
  // Окружение NPC
  $(document).off('change','#ls-group-enabled').on('change','#ls-group-enabled', function(){
    cfg().groupMode=this.checked; saveSettingsDebounced(); updatePromptInjection();
    const body=document.getElementById('ls-group-body'); if(body){body.style.display=this.checked?'':'none';}
    if(this.checked) renderGroupNpcs();
    autoviewSync();
    toast('info', this.checked?'Режим окружения включён':'Режим окружения выключен');
  });
  $(document).off('click','#ls-npc-from-lorebook').on('click','#ls-npc-from-lorebook', function(){
    const panel=document.getElementById('ls-lorebook-picker'); if(!panel) return;
    const isOpen=panel.style.display!=='none';
    if(isOpen){panel.style.display='none';return;}
    panel.style.display='block'; renderLorebookPicker();
  });
  $(document).off('click','#ls-lb-close').on('click','#ls-lb-close', function(){ const panel=document.getElementById('ls-lorebook-picker'); if(panel) panel.style.display='none'; });
  $(document).off('click','#ls-npc-add-manual').on('click','#ls-npc-add-manual', function(){
    const d=chatLoveData(); if(!d.groupNpcs) d.groupNpcs=[];
    d.groupNpcs.push(mkNpc({name:tr('Новый NPC')}));
    saveGroupNpcs(); renderGroupNpcs();
  });
  $(document).off('click','#ls-npc-scan-chat').on('click','#ls-npc-scan-chat', function(){ scanChatForNpcs(); });
  // Mobile overflow navigation and independent modifier disclosure.
  $(document).off('click','.ls-nav-more').on('click','.ls-nav-more', function(){
    const nav=this.closest('.ls-nav'); if(!nav) return;
    const open=nav.classList.toggle('ls-menu-open');
    this.setAttribute('aria-expanded',String(open));
  });
  $(document).off('keydown','.ls-nav-tab').on('keydown','.ls-nav-tab',function(e){
    if(e.key==='Enter'||e.key===' '){e.preventDefault();this.click();}
  });
  $(document).off('click','.ls-mod-expand').on('click','.ls-mod-expand',function(){
    const card=this.closest('.ls-mod-card'); if(!card)return;
    const open=card.classList.toggle('ls-mod-expanded');
    this.setAttribute('aria-expanded',String(open));
  });
  // Переключение вкладок
  $(document).off('click','.ls-nav-tab').on('click','.ls-nav-tab', function(){
    const tab=this.dataset.tab, root=this.closest('.ls-panel-inner'); if(!root) return;
    root.querySelectorAll('.ls-nav-tab').forEach(t=>t.classList.toggle('active', t===this));
    root.querySelectorAll('.ls-tab-pane').forEach(p=>p.classList.toggle('active', p.dataset.pane===tab));
    const nav=root.querySelector('.ls-nav'),more=nav?.querySelector('.ls-nav-more');
    nav?.classList.remove('ls-menu-open');
    if(more){more.setAttribute('aria-expanded','false');more.classList.toggle('active',!!this.closest('.ls-nav-extra'));}
    if(window.innerWidth<=560){
      const scroller=root.closest('.popup-content')||root.closest('.ls-fallback-modal .ls-popup-root')||root.closest('.ls-fallback-overlay');
      if(scroller)scroller.scrollTop=0;
    }
    if(tab==='group' && (cfg().groupMode||getNativeGroup())) setTimeout(()=>renderGroupNpcs(),40);
    if(tab==='debug') setTimeout(renderDebug,60);
    if(tab==='storage') setTimeout(renderStorage,60);
  });
  // Хранилище: пустые записи, выбор всех, массовое удаление (с подтверждением вторым нажатием)
  $(document).off('click','#ls-storage-refresh').on('click','#ls-storage-refresh', renderStorage);
  $(document).off('click','#ls-storage-prune-empty').on('click','#ls-storage-prune-empty', function(){
    const n = pruneEmptyChatData();
    if (n) { saveSettingsDebounced(); toast('success', 'Удалено пустых записей: ' + n); }
    else toast('info', 'Пустых записей не найдено');
    renderStorage();
  });
  $(document).off('change','#ls-storage-select-all').on('change','#ls-storage-select-all', function(){
    document.querySelectorAll('#ls-storage-list .ls-storage-check').forEach(cb => { cb.checked = this.checked; });
    updateStorageDeleteBtn();
  });
  $(document).off('click','#ls-storage-delete-selected').on('click','#ls-storage-delete-selected', function(){
    const ids = [...document.querySelectorAll('#ls-storage-list .ls-storage-check:checked')].map(cb => cb.dataset.id);
    if (!ids.length) return;
    if (!this.dataset.armed) {
      this.dataset.armed = '1';
      const prevText = this.textContent;
      this.textContent = 'Точно? Нажми ещё раз (' + ids.length + ')';
      this.classList.add('ls-storage-armed');
      setTimeout(() => { if (this.dataset.armed) { this.dataset.armed = ''; this.textContent = prevText; this.classList.remove('ls-storage-armed'); } }, 3000);
      return;
    }
    this.dataset.armed = '';
    const removed = deleteChatDataEntries(ids);
    saveSettingsDebounced();
    toast('success', 'Удалено записей: ' + removed);
    document.getElementById('ls-storage-select-all') && (document.getElementById('ls-storage-select-all').checked = false);
    renderStorage();
  });
  // Сворачивание шапки-дашборда
  $(document).off('click','#ls-dash-toggle').on('click','#ls-dash-toggle', function(){
    const root=this.closest('.ls-panel-inner'); if(root) root.classList.toggle('ls-collapsed');
  });
  $(document).off('click','#ls-debug-refresh-btn').on('click','#ls-debug-refresh-btn', renderDebug);
}

