'use strict';
/* Where the app is running: the Mac download, a window installed from Claude, or a web page. */
const send=m=>window.webkit.messageHandlers.dafcal.postMessage(m);
const barHeight=()=>Math.min(620,Math.ceil($('#bar').offsetHeight+$('#now').offsetHeight)+14);
let lastFit='',lastTray='',lastLook='';
const trayState=()=>{const w=current(),l=occ(today()).filter(o=>!o.let).slice(0,20);return{title:cut(w.now&&!w.now.done?w.now.t:w.next?ft(w.next.s)+' '+w.next.t:'',26),items:l.map(o=>({id:o.id,t:(o.done?'✓ ':'    ')+ft(o.s)+'  '+cut(o.t,44)}))}};
const tickId=id=>{const o=byId(id);if(o)act(()=>flag(o,'done',!o.done))};

// ---- the Mac app ----
const startMac=()=>{root.dataset.app='mac';H.kind='mac';H.where='Your plan is kept in one file on this Mac: Library › Application Support › DafCal. Nothing is sent anywhere.';
 H.persist=j=>send({k:'save',j});H.pop=()=>send({k:'pop'});H.hide=()=>send({k:'hide'});H.save=(name,text)=>send({k:'file',name,text});H.notify=(body,first)=>send({k:'notify',body,first:!!first});
 H.fit=()=>{const f=shut()?barHeight():0;if(String(f)!==lastFit){lastFit=String(f);send({k:'fit',h:f})}};
 H.tray=()=>{const t=trayState(),j=JSON.stringify(t);if(j!==lastTray){lastTray=j;send({k:'tray',...t})}};
 H.look=()=>{const l=JSON.stringify(S.av)+root.dataset.sky;if(l===lastLook)return;lastLook=l;Promise.all([portrait(512),portrait(44,false)]).then(([a,b])=>send({k:'icon',app:a,bar:b})).catch(()=>{})};
 window.dafcalHost=m=>{if(m.k==='tick')tickId(m.id);if(m.k==='late')A.all(m.n);if(m.k==='shown')beat();if(m.k==='open'){S.min=false;U.mode=m.v||null;draw()}};
 start(window.__DAFCAL_SAVED||null);const g=$('#grip');g.hidden=false;
 g.addEventListener('pointerdown',e=>{e.preventDefault();send({k:'resize'})});
 $('#pro').addEventListener('pointerdown',e=>{if(e.button)return;const orb=e.target.closest('#orb');if(orb||e.target.closest('[data-drag],#now')&&!e.target.closest('button,input,select,textarea,a')){U.moved=false;send({k:'drag'}).then(m=>{U.moved=!!m;setTimeout(()=>{U.moved=false},60)})}});
 if(!S.ready&&!U.mode)A.setup()};

// ---- a window installed from Claude ----
// Changing any of these but the size rebuilds the window
const OPTS={frame:false,transparent:true,alwaysOnTop:true,hasShadow:false,roundedCorners:true,resizable:true,movable:true,dragHeight:0,width:440,height:860,minWidth:340,minHeight:100,maxWidth:1100};
const startClaude=d=>{root.dataset.app='claude';H.kind='claude';H.where='Your plan is kept in this app, and in your private space on Claude when you are signed in.';
 let ok={},tall=860;const has=n=>d.permissions.state(n).catch(()=>'unavailable');
 H.hide=()=>d.window.hide().catch(()=>{});H.pop=()=>d.window.show().catch(()=>{});
 H.notify=async(body,first)=>{if(first){const r=await d.permissions.request(['notifications']).catch(()=>({}));if(r.notifications!=='granted')return false}else if(await has('notifications')!=='granted')return false;return d.notification.show({body}).then(()=>true,()=>false)};
 H.save=async(name,text)=>{const x=await window.claude.use('downloads').catch(()=>null);if(!x)throw 0;await x.save({filename:name,data:text})};
 H.fit=()=>{const m=shut(),f=m?barHeight():0;if(String(f)===lastFit)return;if(m&&(lastFit===''||lastFit==='0')&&innerHeight>240)tall=innerHeight;const was=lastFit;lastFit=String(f);if(m||was)d.window.place({pin:'top_left',height:m?Math.max(OPTS.minHeight,f):Math.max(480,tall)}).catch(()=>{})};
 H.tray=()=>{if(!ok.menu)return;const t=trayState(),j=JSON.stringify(t);if(j===lastTray)return;lastTray=j;portrait(44,false).then(icon=>d.tray.set({icon,iconIsTemplate:false,...(t.title?{title:t.title}:{}),toolTip:'DafCal',menu:[{label:'Show DafCal',click:()=>d.window.show().catch(()=>{})},{type:'separator'},...t.items.map(i=>({label:i.t,click:()=>tickId(i.id)}))]})).catch(()=>{lastTray=''})};
 H.look=()=>{const l=JSON.stringify(S.av)+root.dataset.sky;if(l===lastLook)return;lastLook=l;portrait(256).then(p=>d.app.dock.setIcon(p)).catch(()=>{})};
 start(stored());if(!S.ready&&!U.mode)A.setup();
 const strip=(t,label,go)=>{let e=$('#perm');if(!t)return e?.remove();if(!e){e=document.createElement('div');e.id='perm';e.style.cssText='flex:none;padding:8px 14px;font-size:13px;background:var(--soft);display:flex;gap:10px;align-items:center;justify-content:space-between';$('#bar').after(e)}e.textContent=t;if(label){const b=document.createElement('button');b.className='b m';b.textContent=label;b.onclick=go;e.append(b)}};
 const float=async press=>{let st=await has('overlay');if(st!=='granted'&&press){await d.permissions.request(['overlay','menu-bar','shortcuts']).catch(()=>{});st=await has('overlay')}
  ok.menu=await has('menu-bar')==='granted';lastTray='';H.tray();if(await has('shortcuts')==='granted')d.globalShortcut.register('Alt+Shift+D',()=>d.window.show().catch(()=>{})).catch(()=>{});
  if(st!=='granted')return strip(st==='denied'?'Floating is switched off for this app.':'Allow floating to keep me above your other windows.',st==='denied'?'Permissions':'Float on top',()=>st==='denied'?d.permissions.manage().catch(()=>{}).then(()=>float(false)):float(true));strip('');
  try{const a=(await d.window.getOptions()).applied||{};if(a.vibrancy||!Object.entries(OPTS).every(([k,v])=>k==='width'||k==='height'||a[k]===v)){const r=await d.window.setOptions(OPTS);if(r.applied==='next_open')strip('Quit this app and open it again to make it float.')}}catch(e){strip('Floating could not be turned on. I still work as a normal window.')}
  d.window.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true}).catch(()=>{})};float(false)};

// ---- keep the plan on Claude too, in the part of the database only this person can read ----
const cloud=async()=>{const[db,user]=await Promise.all(['db','user'].map(n=>window.claude.use(n).catch(()=>null)));const id=db&&user&&await user.id().catch(()=>null);if(!id)return;const ref=db.doc('data/users/'+id+'/plan');let open=false,sent=0,busyNow=false,want=null;
 const push=async()=>{if(busyNow||!want||!open)return;busyNow=true;const j=want;want=null;try{await ref.set({at:JSON.parse(j).at,j});sent=JSON.parse(j).at}catch{want=want||j;setTimeout(push,30000)}busyNow=false;if(want&&want!==j)push()};
 H.persist=j=>{want=j;push()};let first=true;
 ref.onSnapshot(s=>{if(s.metadata?.fromCache&&!s.exists)return;const v=s.exists?s.data():null;if(v&&typeof v.j==='string'&&v.at>(S.at||0)&&v.at!==sent&&!U.sample&&!U.drag&&U.mode!=='edit'&&U.mode!=='setup'){try{S=heal(JSON.parse(v.j));localStorage.setItem(KEY,v.j)}catch{}U.undo=[];U.redo=[];draw()}
  if(s.metadata?.fromCache)return; // an old copy must never overwrite a newer plan from another device
  open=true;if(first){first=false;if(!U.sample&&S.ready&&(!v||v.at<S.at)){want=JSON.stringify(S);push()}}},()=>{})};
const claudeAI=()=>window.claude.use('sample').then(s=>{AI.s=s||null;if(U.live)draw()}).catch(()=>{});
