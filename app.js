import {createClient} from './supabase.js';
import {GORDER,GROUPS,ILIST,TT,TN,R,macrosOf,ALG_LABELS,allergensOf,TYPE_LABELS,typeOf,isCheap,seasonOf,tupperOk} from './recipes.js';
import {SUPABASE_URL,SUPABASE_KEY,VAPID_PUBLIC} from './config.js';
import {suggestGoals,avgReadings,tapeIndices} from './body.js';
import {BF_GROUPS,BF_ITEMS,bfTotals,bfName,cleanItems,bfEmpty} from './breakfast.js';
import {thawPlan} from './thaw.js';

const sb=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const norm=s=>String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim();
const isTok=x=>x.charAt(0)==='@';
const DAYS_N={week:7,month:28};
const SLOTS=['Comida','Cena'];

// ---------- Estado ----------
const S={
  user:null,hh:null,members:[],
  have:[],custom:[],
  plans:{week:null,month:null},
  tab:'ing',mom:'c',f:{r:0,p:0,s:0,f:0,tm:0,b:0,sea:0,tup:0,ty:[]},fmore:false,tpls:[],more:false,adding:false,
  pk:'week',shopKind:'week',
  serv:1,q:'',sheet:null,
  log:[],bf:null,presets:[],mdate:null,muser:null,mserv:1,madd:false,
  favs:[],crecipes:[],ed:null,
  cooked:[],leftovers:[],body:[],badd:false,leftadd:false,modal:null,swap:null,
  push:{supported:false,on:false,hour:19},
  screen:'loading',authMode:'in',authErr:'',busy:false
};
const IM={};
// [id, etiqueta, color 1, color 2]
const THEMES=[
  ['auto','🌓 Auto','#eceee3','#0e1613'],
  ['light','☀️ Claro','#eceee3','#f2b51a'],
  ['dark','🌙 Oscuro','#0e1613','#f5c23a'],
  ['black','⚫ Negro','#000000','#f5c23a'],
  ['forest','🌲 Bosque','#0f1a14','#f0875a'],
  ['ocean','🌊 Océano','#0e1622','#ff7a59']
];
const ACCENTS=[
  ['','✨ Del tema','#f2b51a'],
  ['tomate','Tomate','#e5533d'],
  ['rosa','Rosa','#e0568f'],
  ['violeta','Violeta','#7c5cd6'],
  ['azul','Azul','#2f7de1'],
  ['turquesa','Turquesa','#0e8f8a'],
  ['lima','Lima','#9acd32']
];
function curAccent(){try{return localStorage.getItem('qch-accent')||'';}catch(_){return '';}}
function animClose(rootId,fn){
  const o=document.querySelector('#'+rootId+' .overlay');
  if(!o||o.classList.contains('closing')){fn();return;}
  o.classList.add('closing');
  o.style.animation='none';o.style.transition='opacity .2s ease';
  const sh=o.querySelector('.sheet');if(sh){sh.style.animation='none';sh.style.transition='transform .2s ease,opacity .2s ease';}
  void o.offsetWidth;o.style.opacity='0';if(sh){sh.style.transform='translateY(40px)';sh.style.opacity='0';}
  setTimeout(fn,210);
}
function syncThemeColor(){
  try{const c=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  let m=document.querySelector('meta[name=theme-color]');if(!m){m=document.createElement('meta');m.name='theme-color';document.head.appendChild(m);}
  if(c)m.setAttribute('content',c);}catch(_){}
}
window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)').addEventListener('change',syncThemeColor);
setTimeout(syncThemeColor,0);
function setAccent(v){
  try{if(v)localStorage.setItem('qch-accent',v);else localStorage.removeItem('qch-accent');}catch(_){}
  if(v)document.documentElement.dataset.accent=v;else delete document.documentElement.dataset.accent;
}
function curTheme(){try{return localStorage.getItem('qch-theme')||'auto';}catch(_){return 'auto';}}
function setTheme(v){
  try{localStorage.setItem('qch-theme',v);}catch(_){}
  if(v==='auto')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=v;
  syncThemeColor();
}
const SAFE=/^[A-Za-z0-9_-]{1,40}$/;
function cleanData(){
  S.have=(Array.isArray(S.have)?S.have:[]).filter(x=>typeof x==='string'&&SAFE.test(x));
  S.custom=(Array.isArray(S.custom)?S.custom:[]).filter(c=>c&&SAFE.test(c.id||'')&&typeof c.n==='string').map(c=>({id:c.id,n:c.n.slice(0,40),c:GORDER.includes(c.c)?c.c:'v',t:['v','p','b','x'].includes(c.t)?c.t:'x'}));
}
function rebuildIM(){
  cleanData();
  Object.keys(IM).forEach(k=>delete IM[k]);
  ILIST.forEach(x=>IM[x[0]]={n:x[1],c:x[2],t:x[3]});
  S.custom.forEach(c=>IM[c.id]={n:c.n,c:c.c,t:c.t});
  S.have=S.have.filter(id=>IM[id]);
  buildRecipes();
}
function parseLine(t){
  t=String(t).trim();
  const m=t.match(/^(\d+(?:[.,]\d+)?)\s*(g|ml|cda|cdta|ud)?\s+(?:de\s+)?(.+)$/i);
  if(!m)return [0,'',t];
  return [parseFloat(m[1].replace(',','.')),(m[2]||'ud').toLowerCase(),m[3]];
}
function buildRecipes(){
  R.length=BASE_COUNT;
  BASE.forEach((r,i)=>R[i]=structuredClone(r));
  S.crecipes.forEach(row=>{
    const d=row.data||{},pr=Math.max(0,Math.round(+d.pr)||0),kc=Math.max(0,Math.round(+d.kc)||0);
    if(d.base){const ix=R.slice(0,BASE_COUNT).findIndex(x=>x.n===d.base);if(ix<0)return;const target=R[ix];target.e=d.e||target.e;target.t=Math.max(1,Math.round(+d.t)||20);target.req=(d.req||[]).filter(x=>typeof x==='string'&&(IM[x]||isTok(x)));target.q=(d.q||[]).filter(Boolean).map(parseLine);target.s=(d.s||[]).filter(Boolean);target.kc=kc;target.pr=pr;target.mac={kcal:kc,protein:pr,carbs:Math.max(0,Math.round(+d.carbs)||0),fat:Math.max(0,Math.round(+d.fat)||0)};target.k=d.k||'';target.p=pr>=25?1:0;target.edited=true;target.rid=row.id;return;}
    R.push({n:row.name,e:d.e||'🍽️',t:Math.max(1,Math.round(+d.t)||20),m:'c',req:(d.req||[]).filter(x=>typeof x==='string'&&(IM[x]||isTok(x))),opt:[],
      q:(d.q||[]).filter(Boolean).map(parseLine),s:(d.s||[]).filter(Boolean),kc,pr,k:d.k||'',p:pr>=25?1:0,
      mac:{kcal:kc,protein:pr,carbs:Math.max(0,Math.round(+d.carbs)||0),fat:Math.max(0,Math.round(+d.fat)||0)},custom:true,rid:row.id});
  });
}
const allIng=()=>ILIST.concat(S.custom.map(c=>[c.id,c.n,c.c,c.t,1]));
const has=id=>isTok(id)?S.have.some(h=>IM[h]&&IM[h].t===TT[id]):S.have.includes(id);
const nm=x=>isTok(x)?TN[x]:(IM[x]?IM[x].n:x);
const miss=r=>r.req.filter(i=>!has(i));
const isFresh=i=>!isTok(i)&&IM[i]&&(IM[i].c==='n'||IM[i].c==='v');
const fresh=r=>r.req.some(isFresh);
const isFav=n=>S.favs.includes(n);
const hhAllergens=()=>Array.isArray(S.hh&&S.hh.allergens)?S.hh.allergens:[];
const algHit=r=>{const a=allergensOf(r),h=hhAllergens();return {has:a.has.filter(x=>h.includes(x)),may:a.may.filter(x=>h.includes(x))};};
const pass=r=>(!S.f.tm||r.t<=S.f.tm)&&(!S.f.p||r.p)&&(!S.f.s||!fresh(r))&&(!S.f.f||isFav(r.n))&&(!S.f.b||isCheap(r))&&(!S.f.sea||seasonOf(r,new Date().getMonth()+1)!=='out')&&(!S.f.tup||tupperOk(r))&&(!S.f.ty.length||S.f.ty.includes(typeOf(r)))&&!algHit(r).has.length;
const byName=n=>R.findIndex(r=>r.n===n);
const BASE_COUNT=R.length;
const IDX_N={bmi:['IMC',''],whtr:['Cintura/altura',''],whr:['Cintura/cadera',''],waistRisk:['Cintura (OMS)',' cm'],navyFat:['% grasa (Marina EE. UU.)',' %'],rfm:['% grasa (RFM)',' %']};
const idxHTML=idx=>Object.entries(idx).filter(([k,v])=>IDX_N[k]&&v&&v.value!=null&&Number.isFinite(+v.value)).map(([k,v])=>'<p style="margin:4px 0"><span class="tag '+(v.level==='warn'?'warn':'ok')+'">'+IDX_N[k][0]+': '+String(v.value).replace('.',',')+IDX_N[k][1]+(v.label?' · '+esc(v.label):'')+'</span></p>').join('');
const BASE=structuredClone(R.slice(0,BASE_COUNT));
const GUIDE={general:['Mide a la misma hora, mejor por la mañana en ayunas y tras ir al baño.','Ropa mínima; de pie, relajado, pies juntos y peso repartido.','Usa una cinta inextensible, horizontal o perpendicular al segmento, ajustada sin comprimir.','Lee a la altura de los ojos; toma cada medida dos veces y una tercera si difieren más de 1 cm.','Que mida siempre la misma persona; mide el lado derecho.'],sites:[
 ['Cuello','Justo por debajo de la nuez (prominencia laríngea), cinta perpendicular al cuello; cabeza recta mirando al frente, hombros relajados.','neck_cm',20,70],
 ['Cintura','Punto medio entre el borde inferior de la última costilla y la parte alta de la cresta ilíaca; al final de una espiración normal, abdomen relajado.','waist_cm',40,200],
 ['Cadera','A la altura de la máxima protuberancia de los glúteos, vista de lado; pies juntos, cinta horizontal.','hip_cm',50,200],
 ['Brazo relajado','Punto medio entre el acromion y el olécranon, con el brazo colgando relajado.','arm_cm',15,70],
 ['Brazo contraído','Brazo levantado al frente, codo flexionado a 90º y bíceps contraído al máximo; perímetro máximo.','arm_flexed_cm',15,75],
 ['Muslo medio','Punto medio entre el pliegue inguinal y el borde superior de la rótula, de pie con el peso repartido.','thigh_cm',25,100],
 ['Pantorrilla','Perímetro máximo de la pantorrilla, de pie con el peso repartido.','calf_cm',20,70]
]};

function toast(t){const e=$('toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,2600);}
function localLocal(){try{localStorage.setItem('qch2',JSON.stringify({mom:S.mom,f:S.f}));}catch(_){}}
try{const x=JSON.parse(localStorage.getItem('qch2')||'null');if(x){S.mom=x.mom||'c';S.f=Object.assign({},S.f,x.f||{});if(x.f&&x.f.r&&!x.f.tm)S.f.tm=15;S.f.r=0;if(!Array.isArray(S.f.ty))S.f.ty=[];}}catch(_){}

// ---------- Fechas ----------
const isoToday=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const addDays=(iso,n)=>{const d=new Date(iso+'T12:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const diffDays=(a,b)=>Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/86400000);
const dayLabel=iso=>new Date(iso+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'short'});
const leftActive=()=>S.leftovers.filter(x=>x.expires_on>=isoToday());
async function addLeftover(recipe,servings,place){const {data,error}=await sb.from('leftovers').insert({household_id:S.hh.id,recipe,servings,place,cooked_on:isoToday(),expires_on:addDays(isoToday(),place==='nevera'?3:90),created_by:S.user.id}).select().single();if(error){toast('No se pudieron guardar las sobras: '+error.message);return null;}S.leftovers.push(data);S.leftovers.sort((a,b)=>a.expires_on.localeCompare(b.expires_on));return data;}
async function useLeftover(id,amount){const x=S.leftovers.find(l=>l.id===id);if(!x)return;const n=+x.servings-amount;const res=n<=0?await sb.from('leftovers').delete().eq('id',id):await sb.from('leftovers').update({servings:n}).eq('id',id);if(res.error){toast('No se pudieron actualizar las sobras: '+res.error.message);return false;}if(n<=0)S.leftovers=S.leftovers.filter(l=>l.id!==id);else x.servings=n;return true;}
function clearSlotLeft(meta,d,s){const key=d+','+s;delete meta.left[key];Object.entries(meta.left).forEach(([k,v])=>{if(v&&v.k==='extra'&&v.from===key)delete meta.left[k];});}

// ---------- Sesión y hogar ----------
// Enlace compartido desde otra app (share_target): se guarda y se limpia la URL.
function takeShared(){
  try{
    const q=new URLSearchParams(location.search);if(!q.has('url')&&!q.has('text')&&!q.has('title'))return;
    const m=/https?:\/\/[^\s]+/i.exec([q.get('url'),q.get('text'),q.get('title')].filter(Boolean).join(' '));
    S.shared=m?m[0]:null;
    history.replaceState(null,'',location.pathname);
  }catch(_){}
}
function openSharedRecipe(){
  if(!S.shared||!S.hh)return;
  const url=S.shared;S.shared=null;
  openEditor(null);S.ed.url=url;renderEditor();importRecipeUrl();
}
async function boot(){
  takeShared();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  S.push.supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const {data}=await sb.auth.getSession();
  S.user=data.session?data.session.user:null;
  sb.auth.onAuthStateChange((ev,sess)=>{
    const u=sess?sess.user:null;
    if((u&&u.id)!==(S.user&&S.user.id)){S.user=u;loadHousehold();}
  });
  await loadHousehold();
}
async function loadHousehold(){
  if(!S.user){S.screen='auth';S.hh=null;render();return;}
  const {data:m}=await sb.from('household_members').select('household_id,display_name,households(id,name,invite_code,shop_day,shop_summary,allergens)').eq('user_id',S.user.id).limit(1);
  if(!m||!m.length){S.screen='household';S.hh=null;render();return;}
  S.hh=m[0].households;S.me=m[0].display_name;
  await loadAll();
  subscribeRealtime();
  S.screen='main';render();
  openSharedRecipe();
  refreshPush().then(()=>{if(S.tab==='set')render(true);});
}
async function loadAll(){
  const id=S.hh.id;
  const [p,pl,mem,lg,cr,ck,lf,bd,bp]=await Promise.all([
    sb.from('pantry').select('have,custom,favorites').eq('household_id',id).maybeSingle(),
    sb.from('meal_plans').select('*').eq('household_id',id).order('start_date',{ascending:false}),
    sb.from('household_members').select('user_id,display_name,kcal_goal,protein_goal').eq('household_id',id),
    sb.from('meal_log').select('*').eq('household_id',id).gte('day',addDays(isoToday(),-35)).order('created_at',{ascending:true}),
    sb.from('custom_recipes').select('*').eq('household_id',id).order('created_at',{ascending:true}),
    sb.from('cooked_log').select('*').eq('household_id',id).order('created_at',{ascending:false}).limit(500),
    sb.from('leftovers').select('*').eq('household_id',id).order('expires_on',{ascending:true}),
    sb.from('body_metrics').select('*').eq('household_id',id).order('day',{ascending:false}).order('created_at',{ascending:false}).limit(500),
    sb.from('breakfast_presets').select('*').eq('household_id',id).order('created_at',{ascending:true})
  ]);
  if(p.data){S.have=p.data.have||[];S.custom=p.data.custom||[];S.favs=p.data.favorites||[];}
  S.crecipes=cr.data||[];
  S.cooked=ck.data||[];
  S.leftovers=lf.data||[];S.body=bd.data||[];S.presets=bp.data||[];
  rebuildIM();
  S.plans={week:null,month:null};
  (pl.data||[]).forEach(r=>{if(!S.plans[r.kind])S.plans[r.kind]=r;});
  S.members=mem.data||[];
  S.log=lg.data||[];
  if(!S.mdate)S.mdate=isoToday();
  if(!S.muser)S.muser=S.user.id;
  // Menús guardados antes del aviso de descongelar: se completan para que lo vea el push.
  ['week','month'].forEach(k=>{const p=S.plans[k],d=planDays(k);if(p&&d&&!p.plan.thaw)persistPlan(k,d,planMeta(k));});
}
let chan=null;
function subscribeRealtime(){
  if(chan)sb.removeChannel(chan);
  const id=S.hh.id;
  chan=sb.channel('hh-'+id)
   .on('postgres_changes',{event:'*',schema:'public',table:'pantry',filter:'household_id=eq.'+id},pl=>{
      if(pantryDirty)return;
      const n=pl.new||{};S.have=n.have||[];S.custom=n.custom||[];S.favs=n.favorites||[];rebuildIM();render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'meal_plans',filter:'household_id=eq.'+id},async()=>{
      const {data}=await sb.from('meal_plans').select('*').eq('household_id',id).order('start_date',{ascending:false});
      S.plans={week:null,month:null};(data||[]).forEach(r=>{if(!S.plans[r.kind])S.plans[r.kind]=r;});render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'meal_log',filter:'household_id=eq.'+id},async()=>{
      const {data}=await sb.from('meal_log').select('*').eq('household_id',id).gte('day',addDays(isoToday(),-35)).order('created_at',{ascending:true});
      S.log=data||[];render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'custom_recipes',filter:'household_id=eq.'+id},async()=>{
      const {data}=await sb.from('custom_recipes').select('*').eq('household_id',id).order('created_at',{ascending:true});
      S.crecipes=data||[];buildRecipes();render(true);})
   .on('postgres_changes',{event:'UPDATE',schema:'public',table:'households',filter:'id=eq.'+id},pl=>{
      if(pl.new){S.hh.shop_day=pl.new.shop_day;S.hh.shop_summary=pl.new.shop_summary;S.hh.name=pl.new.name;S.hh.allergens=pl.new.allergens||[];}render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'cooked_log',filter:'household_id=eq.'+id},async()=>{
      const {data}=await sb.from('cooked_log').select('*').eq('household_id',id).order('created_at',{ascending:false}).limit(500);
      S.cooked=data||[];render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'leftovers',filter:'household_id=eq.'+id},async()=>{const {data}=await sb.from('leftovers').select('*').eq('household_id',id).order('expires_on',{ascending:true});S.leftovers=data||[];render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'body_metrics',filter:'household_id=eq.'+id},async()=>{const {data}=await sb.from('body_metrics').select('*').eq('household_id',id).order('day',{ascending:false}).order('created_at',{ascending:false}).limit(500);S.body=data||[];render(true);})
   .subscribe();
}
document.addEventListener('visibilitychange',async()=>{if(!document.hidden&&S.hh&&S.screen==='main'){await loadAll();render(true);}});

// ---------- Despensa compartida ----------
let pantryDirty=false,pantryTimer=null;
function savePantry(){
  pantryDirty=true;clearTimeout(pantryTimer);
  pantryTimer=setTimeout(async()=>{
    const {error}=await sb.from('pantry').update({have:S.have,custom:S.custom,favorites:S.favs,updated_at:new Date().toISOString()}).eq('household_id',S.hh.id);
    pantryDirty=false;if(error)toast('No se pudo guardar: '+error.message);
    syncShopSummary();
  },500);
}

// ---------- Historial y valoraciones ----------
const ratingOf=n=>{const r=S.cooked.filter(c=>c.recipe===n&&c.rating);return r.length?{avg:r.reduce((a,c)=>a+c.rating,0)/r.length,n:r.length}:null;};
const starTxt=n=>{const r=ratingOf(n);return r?'★'+r.avg.toFixed(1).replace('.',',')+' ('+r.n+')':'';};
let wl=null;
async function lockScreen(){try{if('wakeLock' in navigator)wl=await navigator.wakeLock.request('screen');}catch(_){}}
function unlockScreen(){try{if(wl)wl.release();}catch(_){}wl=null;}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.modal&&S.modal.type==='cook')lockScreen();});
// ---------- Temporizador del modo cocina ----------
function stepSeconds(txt){
  const m=/(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|a|o|y)\s*(\d+(?:[.,]\d+)?))?\s*(horas?|h\b|minutos?|mins?\b|segundos?|seg\b)/i.exec(String(txt));
  if(!m)return 0;
  const v=parseFloat((m[2]||m[1]).replace(',','.')),u=m[3].toLowerCase();
  const sec=Math.round(v*(u[0]==='h'?3600:u[0]==='m'?60:1));
  return sec>=5&&sec<=21600?sec:0;
}
const fmtTime=t=>{const s=Math.max(0,Math.ceil(t));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0');};
let tmI=null;
function beep(){
  try{const c=new (window.AudioContext||window.webkitAudioContext)();[0,0.35,0.7].forEach(t=>{const o=c.createOscillator(),g=c.createGain();o.frequency.value=880;o.connect(g);g.connect(c.destination);g.gain.setValueAtTime(0.2,c.currentTime+t);o.start(c.currentTime+t);o.stop(c.currentTime+t+0.2);});}catch(_){}
  try{navigator.vibrate&&navigator.vibrate([300,150,300,150,300]);}catch(_){}
}
function stopTimer(){clearInterval(tmI);tmI=null;S.timer=null;if(S.modal&&S.modal.type==='cook')renderModal();}
function startTimer(sec,label){
  if(!(sec>0))return;
  clearInterval(tmI);
  S.timer={end:Date.now()+sec*1000,label:label||''};
  tmI=setInterval(()=>{
    if(!S.timer){clearInterval(tmI);return;}
    const left=(S.timer.end-Date.now())/1000,el=$('tm');
    if(left<=0){const l=S.timer.label;clearInterval(tmI);tmI=null;S.timer=null;beep();toast('⏱ ¡Tiempo!'+(l?' '+l:''));if(S.modal&&S.modal.type==='cook')renderModal();return;}
    if(el)el.textContent=fmtTime(left);
  },500);
  if(S.modal&&S.modal.type==='cook')renderModal();
}
async function saveCooked(name,rating){
  const {error}=await sb.from('cooked_log').insert({household_id:S.hh.id,user_id:S.user.id,recipe:name,day:isoToday(),rating:rating||null});
  if(error){toast('No se pudo guardar: '+error.message);return false;}
  const {data}=await sb.from('cooked_log').select('*').eq('household_id',S.hh.id).order('created_at',{ascending:false}).limit(500);
  S.cooked=data||[];return true;
}

// ---------- Planificador ----------
const planDays=kind=>{const p=S.plans[kind];return p&&p.plan&&Array.isArray(p.plan.days)?p.plan.days.map(d=>(d.length===3?d.slice(1):d).map(n=>{const i=byName(n);return i<0?null:i;})):null;};
const defPeople=()=>Math.min(4,Math.max(1,S.members.length||2));
const planMeta=kind=>{const p=S.plans[kind],pl=(p&&p.plan)||{};return {locks:new Set(Array.isArray(pl.locks)?pl.locks:[]),people:(pl.people&&typeof pl.people==='object')?Object.assign({},pl.people):{},cook:(pl.cook&&typeof pl.cook==='object')?Object.assign({},pl.cook):{},left:(pl.left&&typeof pl.left==='object')?Object.assign({},pl.left):{},extras:Array.isArray(pl.extras)?pl.extras.filter(x=>x&&typeof x.t==='string').slice(0,60):[]};};
const peopleAt=(kind,d,s)=>{const v=+planMeta(kind).people[d+','+s];return v>=1&&v<=4?v:defPeople();};
const servingsAt=(kind,d,s)=>{const m=planMeta(kind),key=d+','+s;return peopleAt(kind,d,s)+Object.entries(m.left).filter(([,v])=>v&&v.k==='extra'&&v.from===key).reduce((n,[k])=>{const [a,b]=k.split(',').map(Number);return n+peopleAt(kind,a,b);},0);};
const planJSON=(days,meta)=>{const left=meta.left||{};return {extras:meta.extras||[],days:days.map(r=>r.map(i=>i==null?'':R[i].n)),locks:[...meta.locks],people:meta.people,cook:meta.cook||{},left,thaw:thawPlan(days,R,(d,s)=>!!left[d+','+s])};};
// Lo que hay que sacar hoy del congelador para mañana (o null).
function thawTomorrow(kind){const days=planDays(kind),p=S.plans[kind];if(!days)return null;const d=diffDays(p.start_date,addDays(isoToday(),1)),left=planMeta(kind).left;if(d<0||d>=days.length)return null;const t=thawPlan([days[d]],R,(_,s)=>!!left[d+','+s])[0];return t&&t.length?t:null;}
function pool(type){
  const base=R.map((r,i)=>i).filter(i=>R[i].m===type&&pass(R[i]));
  const need=type==='d'?3:6;
  for(let k=0;k<=9;k++){const p=base.filter(i=>miss(R[i]).length<=k);if(p.length>=need)return p;}
  return base;
}
function pick(type,used,avoid,recent){
  const p=pool(type);if(!p.length)return null;
  const sc=i=>(used[i]||0)*3+miss(R[i]).length-(isFav(R[i].n)?1:0)+(recent&&recent.has(i)&&!isFav(R[i].n)?6:0);
  const min=Math.min(...p.map(sc));
  let c=p.filter(i=>sc(i)===min&&!avoid.includes(i));
  if(!c.length)c=p.filter(i=>sc(i)===min);
  return c[Math.floor(Math.random()*c.length)];
}
async function savePlan(kind,start,days,checked,meta){
  const id=S.hh.id;
  meta=Object.assign({locks:new Set(),people:{},cook:{},left:{}},meta||{},{extras:planMeta(kind).extras});
  await sb.from('meal_plans').delete().eq('household_id',id).eq('kind',kind);
  const row={household_id:id,kind,start_date:start,plan:planJSON(days,meta),checked:checked||[],created_by:S.user.id};
  const {data,error}=await sb.from('meal_plans').insert(row).select().single();
  if(error){toast('Error: '+error.message);return;}
  S.plans[kind]=data;
}
async function persistPlan(kind,days,meta){
  const p=S.plans[kind];if(!p)return;
  p.plan=planJSON(days,meta);
  const {error}=await sb.from('meal_plans').update({plan:p.plan,updated_at:new Date().toISOString()}).eq('id',p.id);
  if(error)toast('Error: '+error.message);
  syncShopSummary();
}
async function generate(kind){
  const n=DAYS_N[kind],used={},days=[],start=isoToday();
  const old=S.plans[kind],oldDays=planDays(kind),oldMeta=planMeta(kind),meta={locks:new Set(),people:{},cook:{},left:{}};
  const pre={},base=new Set();
  const from=addDays(start,-21);
  S.cooked.filter(c=>c.day>=from).forEach(c=>{const i=byName(c.recipe);if(i>=0)base.add(i);});
  if(old&&oldDays)oldDays.forEach((row,od)=>{if(addDays(old.start_date,od)<start&&addDays(old.start_date,od)>=from)row.forEach(i=>{if(i!=null)base.add(i);});});
  if(old&&oldDays){
    oldMeta.locks.forEach(key=>{
      const [od,os]=key.split(',').map(Number);
      const i=oldDays[od]&&oldDays[od][os];if(i==null)return;
      const nd=diffDays(start,addDays(old.start_date,od));
      if(nd>=0&&nd<n){pre[nd+','+os]=i;meta.locks.add(nd+','+os);const pp=oldMeta.people[key];if(pp)meta.people[nd+','+os]=pp;const ck=oldMeta.cook[key];if(ck)meta.cook[nd+','+os]=ck;const l=oldMeta.left[key];if(l&&l.k==='sobra'&&S.leftovers.some(x=>x.id===l.id&&x.expires_on>=start))meta.left[nd+','+os]=l;}
    });
  }
  const active=leftActive().filter(x=>x.place!=='congelador').sort((a,b)=>a.expires_on.localeCompare(b.expires_on));
  let cursor=new Date().getHours()<16?0:1;
  for(const lf of active){const ri=byName(lf.recipe);if(ri<0)continue;let count=Math.max(1,Math.floor(+lf.servings/defPeople()));for(let z=0;z<count;z++){let found=null;for(let ix=cursor;ix<n*2;ix++){const d=Math.floor(ix/2),s=ix%2;if(addDays(start,d)>lf.expires_on)break;if(pre[d+','+s]!=null)continue;found={d,s,ix};break;}if(!found)break;const {d,s,ix}=found,key=d+','+s;pre[key]=ri;meta.left[key]={k:'sobra',id:lf.id};cursor=ix+1;}}
  for(let d=0;d<n;d++){
    const row=[];
    for(let s=0;s<2;s++){
      const key=d+','+s;
      if(pre[key]!=null){used[pre[key]]=(used[pre[key]]||0)+1;row.push(pre[key]);continue;}
      const avoid=[];
      if(row.length&&row[row.length-1]!=null)avoid.push(row[row.length-1]);
      if(d>0&&days[d-1][s]!=null)avoid.push(days[d-1][s]);
      if(d>1&&days[d-2][s]!=null)avoid.push(days[d-2][s]);
      const recent=new Set(base);
      for(let b=Math.max(0,d-14);b<d;b++)days[b].forEach(x=>{if(x!=null)recent.add(x);});
      const i=pick('c',used,avoid,recent);
      if(i!=null)used[i]=(used[i]||0)+1;
      row.push(i);
    }
    days.push(row);
  }
  await savePlan(kind,start,days,[],meta);
  syncShopSummary();
  S.shopKind=kind;render();
}
async function reroll(kind,d,s){
  const days=planDays(kind);if(!days)return;
  const meta=planMeta(kind);
  if(meta.locks.has(d+','+s)){toast('Esa comida está bloqueada 🔒');return;}
  const used={};
  days.forEach((row,di)=>row.forEach((i,si)=>{if(i!=null&&!(di===d&&si===s))used[i]=(used[i]||0)+1;}));
  const avoid=[days[d][s]];
  if(s>0)avoid.push(days[d][s-1]);
  if(s<1)avoid.push(days[d][s+1]);
  clearSlotLeft(meta,d,s);days[d][s]=pick('c',used,avoid);
  await persistPlan(kind,days,meta);render();
}
async function toggleLock(kind,d,s){
  const days=planDays(kind);if(!days)return;
  const meta=planMeta(kind),key=d+','+s;
  meta.locks.has(key)?meta.locks.delete(key):meta.locks.add(key);
  await persistPlan(kind,days,meta);render();
}
async function cyclePeople(kind,d,s){
  const days=planDays(kind);if(!days)return;
  const meta=planMeta(kind),key=d+','+s;
  const cur=peopleAt(kind,d,s),next=cur>=4?1:cur+1;
  meta.people[key]=next;
  await persistPlan(kind,days,meta);render();
}
async function setSlot(kind,d,s,i){
  const days=planDays(kind);if(!days)return;
  const meta=planMeta(kind);clearSlotLeft(meta,d,s);days[d][s]=i;await persistPlan(kind,days,meta);
}
async function swapSlots(kind,a,b){
  const days=planDays(kind);if(!days)return;
  const meta=planMeta(kind),ka=a.d+','+a.s,kb=b.d+','+b.s;
  const t=days[a.d][a.s];days[a.d][a.s]=days[b.d][b.s];days[b.d][b.s]=t;
  const la=meta.locks.has(ka),lb=meta.locks.has(kb);
  meta.locks.delete(ka);meta.locks.delete(kb);
  if(la)meta.locks.add(kb);
  if(lb)meta.locks.add(ka);
  const laft=meta.left[ka],lbft=meta.left[kb];if(laft)meta.left[kb]=laft;else delete meta.left[kb];if(lbft)meta.left[ka]=lbft;else delete meta.left[ka];
  Object.values(meta.left).forEach(v=>{if(v&&v.k==='extra'){if(v.from===ka)v.from=kb;else if(v.from===kb)v.from=ka;}});
  await persistPlan(kind,days,meta);
}
async function setCook(kind,d,s,uid){
  const days=planDays(kind);if(!days)return;
  const meta=planMeta(kind),key=d+','+s;
  if(uid)meta.cook[key]=uid;else delete meta.cook[key];
  await persistPlan(kind,days,meta);
}
async function autoCook(kind){
  const days=planDays(kind);if(!days||!S.members.length)return;
  const meta=planMeta(kind);meta.cook={};
  let k=0;
  days.forEach((row,d)=>row.forEach((i,s)=>{if(i==null)return;meta.cook[d+','+s]=S.members[k%S.members.length].user_id;k++;}));
  await persistPlan(kind,days,meta);toast('Turnos repartidos');render();
}
let ssT=null;
function syncShopSummary(){
  clearTimeout(ssT);
  ssT=setTimeout(async()=>{
    if(!S.hh)return;
    const kind=S.plans.week?'week':(S.plans.month?'month':null);
    let items=[];
    if(kind){const ch=new Set(S.plans[kind].checked||[]),c=shopping(kind);items=Object.keys(c).filter(x=>!isTok(x)&&!ch.has(x)).map(nm).concat(planMeta(kind).extras.filter(x=>!x.d).map(x=>x.t));}
    const sum={count:items.length,names:items.slice(0,8)};
    if(JSON.stringify(sum)===JSON.stringify(S.hh.shop_summary))return;
    S.hh.shop_summary=sum;
    await sb.from('households').update({shop_summary:sum}).eq('id',S.hh.id);
  },1500);
}
function shopping(kind){
  const cnt={},days=planDays(kind),left=planMeta(kind).left;if(!days)return cnt;
  days.forEach((row,d)=>row.forEach((i,s)=>{if(i==null||left[d+','+s])return;R[i].req.forEach(x=>{if(!has(x))cnt[x]=(cnt[x]||0)+1;});}));
  return cnt;
}
const dayKcal=(days,d)=>days[d].reduce((a,i)=>a+(i==null?0:R[i].kc),0);
const dayProt=(days,d)=>days[d].reduce((a,i)=>a+(i==null?0:R[i].pr),0);
async function saveExtras(extras){
  const p=S.plans[S.shopKind];if(!p)return;
  p.plan=Object.assign({},p.plan,{extras});
  render(true);
  const {error}=await sb.from('meal_plans').update({plan:p.plan,updated_at:new Date().toISOString()}).eq('id',p.id);
  if(error)toast('No se pudo guardar: '+error.message);
  syncShopSummary();
}
async function toggleChecked(id){
  const p=S.plans[S.shopKind];if(!p)return;
  const c=new Set(p.checked||[]);c.has(id)?c.delete(id):c.add(id);
  p.checked=[...c];render(true);
  await sb.from('meal_plans').update({checked:p.checked}).eq('id',p.id);
  syncShopSummary();
}
async function checkedToPantry(){
  const p=S.plans[S.shopKind];if(!p)return;
  const cs=(p.checked||[]).filter(x=>!isTok(x)&&IM[x]);
  cs.forEach(x=>{if(!S.have.includes(x))S.have.push(x);});
  p.checked=[];savePantry();
  await sb.from('meal_plans').update({checked:[]}).eq('id',p.id);
  toast('Añadido a la despensa');render();syncShopSummary();
}
function planText(kind){
  const days=planDays(kind),p=S.plans[kind];if(!days)return '';
  const L=[kind==='week'?'Menú de la semana':'Menú del mes'];
  const left=planMeta(kind).left;days.forEach((row,d)=>{L.push('');L.push(dayLabel(addDays(p.start_date,d))+':');row.forEach((i,s)=>{const v=left[d+','+s];L.push('- '+SLOTS[s]+': '+(i==null?'-':R[i].n+(v&&v.k==='sobra'?' (sobras)':v&&v.k==='extra'?' (cocinado de más)':'')));});});
  const c=shopping(kind),k=Object.keys(c);
  const ex=planMeta(kind).extras.filter(x=>!x.d);
  if(k.length||ex.length){L.push('');L.push('Lista de la compra:');k.forEach(x=>L.push('- '+nm(x)+' (x'+c[x]+')'));ex.forEach(x=>L.push('- '+x.t));}
  return L.join('\n');
}

// ---------- Cantidades ----------
function fmtNum(v){
  const w=Math.floor(v),f=v-w;
  if(Math.abs(f-.5)<.01)return w?w+' y ½':'½';
  if(Math.abs(f-.25)<.01)return w?w+' y ¼':'¼';
  if(Math.abs(f-.75)<.01)return w?w+' y ¾':'¾';
  return String(Math.round(v*10)/10).replace('.',',');
}
function fmtQ(it,k){
  const [n,u,name]=it;
  if(!n)return name;
  let v=n*k;
  if(u==='g'||u==='ml'){v=Math.max(5,Math.round(v/5)*5);return v+' '+u+' de '+name;}
  if(u==='cda'||u==='cdta'){v=Math.round(v*2)/2;return fmtNum(v)+(u==='cda'?' cda.':' cdta.')+' de '+name;}
  v=Math.round(v*4)/4;
  const parts=name.split('|');
  return fmtNum(v)+' '+((v>1&&parts[1])?parts[1]:parts[0]);
}

// ---------- Avisos push ----------
const b64=s=>{const p='='.repeat((4-s.length%4)%4);const r=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...r].map(c=>c.charCodeAt(0)));};
async function refreshPush(){
  if(!S.push.supported)return;
  try{
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.getSubscription();
    S.push.on=!!sub&&Notification.permission==='granted';
    if(sub){const {data}=await sb.from('push_subscriptions').select('remind_hour').eq('endpoint',sub.endpoint).maybeSingle();if(data)S.push.hour=data.remind_hour;else S.push.on=false;}
  }catch(_){}
}
async function enablePush(){
  try{
    const perm=await Notification.requestPermission();
    if(perm!=='granted'){toast('Permiso de notificaciones denegado');return;}
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(VAPID_PUBLIC)});
    const j=sub.toJSON();
    const {error}=await sb.from('push_subscriptions').upsert({endpoint:j.endpoint,user_id:S.user.id,household_id:S.hh.id,p256dh:j.keys.p256dh,auth:j.keys.auth,remind_hour:S.push.hour});
    if(error)throw error;
    S.push.on=true;toast('Avisos activados');render();
  }catch(e){toast('No se pudieron activar: '+(e.message||e));}
}
async function disablePush(){
  try{
    const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();
    if(sub){await sb.from('push_subscriptions').delete().eq('endpoint',sub.endpoint);await sub.unsubscribe();}
  }catch(_){}
  S.push.on=false;render();
}
async function setHour(h){
  S.push.hour=h;
  try{const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();
    if(sub)await sb.from('push_subscriptions').update({remind_hour:h}).eq('endpoint',sub.endpoint);}catch(_){}
  toast('Aviso a las '+h+':00');
}

// ---------- Render ----------
function render(soft){
  const app=$('app');
  if(S.screen==='loading'){app.innerHTML='<header><h1><span class="logo">🍳</span>¿Qué como hoy?</h1><p class="sub">Cargando…</p></header>';return;}
  if(S.screen==='auth'){renderAuth(app);return;}
  if(S.screen==='household'){renderHousehold(app);return;}
  if(!app.dataset.main){
    app.innerHTML='<header><h1><span class="logo">🍳</span>¿Qué como hoy?</h1><p class="sub" id="who"></p></header>'+
     '<nav><div class="tabs" role="tablist">'+
     [['ing','🧺','Despensa'],['ideas','💡','Ideas'],['plan','📅','Menú'],['shop','🛒','Compra'],['mac','📊','Macros'],['set','⚙️','Ajustes']].map(t=>'<button class="tab" role="tab" id="t-'+t[0]+'" data-act="tab" data-v="'+t[0]+'"><span class="ti" aria-hidden="true">'+t[1]+'</span><span>'+t[2]+'</span></button>').join('')+
     '</div></nav><main>'+['ing','ideas','plan','shop','mac','set'].map(x=>'<section id="s-'+x+'" hidden></section>').join('')+'</main><div id="sheetroot"></div><div id="editroot"></div><div id="modalroot"></div>';
    app.dataset.main='1';
  }
  const who=$('who');if(who)who.textContent='🔗 Compartido en «'+S.hh.name+'» · '+S.members.map(m=>m.display_name||'?').join(' y ');
  ['ing','ideas','plan','shop','mac','set'].forEach(x=>{$('s-'+x).hidden=x!==S.tab;$('t-'+x).setAttribute('aria-selected',x===S.tab?'true':'false');});
  ({ing:renderIng,ideas:renderIdeas,plan:renderPlan,shop:renderShop,mac:renderMac,set:renderSet})[S.tab](soft);
  renderSheet();
}
function renderAuth(app){
  app.dataset.main='';
  const up=S.authMode==='up';
  app.innerHTML='<header><h1><span class="logo">🍳</span>¿Qué como hoy?</h1><p class="sub">Entra para compartir la despensa y el menú con tu hermana.</p></header>'+
   '<main class="center"><div class="seg" style="margin-bottom:14px"><button data-act="authmode" data-v="in" aria-pressed="'+!up+'">Entrar</button><button data-act="authmode" data-v="up" aria-pressed="'+up+'">Crear cuenta</button></div>'+
   '<form id="authform">'+(up?'<input class="field" id="a-name" placeholder="Tu nombre" autocomplete="name" required>':'')+
   '<input class="field" id="a-mail" type="email" placeholder="Correo electrónico" autocomplete="email" required>'+
   '<input class="field" id="a-pass" type="password" minlength="6" placeholder="Contraseña (mínimo 6)" autocomplete="'+(up?'new-password':'current-password')+'" required>'+
   '<p class="err" id="a-err">'+esc(S.authErr)+'</p>'+
   '<button class="btn main" style="width:100%" type="submit">'+(up?'Crear cuenta':'Entrar')+'</button></form></main>';
}
function renderHousehold(app){
  app.dataset.main='';
  app.innerHTML='<header><h1><span class="logo">🏠</span>Vuestra casa</h1><p class="sub">Una de las dos crea la casa y la otra se une con el código.</p></header><main class="center">'+
   '<div class="panel"><h2 style="margin-top:0">Crear una casa nueva</h2><input class="field" id="h-name" placeholder="Nombre (ej. Casa de Sami y…)" value="Nuestra casa"><button class="btn main" data-act="createhh">Crear</button></div>'+
   '<div class="panel"><h2 style="margin-top:0">Unirme con un código</h2><input class="field" id="h-code" placeholder="Código de invitación" autocapitalize="none"><button class="btn main" data-act="joinhh">Unirme</button></div>'+
   '<p class="err" id="h-err">'+esc(S.authErr)+'</p><button class="btn small" data-act="logout">Cerrar sesión</button></main>';
}

function renderIng(soft){
  const root=$('s-ing');
  if(!root.dataset.built){
    root.innerHTML='<div id="left-panel"></div><p class="note">Marca lo que tienes en casa. Se comparte al momento con tu hermana. Doy por hecho aceite, sal, pimienta y especias.</p>'+
     '<input id="q" class="field" type="search" placeholder="Buscar o añadir (ej. tofu, calabacín…)" autocomplete="off"><div id="ing-head"></div><div id="ing-list"></div>';
    root.dataset.built='1';
  }
  let lh='<div class="row" style="justify-content:space-between"><h2>🥡 Sobras</h2><button class="btn small main" data-act="leftadd">➕ Añadir sobras</button></div>';
  if(S.leftovers.length)lh+='<div class="cards">'+S.leftovers.map(x=>{const expired=x.expires_on<isoToday(),days=diffDays(isoToday(),x.expires_on),label=expired?'<span class="tag warn">Caducada: tírala</span>':days===0?'<span class="tag warn">Caduca hoy</span>':days===1?'<span class="tag warn">Caduca mañana</span>':'<span class="meta">hasta el '+esc(new Date(x.expires_on+'T12:00:00').toLocaleDateString("es-ES",{day:"numeric",month:"short"}))+'</span>';return '<div class="card"><span class="em">🥡</span><span style="flex:1"><b>'+esc(x.recipe)+'</b><br><span class="meta">'+fmtNum(+x.servings)+(+x.servings===1?' ración':' raciones')+' · '+(x.place==='nevera'?'🧊 nevera':'❄️ congelador')+'</span><br>'+label+'</span><button class="btn small" data-act="useleft" data-id="'+x.id+'">−1</button>'+(x.place==='nevera'?'<button class="btn small" data-act="freezeleft" data-id="'+x.id+'">❄️ Congelar</button>':'')+'<button class="ghost" data-act="delleft" data-id="'+x.id+'">🗑️</button></div>';}).join('')+'</div>';
  if(S.leftadd)lh+='<div class="form"><b>Añadir sobras</b><label>Receta<select id="left-recipe">'+R.map((r,i)=>r.m==='c'?'<option value="'+i+'">'+esc(r.n)+'</option>':'').join('')+'</select></label><div class="row"><label>Raciones<select id="left-serv">'+[1,2,3,4].map(n=>'<option>'+n+'</option>').join('')+'</select></label><label>Lugar<select id="left-place"><option value="nevera">Nevera</option><option value="congelador">Congelador</option></select></label></div><div class="row"><button class="btn main" data-act="saveleft">Guardar</button><button class="btn" data-act="leftadd">Cancelar</button></div></div>';
  $("left-panel").innerHTML=lh;
  $('ing-head').innerHTML='<div class="row" style="margin-bottom:6px"><span class="count">'+S.have.length+' en la despensa</span>'+
    (S.have.length?'<button class="btn small" data-act="clearall">Vaciar</button>':'')+'<button class="btn small main" data-act="tab" data-v="ideas">Ver ideas →</button></div>';
  const q=norm(S.q),all=allIng();
  let h='',any=false;
  GORDER.forEach(g=>{
    const tot=all.filter(x=>x[2]===g),items=tot.filter(x=>!q||norm(x[1]).includes(q));
    if(!items.length)return;any=true;
    h+='<h2>'+GROUPS[g]+' <span class="meta">'+tot.filter(x=>has(x[0])).length+'/'+tot.length+'</span></h2><div class="chips">';
    items.forEach(x=>{
      const chip='<button class="chip" aria-pressed="'+has(x[0])+'" data-act="toggle" data-id="'+x[0]+'">'+esc(x[1])+'</button>';
      h+=x[4]?'<span class="cw">'+chip+'<button class="x" aria-label="Quitar" data-act="delcustom" data-id="'+x[0]+'">✕</button></span>':chip;
    });
    h+='</div>';
  });
  if(q&&!all.some(x=>norm(x[1])===q)){
    const label=esc(S.q.trim());
    if(S.adding)h+='<div class="form"><b>Añadir «'+label+'»</b><label>¿Dónde lo guardas?<select id="nc">'+GORDER.map(g=>'<option value="'+g+'">'+GROUPS[g]+'</option>').join('')+'</select></label>'+
      '<label>¿Qué es?<select id="nt"><option value="v">Verdura u hortaliza</option><option value="p">Proteína</option><option value="b">Base (arroz, pasta, pan, patata…)</option><option value="x">Otra cosa</option></select></label>'+
      '<div class="row"><button class="btn main" data-act="addcustom">Guardar</button><button class="btn" data-act="canceladd">Cancelar</button></div></div>';
    else h+='<p style="margin-top:16px"><button class="btn main" data-act="startadd">➕ Añadir «'+label+'»</button></p>';
  }else if(q&&!any)h+='<div class="empty">Nada con ese nombre.</div>';
  $('ing-list').innerHTML=h;
}
function filtersHTML(){
  const f=S.f,chip=(k,l)=>'<button class="chip" aria-pressed="'+!!f[k]+'" data-act="filter" data-v="'+k+'">'+l+'</button>';
  let h='<div class="chips" style="margin:10px 0 4px">'+[10,15,30].map(m=>'<button class="chip" aria-pressed="'+(f.tm===m)+'" data-act="ftime" data-v="'+m+'">⏱️ ≤ '+m+' min</button>').join('')+chip('p','💪 Alta en proteína')+chip('f','⭐ Favoritas')+'<button class="chip" data-act="fmore" aria-expanded="'+S.fmore+'">'+(S.fmore?'Menos filtros ▲':'Más filtros ▼')+'</button></div>';
  if(S.fmore){
    h+='<div class="chips" style="margin:0 0 4px">'+chip('b','💶 Barato')+chip('sea','🌱 De temporada')+chip('tup','🥡 Apto tupper')+chip('s','🧊 Sin nada fresco')+'</div>'+
       '<div class="chips" style="margin:0 0 4px">'+Object.keys(TYPE_LABELS).map(k=>'<button class="chip" aria-pressed="'+f.ty.includes(k)+'" data-act="ftype" data-v="'+k+'">'+TYPE_LABELS[k]+'</button>').join('')+'</div>';
  }
  const ah=hhAllergens();
  if(ah.length)h+='<p class="meta" style="margin:4px 0">🚫 Excluyendo: '+ah.map(x=>esc(ALG_LABELS[x]||x)).join(', ')+'</p>';
  return h;
}
function extraTags(r){
  let h='';
  if(r.m==='c'&&tupperOk(r))h+='<span class="tag n">🥡</span>';
  if(isCheap(r))h+='<span class="tag n">💶</span>';
  if(seasonOf(r,new Date().getMonth()+1)==='in')h+='<span class="tag ok">🌱</span>';
  const a=algHit(r);if(a.may.length)h+='<span class="tag warn">⚠️ '+a.may.map(x=>esc(ALG_LABELS[x]||x)).join(', ')+'</span>';
  return h;
}
function statusTag(r){const m=miss(r).length;return m?'<span class="tag warn">Te falta'+(m>1?'n '+m:' 1')+'</span>':'<span class="tag ok">Lo tienes todo</span>';}
function cardHTML(i){const r=R[i];return '<button class="card" data-act="open" data-i="'+i+'"><span class="em">'+r.e+'</span><span><span class="t">'+(isFav(r.n)?'⭐ ':'')+esc(r.n)+(r.custom?' <span class="tag n">mía</span>':'')+(r.edited?' <span class="tag n">✏️ editada</span>':'')+'</span><br>'+statusTag(r)+(ratingOf(r.n)?'<span class="tag n">'+starTxt(r.n)+'</span>':'')+extraTags(r)+'<span class="meta">'+r.t+' min · '+r.kc+' kcal'+(r.p?' · 💪':'')+'</span></span></button>';}
function renderIdeas(){
  let h='<div class="row"><div class="seg" role="group"><button aria-pressed="'+(S.mom==='d')+'" data-act="mom" data-v="d">Desayuno</button><button aria-pressed="'+(S.mom==='c')+'" data-act="mom" data-v="c">Comida / cena</button></div><button class="btn main" data-act="surprise">🎲 Sorpréndeme</button><button class="btn" data-act="newrec">➕ Mi receta</button><button class="btn" data-act="hist">📖 Historial</button></div>'+filtersHTML()+
    '<input class="field" id="iq" type="search" placeholder="Buscar receta o ingrediente…" value="'+esc(S.iq||'')+'" autocomplete="off" style="margin-top:12px"><div id="ideas-body"></div>';
  $('s-ideas').innerHTML=h;ideasBody();
}
function ideasBody(){
  let h='';
  if(!S.have.length)h+='<p class="note" style="margin-top:12px">Aún no hay nada en la despensa. Mientras, te enseño todas las ideas.</p>';
  const qn=norm(S.iq||''),hit=r=>!qn||norm(r.n).includes(qn)||r.req.some(x=>!isTok(x)&&IM[x]&&norm(IM[x].n).includes(qn))||r.q.some(l=>norm(String(l[2]).split('|')[0]).includes(qn));
  const idx=R.map((r,i)=>i).filter(i=>R[i].m===S.mom&&pass(R[i])&&hit(R[i]));
  idx.sort((a,b)=>miss(R[a]).length-miss(R[b]).length||R[a].t-R[b].t);
  const g0=idx.filter(i=>!miss(R[i]).length),g1=idx.filter(i=>miss(R[i]).length===1),g2=idx.filter(i=>miss(R[i]).length>1);
  if(!idx.length)h+='<div class="empty" style="margin-top:12px">Con esos filtros no hay ideas.</div>';
  if(g0.length)h+='<h2>✅ Puedes hacerlo ya ('+g0.length+')</h2><div class="cards">'+g0.map(cardHTML).join('')+'</div>';
  if(g1.length)h+='<h2>🛒 Te falta solo 1 cosa ('+g1.length+')</h2><div class="cards">'+g1.map(cardHTML).join('')+'</div>';
  if(g2.length){
    if(S.more||(!g0.length&&!g1.length))h+='<h2>Con algo más de compra ('+g2.length+')</h2><div class="cards">'+g2.map(cardHTML).join('')+'</div>';
    else h+='<p style="margin-top:14px"><button class="btn small" data-act="more">Ver '+g2.length+' más</button></p>';
  }
  $('ideas-body').innerHTML=h;
}
const TANDA={arroz:['🍚','Arroz'],pasta:['🍝','Pasta'],quinoa:['🥣','Quinoa'],cuscus:['🥣','Cuscús'],patata:['🥔','Patatas'],boniato:['🍠','Boniato'],pollo:['🍗','Pollo'],carne:['🥩','Carne picada'],lentejas:['🫘','Lentejas'],garbanzos:['🫘','Garbanzos']};
function tandaTips(kind){
  const days=planDays(kind),p=S.plans[kind];if(!days)return [];
  const today=isoToday(),occ={};
  days.forEach((row,d)=>{
    const date=addDays(p.start_date,d);if(date<today||diffDays(today,date)>6)return;
    row.forEach((i,sl)=>{if(i==null||planMeta(kind).left[d+','+sl])return;R[i].req.forEach(x=>{if(TANDA[x])(occ[x]=occ[x]||[]).push({d,sl,date});});});
  });
  const tips=[];
  Object.keys(occ).forEach(id=>{
    const list=occ[id].sort((a,b)=>a.d*2+a.sl-(b.d*2+b.sl));
    let k=0;
    while(k<list.length){
      const start=list[k],grp=[start];let j=k+1;
      while(j<list.length&&list[j].d-start.d<=3){grp.push(list[j]);j++;}
      if(grp.length>=2)tips.push({day:start.d,text:TANDA[id][0]+' <b>'+TANDA[id][1]+'</b>: prepáralo de una vez para '+grp.length+' comidas ('+grp.map(g=>new Date(g.date+'T12:00:00').toLocaleDateString('es-ES',{weekday:'short'})+' '+SLOTS[g.sl].toLowerCase()).join(', ')+') y guárdalo en la nevera.'});
      k=j;
    }
  });
  return tips.sort((a,b)=>a.day-b.day).map(t=>t.text);
}
function renderPlan(){
  const kind=S.pk,p=S.plans[kind],days=planDays(kind);
  let h='<div class="row"><div class="seg" role="group"><button aria-pressed="'+(kind==='week')+'" data-act="pk" data-v="week">Semana</button><button aria-pressed="'+(kind==='month')+'" data-act="pk" data-v="month">Mes (4 semanas)</button></div></div>'+filtersHTML();
  h+='<div class="row" style="margin:12px 0"><button class="btn main" data-act="gen">'+(days?'🔄 Generar otro':'✨ Generar '+(kind==='week'?'la semana':'el mes'))+'</button>'+
     (days?'<button class="btn" data-act="copyplan">📋 Copiar</button><button class="btn" data-act="wa">💬 WhatsApp</button><button class="btn" data-act="gotoshop">🛒 Lista de la compra</button>'+(S.members.length>1?'<button class="btn" data-act="autocook">👨‍🍳 Repartir turnos de cocina</button>':'')+'<button class="btn" data-act="savetpl">💾 Guardar como plantilla</button>':'')+'<button class="btn" data-act="tplopen">📑 Plantillas</button></div><div id="copybox"></div>'+(days?'<p class="note">🔒 mantiene una comida al generar otro menú · 👥 personas que comen (ajusta las raciones) · ⭐ se prefieren las favoritas.</p>':'');
  if(!days){h+='<div class="empty">Pulsa el botón y preparo comida y cena para '+(kind==='week'?'7':'28')+' días, compartido con tu hermana.</div>';$('s-plan').innerHTML=h;return;}
  const today=isoToday(),meta=planMeta(kind),thaw=thawTomorrow(kind);
  if(thaw)h+='<div class="tip">🧊 <b>Saca hoy del congelador</b> para mañana: '+thaw.map(esc).join('; ')+'.</div>';
  if(S.swap)h+='<div class="tip" style="position:sticky;top:64px;z-index:4">↔️ Toca la comida con la que quieres intercambiar <b>'+esc(R[days[S.swap.d][S.swap.s]]?R[days[S.swap.d][S.swap.s]].n:'')+'</b>. <button class="btn small" data-act="swapcancel">Cancelar</button></div>';
  days.forEach((row,d)=>{
    const date=addDays(p.start_date,d);
    h+='<div class="day'+(date===today?' today':'')+'"><h3>'+dayLabel(date)+(date===today?' · hoy':'')+' <span class="meta">≈ '+dayKcal(days,d)+' kcal · '+dayProt(days,d)+' g prot.</span></h3>';
    row.forEach((i,s)=>{
      h+='<div class="slot"><span class="lbl">'+SLOTS[s]+'</span>';
      if(i==null)h+='<span class="nm meta">Sin ideas con estos filtros</span>';
      else{const key=d+','+s,mark=meta.left[key],ok=!miss(R[i]).length,prefix=mark&&mark.k==='sobra'?'🥡 Sobras · ':mark&&mark.k==='extra'?'🍲 Cocinado el '+esc(dayLabel(addDays(p.start_date,+String(mark.from||'0').split(',')[0])))+' · ':'';h+='<span class="dot '+(ok?'ok':'warn')+'"></span><button class="nm" '+(S.swap?'data-act="swapto" data-d="'+d+'" data-s="'+s+'"':'data-act="open" data-i="'+i+'" data-p="'+servingsAt(kind,d,s)+'"')+'>'+(isFav(R[i].n)?'⭐ ':'')+prefix+R[i].e+' '+esc(R[i].n)+(Object.values(meta.left).some(v=>v&&v.k==='extra'&&v.from===key)?' <span class="meta">· 🍲 ×'+servingsAt(kind,d,s)+' raciones</span>':'')+(meta.cook[key]?' <span class="meta">· 👨‍🍳 '+esc(memberName(meta.cook[key]))+'</span>':'')+'</button>';}
      const locked=meta.locks.has(d+','+s);
      h+='<button class="ghost" aria-label="Personas" title="Personas que comen" data-act="people" data-d="'+d+'" data-s="'+s+'" style="width:auto;padding:0 8px;font-size:13px">👥'+peopleAt(kind,d,s)+'</button>'+
        '<button class="ghost" aria-label="'+(locked?'Desbloquear':'Bloquear')+'" data-act="lock" data-d="'+d+'" data-s="'+s+'">'+(locked?'🔒':'🔓')+'</button>'+
        '<button class="ghost" aria-label="Cambiar" data-act="reroll" data-d="'+d+'" data-s="'+s+'"'+(locked?' disabled style="opacity:.4"':'')+'>🔄</button>'+
        '<button class="ghost" aria-label="Más opciones" data-act="slotopen" data-d="'+d+'" data-s="'+s+'">⋯</button></div>';
    });
    h+='</div>';
  });
  const tips=tandaTips(kind);
  if(tips.length)h+='<h2>🍱 Preparación en tanda</h2><div class="panel"><p class="note" style="margin:0 0 6px">Para los próximos 7 días. Cocina una vez y reparte; en nevera aguanta 3-4 días (o congela).</p>'+tips.map(t=>'<p style="margin:8px 0">'+t+'</p>').join('')+'</div>';
  $('s-plan').innerHTML=h;
}
function renderShop(){
  const kind=S.shopKind,p=S.plans[kind];
  let h='<div class="row"><div class="seg" role="group"><button aria-pressed="'+(kind==='week')+'" data-act="sk" data-v="week">Semana</button><button aria-pressed="'+(kind==='month')+'" data-act="sk" data-v="month">Mes</button></div></div>';
  if(!p){h+='<div class="empty" style="margin-top:12px">Primero genera el menú en la pestaña «Menú».</div>';$('s-shop').innerHTML=h;return;}
  const c=shopping(kind),k=Object.keys(c),checked=new Set(p.checked||[]);
  h+='<h2>🛒 Lista de la compra</h2>';
  if(k.length){
    h+='<p class="note">Toca lo que ya hayas comprado. Lo ven las dos al momento.</p>';
    const grp=g=>k.filter(x=>(isTok(x)?'':(IM[x]&&IM[x].c)||'')===g).sort((a,b)=>c[b]-c[a]||nm(a).localeCompare(nm(b)));
    GORDER.concat(['']).forEach(g=>{
      const xs=grp(g);if(!xs.length)return;
      h+='<h3 style="margin:14px 0 6px;font-size:14px">'+(g?GROUPS[g]:'🍽️ Según el menú')+'</h3><div class="shop">';
      xs.forEach(x=>{
        if(isTok(x))h+='<span class="chip">'+esc(nm(x))+' <small>×'+c[x]+'</small></span>';
        else h+='<button class="chip" aria-pressed="'+checked.has(x)+'" data-act="check" data-id="'+x+'">'+esc(nm(x))+' <small>×'+c[x]+'</small></button>';
      });
      h+='</div>';
    });
    if([...checked].some(x=>k.includes(x)))h+='<p style="margin-top:16px"><button class="btn main" data-act="tostock">✅ Pasar lo comprado a la despensa</button></p>';
  }else h+='<div class="empty">No te falta nada 🎉</div>';
  const ex=planMeta(kind).extras;
  h+='<h2>➕ Otras cosas</h2><div class="row"><input class="field" id="xi" placeholder="Ej. papel de cocina, leche…" maxlength="60" autocomplete="off" style="margin:0"><button class="btn main" data-act="addextra" type="button">Añadir</button></div>';
  if(ex.length){
    h+='<div class="shop" style="margin-top:10px">'+ex.map((x,i)=>'<span class="chip" style="gap:6px"><button class="ghost" style="all:unset;cursor:pointer" aria-pressed="'+!!x.d+'" data-act="xcheck" data-i="'+i+'">'+(x.d?'<s>'+esc(x.t)+'</s>':esc(x.t))+'</button><button class="ghost" aria-label="Quitar" data-act="xdel" data-i="'+i+'" style="width:auto;padding:0 4px">✕</button></span>').join('')+'</div>';
    if(ex.some(x=>x.d))h+='<p style="margin-top:10px"><button class="btn small" data-act="xclear">Quitar las compradas</button></p>';
  }
  $('s-shop').innerHTML=h;
}

// ---------- Macros ----------
const MSLOT={desayuno:'Desayuno',comida:'Comida',cena:'Cena',otro:'Otro'};
const memberName=id=>{const m=S.members.find(x=>x.user_id===id);return m?(m.display_name||'?'):'?';};
const sumLog=(uid,from,to)=>S.log.filter(e=>e.user_id===uid&&e.day>=from&&e.day<=to).reduce((a,e)=>({kcal:a.kcal+e.kcal,protein:a.protein+e.protein,carbs:a.carbs+e.carbs,fat:a.fat+e.fat}),{kcal:0,protein:0,carbs:0,fat:0});
function menuFor(date){
  for(const kind of ['week','month']){
    const p=S.plans[kind],days=planDays(kind);if(!p||!days)continue;
    const i=diffDays(p.start_date,date);
    if(i>=0&&days[i])return days[i];
  }
  return null;
}
async function logMeal(e){
  const row=Object.assign({household_id:S.hh.id,user_id:S.user.id,day:S.mdate},e);
  const {error}=await sb.from('meal_log').insert(row).select().single();
  if(error){toast('No se pudo guardar: '+error.message);return false;}
  const {data}=await sb.from('meal_log').select('*').eq('household_id',S.hh.id).gte('day',addDays(isoToday(),-35)).order('created_at',{ascending:true});
  S.log=data||[];S.madd=false;render();return true;
}
function bar(label,val,goal,unit){
  const pct=goal?Math.min(100,Math.round(val/goal*100)):0;
  return '<div style="margin:8px 0"><div class="row" style="justify-content:space-between"><span>'+label+'</span><span class="meta"><b style="color:var(--ink)">'+val+'</b>'+(goal?' / '+goal:'')+' '+unit+'</span></div>'+
    (goal?'<div style="height:8px;border-radius:99px;background:var(--chip);overflow:hidden"><div style="height:100%;width:'+pct+'%;background:'+(val>goal*1.1?'var(--warn)':'var(--ok)')+'"></div></div>':'')+'</div>';
}
const SNACKS=[
 {n:'Skyr natural (150 g)',p:16,kc:95,c:6,f:0},
 {n:'2 huevos duros',p:12,kc:156,c:1,f:10},
 {n:'Lata de atún al natural',p:25,kc:110,c:0,f:1},
 {n:'Queso fresco batido 0 % (200 g)',p:20,kc:110,c:8,f:0},
 {n:'Pechuga de pavo en lonchas (80 g)',p:16,kc:85,c:1,f:1},
 {n:'Batido de proteína (1 scoop con agua)',p:24,kc:120,c:3,f:2},
 {n:'Edamame (100 g)',p:11,kc:120,c:9,f:5}
];
function proteinAssistant(uid,date,tot,goal){
  const rest=goal-tot.protein;
  if(rest<=0)return '<div class="panel"><b>💪 Proteína del día</b><p class="note" style="margin:6px 0 0">¡Objetivo cumplido! Llevas '+tot.protein+' g de '+goal+' g.</p></div>';
  const sn=SNACKS.map((x,i)=>({x,i})).sort((a,b)=>Math.abs(a.x.p-Math.min(rest,25))-Math.abs(b.x.p-Math.min(rest,25))).slice(0,4);
  let recs=R.map((r,i)=>i).filter(i=>R[i].m==='c'&&R[i].pr>=Math.min(rest,30)&&!algHit(R[i]).has.length).sort((a,b)=>miss(R[a]).length-miss(R[b]).length||Math.abs(R[a].pr-rest)-Math.abs(R[b].pr-rest)).slice(0,3);
  let h='<div class="panel"><b>💪 Proteína del día</b><p class="note" style="margin:6px 0">Te faltan <b>'+rest+' g</b> para tu objetivo ('+tot.protein+' / '+goal+' g).</p>';
  h+='<div class="meta" style="margin:8px 0 4px">Un extra rápido:</div><div class="chips">'+sn.map(o=>'<button class="chip" data-act="logsnack" data-i="'+o.i+'">+ '+esc(o.x.n)+' · '+o.x.p+' g</button>').join('')+'</div>';
  if(recs.length)h+='<div class="meta" style="margin:10px 0 4px">O una comida con buena proteína:</div><div class="cards">'+recs.map(i=>'<button class="card" data-act="logmenu" data-i="'+i+'" data-slot="comida"><span class="em">'+R[i].e+'</span><span><span class="t">Comí: '+esc(R[i].n)+'</span><br><span class="meta">'+R[i].pr+' g prot. · '+R[i].kc+' kcal'+(miss(R[i]).length?' · te falta algo':' · lo tienes todo')+'</span></span></button>').join('')+'</div>';
  return h+'<p class="meta" style="margin:8px 0 0">Los extras son valores medios aproximados.</p></div>';
}
function renderBody(uid){
  const rows=S.body.filter(x=>x.user_id===uid).sort((a,b)=>b.day.localeCompare(a.day)||String(b.created_at).localeCompare(String(a.created_at))),last=rows[0],prev=rows[1],f=v=>v==null?'—':String(+v).replace('.',',');
  const delta=(key)=>last&&prev&&last[key]!=null&&prev[key]!=null?'<span class="meta"> · '+(last[key]-prev[key]>=0?'▲ ':'▼ ')+Math.abs(last[key]-prev[key]).toFixed(1).replace('.',',')+'</span>':'';
  let h='<div class="panel"><b>🧍 Composición corporal de '+esc(memberName(uid))+'</b>';
  if(last){const fields=[['Peso',last.weight_kg,' kg','weight_kg'],['Altura',last.height_cm,' cm'],['Grasa',last.fat_pct,' %','fat_pct'],['Agua',last.water_pct,' %'],['Músculo',last.muscle_pct,' %','muscle_pct'],['Edad',last.age,''],['Sexo',last.sex==='h'?'Hombre':last.sex==='m'?'Mujer':null,''],['Reposo',last.bmr_kcal,' kcal'],['Actividad',last.activity,'']].filter(x=>x[1]!=null).map(x=>x[0]+': '+(typeof x[1]==='string'&&isNaN(+x[1])?x[1]:f(x[1]))+x[2]+(x[3]?delta(x[3]):''));h+='<div class="meta" style="margin-top:8px">'+esc(dayLabel(last.day))+(fields.length?'<br>'+fields.join(' \u00b7 '):'')+'</div>'; }
  else h+='<p class="note">Aún no hay mediciones de composición corporal.</p>';
  h+='<button class="btn small" data-act="bodyadd">➕ Nueva medición</button>';
  const tape=rows.find(x=>GUIDE.sites.some(s=>x[s[2]]!=null));if(tape){const keys=GUIDE.sites,idx=tapeIndices(tape),old=rows.filter(x=>x!==tape);h+='<div class="panel"><b>📏 Medidas con cinta ('+esc(dayLabel(tape.day))+')</b><div class="meta">'+keys.filter(s=>tape[s[2]]!=null).map(s=>{const p=old.find(x=>x[s[2]]!=null),v=+tape[s[2]],d=p?v-+p[s[2]]:null;return esc(s[0])+': '+String(v).replace('.',',')+' cm'+(d==null?'':' <span class="meta">'+(d>=0?'▲ ':'▼ ')+Math.abs(d).toFixed(1).replace('.',',')+'</span>');}).join(' · ')+'</div>'+idxHTML(idx)+'</div><div class="panel"><b>% de grasa por métodos</b><p>'+['Báscula: '+((rows.find(x=>x.fat_pct!=null)||{}).fat_pct==null?'':String(rows.find(x=>x.fat_pct!=null).fat_pct).replace('.',',')+' %'),'Marina EE. UU.: '+(idx.navyFat.value==null?'':String(idx.navyFat.value).replace('.',',')+' %'),'RFM: '+(idx.rfm.value==null?'':String(idx.rfm.value).replace('.',',')+' %')].filter(x=>!x.endsWith(': ')).join(' · ')+'</p><p class="meta">Son estimaciones con márgenes de error de varios puntos; compara siempre con el mismo método.</p></div>';}
  h+='<button class="btn small" data-act="tapestart">📏 Medir con cinta</button><button class="btn small" data-act="tapeguide">📖 Cómo medir</button>';
  if(S.badd){const val=(k,typ='number')=>'<input class="field" id="b-'+k+'" type="'+typ+'" value="'+esc(last&&last[k]!=null?last[k]:'')+'" style="margin:0">';h+='<div class="form"><label>Fecha'+('<input class="field" id="b-day" type="date" value="'+isoToday()+'" style="margin:0">')+'</label><div class="row">'+['weight_kg','height_cm','fat_pct','water_pct','muscle_pct','age','bmr_kcal'].map((k,i)=>'<label style="flex:1">'+['Peso kg','Altura cm','% grasa','% agua','% músculo','Edad','Metabolismo en reposo kcal'][i]+val(k)+'</label>').join('')+'</div><label>Sexo<select id="b-sex"><option value="">Sin especificar</option><option value="h"'+(last&&last.sex==='h'?' selected':'')+'>Hombre</option><option value="m"'+(last&&last.sex==='m'?' selected':'')+'>Mujer</option></select></label><label>Actividad<select id="b-activity">'+[[1.2,'Sedentario'],[1.375,'Ligera 1-3 días'],[1.55,'Moderada 3-5 días'],[1.725,'Alta 6-7 días'],[1.9,'Muy alta']].map(([n,t])=>'<option value="'+n+'"'+(last&&+last.activity===n?' selected':'')+'>'+n+' '+t+'</option>').join('')+'</select></label><div class="row"><button class="btn main" data-act="bodysave">Guardar medición</button><button class="btn" data-act="bodyadd">Cancelar</button></div></div>';}
  if(rows.length){const hist=rows.slice(0,10),plot=rows.slice(0,12).reverse(),wp=plot.filter(x=>x.weight_kg!=null),min=Math.min(...wp.map(x=>+x.weight_kg)),max=Math.max(...wp.map(x=>+x.weight_kg)),pts=wp.map((x,i)=>`${wp.length===1?150:10+i*280/(wp.length-1)},${90-(+x.weight_kg-min)/(max-min||1)*75}`).join(' '),fp=plot.filter(x=>x.fat_pct!=null),fmin=Math.min(...fp.map(x=>+x.fat_pct)),fmax=Math.max(...fp.map(x=>+x.fat_pct)),fpts=fp.map((x,i)=>`${fp.length===1?150:10+i*280/(fp.length-1)},${90-(+x.fat_pct-fmin)/(fmax-fmin||1)*75}`).join(' '),wpct=plot.filter(x=>x.waist_cm!=null),wmin=Math.min(...wpct.map(x=>+x.waist_cm)),wmax=Math.max(...wpct.map(x=>+x.waist_cm)),wpts=wpct.map((x,i)=>`${wpct.length===1?150:10+i*280/(wpct.length-1)},${90-(+x.waist_cm-wmin)/(wmax-wmin||1)*75}`).join(' ');h+='<h4>Historial</h4>'+(wp.length?'<svg viewBox="0 0 300 100" role="img" aria-label="Gráfico del peso y porcentaje de grasa"><polyline fill="none" stroke="var(--accent)" stroke-width="3" points="'+pts+'"/>'+(fp.length?'<polyline fill="none" stroke="var(--ok)" stroke-width="3" points="'+fpts+'"/>':'')+(wpct.length?'<polyline fill="none" stroke="var(--warn)" stroke-width="3" points="'+wpts+'"/>':'')+'</svg><span class="meta"><span style="color:var(--accent)">━ Peso</span>'+(fp.length?' <span style="color:var(--ok)">━ % grasa</span>':'')+(wpct.length?' <span style="color:var(--warn)">━ Cintura</span>':'')+'</span>':'')+'<div class="cards">'+hist.map(x=>'<div class="card"><span style="flex:1">'+[esc(dayLabel(x.day))].concat([[x.weight_kg,' kg'],[x.fat_pct,' % grasa'],[x.muscle_pct,' % músculo'],[x.water_pct,' % agua'],[x.waist_cm,' cm cintura']].filter(y=>y[0]!=null).map(y=>f(y[0])+y[1])).join(' · ')+'</span><button class="ghost" data-act="bodydel" data-id="'+x.id+'">🗑️</button></div>').join('')+'</div>';}
  const g=last?suggestGoals(last):null;if(g&&g.bmr){h+='<div class="tip">Metabolismo en reposo ≈ '+Math.round(g.bmr)+' kcal ('+esc(g.method)+') · Gasto diario ≈ '+Math.round(g.tdee)+' kcal</div>'+g.options.map(o=>'<div class="row"><span style="flex:1">'+o.name+': '+o.kcal+' kcal · '+(o.protein==null?'—':o.protein)+' g proteína</span><button class="btn small" data-act="usegoal" data-kcal="'+o.kcal+'" data-protein="'+(o.protein||20)+'">Usar como objetivo</button></div>').join('')+'<p class="meta">Orientativo, no sustituye a un profesional sanitario.</p>';}else h+='<p class="note">Para estimar objetivos, añade el metabolismo en reposo o peso y porcentaje de grasa; como alternativa, peso, altura, edad y sexo.</p>';
  return h+'</div>';
}
function lastBreakfast(uid,date){return S.log.filter(e=>e.user_id===uid&&e.slot==='desayuno'&&e.day<date).sort((a,b)=>b.day.localeCompare(a.day)||String(b.created_at).localeCompare(String(a.created_at)))[0];}
function breakfastPanel(uid,date){
  const mine=S.presets.filter(p=>p.user_id===uid),last=lastBreakfast(uid,date);
  let h='<div class="panel"><b>☕ Desayuno</b><p class="note" style="margin:6px 0">Cada uno lo monta a su manera: marca lo que has tomado.</p>';
  if(mine.length)h+='<div class="meta" style="margin:8px 0 4px">Mis habituales:</div><div class="cards">'+mine.map(p=>{const t=bfTotals(p.items);return '<div class="card"><button class="ghost" style="flex:1;text-align:left" data-act="bfpreset" data-id="'+p.id+'"><span class="t">☕ '+esc(p.name)+'</span><br><span class="meta">'+esc(bfName(p.items).slice(12))+' · '+t.kcal+' kcal · '+t.protein+' g prot.</span></button><button class="ghost" aria-label="Quitar habitual" data-act="bfdelpreset" data-id="'+p.id+'">🗑️</button></div>';}).join('')+'</div>';
  if(last)h+='<p style="margin:8px 0 0"><button class="btn small" data-act="bfrepeat" data-id="'+last.id+'">🔁 Repetir el último ('+esc(dayLabel(last.day))+') · '+last.kcal+' kcal</button></p>';
  h+='<p style="margin:8px 0 0"><button class="btn" data-act="bfopen">'+(S.bf?'Cerrar':'➕ Montar mi desayuno')+'</button></p>';
  if(S.bf){
    const it=S.bf.items,t=bfTotals(it);
    h+='<div class="form">'+BF_GROUPS.map((g,gi)=>'<div class="meta" style="margin:8px 0 2px">'+g[1]+' '+g[0]+'</div>'+BF_ITEMS.filter(x=>x[3]===gi).map(x=>'<div class="row" style="justify-content:space-between;margin:3px 0"><span>'+esc(x[1])+' <span class="meta">('+esc(x[2])+')</span></span><span class="row"><button class="btn small" aria-label="Quitar '+esc(x[1])+'" data-act="bfsub" data-id="'+x[0]+'">−</button><b style="min-width:24px;text-align:center">'+(it[x[0]]||0)+'</b><button class="btn small" aria-label="Añadir '+esc(x[1])+'" data-act="bfadd" data-id="'+x[0]+'">+</button></span></div>').join('')).join('')+
      '<div class="macro">'+(bfEmpty(it)?'Aún no has marcado nada':t.kcal+' kcal · '+t.protein+' g prot. · '+t.carbs+' g hid. · '+t.fat+' g gras.')+'</div>'+
      '<input class="field" id="bf-name" maxlength="40" placeholder="Nombre para guardarlo como habitual" style="margin:0" value="'+esc(S.bf.name||'')+'">'+
      '<div class="row"><button class="btn main" data-act="bflog">Registrar desayuno</button><button class="btn" data-act="bfsave">Guardar como habitual</button></div></div>';
  }
  return h+'<p class="meta" style="margin:8px 0 0">Valores medios aproximados.</p></div>';
}
function renderMac(){
  if(arguments[0]&&(S.madd||S.badd||S.bf)&&document.activeElement&&$('s-mac').contains(document.activeElement)&&document.activeElement.tagName!=='BUTTON')return;
  const date=S.mdate||isoToday(),uid=S.muser||S.user.id,mine=uid===S.user.id;
  const m=S.members.find(x=>x.user_id===uid)||{};
  const tot=sumLog(uid,date,date);
  let h='<p class="note">Cuenta aproximada de lo que come cada uno. Los valores de las recetas son estimaciones por ración, no un cálculo nutricional exacto.</p>';
  h+='<div class="row" style="justify-content:space-between;margin-bottom:10px"><button class="btn small" data-act="mday" data-v="-1">◀</button><b style="text-transform:capitalize">'+dayLabel(date)+(date===isoToday()?' · hoy':'')+'</b><button class="btn small" data-act="mday" data-v="1">▶</button></div>';
  h+='<div class="chips" style="margin-bottom:10px">'+S.members.map(x=>'<button class="chip" aria-pressed="'+(x.user_id===uid)+'" data-act="muser" data-id="'+x.user_id+'">'+esc(x.display_name||'?')+(x.user_id===S.user.id?' (yo)':'')+'</button>').join('')+'</div>';
  h+='<div class="panel"><b>Total del día de '+esc(m.display_name||'?')+'</b>'+bar('🔥 Calorías',tot.kcal,m.kcal_goal,'kcal')+bar('💪 Proteína',tot.protein,m.protein_goal,'g')+bar('🍚 Hidratos',tot.carbs,0,'g')+bar('🥑 Grasas',tot.fat,0,'g')+
    (!m.kcal_goal&&mine?'<p class="meta">Puedes fijar tus objetivos diarios en Ajustes.</p>':'')+'</div>';
  h+=renderBody(uid);
  if(S.members.length>1){
    h+='<div class="panel"><b>Comparativa del día</b>'+S.members.map(x=>{const t=sumLog(x.user_id,date,date);return '<div class="row" style="justify-content:space-between;margin-top:6px"><span>'+esc(x.display_name||'?')+'</span><span class="meta">'+t.kcal+' kcal · '+t.protein+' g prot. · '+t.carbs+' g hid. · '+t.fat+' g gras.</span></div>';}).join('')+'</div>';
  }
  const entries=S.log.filter(e=>e.user_id===uid&&e.day===date);
  if(mine&&m.protein_goal)h+=proteinAssistant(uid,date,tot,m.protein_goal);
  h+='<h2>Lo registrado</h2>';
  h+=entries.length?'<div class="cards">'+entries.map(e=>'<div class="card"><span class="em">'+(e.slot==='cena'?'🌙':e.slot==='comida'?'🍽️':e.slot==='desayuno'?'☕':'🍎')+'</span><span style="flex:1"><span class="t">'+esc(e.name)+'</span><br><span class="meta">'+MSLOT[e.slot]+(e.servings!==1?' · ×'+String(e.servings).replace('.',','):'')+' · '+e.kcal+' kcal · '+e.protein+' g prot. · '+e.carbs+' hid. · '+e.fat+' gras.</span></span>'+(mine?'<button class="ghost" aria-label="Borrar" data-act="dellog" data-id="'+e.id+'">🗑️</button>':'')+'</div>').join('')+'</div>':'<div class="empty">Nada registrado este día.</div>';
  if(mine){
    const menu=menuFor(date);
    h+=breakfastPanel(uid,date);
    h+='<h2>Añadir</h2><div class="row" style="margin-bottom:8px"><span class="meta">Ración:</span><div class="seg" role="group">'+[0.5,1,1.5,2].map(k=>'<button aria-pressed="'+(S.mserv===k)+'" data-act="mserv" data-v="'+k+'">'+fmtNum(k)+'</button>').join('')+'</div></div>';
    if(menu){
      h+='<div class="cards">';
      const planKind=['week','month'].find(k=>S.plans[k]&&diffDays(S.plans[k].start_date,date)>=0&&diffDays(S.plans[k].start_date,date)<(planDays(k)||[]).length);
      menu.forEach((i,si)=>{if(i==null)return;const r=R[i],slot=si===0?'comida':'cena',d=diffDays(S.plans[planKind].start_date,date),mark=planMeta(planKind).left[d+','+si];h+='<button class="card" data-act="logmenu" data-i="'+i+'" data-slot="'+slot+'"'+(mark&&mark.k==='sobra'?' data-left="'+esc(mark.id)+'"':'')+'><span class="em">'+r.e+'</span><span><span class="t">'+(mark&&mark.k==='sobra'?'🥡 ':'')+'Comí: '+esc(r.n)+'</span><br><span class="meta">'+MSLOT[slot]+' del menú · +'+Math.round(r.kc*S.mserv)+' kcal</span></span></button>';});
      h+='</div>';
    }else h+='<p class="note">No hay menú para este día. Puedes añadir una receta o algo a mano.</p>';
    const active=leftActive();if(active.length)h+='<h3>🥡 Comí sobras</h3><div class="cards">'+active.map(x=>{const i=byName(x.recipe),r=R[i],mac=i>=0?macrosOf(r):{kcal:0,protein:0,carbs:0,fat:0};return '<button class="card" data-act="logleft" data-id="'+x.id+'" data-i="'+i+'"><span class="em">🥡</span><span class="t">Comí sobras: '+esc(x.recipe)+' · '+Math.round(mac.kcal*S.mserv)+' kcal</span></button>';}).join('')+'</div>';
    h+='<p style="margin-top:10px"><button class="btn" data-act="madd">'+(S.madd?'Cerrar':'➕ Otra receta o algo a mano')+'</button></p>';
    if(S.madd){
      h+='<div class="form"><label>Receta <select id="m-rec"><option value="">— elegir —</option>'+R.map((r,i)=>'<option value="'+i+'">'+esc(r.e+' '+r.n)+'</option>').join('')+'</select></label>'+
        '<button class="btn main" data-act="logrecipe">Añadir esa receta</button><hr style="border:0;border-top:1px solid var(--line);width:100%">'+
        '<label>O escribe lo que has comido<input class="field" id="m-name" placeholder="Ej. Bocadillo, fruta, café con leche" maxlength="80" style="margin:0"></label>'+
        '<div class="row"><input class="field" id="m-kcal" type="number" inputmode="numeric" min="0" max="5000" placeholder="kcal" style="width:48%;margin:0"><input class="field" id="m-prot" type="number" inputmode="numeric" min="0" max="400" placeholder="Proteína g" style="width:48%;margin:0"></div>'+
        '<div class="row"><input class="field" id="m-carb" type="number" inputmode="numeric" min="0" max="800" placeholder="Hidratos g" style="width:48%;margin:0"><input class="field" id="m-fat" type="number" inputmode="numeric" min="0" max="400" placeholder="Grasas g" style="width:48%;margin:0"></div>'+
        '<div class="row"><select id="m-slot"><option value="otro">Otro</option><option value="desayuno">Desayuno</option><option value="comida">Comida</option><option value="cena">Cena</option></select><button class="btn main" data-act="logmanual">Añadir</button></div></div>';
    }
  }
  // Semana (7 días hasta la fecha elegida)
  const from=addDays(date,-6);
  h+='<h2>Últimos 7 días</h2><div class="panel"><p class="meta" style="margin:0 0 6px">Del '+dayLabel(from)+' al '+dayLabel(date)+'. Media por día registrado.</p>'+
    S.members.map(x=>{
      const t=sumLog(x.user_id,from,date),n=new Set(S.log.filter(e=>e.user_id===x.user_id&&e.day>=from&&e.day<=date).map(e=>e.day)).size;
      const a=k=>n?Math.round(t[k]/n):0;
      return '<div style="margin-top:10px"><b>'+esc(x.display_name||'?')+'</b> <span class="meta">('+n+' '+(n===1?'día':'días')+' con registro)</span><div class="meta">Total: '+t.kcal+' kcal · '+t.protein+' g prot. · '+t.carbs+' g hid. · '+t.fat+' g gras.<br>Media/día: <b style="color:var(--ink)">'+a('kcal')+' kcal</b> · '+a('protein')+' g prot. · '+a('carbs')+' g hid. · '+a('fat')+' g gras.</div></div>';
    }).join('')+'</div>';
  $('s-mac').innerHTML=h;
}
function renderSet(){
  let h='<div class="panel"><b>🎨 Tema</b><div class="themes">'+THEMES.map(t=>'<button class="theme" aria-pressed="'+(curTheme()===t[0])+'" data-act="theme" data-v="'+t[0]+'"><i style="background:'+t[2]+';--sw2:'+t[3]+'"></i>'+t[1]+'</button>').join('')+'</div></div>'+'<div class="panel"><b>🎨 Color de botones y selección</b><div class="themes">'+ACCENTS.map(t=>'<button class="theme" aria-pressed="'+(curAccent()===t[0])+'" data-act="accent" data-v="'+t[0]+'"><i style="background:'+t[2]+';--sw2:'+t[2]+'"></i>'+t[1]+'</button>').join('')+'</div></div>'+
    '<div class="panel"><b>Casa compartida</b><p class="note" style="margin:6px 0">Dile a tu hermana que cree su cuenta y se una con este código:</p><div class="row"><span class="code">'+esc(S.hh.invite_code)+'</span><button class="btn small" data-act="sharecode">Compartir</button></div>'+
    '<p class="meta" style="margin-top:8px">Miembros: '+S.members.map(m=>esc(m.display_name||'?')).join(', ')+'</p></div>';
  h+='<div class="panel"><b>🔔 Avisos del menú</b>';
  const ios=/iphone|ipad/i.test(navigator.userAgent),standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  if(!S.push.supported||(ios&&!standalone))h+='<p class="note" style="margin:6px 0">'+(ios&&!standalone?'En iPhone primero añade la app a la pantalla de inicio (Compartir → «Añadir a pantalla de inicio») y ábrela desde ahí para poder activar los avisos.':'Este navegador no admite notificaciones.')+'</p>';
  else{
    h+='<p class="note" style="margin:6px 0">Cada día recibes en este dispositivo el menú de hoy.</p><div class="row"><label>Hora: <select id="hour" class="field" style="width:auto;margin:0">'+Array.from({length:24},(_,i)=>'<option value="'+i+'"'+(i===S.push.hour?' selected':'')+'>'+String(i).padStart(2,'0')+':00</option>').join('')+'</select></label>'+
      (S.push.on?'<button class="btn danger" data-act="pushoff">Desactivar</button>':'<button class="btn main" data-act="pushon">Activar avisos</button>')+'</div>';
  }
  h+='</div>';
  h+='<div class="panel"><b>🚫 Alérgenos e intolerancias</b><p class="note" style="margin:6px 0">Las recetas que los contengan no se proponen al planificar ni en Ideas. Es orientativo: revisa siempre las etiquetas.</p><div class="chips">'+Object.keys(ALG_LABELS).map(k=>'<button class="chip" aria-pressed="'+hhAllergens().includes(k)+'" data-act="alg" data-v="'+k+'">'+ALG_LABELS[k]+'</button>').join('')+'</div></div>';
  const sd=S.hh.shop_day,sdays=[[1,'Lunes'],[2,'Martes'],[3,'Miércoles'],[4,'Jueves'],[5,'Viernes'],[6,'Sábado'],[0,'Domingo']];
  h+='<div class="panel"><b>🛒 Día de la compra</b><p class="note" style="margin:6px 0">La víspera, a la hora del aviso, recibiréis un recordatorio con lo que falta por comprar (si tenéis los avisos activados).</p><select id="shopday" class="field" style="width:auto;margin:0"><option value="">Sin recordatorio</option>'+sdays.map(x=>'<option value="'+x[0]+'"'+(sd===x[0]?' selected':'')+'>'+x[1]+'</option>').join('')+'</select></div>';
  const me=S.members.find(x=>x.user_id===S.user.id)||{};
  h+='<div class="panel"><b>🎯 Mis objetivos diarios</b><p class="note" style="margin:6px 0">Opcionales. Solo sirven para las barras de la pestaña Macros.</p><div class="row"><input class="field" id="g-kcal" type="number" inputmode="numeric" placeholder="kcal" value="'+(me.kcal_goal||'')+'" style="width:48%;margin:0"><input class="field" id="g-prot" type="number" inputmode="numeric" placeholder="Proteína g" value="'+(me.protein_goal||'')+'" style="width:48%;margin:0"></div><p style="margin-top:10px"><button class="btn" data-act="savegoals">Guardar objetivos</button></p></div>';
  h+='<div class="panel"><b>💾 Copia de seguridad</b><p class="note" style="margin:6px 0">Descarga tus recetas propias o restáuralas desde un archivo.</p><div class="row"><button class="btn" data-act="exprec">Exportar recetas</button><button class="btn" data-act="impfile">Importar recetas</button></div><input type="file" id="impf" accept="application/json,.json" hidden></div>';
  h+='<div class="panel"><b>Cuenta</b><p class="meta" style="margin:6px 0">'+esc(S.user.email)+'</p><button class="btn" data-act="logout">Cerrar sesión</button></div>';
  $('s-set').innerHTML=h;
}
function sheetInfo(r){
  const a=allergensOf(r),b=[];
  b.push(TYPE_LABELS[typeOf(r)]);
  if(isCheap(r))b.push('💶 Barato');
  if(r.m==='c'&&tupperOk(r))b.push('🥡 Apto tupper');
  if(seasonOf(r,new Date().getMonth()+1)==='in')b.push('🌱 De temporada');
  if(seasonOf(r,new Date().getMonth()+1)==='out')b.push('⚠️ Algún ingrediente fuera de temporada');
  let h='<p class="meta" style="margin:6px 0">'+b.join(' · ')+'</p>';
  if(a.has.length||a.may.length)h+='<p class="meta" style="margin:6px 0">Contiene: '+(a.has.map(x=>esc(ALG_LABELS[x]||x)).join(', ')||'—')+(a.may.length?' · Opcionalmente: '+a.may.map(x=>esc(ALG_LABELS[x]||x)).join(', '):'')+'. Orientativo: revisa siempre las etiquetas.</p>';
  return h;
}
function renderSheet(){
  const root=$('sheetroot');if(!root)return;
  if(S.sheet==null){root.innerHTML='';return;}
  const i=S.sheet,r=R[i];
  const chips=r.req.map(x=>{
    let extra='';
    if(isTok(x)&&has(x))extra=' ('+S.have.filter(h=>IM[h]&&IM[h].t===TT[x]).slice(0,3).map(h=>IM[h].n).join(', ')+')';
    return '<span class="'+(has(x)?'y':'no')+'">'+(has(x)?'✓ ':'✗ ')+esc(nm(x)+extra)+'</span>';
  }).join('');
  root.innerHTML='<div class="overlay" data-act="closesheet" data-bg="1"><div class="sheet" role="dialog" aria-modal="true"><h3>'+r.e+' '+esc(r.n)+(r.custom?' <span class="tag n">mía</span>':'')+(r.edited?' <span class="tag n">✏️ editada</span>':'')+'</h3><div class="meta">'+r.t+' min'+(ratingOf(r.n)?' · '+starTxt(r.n):'')+'</div>'+
   '<div class="ing">'+chips+'</div>'+sheetInfo(r)+'<div class="macro">≈ '+r.kc+' kcal · '+r.pr+' g de proteína por ración</div>'+
   '<h4>Ingredientes</h4><div class="row" style="margin-bottom:6px"><span class="meta">Raciones:</span><div class="seg">'+[1,2,3,4].map(k=>'<button aria-pressed="'+(S.serv===k)+'" data-act="serv" data-v="'+k+'">'+k+'</button>').join('')+'</div></div>'+
   '<ul class="q">'+r.q.map(it=>'<li>'+esc(fmtQ(it,S.serv))+'</li>').join('')+'</ul><h4>Preparación</h4><ol>'+r.s.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol>'+
   (r.k?'<div class="tip">💡 '+esc(r.k)+'</div>':'')+'<p class="meta">Calorías y proteína aproximadas por ración, sin contar opcionales.</p>'+
   '<div class="row"><button class="btn main" data-act="cook" data-i="'+i+'">👨‍🍳 Cocinar</button><button class="btn" data-act="closesheet">Cerrar</button><button class="btn" data-act="fav" data-i="'+i+'">'+(isFav(r.n)?'⭐ Quitar de favoritas':'☆ Marcar favorita')+'</button><button class="btn" data-act="other">🎲 Otra idea</button>'+
    '<button class="btn" data-act="editrec" data-i="'+i+'">✏️ Editar</button>'+(r.edited?'<button class="btn" data-act="restorerec" data-i="'+i+'">↩️ Restaurar original</button>':'')+(r.custom?'<button class="btn danger" data-act="delrec" data-i="'+i+'">🗑️ Borrar</button>':'')+'</div></div></div>';
}
// ---------- Ventanas: cocinar, historial, opciones de comida ----------
function renderModal(){
  const root=$('modalroot');if(!root)return;
  const m=S.modal;
  if(!m){root.innerHTML='';return;}
  if(m.type==='cook'){
    const r=R[m.i];if(!r){S.modal=null;root.innerHTML='';return;}
    const n=r.s.length;
    let body='';
    if(m.stage==='rate'){
      body='<h2 style="font-size:24px;text-align:center">¿Qué tal ha salido?</h2><div class="row" style="justify-content:center;gap:6px;margin:16px 0">'+[1,2,3,4,5].map(k=>'<button class="ghost" style="width:56px;height:56px;font-size:30px" aria-label="'+k+' estrellas" data-act="rate" data-v="'+k+'">'+(k<=(m.rating||0)?'★':'☆')+'</button>').join('')+'</div><p>¿Han sobrado raciones?</p><div class="seg">'+[0,1,2,3,4].map(k=>'<button data-act="leftcount" data-v="'+k+'" aria-pressed="'+(m.left===k)+'">'+k+'</button>').join('')+'</div>'+(m.left?'<p><div class="seg"><button data-act="leftplace" data-v="nevera" aria-pressed="'+(m.place==='nevera')+'">Nevera</button><button data-act="leftplace" data-v="congelador" aria-pressed="'+(m.place==='congelador')+'">Congelador</button></div></p>':'')+
        '<div class="row" style="justify-content:center"><button class="btn main" data-act="cookdone">✅ Guardar en el historial</button><button class="btn" data-act="modalclose">Salir sin guardar</button></div>';
    }else{
      body='<div class="meta" style="font-size:15px">Paso '+(m.step+1)+' de '+n+'</div><div style="height:6px;background:var(--chip);border-radius:99px;margin:6px 0 18px"><div style="height:100%;width:'+Math.round((m.step+1)/n*100)+'%;background:var(--accent);border-radius:99px"></div></div>'+
        (S.timer?'<div class="tip" style="font-size:20px">⏱ <b id="tm">'+fmtTime((S.timer.end-Date.now())/1000)+'</b> <button class="btn small" data-act="timerstop">Parar</button></div>':'')+
        '<p style="font-size:24px;line-height:1.4;margin:0 0 '+(stepSeconds(r.s[m.step])&&!S.timer?'12':'22')+'px">'+esc(r.s[m.step])+'</p>'+
        (stepSeconds(r.s[m.step])&&!S.timer?'<p style="margin:0 0 22px"><button class="btn" data-act="timer" data-s="'+stepSeconds(r.s[m.step])+'" data-l="'+esc(r.n)+'">⏱ Temporizador '+fmtTime(stepSeconds(r.s[m.step]))+'</button></p>':'')+
        '<div class="row" style="gap:10px"><button class="btn" style="flex:1;min-height:56px" data-act="cookprev"'+(m.step===0?' disabled style="opacity:.4;flex:1;min-height:56px"':'')+'>◀ Anterior</button><button class="btn main" style="flex:2;min-height:56px" data-act="cooknext">'+(m.step===n-1?'¡Listo! ✅':'Siguiente ▶')+'</button></div>'+
        '<p style="margin-top:20px"><button class="btn small" data-act="cooking">'+(m.ing?'Ocultar ingredientes':'🧺 Ver ingredientes')+'</button></p>'+
        (m.ing?'<ul class="q">'+r.q.map(it=>'<li>'+esc(fmtQ(it,m.serv))+'</li>').join('')+'</ul>':'');
    }
    root.innerHTML='<div style="position:fixed;inset:0;z-index:30;background:var(--bg);overflow:auto;padding:calc(14px + env(safe-area-inset-top)) 18px 40px"><div style="max-width:640px;margin:0 auto"><div class="row" style="justify-content:space-between;margin-bottom:12px"><b style="font-size:18px">'+r.e+' '+esc(r.n)+'</b><button class="ghost" aria-label="Cerrar" data-act="modalclose">✕</button></div>'+body+'</div></div>';
    return;
  }
  if(m.type==='tapeguide'){
    root.innerHTML='<div style="position:fixed;inset:0;z-index:30;background:var(--bg);overflow:auto;padding:calc(14px + env(safe-area-inset-top)) 18px 40px"><div class="sheet" style="margin:auto"><div class="row" style="justify-content:space-between"><h3>📖 Cómo medir</h3><button class="ghost" data-act="modalclose">✕</button></div><ul>'+GUIDE.general.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+GUIDE.sites.map(x=>'<h4>'+esc(x[0])+'</h4><p>'+esc(x[1])+'</p>').join('')+'<h4>Cómo interpretar</h4><p>IMC: bajo peso &lt;18,5; normal 18,5–24,9; sobrepeso 25–29,9; obesidad ≥30. Cintura OMS: hombres 94/102 cm y mujeres 80/88 cm (aumentado/alto). Cintura/altura: saludable &lt;0,5; riesgo aumentado 0,5–0,59; alto ≥0,6. Cintura/cadera: riesgo ≥0,90 en hombres y ≥0,85 en mujeres.</p><p class="note">Orientativo: no sustituye una valoración profesional.</p></div></div>';return;
  }
  if(m.type==='tape'){
    if(m.step===0){root.innerHTML='<div style="position:fixed;inset:0;z-index:30;background:var(--bg);overflow:auto;padding:18px"><div class="sheet" style="margin:auto"><div class="row" style="justify-content:space-between"><h3>📏 Medir con cinta · Datos básicos</h3><button class="ghost" data-act="modalclose">✕</button></div><label>Altura (cm)<input class="field" id="tape-height" inputmode="decimal" value="'+esc(m.r.height_cm||'')+'"></label><label>Peso (kg, solo si tenéis báscula)<input class="field" id="tape-weight" inputmode="decimal" value="'+esc(m.r.weight_kg||'')+'"></label><label>Sexo<select class="field" id="tape-sex"><option value="">Sin especificar</option><option value="h" '+(m.r.sex==='h'?'selected':'')+'>Hombre</option><option value="m" '+(m.r.sex==='m'?'selected':'')+'>Mujer</option></select></label><label>Edad<input class="field" id="tape-age" inputmode="numeric" value="'+esc(m.r.age||'')+'"></label><button class="btn main" data-act="tapenext">Siguiente ▶</button></div></div>';return;}
    if(m.step<=7){const s=GUIDE.sites[m.step-1],vals=m.r[s[2]]||['','',''],a=avgReadings(vals);root.innerHTML='<div style="position:fixed;inset:0;z-index:30;background:var(--bg);overflow:auto;padding:18px"><div class="sheet" style="margin:auto"><div class="row" style="justify-content:space-between"><h3>'+esc(s[0])+'</h3><button class="ghost" data-act="modalclose">✕</button></div><div class="meta">Paso '+m.step+' de 7</div><div style="height:6px;background:var(--chip);border-radius:8px"><div style="height:100%;width:'+Math.round(m.step/7*100)+'%;background:var(--accent)"></div></div><p style="font-size:21px">'+esc(s[1])+'</p><div class="row">'+[0,1,2].map((n)=>n<2||a.needThird?'<label style="flex:1">'+(n+1)+'.ª toma<input class="field tape-read" data-n="'+n+'" inputmode="decimal" value="'+esc(vals[n]||'')+'"></label>':'').join('')+'</div>'+(a.needThird?'<p class="note">Las dos tomas difieren más de 1 cm: toma una tercera</p>':'')+'<p id="tape-value">Valor: '+(a.value==null?'—':String(a.value).replace('.',',')+' cm')+'</p><div class="row"><button class="btn" data-act="tapeprev">◀ Anterior</button><button class="btn" data-act="tapeskip">Saltar esta medida</button><button class="btn main" data-act="tapenext">Siguiente ▶</button></div></div></div>';return;}
    const idx=tapeIndices(Object.assign({},m.r,Object.fromEntries(GUIDE.sites.map(s=>[s[2],avgReadings(m.r[s[2]]||[]).value]))));root.innerHTML='<div class="overlay"><div class="sheet"><h3>Resumen de medición</h3><table style="width:100%">'+GUIDE.sites.map(s=>'<tr><td>'+esc(s[0])+'</td><td>'+(avgReadings(m.r[s[2]]||[]).value==null?'—':String(avgReadings(m.r[s[2]]||[]).value).replace('.',',')+' cm')+'</td></tr>').join('')+'</table><h4>Índices</h4>'+idxHTML(idx)+'<label>Notas<textarea class="field" id="tape-notes" maxlength="300"></textarea></label><div class="row"><button class="btn" data-act="tapeprev">◀ Anterior</button><button class="btn main" data-act="tapesave">💾 Guardar medición</button></div><button class="btn" data-act="modalclose">Cerrar</button></div></div>';return;
  }
  if(m.type==='hist'){
    const rows=S.cooked.slice(0,40);
    root.innerHTML='<div class="overlay" data-act="modalclose" data-bg="1"><div class="sheet"><h3>📖 Historial</h3><p class="note">Lo que habéis cocinado y cómo ha salido.</p>'+
      (rows.length?'<div class="cards">'+rows.map(c=>'<div class="card"><span class="em">🍽️</span><span style="flex:1"><span class="t">'+esc(c.recipe)+'</span><br><span class="meta">'+esc(dayLabel(c.day))+' · '+esc(memberName(c.user_id))+(c.rating?' · '+'★'.repeat(c.rating)+'☆'.repeat(5-c.rating):'')+'</span></span>'+(c.user_id===S.user.id?'<button class="ghost" aria-label="Borrar" data-act="delcooked" data-id="'+c.id+'">🗑️</button>':'')+'</div>').join('')+'</div>':'<div class="empty">Aún no habéis marcado nada como cocinado. Abre una receta y pulsa «Cocinar».</div>')+
      '<p style="margin-top:14px"><button class="btn main" data-act="modalclose">Cerrar</button></p></div></div>';
    return;
  }
  if(m.type==='slot'){
    const kind=S.pk,days=planDays(kind),i=days&&days[m.d]&&days[m.d][m.s],meta=planMeta(kind),key=m.d+','+m.s,cook=meta.cook[key]||'';
    const mark=meta.left[key],active=leftActive(),free=[];if(i!=null&&!mark){for(let z=m.d*2+m.s+1;z<days.length*2&&free.length<4;z++){const d=Math.floor(z/2),s=z%2;if(!meta.locks.has(d+','+s))free.push({d,s});}}
    root.innerHTML='<div class="overlay" data-act="modalclose" data-bg="1"><div class="sheet"><h3>'+(i!=null?R[i].e+' '+esc(R[i].n):'Comida')+'</h3><div class="meta">'+SLOTS[m.s]+' · '+esc(dayLabel(addDays(S.plans[kind].start_date,m.d)))+'</div>'+
      '<div class="cards" style="margin-top:12px">'+
      '<button class="card" data-act="slotchoose"><span class="em">🔎</span><span class="t">Elegir plato…</span></button>'+
      '<button class="card" data-act="swapstart"><span class="em">↔️</span><span class="t">Mover o intercambiar con otra comida</span></button>'+
      (i!=null?'<button class="card" data-act="open" data-i="'+i+'" data-p="'+servingsAt(kind,m.d,m.s)+'"><span class="em">📖</span><span class="t">Ver la receta</span></button>':'')+
      (active.length?'<h4>🥡 Poner sobras aquí</h4>'+active.map(x=>'<button class="card" data-act="putleft" data-id="'+x.id+'"><span class="em">🥡</span><span class="t">'+esc(x.recipe)+' · '+fmtNum(+x.servings)+(+x.servings===1?' ración':' raciones')+'</span></button>').join(''):'')+
      (free.length?'<h4>🍲 Cocinar de más para otra comida</h4>'+free.map(x=>'<button class="card" data-act="extra" data-d="'+x.d+'" data-s="'+x.s+'"><span class="t">'+esc(dayLabel(addDays(S.plans[kind].start_date,x.d)))+' · '+SLOTS[x.s]+'</span></button>').join(''):'')+
      (mark?'<button class="btn" data-act="unmarkleft">Quitar marca de sobras</button>':'')+'</div>'+
      '<h4>👨‍🍳 ¿Quién cocina?</h4><div class="chips"><button class="chip" aria-pressed="'+(!cook)+'" data-act="setcook" data-id="">Nadie asignado</button>'+S.members.map(x=>'<button class="chip" aria-pressed="'+(cook===x.user_id)+'" data-act="setcook" data-id="'+x.user_id+'">'+esc(x.display_name||'?')+'</button>').join('')+'</div>'+
      '<p style="margin-top:14px"><button class="btn main" data-act="modalclose">Cerrar</button></p></div></div>';
    return;
  }
  if(m.type==='tpl'){
    root.innerHTML='<div class="overlay" data-act="modalclose" data-bg="1"><div class="sheet"><h3>📑 Plantillas de menú</h3><p class="note">Se aplican a '+(S.pk==='week'?'la semana':'el mes')+' empezando hoy.</p>'+
      (S.tpls.length?'<div class="cards">'+S.tpls.map(t=>'<div class="card"><span class="em">📑</span><span style="flex:1"><span class="t">'+esc(t.name)+'</span><br><span class="meta">'+((t.days&&t.days.days)||[]).length+' días</span></span><button class="btn small main" data-act="tpluse" data-id="'+t.id+'">Usar</button><button class="ghost" aria-label="Borrar" data-act="tpldel" data-id="'+t.id+'">🗑️</button></div>').join('')+'</div>':'<div class="empty">Aún no hay plantillas. Genera un menú que te guste y pulsa «Guardar como plantilla».</div>')+
      '<p style="margin-top:14px"><button class="btn main" data-act="modalclose">Cerrar</button></p></div></div>';
    return;
  }
  if(m.type==='choose'){
    const q=norm(m.q||'');
    const list=R.map((r,i)=>i).filter(i=>R[i].m==='c'&&(!q||norm(R[i].n).includes(q))).sort((a,b)=>miss(R[a]).length-miss(R[b]).length||R[a].t-R[b].t).slice(0,60);
    root.innerHTML='<div class="overlay" data-act="modalclose" data-bg="1"><div class="sheet"><h3>Elegir plato</h3><input class="field" id="ch-q" type="search" placeholder="Buscar receta…" value="'+esc(m.q||'')+'" autocomplete="off"><div class="cards" id="ch-list">'+
      list.map(i=>'<button class="card" data-act="pickrec" data-i="'+i+'"><span class="em">'+R[i].e+'</span><span><span class="t">'+(isFav(R[i].n)?'⭐ ':'')+esc(R[i].n)+'</span><br>'+statusTag(R[i])+(algHit(R[i]).has.length?'<span class="tag warn">⚠️ '+algHit(R[i]).has.map(x=>esc(ALG_LABELS[x]||x)).join(', ')+'</span>':'')+'<span class="meta">'+R[i].t+' min · '+R[i].kc+' kcal</span></span></button>').join('')+'</div><p style="margin-top:14px"><button class="btn" data-act="modalclose">Cancelar</button></p></div></div>';
    return;
  }
}
function renderChooseList(){
  const m=S.modal;if(!m||m.type!=='choose')return;
  const q=norm(m.q||'');
  const list=R.map((r,i)=>i).filter(i=>R[i].m==='c'&&(!q||norm(R[i].n).includes(q))).sort((a,b)=>miss(R[a]).length-miss(R[b]).length||R[a].t-R[b].t).slice(0,60);
  $('ch-list').innerHTML=list.map(i=>'<button class="card" data-act="pickrec" data-i="'+i+'"><span class="em">'+R[i].e+'</span><span><span class="t">'+(isFav(R[i].n)?'⭐ ':'')+esc(R[i].n)+'</span><br>'+statusTag(R[i])+'<span class="meta">'+R[i].t+' min · '+R[i].kc+' kcal</span></span></button>').join('');
}
// ---------- Editor de recetas propias ----------
const qLine=it=>{const [n,u,name]=it,nn=String(name).split('|')[0];return n?(String(n).replace('.',',')+' '+(u&&u!=='ud'?u+' ':'')+nn):nn;};
function openEditor(r){
  S.ed=r?{rid:r.rid||null,base:!r.custom?r.n:null,name:r.n,e:r.e,t:r.t,req:r.req.filter(x=>!isTok(x)),q:r.q.map(qLine).join('\n'),s:r.s.join('\n'),kc:r.kc,pr:r.pr,carbs:macrosOf(r).carbs,fat:macrosOf(r).fat,k:r.k||'',rf:''}
    :{rid:null,name:'',e:'🍽️',t:20,req:[],q:'',s:'',kc:'',pr:'',carbs:'',fat:'',k:'',rf:''};
  renderEditor();
}
function renderEdChips(){
  const box=$('ed-chips');if(!box||!S.ed)return;
  const f=norm(S.ed.rf||''),all=allIng();
  const list=all.filter(x=>S.ed.req.includes(x[0])||!f||norm(x[1]).includes(f));
  list.sort((a,b)=>(S.ed.req.includes(b[0])?1:0)-(S.ed.req.includes(a[0])?1:0));
  box.innerHTML=list.map(x=>'<button type="button" class="chip" aria-pressed="'+S.ed.req.includes(x[0])+'" data-act="edtoggle" data-id="'+x[0]+'">'+esc(x[1])+'</button>').join('');
}
function renderEditor(){
  const root=$('editroot');if(!root)return;
  const e=S.ed;
  if(!e){root.innerHTML='';return;}
  const inp=(id,ph,v,extra)=>'<input class="field" id="e-'+id+'" placeholder="'+ph+'" value="'+esc(v)+'" '+(extra||'')+' style="margin:0">';
  root.innerHTML='<div class="overlay"><div class="sheet" role="dialog" aria-modal="true"><h3>'+(e.rid?'Editar receta':'Nueva receta')+'</h3>'+
   '<div class="form" style="border:0;padding:0;margin-top:8px">'+
   (!e.rid&&!e.base?'<label>Importar desde un enlace (opcional)<div class="row">'+inp('url','https://…',e.url||'','type="url" inputmode="url" autocomplete="off"')+'<button class="btn" data-act="impurl" type="button"'+(e.imp?' disabled':'')+'>'+(e.imp?'Importando…':'Importar')+'</button></div></label>':'')+
    '<label>Nombre'+inp('name','Ej. Lentejas de la abuela',e.name,'maxlength="80"'+(e.base?' disabled':'') )+'</label>'+(e.base?'<p class="meta">El nombre de las recetas de serie no se cambia (se usa en menús e historial).</p>':'')+
   '<div class="row"><label style="flex:1">Emoji'+inp('e','🍽️',e.e,'maxlength="4"')+'</label><label style="flex:1">Minutos'+inp('t','20',e.t,'type="number" inputmode="numeric" min="1" max="240"')+'</label></div>'+
   '<label>Ingredientes principales (los que cuentan para la lista de la compra)'+inp('rf','Buscar ingrediente…',e.rf||'')+'</label><div class="chips" id="ed-chips" style="max-height:170px;overflow:auto"></div>'+
   '<label>Ingredientes para 1 ración (uno por línea)<textarea class="field" id="e-q" rows="5" placeholder="200 g garbanzos&#10;1 cebolla&#10;2 cda aceite de oliva" style="margin:0">'+esc(e.q)+'</textarea></label>'+
   '<label>Pasos (uno por línea)<textarea class="field" id="e-s" rows="5" placeholder="Sofríe la cebolla…&#10;Añade los garbanzos…" style="margin:0">'+esc(e.s)+'</textarea></label>'+
   '<b>Macros por ración (aproximados)</b><div class="row">'+
   '<label style="flex:1">kcal'+inp('kc','0',e.kc,'type="number" inputmode="numeric" min="0" max="3000"')+'</label><label style="flex:1">Proteína g'+inp('pr','0',e.pr,'type="number" inputmode="numeric" min="0" max="300"')+'</label></div><div class="row">'+
   '<label style="flex:1">Hidratos g'+inp('carbs','0',e.carbs,'type="number" inputmode="numeric" min="0" max="500"')+'</label><label style="flex:1">Grasas g'+inp('fat','0',e.fat,'type="number" inputmode="numeric" min="0" max="300"')+'</label></div>'+
   '<label>Truco (opcional)'+inp('k','',e.k,'maxlength="200"')+'</label>'+
   '<div class="row"><button class="btn main" data-act="saverec" type="button">Guardar receta</button><button class="btn" data-act="closeed" type="button">Cancelar</button></div></div></div></div>';
  renderEdChips();
}
async function importRecipeUrl(){
  const e=S.ed;if(!e||e.imp)return;
  const url=String(e.url||'').trim();
  if(!/^https?:\/\//i.test(url)){toast('Pega un enlace que empiece por http');return;}
  e.imp=true;renderEditor();
  try{
    const {data,error}=await sb.functions.invoke('import-recipe',{body:{url}});
    if(S.ed!==e)return;
    let msg=data&&data.error;
    if(error&&!msg){try{msg=(await error.context.json()).error;}catch(_){}}
    if(error||!data||!data.recipe){toast(msg||'No se pudo importar la receta');return;}
    const r=data.recipe,n=v=>v==null?'':Math.round(v);
    if(!String(e.name||'').trim())e.name=String(r.name||'').slice(0,80);
    if(r.minutes)e.t=Math.min(240,r.minutes);
    e.q=r.ingredients.join('\n');e.s=r.steps.join('\n');
    e.kc=n(r.kcal);e.pr=n(r.protein);e.carbs=n(r.carbs);e.fat=n(r.fat);
    toast(r.complete?(r.servings>1?'Importada. Es para '+r.servings+' raciones: ajusta las cantidades a 1':'Receta importada. Revísala y elige los ingredientes principales'):'Importada incompleta: faltan ingredientes o pasos');
  }catch(err){toast('No se pudo importar la receta');}
  finally{if(S.ed===e){e.imp=false;renderEditor();}}
}
function exportRecipes(){
  if(!S.crecipes.length){toast('No tienes recetas propias que exportar');return;}
  const out={app:'comidas',v:1,recipes:S.crecipes.map(r=>({name:r.name,data:r.data}))};
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,1)],{type:'application/json'}));
  a.download='recetas-'+isoToday()+'.json';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function importRecipesFile(file){
  let j;try{j=JSON.parse(await file.text());}catch(_){toast('El archivo no es válido');return;}
  const list=j&&j.app==='comidas'&&Array.isArray(j.recipes)?j.recipes:null;
  if(!list){toast('No parece una copia de Comidas');return;}
  const have=new Set(R.map(r=>r.n)),rows=[];
  list.slice(0,200).forEach(x=>{
    const name=String(x&&x.name||'').trim().slice(0,80),d=x&&x.data;
    if(!name||!d||typeof d!=='object'||!Array.isArray(d.q)||!Array.isArray(d.s)||d.base||have.has(name))return;
    have.add(name);rows.push({household_id:S.hh.id,created_by:S.user.id,name,data:d});
  });
  if(!rows.length){toast('No hay recetas nuevas que importar');return;}
  const {error}=await sb.from('custom_recipes').insert(rows);
  if(error){toast('No se pudo importar: '+error.message);return;}
  const {data}=await sb.from('custom_recipes').select('*').eq('household_id',S.hh.id).order('created_at',{ascending:true});
  S.crecipes=data||[];buildRecipes();render(true);toast('Importadas '+rows.length+' recetas');
}
async function renameRecipeReferences(oldName,newName){
  for(const kind of ['week','month']){
    const p=S.plans[kind];if(!p||!p.plan||!Array.isArray(p.plan.days))continue;
    p.plan.days=p.plan.days.map(day=>Array.isArray(day)?day.map(v=>v===oldName?newName:v):day);
    const {error}=await sb.from('meal_plans').update({plan:p.plan,updated_at:new Date().toISOString()}).eq('id',p.id);
    if(error)toast('No se pudo actualizar el menú ('+kind+'): '+error.message);
  }
  for(const table of ['cooked_log','leftovers']){
    const {error}=await sb.from(table).update({recipe:newName}).eq('household_id',S.hh.id).eq('recipe',oldName);
    if(error)toast('No se pudieron actualizar '+(table==='cooked_log'?'el historial':'las sobras')+': '+error.message);
  }
}
async function saveRecipe(){
  const e=S.ed;if(!e)return;
  const name=String(e.name||'').trim().slice(0,80);
  if(!e.base&&!name){toast('Ponle un nombre');return;}
  if(!e.base&&R.some(r=>r.n===name&&r.rid!==e.rid)){toast('Ya hay una receta con ese nombre');return;}
  const num=(v,max)=>Math.min(max,Math.max(0,Math.round(+v)||0));
  const lines=t=>String(t||'').split('\n').map(x=>x.trim()).filter(Boolean).slice(0,40);
  const data={e:(String(e.e||'').trim()||'🍽️').slice(0,4),t:Math.max(1,num(e.t,240)),req:e.req.slice(0,30),q:lines(e.q),s:lines(e.s),kc:num(e.kc,3000),pr:num(e.pr,300),carbs:num(e.carbs,500),fat:num(e.fat,300),k:String(e.k||'').slice(0,200)};
  if(!data.q.length||!data.s.length){toast('Añade ingredientes y pasos');return;}
  if(e.base)data.base=e.base;
  const oldName=e.rid&&!e.base?(S.crecipes.find(x=>x.id===e.rid)||{}).name:null;
  const res=e.rid?await sb.from('custom_recipes').update({name:e.base||name,data}).eq('id',e.rid):await sb.from('custom_recipes').insert({household_id:S.hh.id,created_by:S.user.id,name:e.base||name,data});
  if(res.error){toast('No se pudo guardar: '+res.error.message);return;}
  if(oldName&&oldName!==name)await renameRecipeReferences(oldName,name);
  const {data:rows}=await sb.from('custom_recipes').select('*').eq('household_id',S.hh.id).order('created_at',{ascending:true});
  S.crecipes=rows||[];buildRecipes();S.ed=null;renderEditor();render();toast('Receta guardada');
}
function candidates(type,exclude){
  const idx=R.map((r,i)=>i).filter(i=>R[i].m===type&&pass(R[i])&&i!==exclude);
  let p=idx.filter(i=>!miss(R[i]).length);if(!p.length)p=idx.filter(i=>miss(R[i]).length===1);if(!p.length)p=idx;
  return p;
}

// ---------- Acciones ----------
const A={
  tab:d=>{S.tab=d.v;window.scrollTo(0,0);render();},
  toggle:d=>{const i=S.have.indexOf(d.id);i>=0?S.have.splice(i,1):S.have.push(d.id);savePantry();render(true);},
  leftadd:()=>{S.leftadd=!S.leftadd;render(true);},
  saveleft:async()=>{const r=R[+$('left-recipe').value];const x=await addLeftover(r.n,+$('left-serv').value,$('left-place').value);if(x){S.leftadd=false;toast('Sobras guardadas');render(true);}},
  useleft:async d=>{await useLeftover(d.id,1);render(true);},
  freezeleft:async d=>{const {error}=await sb.from('leftovers').update({place:'congelador',expires_on:addDays(isoToday(),90)}).eq('id',d.id);if(error)toast('No se pudo congelar: '+error.message);else{const x=S.leftovers.find(l=>l.id===d.id);if(x){x.place='congelador';x.expires_on=addDays(isoToday(),90);}render(true);}},
  delleft:async d=>{const {error}=await sb.from('leftovers').delete().eq('id',d.id);if(error)toast('No se pudo borrar: '+error.message);else{S.leftovers=S.leftovers.filter(x=>x.id!==d.id);render(true);}},
  clearall:()=>{S.have=[];savePantry();render(true);},
  startadd:()=>{S.adding=true;render(true);},
  canceladd:()=>{S.adding=false;render(true);},
  addcustom:()=>{
    let name=S.q.replace(/\s+/g,' ').trim().slice(0,40);if(!name)return;
    name=name.charAt(0).toUpperCase()+name.slice(1);
    const c=$('nc').value,t=$('nt').value,ex=allIng().find(x=>norm(x[1])===norm(name));
    if(ex){if(!has(ex[0]))S.have.push(ex[0]);}
    else{const id='u_'+Date.now().toString(36)+Math.floor(Math.random()*1000);S.custom.push({id,n:name,c,t});S.have.push(id);}
    S.adding=false;S.q='';$('q').value='';rebuildIM();savePantry();render(true);
  },
  delcustom:d=>{S.custom=S.custom.filter(c=>c.id!==d.id);rebuildIM();savePantry();render(true);},
  filter:d=>{S.f[d.v]=S.f[d.v]?0:1;localLocal();render();},
  mom:d=>{S.mom=d.v;localLocal();render();},
  more:()=>{S.more=true;render();},
  surprise:()=>{const p=candidates(S.mom,-1);if(p.length){S.serv=1;S.sheet=p[Math.floor(Math.random()*p.length)];render();}},
  open:d=>{if(S.modal&&S.modal.type!=='cook'){S.modal=null;renderModal();}S.serv=+d.p>=1?+d.p:1;S.sheet=+d.i;render();},
  people:d=>cyclePeople(S.pk,+d.d,+d.s),
  lock:d=>toggleLock(S.pk,+d.d,+d.s),
  fav:d=>{const n=R[+d.i].n,k=S.favs.indexOf(n);k>=0?S.favs.splice(k,1):S.favs.push(n);savePantry();render();},
  newrec:()=>{openEditor(null);},
  editrec:d=>{S.sheet=null;openEditor(R[+d.i]);},
  restorerec:async d=>{const r=R[+d.i];if(!r||!r.edited||!confirm('\u00bfRestaurar \u00ab'+r.n+'\u00bb a su receta original?'))return;const {error}=await sb.from('custom_recipes').delete().eq('id',r.rid);if(error){toast('No se pudo restaurar: '+error.message);return;}S.crecipes=S.crecipes.filter(x=>x.id!==r.rid);const {data}=await sb.from('custom_recipes').select('*').eq('household_id',S.hh.id).order('created_at',{ascending:true});S.crecipes=data||[];buildRecipes();S.sheet=null;render();},
  delrec:async d=>{const r=R[+d.i];if(!r||!r.custom)return;if(!confirm('¿Borrar «'+r.n+'»?'))return;await sb.from('custom_recipes').delete().eq('id',r.rid);S.crecipes=S.crecipes.filter(x=>x.id!==r.rid);S.sheet=null;buildRecipes();render();},
  closeed:()=>{S.ed=null;renderEditor();},
  impurl:importRecipeUrl,
  addextra:()=>{const t=String(($('xi')||{}).value||'').trim().slice(0,60);if(!t)return;const ex=planMeta(S.shopKind).extras;if(ex.some(x=>norm(x.t)===norm(t)&&!x.d)){toast('Ya está en la lista');return;}saveExtras(ex.concat([{t,d:0}]));},
  xcheck:d=>{const ex=planMeta(S.shopKind).extras;if(!ex[+d.i])return;ex[+d.i]={t:ex[+d.i].t,d:ex[+d.i].d?0:1};saveExtras(ex);},
  xdel:d=>{const ex=planMeta(S.shopKind).extras;ex.splice(+d.i,1);saveExtras(ex);},
  xclear:()=>saveExtras(planMeta(S.shopKind).extras.filter(x=>!x.d)),
  timer:d=>startTimer(+d.s,d.l),
  timerstop:()=>stopTimer(),
  exprec:exportRecipes,
  impfile:()=>$('impf').click(),
  edtoggle:d=>{const k=S.ed.req.indexOf(d.id);k>=0?S.ed.req.splice(k,1):S.ed.req.push(d.id);renderEdChips();},
  saverec:saveRecipe,

  closesheet:(d,e,t)=>{if(d.bg&&e.target!==t)return;animClose('sheetroot',()=>{S.sheet=null;render();});},
  serv:d=>{S.serv=+d.v;render();},
  other:()=>{const p=candidates(R[S.sheet].m,S.sheet);if(p.length){S.sheet=p[Math.floor(Math.random()*p.length)];render();}},
  mday:d=>{const t=addDays(S.mdate||isoToday(),+d.v);if(t>isoToday()&&+d.v>0)return;S.mdate=t;S.madd=false;render();},
  muser:d=>{S.muser=d.id;S.madd=false;render();},
  mserv:d=>{S.mserv=+d.v;render();},
  madd:()=>{S.madd=!S.madd;render();},
  bodyadd:()=>{S.badd=!S.badd;render();},
  bodysave:async()=>{const fields=['weight_kg','height_cm','fat_pct','water_pct','muscle_pct','age','bmr_kcal'],ranges={weight_kg:[20,400],height_cm:[80,250],fat_pct:[1,75],water_pct:[20,80],muscle_pct:[10,90],age:[10,120],bmr_kcal:[500,5000]},labels={weight_kg:'peso',height_cm:'altura',fat_pct:'% de grasa',water_pct:'% de agua',muscle_pct:'% de músculo',age:'edad',bmr_kcal:'metabolismo en reposo'},row={household_id:S.hh.id,user_id:S.muser||S.user.id,day:$('b-day').value,sex:$('b-sex').value||null,activity:+$('b-activity').value,created_by:S.user.id};for(const k of fields){const raw=$('b-'+k).value;if(raw===''){row[k]=null;continue;}const v=Number(raw);if(!Number.isFinite(v)||v<ranges[k][0]||v>ranges[k][1]||(k==='age'&&!Number.isInteger(v))||(k==='bmr_kcal'&&!Number.isInteger(v))){toast('Revisa '+labels[k]+' (entre '+ranges[k][0]+' y '+ranges[k][1]+')');return;}row[k]=v;}if(!row.day||row.activity<1.1||row.activity>2.5){toast('Revisa la fecha y la actividad');return;}const {error}=await sb.from('body_metrics').insert(row);if(error){toast('No se pudo guardar: '+error.message);return;}const {data}=await sb.from('body_metrics').select('*').eq('household_id',S.hh.id).order('day',{ascending:false}).order('created_at',{ascending:false}).limit(500);S.body=data||[];S.badd=false;render();},
  bodydel:async d=>{const {error}=await sb.from('body_metrics').delete().eq('id',d.id);if(error){toast('No se pudo borrar: '+error.message);return;}S.body=S.body.filter(x=>x.id!==d.id);render();},
  tapestart:()=>{const last=S.body.filter(x=>x.user_id===S.muser).sort((a,b)=>b.day.localeCompare(a.day))[0]||{};S.modal={type:'tape',uid:S.muser,step:0,r:{height_cm:last.height_cm||'',weight_kg:last.weight_kg||'',sex:last.sex||'',age:last.age||''},extra:{}};renderModal();},
  tapeguide:()=>{S.modal={type:'tapeguide'};renderModal();},
  tapenext:()=>{const m=S.modal;if(m.step===0){m.r.height_cm=$('tape-height').value;m.r.weight_kg=$('tape-weight').value;m.r.sex=$('tape-sex').value;m.r.age=$('tape-age').value;}if(m.step<8)m.step++;renderModal();},
  tapeprev:()=>{if(S.modal.step>0)S.modal.step--;renderModal();},
  tapeskip:()=>{const s=GUIDE.sites[S.modal.step-1];S.modal.r[s[2]]=[];S.modal.step++;renderModal();},
  tapesave:async()=>{const m=S.modal,fields=Object.fromEntries(GUIDE.sites.map(s=>[s[2],avgReadings(m.r[s[2]]||[]).value])),ranges={neck_cm:[20,70],waist_cm:[40,200],hip_cm:[50,200],arm_cm:[15,70],arm_flexed_cm:[15,75],thigh_cm:[25,100],calf_cm:[20,70]};for(const [k,v] of Object.entries(fields)){if(v!=null&&(v<ranges[k][0]||v>ranges[k][1])){toast('Revisa '+k+' (entre '+ranges[k][0]+' y '+ranges[k][1]+' cm)');return;}}const num=v=>v==null||v===''?null:Number(String(v).replace(',','.')),row={household_id:S.hh.id,user_id:m.uid,day:isoToday(),height_cm:num(m.r.height_cm),weight_kg:num(m.r.weight_kg),sex:m.r.sex||null,age:num(m.r.age),...fields,notes:$('tape-notes').value.slice(0,300),activity:(S.body.find(x=>x.user_id===m.uid)||{}).activity||null,created_by:S.user.id};if(row.height_cm!=null&&(row.height_cm<80||row.height_cm>250)){toast('Revisa altura (entre 80 y 250 cm)');return;}if(row.weight_kg!=null&&(row.weight_kg<20||row.weight_kg>400)){toast('Revisa peso (entre 20 y 400 kg)');return;}const {error}=await sb.from('body_metrics').insert(row);if(error){toast('No se pudo guardar: '+error.message);return;}const {data}=await sb.from('body_metrics').select('*').eq('household_id',S.hh.id).order('day',{ascending:false}).order('created_at',{ascending:false}).limit(500);S.body=data||[];S.modal=null;renderModal();render();toast('Medición guardada');},
  tapeguideclose:()=>{S.modal=null;renderModal();},
  usegoal:async d=>{const {error}=await sb.rpc('set_member_goals',{p_user:S.muser,p_kcal:+d.kcal,p_protein:+d.protein});if(error){toast('No se pudieron guardar los objetivos: '+error.message);return;}const {data}=await sb.from('household_members').select('user_id,display_name,kcal_goal,protein_goal').eq('household_id',S.hh.id);S.members=data||[];render();toast('Objetivos guardados');},
  logmenu:async d=>{const r=R[+d.i],m=macrosOf(r),k=S.mserv,ok=await logMeal({slot:d.slot,name:r.n,servings:k,kcal:Math.round(m.kcal*k),protein:Math.round(m.protein*k),carbs:Math.round(m.carbs*k),fat:Math.round(m.fat*k)});if(ok&&d.left)await useLeftover(d.left,k);},
  logleft:async d=>{const r=R[+d.i],x=S.leftovers.find(l=>l.id===d.id);if(!x||!r)return;const m=macrosOf(r),k=S.mserv,slot=new Date().getHours()<17?'comida':'cena',ok=await logMeal({slot,name:'Sobras: '+r.n,servings:k,kcal:Math.round(m.kcal*k),protein:Math.round(m.protein*k),carbs:Math.round(m.carbs*k),fat:Math.round(m.fat*k)});if(ok)await useLeftover(d.id,k);render();},
  logrecipe:()=>{const v=$('m-rec').value;if(v==='')return;const r=R[+v],m=macrosOf(r),k=S.mserv;logMeal({slot:r.m==='d'?'otro':'comida',name:r.n,servings:k,kcal:Math.round(m.kcal*k),protein:Math.round(m.protein*k),carbs:Math.round(m.carbs*k),fat:Math.round(m.fat*k)});},
  logmanual:()=>{
    const name=$('m-name').value.trim().slice(0,80);if(!name){toast('Escribe qué has comido');return;}
    const n=id=>Math.max(0,Math.round(+$(id).value||0));
    logMeal({slot:$('m-slot').value,name,servings:1,kcal:Math.min(5000,n('m-kcal')),protein:Math.min(400,n('m-prot')),carbs:Math.min(800,n('m-carb')),fat:Math.min(400,n('m-fat'))});
  },
  dellog:async d=>{await sb.from('meal_log').delete().eq('id',d.id);S.log=S.log.filter(e=>e.id!==d.id);render();},
  savegoals:async()=>{
    const k=Math.round(+$('g-kcal').value)||null,p=Math.round(+$('g-prot').value)||null;
    const {error}=await sb.from('household_members').update({kcal_goal:k,protein_goal:p}).eq('household_id',S.hh.id).eq('user_id',S.user.id);
    if(error){toast('No se pudo guardar: '+error.message);return;}
    const me=S.members.find(x=>x.user_id===S.user.id);if(me){me.kcal_goal=k;me.protein_goal=p;}
    toast('Objetivos guardados');render();
  },
  cook:d=>{S.sheet=null;S.modal={type:'cook',i:+d.i,step:0,serv:S.serv,ing:false,stage:'steps',rating:0,left:0,place:'nevera'};lockScreen();renderModal();render();},
  cookprev:()=>{if(S.modal.step>0){S.modal.step--;renderModal();}},
  cooknext:()=>{const r=R[S.modal.i];if(S.modal.step<r.s.length-1)S.modal.step++;else S.modal.stage='rate';renderModal();window.scrollTo(0,0);},
  cooking:()=>{S.modal.ing=!S.modal.ing;renderModal();},
  rate:d=>{S.modal.rating=+d.v;renderModal();},
  leftcount:d=>{S.modal.left=+d.v;renderModal();},
  leftplace:d=>{S.modal.place=d.v;renderModal();},
  cookdone:async()=>{const r=R[S.modal.i],m=S.modal;if(await saveCooked(r.n,m.rating)){if(m.left){const x=await addLeftover(r.n,m.left,m.place);if(x)toast('Guardado · 🥡 '+fmtNum(m.left)+' raciones de sobras');}else toast('Guardado en el historial');A.modalclose();}},
  modalclose:(d,e,t)=>{if(d&&d.bg&&e&&e.target!==t)return;if(S.modal&&S.modal.type==='tape'&&Object.values(S.modal.r||{}).some(v=>Array.isArray(v)?v.some(Boolean):!!v)&&!confirm('¿Cerrar y descartar la medición?'))return;if(S.modal&&S.modal.type==='cook')unlockScreen();animClose('modalroot',()=>{S.modal=null;renderModal();render(true);});},
  hist:()=>{S.modal={type:'hist'};renderModal();},
  delcooked:async d=>{await sb.from('cooked_log').delete().eq('id',d.id);S.cooked=S.cooked.filter(c=>c.id!==d.id);renderModal();render(true);},
  slotopen:d=>{S.modal={type:'slot',d:+d.d,s:+d.s};renderModal();},
  slotchoose:()=>{S.modal={type:'choose',d:S.modal.d,s:S.modal.s,q:''};renderModal();},
  putleft:async d=>{const m=S.modal,kind=S.pk,days=planDays(kind),meta=planMeta(kind),lf=S.leftovers.find(x=>x.id===d.id);if(!lf)return;const i=byName(lf.recipe);if(i<0){toast('No se encuentra esa receta');return;}clearSlotLeft(meta,m.d,m.s);days[m.d][m.s]=i;meta.left[m.d+','+m.s]={k:'sobra',id:lf.id};await persistPlan(kind,days,meta);S.modal=null;renderModal();render();},
  extra:async d=>{const m=S.modal,kind=S.pk,days=planDays(kind),meta=planMeta(kind),key=m.d+','+m.s;clearSlotLeft(meta,+d.d,+d.s);days[+d.d][+d.s]=days[m.d][m.s];meta.left[+d.d+','+d.s]={k:'extra',from:key};await persistPlan(kind,days,meta);S.modal=null;renderModal();render();},
  unmarkleft:async()=>{const m=S.modal,days=planDays(S.pk),meta=planMeta(S.pk);delete meta.left[m.d+','+m.s];await persistPlan(S.pk,days,meta);S.modal=null;renderModal();render();},
  pickrec:async d=>{const m=S.modal;S.modal=null;renderModal();await setSlot(S.pk,m.d,m.s,+d.i);render();},
  swapstart:()=>{S.swap={d:S.modal.d,s:S.modal.s};S.modal=null;renderModal();render();},
  swapcancel:()=>{S.swap=null;render();},
  swapto:async d=>{const a=S.swap;S.swap=null;if(a&&!(a.d===+d.d&&a.s===+d.s))await swapSlots(S.pk,a,{d:+d.d,s:+d.s});render();},
  setcook:async d=>{const m=S.modal;await setCook(S.pk,m.d,m.s,d.id);renderModal();render(true);},
  autocook:()=>autoCook(S.pk),
  wa:()=>{const t=planText(S.pk);if(!t)return;window.open('https://wa.me/?text='+encodeURIComponent(t),'_blank','noopener');},
  ftime:d=>{S.f.tm=S.f.tm===+d.v?0:+d.v;localLocal();render();},
  fmore:()=>{S.fmore=!S.fmore;render();},
  ftype:d=>{const k=S.f.ty.indexOf(d.v);k>=0?S.f.ty.splice(k,1):S.f.ty.push(d.v);localLocal();render();},
  alg:async d=>{
    const cur=hhAllergens().slice(),k=cur.indexOf(d.v);k>=0?cur.splice(k,1):cur.push(d.v);
    const {error}=await sb.from('households').update({allergens:cur}).eq('id',S.hh.id);
    if(error){toast('No se pudo guardar: '+error.message);return;}
    S.hh.allergens=cur;render();
  },
  bfopen:()=>{S.bf=S.bf?null:{items:{},name:''};render();},
  bfadd:d=>{const n=$('bf-name');if(n)S.bf.name=n.value;S.bf.items=cleanItems(Object.assign({},S.bf.items,{[d.id]:(S.bf.items[d.id]||0)+1}));render();},
  bfsub:d=>{const n=$('bf-name');if(n)S.bf.name=n.value;const it=Object.assign({},S.bf.items),v=(it[d.id]||0)-1;if(v>0)it[d.id]=v;else delete it[d.id];S.bf.items=it;render();},
  bflog:async()=>{const it=cleanItems(S.bf&&S.bf.items);if(bfEmpty(it)){toast('Marca algo del desayuno');return;}const t=bfTotals(it);if(await logMeal({slot:'desayuno',name:bfName(it),servings:1,kcal:t.kcal,protein:t.protein,carbs:t.carbs,fat:t.fat}))S.bf=null,render();},
  bfsave:async()=>{const it=cleanItems(S.bf&&S.bf.items);if(bfEmpty(it)){toast('Marca algo del desayuno');return;}const name=($('bf-name').value.trim()||bfName(it).slice(12)).slice(0,40);const {data,error}=await sb.from('breakfast_presets').insert({household_id:S.hh.id,user_id:S.user.id,name,items:it}).select().single();if(error){toast('No se pudo guardar: '+error.message);return;}S.presets.push(data);S.bf.name='';render();toast('Guardado como habitual');},
  bfpreset:async d=>{const p=S.presets.find(x=>x.id===d.id);if(!p)return;const it=cleanItems(p.items),t=bfTotals(it);await logMeal({slot:'desayuno',name:bfName(it),servings:1,kcal:t.kcal,protein:t.protein,carbs:t.carbs,fat:t.fat});},
  bfdelpreset:async d=>{const {error}=await sb.from('breakfast_presets').delete().eq('id',d.id);if(error){toast('No se pudo borrar: '+error.message);return;}S.presets=S.presets.filter(x=>x.id!==d.id);render();},
  bfrepeat:async d=>{const e=S.log.find(x=>x.id===d.id);if(!e)return;await logMeal({slot:'desayuno',name:e.name,servings:1,kcal:e.kcal,protein:e.protein,carbs:e.carbs,fat:e.fat});},
  logsnack:d=>{const x=SNACKS[+d.i],k=1;logMeal({slot:'otro',name:x.n,servings:k,kcal:x.kc,protein:x.p,carbs:x.c,fat:x.f});},
  savetpl:async()=>{
    const days=planDays(S.pk);if(!days)return;
    const name=(prompt('Nombre de la plantilla')||'').trim().slice(0,60);if(!name)return;
    const {error}=await sb.from('menu_templates').insert({household_id:S.hh.id,created_by:S.user.id,name,days:{days:days.map(r=>r.map(i=>i==null?'':R[i].n))}});
    toast(error?(error.code==='23505'?'Ya hay una plantilla con ese nombre':'No se pudo guardar: '+error.message):'Plantilla guardada');
  },
  tplopen:async()=>{
    const {data}=await sb.from('menu_templates').select('*').eq('household_id',S.hh.id).order('created_at',{ascending:false});
    S.tpls=data||[];S.modal={type:'tpl'};renderModal();
  },
  tpluse:async d=>{
    const t=S.tpls.find(x=>x.id===d.id);if(!t)return;
    const src=(t.days&&t.days.days||[]).map(r=>r.map(n=>{const i=byName(n);return i<0?null:i;}));
    if(!src.length)return;
    const n=DAYS_N[S.pk],days=[];
    for(let k=0;k<n;k++)days.push(src[k%src.length].slice(0,2));
    A.modalclose();
    await savePlan(S.pk,isoToday(),days,[],{locks:new Set(),people:{},cook:{},left:{}});
    syncShopSummary();S.shopKind=S.pk;render();toast('Plantilla aplicada');
  },
  tpldel:async d=>{await sb.from('menu_templates').delete().eq('id',d.id);S.tpls=S.tpls.filter(x=>x.id!==d.id);renderModal();},
  pk:d=>{S.pk=d.v;render();},
  sk:d=>{S.shopKind=d.v;render();},
  gen:async d=>{await generate(S.pk);},
  reroll:d=>reroll(S.pk,+d.d,+d.s),
  gotoshop:()=>{S.shopKind=S.pk;S.tab='shop';render();},
  check:d=>toggleChecked(d.id),
  tostock:checkedToPantry,
  copyplan:async()=>{
    const t=planText(S.pk),box=$('copybox');
    try{await navigator.clipboard.writeText(t);toast('Copiado');}
    catch(_){box.innerHTML='<textarea class="field" style="min-height:140px" readonly>'+esc(t)+'</textarea>';box.firstChild.select();}
  },
  theme:d=>{setTheme(d.v);render();},
  accent:d=>{setAccent(d.v);render();},
  sharecode:async()=>{
    const msg='Únete a nuestra casa en la app de comidas con el código: '+S.hh.invite_code;
    if(navigator.share){try{await navigator.share({text:msg});return;}catch(_){}}
    try{await navigator.clipboard.writeText(msg);toast('Mensaje copiado');}catch(_){toast(msg);}
  },
  pushon:enablePush,pushoff:disablePush,
  logout:async()=>{if(chan){sb.removeChannel(chan);chan=null;}await sb.auth.signOut();$('app').dataset.main='';S.hh=null;S.screen='auth';render();},
  authmode:d=>{S.authMode=d.v;S.authErr='';render();},
  createhh:async()=>{
    S.authErr='';
    const {error}=await sb.rpc('create_household',{p_name:$('h-name').value.trim(),p_display:displayName()});
    if(error){S.authErr=error.message;render();return;}
    await loadHousehold();
  },
  joinhh:async()=>{
    S.authErr='';
    const {error}=await sb.rpc('join_household',{p_code:$('h-code').value,p_display:displayName()});
    if(error){S.authErr=error.message.includes('invalid')?'Código no válido':error.message;render();return;}
    await loadHousehold();
  }
};
const displayName=()=>(S.user&&S.user.user_metadata&&S.user.user_metadata.name)||(S.user&&S.user.email?S.user.email.split('@')[0]:'');
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-act]');if(!t)return;
  const f=A[t.dataset.act];if(f){e.preventDefault();f(t.dataset,e,t);}
});
// ---------- Botón atrás: cierra la ventana abierta en vez de salir de la app ----------
let ovPushed=false,ovIgnore=false;
const ovOpen=()=>['sheetroot','modalroot','editroot'].some(id=>{const n=$(id);return n&&n.firstChild;});
function ovSync(){
  const o=ovOpen();
  if(o&&!ovPushed){history.pushState({ov:1},'');ovPushed=true;}
  else if(!o&&ovPushed){ovPushed=false;ovIgnore=true;history.back();}
}
window.addEventListener('popstate',()=>{
  if(ovIgnore){ovIgnore=false;return;}
  if(!ovPushed)return;
  ovPushed=false;
  if(S.ed){animClose('editroot',()=>{S.ed=null;renderEditor();});}
  else if(S.modal)A.modalclose();
  else if(S.sheet!=null){A.closesheet({});}
  if(ovOpen()){history.pushState({ov:1},'');ovPushed=true;}
});
['sheetroot','modalroot','editroot'].forEach(id=>{const n=$(id);if(n)new MutationObserver(ovSync).observe(n,{childList:true});});
new MutationObserver(()=>{['sheetroot','modalroot','editroot'].forEach(id=>{const n=$(id);if(n&&!n._ov){n._ov=1;new MutationObserver(ovSync).observe(n,{childList:true});}});ovSync();}).observe(document.getElementById('app'),{childList:true,subtree:true});
document.addEventListener('input',e=>{
  if(S.modal&&S.modal.type==='tape'&&e.target.classList.contains('tape-read')){const s=GUIDE.sites[S.modal.step-1],ix=+e.target.dataset.n,vals=S.modal.r[s[2]]||['','',''];vals[ix]=e.target.value.replace(',','.');S.modal.r[s[2]]=vals;const a=avgReadings(vals),value=$('tape-value');if(value)value.textContent='Valor: '+(a.value==null?'—':String(a.value).replace('.',',')+' cm');if(a.needThird&&!document.querySelector('.tape-read[data-n="2"]')){const wrap=e.target.closest('.row');wrap.insertAdjacentHTML('beforeend','<label style="flex:1">3.ª toma<input class="field tape-read" data-n="2" inputmode="decimal"></label>');}return;}
  if(e.target.id==='iq'){S.iq=e.target.value;if($('ideas-body'))ideasBody();return;}
  if(e.target.id==='ch-q'&&S.modal&&S.modal.type==='choose'){S.modal.q=e.target.value;renderChooseList();return;}
  if(S.ed&&e.target.id&&e.target.id.startsWith('e-')){const f=e.target.id.slice(2);S.ed[f]=e.target.value;if(f==='rf')renderEdChips();return;}
  if(e.target.id==='q'){S.q=e.target.value;S.adding=false;renderIng(true);}});
document.addEventListener('change',async e=>{
  if(e.target.id==='impf'){const f=e.target.files&&e.target.files[0];e.target.value='';if(f)importRecipesFile(f);return;}
  if(e.target.id==='hour')setHour(+e.target.value);
  if(e.target.id==='shopday'){
    const v=e.target.value===''?null:+e.target.value;
    const {error}=await sb.from('households').update({shop_day:v}).eq('id',S.hh.id);
    if(error)toast('No se pudo guardar: '+error.message);else{S.hh.shop_day=v;syncShopSummary();toast(v===null?'Recordatorio desactivado':'Recordatorio guardado');}
  }
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(S.modal)A.modalclose();else if(S.sheet!=null){A.closesheet({});}}});
document.addEventListener('submit',async e=>{
  if(e.target.id!=='authform')return;
  e.preventDefault();
  const email=$('a-mail').value.trim(),password=$('a-pass').value;
  S.authErr='';$('a-err').textContent='…';
  let res;
  if(S.authMode==='up')res=await sb.auth.signUp({email,password,options:{data:{name:$('a-name').value.trim()}}});
  else res=await sb.auth.signInWithPassword({email,password});
  if(res.error){S.authErr=res.error.message==='Invalid login credentials'?'Correo o contraseña incorrectos':res.error.message;$('a-err').textContent=S.authErr;return;}
  if(!res.data.session){S.authErr='Te hemos enviado un correo para confirmar la cuenta. Ábrelo y vuelve a entrar.';$('a-err').textContent=S.authErr;}
});

boot();
