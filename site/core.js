'use strict';
/* DafCal core: the plan, finding free time, plan building, plain-language commands and calendar files.
   No page access here, so all of it can be tested on its own. Times are whole minutes since midnight. */
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const p2=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
const pd=k=>{const[y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const plus=(k,n)=>{const d=pd(k);return iso(new Date(d.getFullYear(),d.getMonth(),d.getDate()+n))};
const gap=(a,b)=>Math.round((pd(b)-pd(a))/864e5);
const clock={now:()=>new Date()}; // tests replace this
const today=()=>iso(clock.now()),mins=()=>{const d=clock.now();return d.getHours()*60+d.getMinutes()+d.getSeconds()/60};
const ft=m=>{m=Math.round(m);const h=Math.floor(m/60),q=m%60;return(h%12||12)+(q?':'+p2(q):'')+(h%24<12?' am':' pm')};
const len=m=>{m=Math.max(1,Math.ceil(m-.01));return m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':'')};
const dayName=k=>{const n=gap(today(),k);return n===0?'today':n===1?'tomorrow':n===-1?'yesterday':DOW[pd(k).getDay()].slice(0,3)+' '+pd(k).getDate()+' '+MON[pd(k).getMonth()]};
const uid=()=>Math.random().toString(36).slice(2,10);
const cut=(t,n)=>t.length>n?t.slice(0,n-1).trimEnd()+'…':t;

const CATS=[{id:'big',n:'Matters most',c:'#FFB79C'},{id:'deep',n:'Deep work',c:'#9FCBFF'},{id:'meet',n:'Class & meetings',c:'#9FE0DA'},{id:'people',n:'People',c:'#C4B9FF'},{id:'body',n:'Movement',c:'#BFE2A0'},{id:'errand',n:'Errands',c:'#F6DD8E'},{id:'rest',n:'Rest',c:'#D3DEE7'}];
const fresh=()=>({v:1,at:0,ready:false,name:'',future:'',motto:'',av:{skin:'#EBBF9A',hair:'f1',hairColor:'#1E1A1A',glasses:false,lashes:true,attire:'none',beard:'none',color:'sky',on:false},
 tone:['gentle'],lead:'done',sky:'auto',op:80,wake:420,sleep:1380,best:'morning',focus:50,remind:5,ping:5,stay:20,flow:true,notify:false,
 cats:CATS.map(c=>({...c})),ev:[],todo:[],dl:[],days:{},fired:{},chat:[],view:'list',span:2,min:false,snd:{on:false,rain:50,hum:35}});
let S=fresh();

// ---- what happens on a day ----
const on=(e,k)=>{if(e.skip?.[k])return false;if(!e.rep)return e.d===k;if(k<e.d||(e.until&&k>e.until))return false;const w=pd(k).getDay();
 return e.rep==='day'||(e.rep==='weekday'&&w>0&&w<6)||(e.rep==='week'&&w===pd(e.d).getDay())||(e.rep==='days'&&(e.on||[]).includes(w))};
const occ=k=>S.ev.filter(e=>on(e,k)).map(e=>({e,k,id:e.id+'|'+k,t:e.t,c:e.c,s:e.s,z:e.z,fix:!!e.fix,done:!!e.done?.[k],let:!!e.let?.[k]})).sort((a,b)=>a.s-b.s||a.z-b.z);
const byId=id=>{const[i,k]=String(id).split('|'),e=S.ev.find(x=>x.id===i);return e&&k&&on(e,k)?occ(k).find(o=>o.id===id):null};
const add=(t,k,s,z,c='deep',more={})=>{const e={id:uid(),t:String(t).slice(0,160),c,d:k,s,z,...more};S.ev.push(e);return e};
// Moving one day of a repeating block takes that day out of the series and leaves the rest alone
const put=(o,k,s,z,all)=>{const e=o.e;if(!e.rep){if(k!==o.k)for(const f of['done','let'])if(e[f]?.[o.k]){delete e[f][o.k];(e[f]=e[f]||{})[k]=1}Object.assign(e,{d:k,s,z});return e}
 if(all){Object.assign(e,{s,z});return e}
 (e.skip=e.skip||{})[o.k]=1;return add(e.t,k,s,z,e.c,{fix:e.fix,note:e.note,rem:e.rem,...(o.done?{done:{[k]:1}}:{})})};
const drop=(o,all)=>{if(o.e.rep&&!all)(o.e.skip=o.e.skip||{})[o.k]=1;else S.ev=S.ev.filter(e=>e!==o.e)};
const flag=(o,f,v)=>{o.e[f]=o.e[f]||{};if(v)o.e[f][o.k]=1;else delete o.e[f][o.k]};

// ---- finding time ----
const MEALS=[[720,765],[1080,1125]];
const busy=(k,skip)=>occ(k).filter(o=>o.id!==skip&&!o.done&&!o.let).map(o=>[o.s,o.z]);
const fit=(b,from,n,end)=>{let s=from;for(let i=0;i<200;i++){if(s+n>end)return-1;const x=b.find(([a,z])=>a<s+n&&z>s);if(!x)return s;s=Math.ceil(x[1]/5)*5}return-1};
const opening=(n,k=today(),days=21,skip,from)=>{for(let i=0;i<days;i++){const q=plus(k,i),t=q===today()?Math.max(S.wake,Math.ceil(mins()/15)*15):S.wake;const s=fit([...busy(q,skip),...MEALS],Math.max(t,i===0&&from||0),n,S.sleep);if(s>=0)return{k:q,s,z:s+n}}return null};
// Put a block at a time, then slide whatever it runs into. Fixed blocks never move.
const squeeze=(o,k,s,z)=>{const mine=put(o,k,s,z),notes=[],id=mine.id+'|'+k;notes.id=id;const lead=occ(k).find(x=>x.id===id);if(!lead)return notes;
 const rest=occ(k).filter(x=>x.id!==id&&!x.done&&!x.let),still=rest.filter(x=>x.fix||x.s<Math.min(s,k===today()?mins():s)&&x.z<=s),live=[[s,z],...still.map(x=>[x.s,x.z])];
 for(const x of rest.filter(x=>!still.includes(x))){const n=x.z-x.s,at=fit(live,x.s,n,S.sleep);
  if(at>=0){live.push([at,at+n]);if(at!==x.s){put(x,k,at,at+n);notes.push(cut(x.t,28)+' is now '+ft(at))}}
  else{const g=opening(n,plus(k,1));if(g){put(x,g.k,g.s,g.z);notes.push(cut(x.t,28)+' moved to '+dayName(g.k)+', '+ft(g.s))}else notes.push(cut(x.t,28)+' has no free time left, so it overlaps')}}
 return notes};
// Running late, or early: everything left today that can move shifts by n minutes, in order, around fixed blocks.
// The block that is on now keeps its start and gets longer. What no longer fits today goes to the next free gap.
const pushRest=n=>{const T=today(),h=mins(),l=occ(T).filter(o=>!o.done&&!o.let&&o.z>h),live=l.filter(o=>o.fix).map(o=>[o.s,o.z]),notes=[];let moved=0;
 for(const o of l.filter(o=>!o.fix)){const m=o.z-o.s;
  if(o.s<=h){let z=o.z;if(n>0){z=Math.min(1440,o.z+n);for(const[a]of live)if(a>=o.z)z=Math.min(z,a);if(z!==o.z){put(o,T,o.s,z);moved++}}live.push([o.s,z]);continue}
  const from=n<0?Math.min(o.s,Math.max(Math.ceil(h/5)*5,o.s+n)):o.s+n,at=fit(live,from,m,Math.max(S.sleep,n<0?o.z:0));
  if(at>=0){live.push([at,at+m]);if(at!==o.s){put(o,T,at,at+m);moved++}}
  else{const g=opening(m,plus(T,1));if(g){put(o,g.k,g.s,g.z);moved++;notes.push(cut(o.t,28)+' moved to '+dayName(g.k)+', '+ft(g.s))}else{live.push([o.s,o.z]);notes.push(cut(o.t,28)+' has no free time left, so it stayed')}}}
 return{moved,notes}};
// The end of today: straight after the last thing that is still open. When the evening is full, blocks that can move are
// trimmed by up to a quarter to make room, and the block itself may be shortened, never below 15 minutes.
const tail=o=>{const T=today(),h=Math.ceil(mins()/5)*5,n=o.z-o.s,end=S.sleep,l=occ(T).filter(x=>x.id!==o.id&&!x.done&&!x.let&&x.z>mins());
 const last=l.reduce((a,x)=>Math.max(a,x.z),h);if(last+n<=end)return{s:last,z:last+n,trim:[]};
 // Full, so work back from bedtime: only blocks in the way start earlier or give up at most a quarter
 const short=Math.max(Math.min(n,15),Math.ceil(n*.75/5)*5);
 for(const q of n>short?[n,short]:[n]){let lim=end-q,ok=lim>=h;const trim=[],r=[...l].sort((a,b)=>b.z-a.z||b.s-a.s);
  for(let i=0;ok&&i<r.length;i++){const x=r[i];if(x.z<=lim){lim=Math.min(lim,x.s);continue}if(x.fix||x.s<h){ok=false;break}
   const m=x.z-x.s,k=Math.max(Math.min(m,15),Math.ceil(m*.75/5)*5),v=r[i+1]?Math.max(h,r[i+1].z):h,w=Math.max(k,Math.min(m,lim-v)),f=Math.floor((lim-w)/5)*5,s=f>=v?f:lim-w;if(s<h){ok=false;break}trim.push([x,s,s+w]);lim=s}
  if(ok)return{s:end-q,z:end,trim}}
 return end-last>=15?{s:last,z:end,trim:[]}:null};
// The next time they said their head is clearest: tomorrow first, then the days after
const PEAK={morning:420,midday:660,afternoon:810,evening:1110};
const peak=o=>{const T=today(),n=o.z-o.s,a=Math.max(S.wake+30,PEAK[S.best]??0);
 for(let i=1;i<15;i++){const k=plus(T,i),b=[...busy(k,o.id),...MEALS],s=fit(b,Math.ceil(a/15)*15,n,Math.min(S.sleep,a+300));if(s>=0)return{k,s,z:s+n,best:true};if(i===1){const q=fit(b,S.wake+30,n,S.sleep);if(q>=0)return{k,s:q,z:q+n,best:false}}}
 return null};
const missed=()=>{const T=today(),h=mins(),r={now:[],old:[]};for(let i=0;i<7;i++){const k=plus(T,-i);for(const o of occ(k))if(!o.done&&!o.let&&!o.fix&&o.c!=='rest'&&(i||o.z<=h))(i?r.old:r.now).push(o)}
 const w=(a,b)=>(b.c==='big')-(a.c==='big')||b.z-a.z;r.now.sort(w);r.old.sort(w);return r};
const current=()=>{const l=occ(today()).filter(o=>!o.let),h=mins(),c=l.filter(o=>o.s<=h&&h<o.z);return{h,now:c.find(o=>!o.done)||c[0]||null,next:l.find(o=>o.s>h&&!o.done)||null}};

// ---- plan builder: answers in, hour budget and a two-week plan out ----
const BEST={morning:420,midday:660,afternoon:810,evening:1110};
const build=w=>{ // w:{wake,sleep,best,focus,fixed:[{t,on:[],s,z}],tasks:[{t,h,due,star}]}
 const T=today(),end=plus(T,13),made=[],short=[];
 const fixed=w.fixed.filter(f=>f.t.trim()&&f.z>f.s&&f.on.length).map(f=>({id:uid(),t:f.t.trim(),c:'meet',d:T,s:f.s,z:f.z,rep:'days',on:f.on,fix:true}));
 const have=k=>[...busy(k),...fixed.filter(f=>on(f,k)).map(f=>[f.s,f.z]),...made.filter(e=>e.d===k).map(e=>[e.s-10,e.z+10]),...MEALS];
 const free=k=>{const a=k===T?Math.max(w.wake+30,Math.ceil(mins()/15)*15):w.wake+30,z=w.sleep-60;let n=0;const b=have(k);for(let m=a;m+15<=z;m+=15)if(!b.some(([x,y])=>x<m+15&&y>m))n+=15;return n};
 const cap={};let usable=0;for(let i=0;i<14;i++){const k=plus(T,i);cap[k]=free(k)*.6;usable+=cap[k]}
 const tasks=w.tasks.filter(t=>t.t.trim()&&t.h>0).map(t=>({t:t.t.trim(),left:Math.round(t.h*60/5)*5,due:t.due&&t.due>=T?(t.due<end?t.due:end):end,real:t.due||'',star:!!t.star}));
 const need=tasks.reduce((a,t)=>a+t.left,0);
 tasks.sort((a,b)=>b.star-a.star||(a.due<b.due?-1:a.due>b.due?1:0));
 const from=Math.max(w.wake+30,BEST[w.best]??w.wake+30);
 for(const t of tasks)for(let pass=0;pass<4&&t.left>0;pass++)for(let i=0;i<14&&t.left>0;i++){const k=plus(T,i);if(k>t.due)break;
  let n=Math.min(w.focus,t.left);if(t.left-n>0&&t.left-n<20)n=t.left;if(cap[k]<n)continue;
  const lo=k===T?Math.max(w.wake+30,Math.ceil(mins()/15)*15):w.wake+30,b=have(k);let s=fit(b,Math.max(lo,from),n,w.sleep-60);if(s<0)s=fit(b,lo,n,w.sleep-60);if(s<0)continue;
  made.push({id:uid(),t:t.t,c:t.star?'big':'deep',d:k,s,z:s+n});cap[k]-=n;t.left-=n}
 for(const t of tasks)if(t.left>0)short.push({t:t.t,m:t.left});
 const dl=w.tasks.filter(t=>t.t.trim()&&t.due).map(t=>({id:uid(),t:t.t.trim(),d:t.due,done:false}));
 const days=[];for(let i=0;i<14;i++){const k=plus(T,i),l=made.filter(e=>e.d===k).sort((a,b)=>a.s-b.s);days.push({k,n:l.reduce((a,e)=>a+e.z-e.s,0),t:[...new Set(l.map(e=>e.t))]})}
 return{made,fixed,dl,short,need,usable:Math.round(usable),days}};

// ---- plain-language commands, understood without any AI ----
const VERB='add|schedule|plan|book|block|create|move|push|shift|reschedule|delete|remove|cancel|drop|done|finished|finish|complete|tick|make|find';
const readTime=(h,m,ap)=>{h=+h;m=+(m||0);if(h>24||m>59)return null;if(ap){ap=ap[0];h=h%12+(ap==='p'?12:0)}else if(h<12&&h*60+m<S.wake)h+=12;return h*60+m};
const parse=raw=>{let t=' '+raw.trim().replace(/[“”"]/g,'').replace(/\s+/g,' ')+' ',r={};const T=today();const eat=(re,f)=>{const m=t.match(re);if(m&&f(m)!==false){t=t.replace(m[0],' ');return true}return false};
 eat(/\sby (\d+) ?(h|hr|hrs|hours?|m|mins?|minutes?)\b/i,m=>{r.by=m[1]*(/^h/i.test(m[2])?60:1)});
 eat(/\s(?:for )?(?:(\d+(?:\.\d+)?) ?(h|hr|hrs|hours?|m|mins?|minutes?)(?: ?(\d+) ?m(?:in)?s?)?)\b(?: of)?/i,m=>{r.n=Math.round(m[1]*(/^h/i.test(m[2])?60:1)+ +(m[3]||0))})||eat(/\s(?:for )?half an hour(?: of)?\b/i,()=>{r.n=30})||eat(/\s(?:for )?an hour(?: of)?\b/i,()=>{r.n=60});
 eat(/\s(?:on )?(\d{4}-\d\d-\d\d)\b/,m=>{r.k=m[1]})||eat(/\s(?:day after tomorrow)\b/i,()=>{r.k=plus(T,2)})||eat(/\s(?:to |for )?(today|tonight|tomorrow)\b/i,m=>{const w=m[1].toLowerCase();r.k=w==='tomorrow'?plus(T,1):T;if(w==='tonight')r.eve=true})
 ||eat(new RegExp('\\s(?:on |to |for )?(next )?('+DOW.map(d=>d+'|'+d.slice(0,3)).join('|')+')\\b','i'),m=>{const w=DOW.findIndex(d=>d.slice(0,3).toLowerCase()===m[2].slice(0,3).toLowerCase());let n=(w-pd(T).getDay()+7)%7;if(!n)n=7;r.k=plus(T,n)})
 ||eat(new RegExp('\\s(?:on |to |for )?('+MON.join('|')+')[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b','i'),m=>md(m[1],m[2]))||eat(new RegExp('\\s(?:on |to |for )?(\\d{1,2})(?:st|nd|rd|th)? ('+MON.join('|')+')[a-z]*\\b','i'),m=>md(m[2],m[1]));
 function md(mo,d){const i=MON.findIndex(x=>x.toLowerCase()===mo.slice(0,3).toLowerCase()),y=+T.slice(0,4);let k=iso(new Date(y,i,+d));if(gap(T,k)<-60)k=iso(new Date(y+1,i,+d));r.k=k}
 t=t.replace(/\bnoon\b/i,'12pm').replace(/\bmidnight\b/i,'11:59pm');
 eat(/\s(?:from |at |to )?(\d{1,2})(?::(\d\d))? ?(am|pm|a|p)? ?(?:-|–|to|until|till) ?(\d{1,2})(?::(\d\d))? ?(am|pm|a|p)?(?=\s)/i,m=>{let a=readTime(m[1],m[2],m[3]||(m[6]&&+m[1]<=+m[4]&&+m[4]!==12?m[6]:'')),z=readTime(m[4],m[5],m[6]);if(a==null||z==null)return false;if(z<=a&&!m[6])z+=720;if(z<=a||z>1440)return false;r.s=a;r.n=z-a})
 ||eat(/\s(?:from |at |to |@ ?|around )(\d{1,2})(?::(\d\d))? ?(am|pm|a|p)?(?=\s)/i,m=>{r.s=readTime(m[1],m[2],m[3]);return r.s!=null})||eat(/\s(\d{1,2})(?::(\d\d))? ?(am|pm)(?=\s)/i,m=>{r.s=readTime(m[1],m[2],m[3]);return r.s!=null})||eat(/\s(\d{1,2}):(\d\d)(?=\s)/,m=>{r.s=readTime(m[1],m[2]);return r.s!=null});
 eat(/\s(?:in the |this )?(morning|afternoon|evening)(?=\s)/i,m=>{if(r.s==null)r.part=m[1].toLowerCase()});
 const v=t.trim().match(new RegExp('^(?:please |can you |could you )?(?:i )?(?:have |just |\'ve )?('+VERB+')\\b(.*)$','i'));
 r.verb=v?v[1].toLowerCase():'';r.t=(v?v[2]:t).replace(/^\s*(?:time |some time )?(?:for )?(?:my |the |a |an |with )?/i,'').replace(/\s+(?:to|at|on|for|by|from)\s*$/i,'').replace(/[.!,]+\s*$/,'').trim();return r};
const words=t=>t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu,' ').split(/\s+/).filter(x=>x.length>1&&!['the','my','with','and','for','of','to'].includes(x));
const match=(t,past)=>{const w=words(t);if(!w.length)return null;let best=null,bs=0;for(let i=past?-3:0;i<15;i++)for(const o of occ(plus(today(),i))){if(o.let)continue;const x=words(o.t),n=w.filter(a=>x.some(b=>b===a||(a.length>3&&b.startsWith(a))||(b.length>3&&a.startsWith(b)))).length;if(!n)continue;const sc=n/w.length*2+n/x.length-(o.done?1:0)-Math.abs(i)*.02-(i===0&&o.z<mins()&&!past?.3:0);if(sc>bs){bs=sc;best=o}}return bs>=1?best:null};
const guess=t=>{const s=t.toLowerCase();return/gym|run|walk|yoga|swim|sport|workout|climb/.test(s)?'body':/lunch|dinner|coffee|call with|date|party|friend|mom|dad|family/.test(s)?'people':/class|lecture|meeting|interview|lab\b|appointment|seminar/.test(s)?'meet':/shop|groceries|laundry|clean|errand|pick up|post office/.test(s)?'errand':/nap|rest|sleep|movie|relax/.test(s)?'rest':'deep'};
// Runs one command. Returns what was done, or null when it isn't a command
const run1=raw=>{const r=parse(raw),T=today(),v=r.verb;
 if(/^(delete|remove|cancel|drop)$/.test(v)){const o=match(r.t);if(!o)return"I couldn't find “"+r.t+'” in the next two weeks.';drop(o);return'Removed '+o.t+', '+dayName(o.k)+'.'}
 if(/^(done|finish|finished|complete|tick)$/.test(v)){const o=match(r.t,true);if(!o)return"I couldn't find “"+r.t+'”.';flag(o,'done',1);return'Ticked '+o.t+'.'}
 if(/^(move|push|shift|reschedule|make)$/.test(v)){const o=match(r.t);if(!o)return"I couldn't find “"+r.t+'” in the next two weeks.';let n=o.z-o.s,k=r.k||o.k,s=o.s;
  if(v==='make'){if(!r.n)return null;const z=Math.min(1440,o.s+r.n),notes=squeeze(o,o.k,o.s,z);return o.t+' is now '+len(z-o.s)+'.'+(notes.length?' '+notes.join('. ')+'.':'')}
  if(r.by)s=o.s+r.by;else if(r.s!=null)s=r.s;else if(r.n&&!r.k)s=o.s+r.n;else{const at=r.part?{morning:S.wake,afternoon:765,evening:1080}[r.part]:0,g=opening(n,k,r.k?1:14,o.id,at||(k===o.k?o.s+n:0));if(!g)return'There is no free gap of '+len(n)+' '+dayName(k)+'.';k=g.k;s=g.s}
  if(r.s!=null&&r.n)n=r.n;if(s<0||s+n>1440)return'That would run past midnight, so I left it.';const notes=squeeze(o,k,s,s+n);return o.t+' is now '+dayName(k)+', '+ft(s)+' to '+ft(s+n)+'.'+(notes.length?' '+notes.join('. ')+'.':'')}
 if(/^(add|schedule|plan|book|block|create|find)$/.test(v)||(!v&&(r.s!=null)&&r.t)){if(!r.t)return null;const n=r.n||60;let k=r.k||T,s=r.s;const name=r.t[0].toUpperCase()+r.t.slice(1);
  if(s==null){const at=r.eve?1080:r.part?{morning:S.wake,afternoon:765,evening:1080}[r.part]:0,g=opening(n,k,r.k?1:14,null,at);if(!g)return'There is no free gap of '+len(n)+' '+dayName(k)+'.';k=g.k;s=g.s}
  else if(!r.k&&s<mins())k=plus(T,1);
  if(s+n>1440)return'That would run past midnight, so I left it.';const hit=occ(k).find(o=>!o.let&&!o.done&&o.s<s+n&&o.z>s);add(name,k,s,s+n,guess(name),r.s!=null?{fix:/class|lecture|meeting|interview|call|appointment/i.test(name)}:{});
  return'Added '+name+', '+dayName(k)+', '+ft(s)+' to '+ft(s+n)+'.'+(hit?' It overlaps '+hit.t+'.':'')}
 return null};
const command=raw=>{const parts=raw.split(new RegExp('\\s*(?:,|;|\\band\\b|\\bthen\\b)\\s+(?=(?:then )?(?:'+VERB+')\\b)','i')).map(x=>x.trim()).filter(Boolean),out=[];for(const p of parts){const r=run1(p);if(r)out.push(r)}return out.length?out.join(' '):null};

// ---- the colour of the sky at any minute of the day, dawn to night ----
// Twelve skies. Each has its colours (CK), then where the sun is and how strong sun, stars and moon are (NK)
const CK=['top','sea','desk1','desk2','sky','w1','w2','w3','w4','sun','ray','glint','crest','glow1','glow2','dot'],NK=['sx','sy','low','glow','stars','moon','my'];
const SKIES=[
    ['Day',           'A6D8FF E8F6FF C9E9FB 9FD3F2 BDE3FF A9D8F5 5FB3EA 2A86D1 1665AE FFFCEB FFFFFF FFF6B8 FFFFFF 255,255,255,.85 120,205,255,.35 FFE6A3', [.82,.12,0,1,0,0,.4]],
    ['Late afternoon','9CCBF6 FFF1DA FBE3C0 C5D6EA CFE2F5 A8D2EE 64AEE0 3386CB 2465AC FFF0BE FFF4D0 FFF0A0 FFF6E0 255,238,200,.85 150,205,250,.35 FFD98A', [.8,.27,.22,1,0,0,.4]],
    ['Golden hour',   'B4BDEB FFCF9A F8B98C D6A6B4 FFD3A0 F8C79A DDA0AA 7FA4D8 4268AC FFC545 FFDD85 FFEC85 FFEFC4 255,196,120,.7 190,170,230,.4 FFC15E', [.75,.43,.65,1,0,0,.4]],
    ['Sunset',        'B9A3E3 FF9F84 E98FA6 B48BC9 FFB38F FFB08A EE8FAB 8AA6DE 5A5FA6 FFB21E FFD15C FFEA6B FFE3A8 255,140,100,.65 214,120,200,.45 F98A62', [.7,.585,1,1,0,0,.4]],
    ['Afterglow',     '9A88D2 F08E92 CB7DA9 8F76BC EE9A9C E99C9E C680B0 7F8ACB 4E5399 FF9A4E FFB074 FFD08A FFD2B8 255,120,120,.5 160,115,205,.5 DE7090', [.69,.68,.85,.75,0,0,.4]],
    ['Dusk',          '4B2B80 6A4684 5A3C76 3C3468 5A4488 5B4A86 4A4B8A 3B4C8C 2E4880 F08A6A E8A08A FFD9C4 E6CDE8 190,90,130,.4 90,70,160,.45 6A5AA8', [.685,.74,.35,.4,.2,.1,.36]],
    ['Twilight',      '14235A 2E3F7C 294070 1B2F5C 2A3F80 25467C 1F5082 1C6088 1B7490 C9C8F0 DCE0FF EDEBFF D6E0FF 130,140,220,.22 70,110,190,.3 34478A', [.68,.76,.06,.05,.6,.55,.24]],
    ['Night',         '081530 061A24 082A36 051722 14285A 0B3A48 0C5560 0E7378 14958F F4F6FF EEF2FF FFFFFF E8F0FF 226,234,255,.16 63,224,206,.18 1B2A57', [.68,.76,0,0,1,1,.14]],
    ['First light',   '17285C 4A4A80 564E82 2E3B6C 3E4A84 3F4F80 34598A 2C6690 2B7A9A E8C0C8 F0D0D8 FFE8E0 E6DCF4 220,150,170,.28 90,110,190,.3 4A5590', [.69,.75,.15,.25,.55,.6,.2]],
    ['Dawn',          '9FA8E0 F6B5C0 E7A6C0 B7A0D2 F3BCC8 F0BCC4 C9A3CC 8CA6DC 5C7BBE FFB48A FFCDA8 FFE2B8 FFE4DC 255,170,160,.55 170,160,225,.45 E79AB0', [.7,.67,.7,.8,.03,0,.24]],
    ['Sunrise',       'A9CBF2 FFC9A6 FBB9A0 D3B4CE FFD2B0 FFCBA8 EDA9B4 86B2E4 4B84C6 FFC04A FFDC8C FFEE98 FFF0CC 255,190,130,.65 175,190,240,.4 FFB277', [.71,.55,.9,1,0,0,.24]],
    ['Morning',       'A3D3FB FFEDDD F0E3E6 B6D2EC CBE4FA B4D6F0 74B4E6 3A8CD4 2069B2 FFF0C4 FFF6DA FFF3B0 FFFAEE 255,240,220,.8 140,205,252,.35 FFE0A0', [.77,.32,.28,1,0,0,.3]]];
// The hour of the day, and the sky it has. Everything in between is a blend, mixed in Oklab so it stays clear instead of grey
const CLOCK=[[0,7],[3.75,7],[4.5,8],[5.25,9],[6,10],[7.5,11],[9.5,12],[15,12],[16.5,13],[17.5,14],[18.5,15],[19.25,16],[19.75,17],[20.5,18],[21.5,19],[24,19]],SKYM=CLOCK.map(x=>x[0]*60);
const wrap=u=>((u%12)+12)%12,skyU=m=>{const h=Math.max(0,Math.min(24,m/60));let k=1;while(h>CLOCK[k][0])k++;const[a,x]=CLOCK[k-1],[b,y]=CLOCK[k];return wrap(x+(y-x)*(h-a)/(b-a))};
const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4},gam=v=>Math.round(255*Math.min(1,Math.max(0,v<=.0031308?v*12.92:1.055*Math.max(0,v)**(1/2.4)-.055)));
const lab=t=>{let a=1,c;if(t.includes(',')){c=t.split(',').map(Number);a=c.pop()}else c=[0,2,4].map(i=>parseInt(t.slice(i,i+2),16));const[R,G,B]=c.map(lin),l=Math.cbrt(.4122214708*R+.5363325363*G+.0514459929*B),m=Math.cbrt(.2119034982*R+.6806995451*G+.1073969566*B),q=Math.cbrt(.0883024619*R+.2817188376*G+.6299787005*B);
 return[.2104542553*l+.793617785*m-.0040720468*q,1.9779984951*l-2.428592205*m+.4505937099*q,.0259040371*l+.7827717662*m-.808675766*q,a]};
const unlab=([L,A,B,a])=>{const l=(L+.3963377774*A+.2158037573*B)**3,m=(L-.1055613458*A-.0638541728*B)**3,q=(L-.0894841775*A-1.291485548*B)**3;return`rgba(${gam(4.0767416621*l-3.3077115913*m+.2309699292*q)},${gam(-1.2684380046*l+2.6097574011*m-.3413193965*q)},${gam(-.0041960863*l-.7034186147*m+1.707614701*q)},${+a.toFixed(3)})`};
const LAB=SKIES.map(k=>k[1].split(' ').map(lab)),blend=(u,n)=>{u=wrap(u);const i=Math.floor(u),f=u-i,b=LAB[(i+1)%12][n];return unlab(LAB[i][n].map((v,q)=>v+(b[q]-v)*f))};
const skyFull=u=>{u=wrap(u);const i=Math.floor(u),f=u-i,o={u};CK.forEach((k,n)=>{o[k]=blend(u,n)});NK.forEach((k,n)=>{const a=SKIES[i][2][n];o[k]=a+(SKIES[(i+1)%12][2][n]-a)*f});return o};
// Words turn from dark to light where the sky behind them changes side, and the sky never rests right at that point
const skyKind=u=>u<1.5||u>=10.5?'day':u>=4.15&&u<8.75?'night':'dusk';
const rest=u=>{u=wrap(u);return u>4&&u<4.75?(u<4.38?4:4.75):u>8.2&&u<8.95?(u<8.58?8.2:8.95):u};
const skyC={},skyAt=m=>{m=Math.round(m);return skyC[m]||(skyC[m]=blend(skyU(m),4))};
const skyStops=(a,z,f)=>[a,...SKYM.filter(m=>m>a&&m<z),z].map(m=>f(skyAt(m))+' '+((m-a)/(z-a)*100).toFixed(1)+'%').join(',');
// each row carries its own slice of the day, so the colour scrolls with it
const slice=(a,z)=>'linear-gradient(180deg,'+skyStops(a,Math.max(z,a+1),c=>'color-mix(in srgb,'+c+' calc(var(--op,80%)*var(--mix)),transparent)')+')';

// ---- calendar files: bring in and take out ----
const readICS=txt=>{const L=txt.replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'').split('\n'),out=[];let v=null,deep=0;const un=s=>s.replace(/\\n/gi,' ').replace(/\\([,;\\])/g,'$1').trim(),BY=['SU','MO','TU','WE','TH','FR','SA'];
 const dt=x=>{const m=x.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/);if(!m)return null;if(!m[4])return{k:m[1]+'-'+m[2]+'-'+m[3],all:true};const d=m[7]?new Date(Date.UTC(m[1],m[2]-1,m[3],m[4],m[5])):new Date(+m[1],m[2]-1,+m[3],+m[4],+m[5]);return{k:iso(d),m:d.getHours()*60+d.getMinutes()}};
 for(const l of L){if(l==='BEGIN:VEVENT'){v={skip:{}};deep=0;continue}if(!v)continue;if(l.startsWith('BEGIN:')){deep++;continue}if(l==='END:VEVENT'){
   if(v.a&&!v.gone){const a=v.a;if(a.all)out.push({all:true,t:v.t||'Busy',d:a.k,uid:v.uid});else{let z=v.z&&!v.z.all?(v.z.k===a.k?v.z.m:v.z.k>a.k?1440:a.m+60):v.dur?a.m+v.dur:a.m+60;z=Math.min(1440,Math.max(a.m+5,z));out.push({t:v.t||'Busy',d:a.k,s:a.m,z,uid:v.uid,skip:v.skip,...v.r})}}v=null;continue}
  if(l.startsWith('END:')){deep--;continue}if(deep>0)continue;const i=l.indexOf(':');if(i<0)continue;const n=l.slice(0,i).split(';')[0].toUpperCase(),x=l.slice(i+1);
  if(n==='SUMMARY')v.t=un(x).slice(0,160);else if(n==='UID')v.uid=x;else if(n==='RECURRENCE-ID')v.uid+='/'+x;else if(n==='DTSTART')v.a=dt(x);else if(n==='DTEND')v.z=dt(x);else if(n==='STATUS'&&x==='CANCELLED')v.gone=1;
  else if(n==='DURATION'){const m=x.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/);if(m)v.dur=(+m[1]||0)*1440+(+m[2]||0)*60+(+m[3]||0)}
  else if(n==='EXDATE')x.split(',').forEach(q=>{const d=dt(q);if(d)v.skip[d.k]=1});
  else if(n==='RRULE'){const q=Object.fromEntries(x.split(';').map(y=>y.split('=')));const u=q.UNTIL&&dt(q.UNTIL);v.r={};if(+(q.INTERVAL||1)===1){if(q.FREQ==='DAILY')v.r.rep='day';else if(q.FREQ==='WEEKLY'){if(q.BYDAY){v.r.rep='days';v.r.on=q.BYDAY.split(',').map(d=>BY.indexOf(d.slice(-2))).filter(d=>d>=0)}else v.r.rep='week'}}
   if(u)v.r.until=u.k;if(q.COUNT&&v.a&&v.r.rep)v.r.until=plus(v.a.k,v.r.rep==='day'?+q.COUNT-1:Math.ceil(+q.COUNT/(v.r.on?.length||1))*7-1)}}
 return out};
const writeICS=()=>{const E=s=>String(s).replace(/([\\;,])/g,'\\$1').replace(/\n/g,'\\n'),st=(k,m)=>{const d=pd(k);d.setMinutes(m);return iso(d).replace(/-/g,'')+'T'+p2(d.getHours())+p2(d.getMinutes())+'00'},BY=['SU','MO','TU','WE','TH','FR','SA'];
 const now=new Date().toISOString().replace(/[-:]|\.\d+/g,'');const L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DafCal//EN'];
 for(const e of S.ev){let k=e.d;if(e.rep)for(let i=0;i<8&&!on({...e,skip:{}},k);i++)k=plus(k,1);L.push('BEGIN:VEVENT','UID:'+e.id+'@dafcal','DTSTAMP:'+now,'DTSTART:'+st(k,e.s),'DTEND:'+st(k,e.z),'SUMMARY:'+E(e.t));
  const u=e.until?';UNTIL='+st(e.until,1439):'';if(e.rep==='day')L.push('RRULE:FREQ=DAILY'+u);if(e.rep==='week')L.push('RRULE:FREQ=WEEKLY'+u);if(e.rep==='weekday')L.push('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'+u);if(e.rep==='days')L.push('RRULE:FREQ=WEEKLY;BYDAY='+(e.on||[]).map(d=>BY[d]).join(',')+u);
  if(e.skip&&e.rep)for(const q in e.skip)L.push('EXDATE:'+st(q,e.s));L.push('END:VEVENT')}
 L.push('END:VCALENDAR');return L.join('\r\n')+'\r\n'};
// A saved plan may be old, cut short or edited by hand: keep what is usable, drop the rest
const heal=x=>{const f=fresh();if(!x||typeof x!=='object'||Array.isArray(x))return f;const o={...f,...x};const D=/^\d{4}-\d\d-\d\d$/,num=(v,a,b,d)=>Number.isFinite(v)&&v>=a&&v<=b?v:d;
 o.cats=Array.isArray(x.cats)&&x.cats.length?x.cats.filter(c=>c&&c.id&&typeof c.n==='string'&&/^#[0-9a-f]{6}$/i.test(c.c)):f.cats;if(!o.cats.length)o.cats=f.cats;
 o.ev=(Array.isArray(x.ev)?x.ev:[]).filter(e=>e&&typeof e.t==='string'&&e.id&&D.test(e.d)&&Number.isFinite(e.s)&&Number.isFinite(e.z)&&e.s>=0&&e.z<=1440&&e.z>e.s).map(e=>({...e,id:String(e.id).replace(/\|/g,''),c:o.cats.some(c=>c.id===e.c)?e.c:o.cats[0].id}));
 o.todo=(Array.isArray(x.todo)?x.todo:[]).filter(t=>t&&t.id&&typeof t.t==='string').map(t=>({...t,m:num(t.m,5,720,60)}));o.dl=(Array.isArray(x.dl)?x.dl:[]).filter(d=>d&&d.id&&typeof d.t==='string'&&D.test(d.d));
 for(const k of['days','fired'])if(!o[k]||typeof o[k]!=='object'||Array.isArray(o[k]))o[k]={};o.chat=Array.isArray(x.chat)?x.chat.filter(m=>m&&typeof m.text==='string').slice(-40):[];o.av={...f.av,...(x.av&&typeof x.av==='object'?x.av:{})};for(const k of['skin','hairColor','color'])if(!/^#[0-9a-f]{6}$/i.test(o.av[k])&&!(k==='color'&&o.av[k]==='sky'))o.av[k]=f.av[k];o.snd={...f.snd,...(x.snd||{})};
 o.tone=Array.isArray(x.tone)&&x.tone.length?x.tone:['gentle'];o.op=num(+x.op,0,100,80);o.wake=num(x.wake,0,1380,420);o.sleep=num(x.sleep,60,1440,1380);if(o.sleep<=o.wake+60){o.wake=420;o.sleep=1380}o.focus=num(x.focus,15,240,50);o.remind=num(x.remind,0,120,5);o.ping=num(x.ping,0,120,5);o.stay=num(x.stay,5,600,20);o.flow=x.flow!==false;o.sky=Number.isInteger(x.sky)&&x.sky>=0&&x.sky<12?x.sky:'auto';if(!['list','day','week','todo'].includes(o.view))o.view='list';if(![2,3,'m'].includes(o.span))o.span=2;return o};
if(typeof module!=='undefined')module.exports={};
