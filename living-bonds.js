// Local, bounded state. No additional network calls or timers.
export const SIGNAL_KEYS=['liking','attraction','attachment','hurt'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const clean=t=>String(t||'').replace(/<(think|thinking|reasoning)(?:\s[^>]*)?>[\s\S]*?(?:<\/\1\s*>|$)/gi,'');
export function signalTags(text){
 const out=new Map();
 for(const m of clean(text).matchAll(/<!--\s*\[(B|NB):([^ \]\r\n]+)\]\s*-->/gi)){
  const npc=m[1].toUpperCase()==='NB',i=m[2].indexOf(':');
  if(npc&&i<1)continue;
  const id=npc?m[2].slice(0,i):'',v=(npc?m[2].slice(i+1):m[2]).split(',');
  if(v.length===1&&v[0]==='0'){out.set(id,[]);continue;}
  if(v.length!==4||v.some(x=>!/^(?:\?|[+-]?\d{1,2}|=(?:100|\d{1,2}))$/.test(x)))continue;
  out.set(id,v);
 }
 return out;
}
export function applySignals(d,v,record){
 const old={...d._bondSignals},base=record?.meters||{},changes=[];
 const priorFor=k=>Number.isFinite(old[k])?old[k]:Number.isFinite(base[k])?Math.round(base[k]*10):null;
 if(!v?.length){d._bondLast={present:Array.isArray(v),changes:[]};return;}
 for(let i=0;i<4;i++){const k=SIGNAL_KEYS[i],x=v[i];if(x==='?')continue;
 const prior=priorFor(k);
 if(x[0]==='='){if(prior===null)old[k]=clamp(Number(x.slice(1)),0,100);}
 else if(prior!==null)old[k]=clamp(prior+clamp(Number(x),-5,5),0,100);
 if(x!=='0'||prior!==null)changes.push({key:k,before:prior,after:priorFor(k)});}
 d._bondSignals=old;d._bondLast={present:true,changes};
}
export function signalView(d,record){const m={...record?.meters};for(const k of SIGNAL_KEYS)if(Number.isFinite(d._bondSignals?.[k]))m[k]=d._bondSignals[k]/10;return {...record,meters:m};}
export function signalCue(d,record,id=''){const m=signalView(d,record).meters;return (id?'NB:'+id:'B')+' L,A,B,H='+SIGNAL_KEYS.map(k=>Number.isFinite(m[k])?Math.round(m[k]*10):'?').join(',');}
export const SIGNAL_RULE='After narrative append <!-- [B:L,A,B,H] --> outside reasoning: signed integer changes in liking, attraction, attachment, hurt (0–100; ±5 max). 0 unchanged, ? unknown, =N initialize unknown only. B:0 if all unchanged. Independent, evidence only; fixation is not liking. No changes for absent/unaware characters.';
export const isPulse=d=>d._livingMode==='pulse';
export function applyProgress(d,delta,reason=''){if(!Number.isFinite(delta))return;if(isPulse(d)){const before=Number(d._livingPulse)||0;d._livingPulse=Math.round(clamp(before+delta,-50,50)*10)/10;if(before!==d._livingPulse){const rows=Array.isArray(d._livingHistory)&&d._livingHistory.length?d._livingHistory:[{value:before,delta:0,reason:''}];d._livingHistory=[...rows,{value:d._livingPulse,delta:Math.round((d._livingPulse-before)*10)/10,reason:String(reason||'').slice(0,160)}].slice(-24);}return;}const old=Number(d.score)||0;d.score=Math.round(clamp(old+delta,-100,Math.max(1,Number(d.maxScore)||100))*10)/10;if(old<d.maxScore&&d.score>=d.maxScore&&d._livingMode!=='classic')d._livingReached=d.maxScore;}
export function setLivingMode(d,mode,max){if(mode==='raise'){const n=Number(max);if(!Number.isFinite(n)||n<=d.maxScore||n>1000000)return false;d.maxScore=Math.round(n);d._livingMode='grow';d._livingReached=null;return true;}if(!['classic','pulse','grow'].includes(mode))return false;if(mode==='pulse'&&d.score<d.maxScore&&!d._livingReached&&!isPulse(d))return false;if(mode==='pulse'){d._livingReached=d._livingReached||d.maxScore;d._livingPulse=Number(d._livingPulse)||0;if(!Array.isArray(d._livingHistory)||!d._livingHistory.length)d._livingHistory=[{value:d._livingPulse,delta:0,reason:''}];}d._livingMode=mode;return true;}
export function weather(d){const p=Number(d._livingPulse)||0;return p<=-30?'Кризис':p<-5?'Напряжение':p<=5?'Равновесие':p<30?'Тепло':'Расцвет';}
export const pulseText=d=>{const p=Number(d._livingPulse)||0;return (p>0?'+':'')+p;};
export function livingCue(d,record,{desires=true,group=false}={}){let s='';if(isPulse(d))s+='Established bond; pulse '+pulseText(d)+'/±50 (0=stable). Preserve history; judge present dynamics, no decay or automatic romance. ';if(isPulse(d)&&desires)s+='When optional initiative is offered, consider a shared plan, personal goal, surprise or needed conversation. Do not repeat completed plans. ';if(group){const a=effectiveAgreement(d,record);s+='Nonexclusive relationships: preference='+(a.preference||'auto')+'; awareness='+(a.awareness||'story')+'; agreement='+(a.consent||'unknown')+'; jealousy='+(a.jealousy||'character')+'. '+(a.conditions?'Stated conditions: '+String(a.conditions).slice(0,160)+'. ':'')+'In-character knowledge only; openness is not consent. No automatic jealousy or penalty.';}return s.trim();}
export const LIVING_RUNTIME=['_bondSignals','_bondLast','_livingPulse','_livingReached','_livingHistory'];
export function livingSnapshot(n){return Object.fromEntries(LIVING_RUNTIME.map(k=>[k,structuredClone(n[k]??null)]));}
export function restoreLiving(n,s){for(const k of LIVING_RUNTIME)if(k in s)n[k]=structuredClone(s[k]);}

export function ensureAliases(d){const list=d.groupNpcs||[],used=new Set();let high=Math.max(0,Number(d._lsAliasHigh)||0,...list.map(n=>Number(n._lsAlias)||0));for(const n of list){let a=Number(n._lsAlias);if(!Number.isSafeInteger(a)||a<1||used.has(a))a=++high;n._lsAlias=a;used.add(a);}d._lsAliasHigh=high;}
export function shortId(n){return String(n._lsAlias||n.id);}
export function npcTagMatches(list,id,compact=true){const a=compact?list.filter(n=>String(n._lsAlias||'')===id):[];if(a.length)return a;const b=list.filter(n=>String(n.id)===id);return b.length?b:list.filter(n=>[n.name,n.nameEn].some(v=>typeof v==='string'&&v.trim().toLowerCase()===id.toLowerCase()));}
export function reconcileSignals(d,record){if(!record?.meters||record.local)return;const m={...d._bondSignals};for(const k of SIGNAL_KEYS)if(Number.isFinite(record.meters[k]))m[k]=Math.round(clamp(record.meters[k],0,10)*10);if(Object.keys(m).length)d._bondSignals=m;}
export function scoreAxis(d,type){return isPulse(d)||!['romance','neutral'].includes(type)?'direct':'meters';}
export function progressLabel(type,score,max){if(score<0)return 'Конфликт';if(score===0)return 'Нейтральное состояние';if(['hostile','feud','rival','obsession'].includes(type))return score>=max?'Устойчивое взаимодействие':score/max>=.5?'Улучшение связи':'Напряжённая динамика';return '';}

const AGREEMENT_VALUES={preference:['exclusive','conditional','poly','open','indifferent'],awareness:['unknown','suspect','known'],consent:['unknown','discussing','accepted','conditional','refused','withdrawn']};
export const AGREEMENT_GUIDE='Optional agreement per observed character: {preference: exclusive|conditional|poly|open|indifferent, awareness: unknown|suspect|known, consent: unknown|discussing|accepted|conditional|refused|withdrawn, conditions: short stated terms, evidence: exact quote from their dialogue or explicit narrative}. Include only directly supported fields. Attraction or silence never establishes consent. Do not assign knowledge of hidden scenes. Omit if uncertain.';
export function inferAgreement(value,sources=[]){
 if(!value||typeof value!=='object')return undefined;
 const evidence=String(value.evidence||'').replace(/\s+/g,' ').trim().slice(0,160);
 if(evidence.length<12||!sources.some(t=>String(t||'').replace(/\s+/g,' ').includes(evidence)))return undefined;
 const out={evidence};for(const [k,allowed] of Object.entries(AGREEMENT_VALUES))if(allowed.includes(value[k]))out[k]=value[k];
 if(typeof value.conditions==='string'&&out.consent==='conditional')out.conditions=value.conditions.replace(/\s+/g,' ').trim().slice(0,160);
 return Object.keys(out).length>1?out:undefined;
}
export function effectiveAgreement(d,record){const m=d._bondAgreement||{},a=record?.inferredAgreement||{};return {...a,...Object.fromEntries(Object.entries(m).filter(([k,v])=>v!==''&&v!=='auto'&&v!=='story'))};}

export function pulseData(d){const value=clamp(Number(d._livingPulse)||0,-50,50);return {value,position:value+50,label:weather(d),display:pulseText(d),heartDisplay:pulseHeartText(d),color:value< -5?'blue':value>5?'rose':'sage',history:(Array.isArray(d._livingHistory)?d._livingHistory:[]).filter(x=>Number.isFinite(x?.value)).slice(-24)};}

export const pulseHeartText=d=>Number(d._livingPulse||0)===0?'∞':pulseText(d);
