// Heart Boutique: local SVG/CSS only. No scoring, network calls or persistent animation queue.
export const BOUTIQUE_STYLES=Object.freeze({potion:'Love Potion',noir:'Noir',ring:'Double Ring',candy:'Candy Web',diamond:'Diamond'});
export const isBoutique=s=>Object.hasOwn(BOUTIQUE_STYLES,s);
const HEART='M60 108C44 94 9 70 9 36C9 10 42 3 60 27C78 3 111 10 111 36C111 70 76 94 60 108Z';
const PIXEL='M10 30H20V20H40V30H50V40H70V30H80V20H100V30H110V60H100V70H90V80H80V90H70V100H50V90H40V80H30V70H20V60H10Z';
const GEM='M60 109L9 54L14 25L40 13L60 29L80 13L106 25L111 54Z';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const safeColor=c=>/^#[0-9a-f]{6}$/i.test(c)?c:'#ce91a4';
const mix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function fxKind(before,after,special=false){
 if(!Number.isFinite(before)||!Number.isFinite(after))return '';
 if((before<0)!==(after<0))return 'cold';
 if(special)return 'special';
 return after>before?'echo':after<before?'loss':'';
}
export function boutiqueSVG(style,score,max,color,{id='widget',water=false,display=score,outline=null,showScore=true,caption=null,pulse=false}={}){
 const p=score<0?clamp(-score/100,0,1):clamp(score/Math.max(1,max),0,1),y=108-p*100;
 const a=outline?safeColor(color):score<0?'#82aac9':safeColor(color),b=mix(a,'#ffffff',.65),d=mix(a,'#25202b',.58);
 const k='ls-bt-'+id,shape=style==='candy'?PIXEL:style==='diamond'?GEM:HEART;
 const clip='url(#'+k+'c)',grad='url(#'+k+'g)',velvet='url(#'+k+'v)';
 const shell='<path d="'+shape+'" fill="'+a+'" fill-opacity=".09" stroke="'+d+'" stroke-width="1.5"/>';
 let art=shell;
 if(style==='potion'){
  const wave=(yy,amp)=>'M-220 '+yy+'Q-192.5 '+(yy-amp)+' -165 '+yy+'T-110 '+yy+'T-55 '+yy+'T0 '+yy+'T55 '+yy+'T110 '+yy+'T165 '+yy+'T220 '+yy+'T275 '+yy+'T330 '+yy+'V250H-220Z';
  art+='<g clip-path="'+clip+'"><g class="ls-bt-level" style="transform:translateY('+y+'px);'+(p===0?'visibility:hidden':'')+'"><g class="ls-bt-back"><path d="'+wave(0,7)+'" fill="'+a+'" opacity=".65"/></g><g class="ls-bt-front"><path d="'+wave(3,-9)+'" fill="'+grad+'"/></g></g><g class="ls-bt-bubbles" '+(p===0?'visibility="hidden"':'')+'>'+[[30,87,3],[48,100,2],[77,90,3],[91,82,2],[59,99,2]].map(([x,yy,r],i)=>yy>y+8?'<circle class="ls-bt-bubble" cx="'+x+'" cy="'+yy+'" r="'+r+'" fill="none" stroke="'+b+'" stroke-width="1.5" style="--rise:-'+Math.max(2,yy-y-5)+'px;--delay:-'+(i*.83)+'s"/>':'').join('')+'</g></g><path d="M20 33Q20 18 36 16" stroke="'+b+'" stroke-width="3.5" stroke-linecap="round" fill="none"/>';
 }else if(style==='noir'){
  art='<path d="'+shape+'" fill="#29252b" stroke="'+a+'" stroke-width="1.5"/><g clip-path="'+clip+'"><rect y="'+y+'" width="120" height="120" fill="'+velvet+'"/><path d="M5 10L32 0L114 94L90 112Z" fill="'+b+'" opacity=".12"/><path class="ls-bt-shine" d="M-20 0L-5 0L90 120L75 120Z" fill="'+b+'"/></g><path d="'+shape+'" transform="translate(5 5) scale(.917)" stroke="'+a+'" opacity=".35" fill="none"/>';
 }else if(style==='ring'){
  art='<path d="'+shape+'" fill="'+a+'" fill-opacity=".025" stroke="'+d+'" stroke-width="2.4" opacity=".48"/><path d="'+shape+'" fill="none" stroke="'+a+'" stroke-width="3.3" pathLength="100" stroke-dasharray="'+(p*100)+' 100" stroke-linecap="round"/><path d="'+shape+'" transform="translate(7 7) scale(.8833)" stroke="'+d+'" stroke-width="1.2" opacity=".75" fill="none"/>';
 }else if(style==='candy'){
  art='<path d="'+shape+'" fill="'+d+'" fill-opacity=".2" stroke="'+d+'" stroke-width="2" stroke-linejoin="miter"/><g clip-path="'+clip+'" shape-rendering="crispEdges"><rect y="'+(100-Math.round(p*8)*10)+'" width="120" height="120" fill="'+a+'"/><rect x="20" y="30" width="20" height="10" fill="'+b+'"/><rect x="20" y="40" width="10" height="10" fill="'+b+'"/><path d="M10 60H20V70H30V80H40V90H50V100H70V90H80V80H90V70H100V60" fill="none" stroke="'+d+'" opacity=".35" stroke-width="4"/></g>';
 }else if(style==='diamond'){
  art+='<g clip-path="'+clip+'"><rect y="'+y+'" width="120" height="120" fill="'+grad+'"/><path d="M14 25L40 48L40 13M40 48L9 54L60 109L40 48L60 29L80 48L80 13M80 48L106 25M80 48L111 54L60 109L80 48M40 48H80" stroke="'+d+'" opacity=".65" stroke-width="1.2" fill="none"/><path d="M14 25L40 48L9 54Z M80 48L111 54L60 109Z" fill="'+b+'" opacity=".28"/><path class="ls-bt-shine" d="M-20 0L-5 0L90 120L75 120Z" fill="#fff"/></g>';
 }
 if(outline)art+='<path d="'+shape+'" fill="none" stroke="'+safeColor(outline)+'" stroke-width="2.7" stroke-linejoin="'+(style==='candy'?'miter':'round')+'"/>';
 const stars=style==='candy'?'<path d="M104 5H108V9H112V13H108V17H104V13H100V9H104Z M7 75H11V79H15V83H11V87H7V83H3V79H7Z"/>':'<path d="M105 7l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z M10 74l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z"/>';
 if(pulse){const beat=style==='candy'?'M24 43H36V35H43V51H49V43H57V39H64V43H96':'M23 43H38L45 31L53 54L62 36L69 43H97';art+='<path d="'+beat+'" fill="none" stroke="'+b+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".95"/>';}
 const font=style==='candy'?'monospace':style==='noir'?'Georgia,serif':'system-ui,sans-serif';
 return '<svg class="ls-bt ls-bt-'+style+(water&&style==='potion'?' ls-bt-live':'')+'" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><clipPath id="'+k+'c"><path d="'+shape+'"/></clipPath><linearGradient id="'+k+'g" x2=".8" y2="1"><stop stop-color="'+b+'"/><stop offset=".45" stop-color="'+a+'"/><stop offset="1" stop-color="'+d+'"/></linearGradient><radialGradient id="'+k+'v"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+d+'"/></radialGradient></defs><g class="ls-bt-orient" style="transform:rotate('+(score<0?180:0)+'deg)"><path class="ls-bt-echo" d="'+shape+'" fill="none" stroke="'+a+'" stroke-width="2"/><path class="ls-bt-echo2" d="'+shape+'" fill="none" stroke="'+d+'" stroke-width="1.4"/><g class="ls-bt-body">'+art+'</g></g><g class="ls-bt-stars" fill="#eac66d" stroke="#795318" stroke-width="1.6" stroke-linejoin="round">'+stars+'</g><g class="ls-bt-frost" fill="none" stroke="#83b5d5" stroke-width="2"><path d="M19 18v12m-6-6h12m-10-4 8 8m0-8-8 8M101 90v12m-6-6h12m-10-4 8 8m0-8-8 8"/></g>'+(showScore?'<text id="'+(id==='widget'?'ls-score-main':k+'num')+'" x="60" y="'+(pulse?66:57)+'" text-anchor="middle" font-family="'+font+'" font-size="'+(String(display).length>4?19:25)+'" font-weight="700" fill="#fff" stroke="#342a35" stroke-width="2.5" stroke-linejoin="round" paint-order="stroke">'+esc(display)+'</text><text id="'+(id==='widget'?'ls-score-denom':k+'max')+'" x="60" y="'+(pulse?82:73)+'" text-anchor="middle" font-size="12" font-weight="600" fill="#fff" stroke="#342a35" stroke-width="1.8" paint-order="stroke">'+esc(caption??('/'+max))+'</text>':'')+'<text class="ls-bt-delta" x="85" y="12" text-anchor="middle" font-size="15" font-weight="800" fill="#fff" stroke="#344a36" stroke-width="2.2" paint-order="stroke"></text></svg>';
}
export const BOUTIQUE_CSS=String.raw`
.ls-bt{width:100%;height:100%;overflow:visible;display:block}
.ls-bt-orient,.ls-bt-body,.ls-bt-echo,.ls-bt-echo2,.ls-bt-stars{transform-origin:60px 60px}
.ls-bt-echo,.ls-bt-echo2,.ls-bt-stars,.ls-bt-frost,.ls-bt-shine,.ls-bt-delta{opacity:0;pointer-events:none}
.ls-bt-live .ls-bt-front,.ls-bt-run .ls-bt-front{animation:ls-bt-wave 3.8s linear infinite}
.ls-bt-live .ls-bt-back,.ls-bt-run .ls-bt-back{animation:ls-bt-back 5.2s linear infinite}
.ls-bt-live .ls-bt-bubble,.ls-bt-run .ls-bt-bubble{animation:ls-bt-rise 3.5s var(--delay,0s) linear infinite}
.ls-bt-run .ls-bt-front{animation-duration:1.15s}.ls-bt-run .ls-bt-back{animation-duration:1.6s}
.ls-bt-echoing .ls-bt-echo,.ls-bt-special .ls-bt-echo{animation:ls-bt-echo .9s ease-out}
.ls-bt-special .ls-bt-echo2{animation:ls-bt-echo 1s .16s ease-out}
.ls-bt-echoing .ls-bt-body,.ls-bt-special .ls-bt-body{animation:ls-bt-beat .65s ease}
.ls-bt-noir.ls-bt-echoing .ls-bt-body,.ls-bt-noir.ls-bt-special .ls-bt-body{animation:ls-bt-soft .75s ease}
.ls-bt-candy.ls-bt-echoing .ls-bt-body,.ls-bt-candy.ls-bt-special .ls-bt-body{animation:ls-bt-pixel .5s steps(4,end)}
.ls-bt-special .ls-bt-stars{animation:ls-bt-stars 1.25s ease-out}
.ls-bt-special .ls-bt-shine,.ls-bt-diamond.ls-bt-echoing .ls-bt-shine{animation:ls-bt-shine .85s ease}
.ls-bt-cold .ls-bt-frost{animation:ls-bt-frost 1.15s ease}
.ls-bt-loss .ls-bt-body,.ls-bt-cold .ls-bt-body{animation:ls-bt-dim .65s ease}
.ls-bt-show-delta .ls-bt-delta{animation:ls-bt-float 1.1s ease-out}
.ls-bt-candy .ls-bt-echo,.ls-bt-candy .ls-bt-echo2{shape-rendering:crispEdges}
@keyframes ls-bt-wave{to{transform:translateX(-110px)}}
@keyframes ls-bt-back{from{transform:translateX(-110px)}to{transform:translateX(0)}}
@keyframes ls-bt-rise{0%{opacity:0;transform:translateY(0)}20%,65%{opacity:.9}100%{opacity:0;transform:translateY(var(--rise,-12px))}}
@keyframes ls-bt-echo{0%{opacity:.85;transform:scale(1)}100%{opacity:0;transform:scale(1.26)}}
@keyframes ls-bt-beat{0%,100%{transform:scale(1)}30%{transform:scale(1.08)}60%{transform:scale(.97)}}
@keyframes ls-bt-soft{0%,100%{transform:scale(1)}40%{transform:scale(1.045)}}
@keyframes ls-bt-pixel{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes ls-bt-stars{0%,15%,100%{opacity:0}40%,60%{opacity:1}}
@keyframes ls-bt-shine{0%{opacity:0;transform:translateX(-90px)}30%{opacity:.75}100%{opacity:0;transform:translateX(130px)}}
@keyframes ls-bt-frost{0%,100%{opacity:0}40%,60%{opacity:.95}}
@keyframes ls-bt-dim{0%,100%{opacity:1}40%{opacity:.65}}
@keyframes ls-bt-float{0%{opacity:0;transform:translateY(4px)}25%,60%{opacity:1}100%{opacity:0;transform:translateY(-13px)}}
@media(prefers-reduced-motion:reduce){.ls-bt *{animation:none!important;transition:none!important}}
`;
const timers=new WeakMap();
export function playBoutique(svg,{before,after,max=100,special=false,settings={},format=v=>String(Math.round(v*10)/10)}={}){
 if(!svg||settings.heartFx===false||globalThis.document?.hidden||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)return false;
 const kind=fxKind(before,after,special);if(!kind)return false;
 const classes=['ls-bt-echoing','ls-bt-special','ls-bt-cold','ls-bt-loss','ls-bt-run','ls-bt-show-delta'];
 clearTimeout(timers.get(svg));svg.classList.remove(...classes);
 (svg.getAnimations?.({subtree:true})||[]).filter(a=>!a.animationName).forEach(a=>a.cancel());
 void svg.getBoundingClientRect();
 if(kind==='cold'&&settings.heartFxCold!==false){
  svg.classList.add('ls-bt-cold');const orient=svg.querySelector('.ls-bt-orient');
  orient?.animate?.([{transform:'rotate('+(before<0?180:0)+'deg)',filter:'saturate(.6)'},{transform:'rotate('+(after<0?180:0)+'deg)',filter:'saturate(1)'}],{duration:720,easing:'ease-in-out'});
 }else if(kind==='special'&&settings.heartFxSpecial!==false)svg.classList.add('ls-bt-special');
 else if(after>before&&settings.heartFxEcho!==false)svg.classList.add('ls-bt-echoing');
 else if(after<before)svg.classList.add('ls-bt-loss');
 if(svg.classList.contains('ls-bt-potion')&&before!==after){
  svg.classList.add('ls-bt-run');
  const level=svg.querySelector('.ls-bt-level'),ratio=v=>v<0?clamp(-v/100,0,1):clamp(v/Math.max(1,max),0,1);
  if(after!==0)level?.animate?.([{transform:'translateY('+(108-ratio(before)*100)+'px)'},{transform:'translateY('+(108-ratio(after)*100)+'px)'}],{duration:850,easing:'cubic-bezier(.15,.7,.25,1)'});
 }
 if(before!==after&&settings.heartFxDelta!==false){
  const delta=svg.querySelector('.ls-bt-delta');if(delta){delta.textContent=(after>before?'+':'')+format(after-before);delta.setAttribute('stroke',after>before?'#344a36':'#395c7a');svg.classList.add('ls-bt-show-delta');}
 }
 timers.set(svg,setTimeout(()=>{svg.classList.remove(...classes);timers.delete(svg)},1500));return true;
}

export function pulseHeartSVG(style,p,color,outline,id='widget'){
 const a=safeColor(color),o=safeColor(outline),k='ls-pulse-'+id;
 if(isBoutique(style))return boutiqueSVG(style,100,100,a,{id,outline:o,display:p.display,caption:'пульс',pulse:true,water:false});
 const b=mix(a,'#ffffff',.45),d=mix(a,'#25202b',.35);
 return '<svg class="ls-pulse-heart'+(style==='blur'?' ls-story-blur':'')+'" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="width:100%;height:100%;overflow:visible"><defs><linearGradient id="'+k+'g" x2="0" y2="1"><stop stop-color="'+b+'"/><stop offset="1" stop-color="'+d+'"/></linearGradient></defs><path d="'+HEART+'" fill="url(#'+k+'g)" stroke="'+o+'" stroke-width="2.7"/><path d="M23 43H38L45 31L53 54L62 36L69 43H97" fill="none" stroke="#fff" stroke-width="2" opacity=".85" stroke-linejoin="round" stroke-linecap="round"/><text x="60" y="69" fill="#fff" font-size="25" font-weight="700" text-anchor="middle" paint-order="stroke" stroke="#342a35" stroke-width="2">'+esc(p.display)+'</text><text x="60" y="85" fill="#fff" opacity=".85" font-size="11" text-anchor="middle">пульс</text></svg>';
}
