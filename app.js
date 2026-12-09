import {createClient} from './supabase.js';
import {GORDER,GROUPS,ILIST,TT,TN,R,macrosOf} from './recipes.js';
import {SUPABASE_URL,SUPABASE_KEY,VAPID_PUBLIC} from './config.js';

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
  tab:'ing',mom:'c',f:{r:0,p:0,s:0},more:false,adding:false,
  pk:'week',shopKind:'week',
  serv:1,q:'',sheet:null,
  log:[],mdate:null,muser:null,mserv:1,madd:false,
  push:{supported:false,on:false,hour:19},
  screen:'loading',authMode:'in',authErr:'',busy:false
};
const IM={};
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
}
const allIng=()=>ILIST.concat(S.custom.map(c=>[c.id,c.n,c.c,c.t,1]));
const has=id=>isTok(id)?S.have.some(h=>IM[h]&&IM[h].t===TT[id]):S.have.includes(id);
const nm=x=>isTok(x)?TN[x]:(IM[x]?IM[x].n:x);
const miss=r=>r.req.filter(i=>!has(i));
const isFresh=i=>!isTok(i)&&IM[i]&&(IM[i].c==='n'||IM[i].c==='v');
const fresh=r=>r.req.some(isFresh);
const pass=r=>(!S.f.r||r.t<=15)&&(!S.f.p||r.p)&&(!S.f.s||!fresh(r));
const byName=n=>R.findIndex(r=>r.n===n);

function toast(t){const e=$('toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,2600);}
function localLocal(){try{localStorage.setItem('qch2',JSON.stringify({mom:S.mom,f:S.f}));}catch(_){}}
try{const x=JSON.parse(localStorage.getItem('qch2')||'null');if(x){S.mom=x.mom||'c';S.f=Object.assign(S.f,x.f||{});}}catch(_){}

// ---------- Fechas ----------
const isoToday=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const addDays=(iso,n)=>{const d=new Date(iso+'T12:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const diffDays=(a,b)=>Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/86400000);
const dayLabel=iso=>new Date(iso+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'short'});

// ---------- Sesión y hogar ----------
async function boot(){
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
  const {data:m}=await sb.from('household_members').select('household_id,display_name,households(id,name,invite_code)').eq('user_id',S.user.id).limit(1);
  if(!m||!m.length){S.screen='household';S.hh=null;render();return;}
  S.hh=m[0].households;S.me=m[0].display_name;
  await loadAll();
  subscribeRealtime();
  S.screen='main';render();
  refreshPush().then(()=>{if(S.tab==='set')render(true);});
}
async function loadAll(){
  const id=S.hh.id;
  const [p,pl,mem,lg]=await Promise.all([
    sb.from('pantry').select('have,custom').eq('household_id',id).maybeSingle(),
    sb.from('meal_plans').select('*').eq('household_id',id).order('start_date',{ascending:false}),
    sb.from('household_members').select('user_id,display_name,kcal_goal,protein_goal').eq('household_id',id),
    sb.from('meal_log').select('*').eq('household_id',id).gte('day',addDays(isoToday(),-35)).order('created_at',{ascending:true})
  ]);
  if(p.data){S.have=p.data.have||[];S.custom=p.data.custom||[];}
  rebuildIM();
  S.plans={week:null,month:null};
  (pl.data||[]).forEach(r=>{if(!S.plans[r.kind])S.plans[r.kind]=r;});
  S.members=mem.data||[];
  S.log=lg.data||[];
  if(!S.mdate)S.mdate=isoToday();
  if(!S.muser)S.muser=S.user.id;
}
let chan=null;
function subscribeRealtime(){
  if(chan)sb.removeChannel(chan);
  const id=S.hh.id;
  chan=sb.channel('hh-'+id)
   .on('postgres_changes',{event:'*',schema:'public',table:'pantry',filter:'household_id=eq.'+id},pl=>{
      if(pantryDirty)return;
      const n=pl.new||{};S.have=n.have||[];S.custom=n.custom||[];rebuildIM();render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'meal_plans',filter:'household_id=eq.'+id},async()=>{
      const {data}=await sb.from('meal_plans').select('*').eq('household_id',id).order('start_date',{ascending:false});
      S.plans={week:null,month:null};(data||[]).forEach(r=>{if(!S.plans[r.kind])S.plans[r.kind]=r;});render(true);})
   .on('postgres_changes',{event:'*',schema:'public',table:'meal_log',filter:'household_id=eq.'+id},async()=>{
      const {data}=await sb.from('meal_log').select('*').eq('household_id',id).gte('day',addDays(isoToday(),-35)).order('created_at',{ascending:true});
      S.log=data||[];render(true);})
   .subscribe();
}
document.addEventListener('visibilitychange',async()=>{if(!document.hidden&&S.hh&&S.screen==='main'){await loadAll();render(true);}});

// ---------- Despensa compartida ----------
let pantryDirty=false,pantryTimer=null;
function savePantry(){
  pantryDirty=true;clearTimeout(pantryTimer);
  pantryTimer=setTimeout(async()=>{
    const {error}=await sb.from('pantry').update({have:S.have,custom:S.custom,updated_at:new Date().toISOString()}).eq('household_id',S.hh.id);
    pantryDirty=false;if(error)toast('No se pudo guardar: '+error.message);
  },500);
}

// ---------- Planificador ----------
const planDays=kind=>{const p=S.plans[kind];return p&&p.plan&&Array.isArray(p.plan.days)?p.plan.days.map(d=>(d.length===3?d.slice(1):d).map(n=>{const i=byName(n);return i<0?null:i;})):null;};
function pool(type){
  const base=R.map((r,i)=>i).filter(i=>R[i].m===type&&pass(R[i]));
  const need=type==='d'?3:6;
  for(let k=0;k<=9;k++){const p=base.filter(i=>miss(R[i]).length<=k);if(p.length>=need)return p;}
  return base;
}
function pick(type,used,avoid){
  const p=pool(type);if(!p.length)return null;
  const sc=i=>(used[i]||0)*3+miss(R[i]).length;
  const min=Math.min(...p.map(sc));
  let c=p.filter(i=>sc(i)===min&&!avoid.includes(i));
  if(!c.length)c=p.filter(i=>sc(i)===min);
  return c[Math.floor(Math.random()*c.length)];
}
async function savePlan(kind,start,days,checked){
  const id=S.hh.id;
  await sb.from('meal_plans').delete().eq('household_id',id).eq('kind',kind);
  const row={household_id:id,kind,start_date:start,plan:{days:days.map(d=>d.map(i=>i==null?'':R[i].n))},checked:checked||[],created_by:S.user.id};
  const {data,error}=await sb.from('meal_plans').insert(row).select().single();
  if(error){toast('Error: '+error.message);return;}
  S.plans[kind]=data;
}
async function generate(kind){
  const n=DAYS_N[kind],used={},days=[];
  for(let d=0;d<n;d++){
    const row=[];
    for(let s=0;s<2;s++){
      const avoid=[];
      if(row.length&&row[row.length-1]!=null)avoid.push(row[row.length-1]);
      if(d>0&&days[d-1][s]!=null)avoid.push(days[d-1][s]);
      if(d>1&&days[d-2][s]!=null)avoid.push(days[d-2][s]);
      const i=pick('c',used,avoid);
      if(i!=null)used[i]=(used[i]||0)+1;
      row.push(i);
    }
    days.push(row);
  }
  await savePlan(kind,isoToday(),days,[]);
  S.shopKind=kind;render();
}
async function reroll(kind,d,s){
  const days=planDays(kind);if(!days)return;
  const used={};
  days.forEach((row,di)=>row.forEach((i,si)=>{if(i!=null&&!(di===d&&si===s))used[i]=(used[i]||0)+1;}));
  const avoid=[days[d][s]];
  if(s>0)avoid.push(days[d][s-1]);
  if(s<1)avoid.push(days[d][s+1]);
  days[d][s]=pick('c',used,avoid);
  const p=S.plans[kind];
  const {error}=await sb.from('meal_plans').update({plan:{days:days.map(r=>r.map(i=>i==null?'':R[i].n))},updated_at:new Date().toISOString()}).eq('id',p.id);
  if(error)toast('Error: '+error.message);
  p.plan={days:days.map(r=>r.map(i=>i==null?'':R[i].n))};render();
}
function shopping(kind){
  const cnt={},days=planDays(kind);if(!days)return cnt;
  days.forEach(row=>row.forEach(i=>{if(i==null)return;R[i].req.forEach(x=>{if(!has(x))cnt[x]=(cnt[x]||0)+1;});}));
  return cnt;
}
const dayKcal=(days,d)=>days[d].reduce((a,i)=>a+(i==null?0:R[i].kc),0);
const dayProt=(days,d)=>days[d].reduce((a,i)=>a+(i==null?0:R[i].pr),0);
async function toggleChecked(id){
  const p=S.plans[S.shopKind];if(!p)return;
  const c=new Set(p.checked||[]);c.has(id)?c.delete(id):c.add(id);
  p.checked=[...c];render(true);
  await sb.from('meal_plans').update({checked:p.checked}).eq('id',p.id);
}
async function checkedToPantry(){
  const p=S.plans[S.shopKind];if(!p)return;
  const cs=(p.checked||[]).filter(x=>!isTok(x)&&IM[x]);
  cs.forEach(x=>{if(!S.have.includes(x))S.have.push(x);});
  p.checked=[];savePantry();
  await sb.from('meal_plans').update({checked:[]}).eq('id',p.id);
  toast('Añadido a la despensa');render();
}
function planText(kind){
  const days=planDays(kind),p=S.plans[kind];if(!days)return '';
  const L=[kind==='week'?'Menú de la semana':'Menú del mes'];
  days.forEach((row,d)=>{L.push('');L.push(dayLabel(addDays(p.start_date,d))+':');row.forEach((i,s)=>L.push('- '+SLOTS[s]+': '+(i==null?'-':R[i].n)));});
  const c=shopping(kind),k=Object.keys(c);
  if(k.length){L.push('');L.push('Lista de la compra:');k.forEach(x=>L.push('- '+nm(x)+' (x'+c[x]+')'));}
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
  if(S.screen==='loading'){app.innerHTML='<header><h1>🍳 ¿Qué como hoy?</h1><p class="sub">Cargando…</p></header>';return;}
  if(S.screen==='auth'){renderAuth(app);return;}
  if(S.screen==='household'){renderHousehold(app);return;}
  if(!app.dataset.main){
    app.innerHTML='<header><h1>🍳 ¿Qué como hoy?</h1><p class="sub" id="who"></p></header>'+
     '<nav><div class="tabs" role="tablist">'+
     [['ing','🧺','Despensa'],['ideas','💡','Ideas'],['plan','📅','Menú'],['shop','🛒','Compra'],['mac','📊','Macros'],['set','⚙️','Ajustes']].map(t=>'<button class="tab" role="tab" id="t-'+t[0]+'" data-act="tab" data-v="'+t[0]+'">'+t[1]+'<br>'+t[2]+'</button>').join('')+
     '</div></nav><main>'+['ing','ideas','plan','shop','mac','set'].map(x=>'<section id="s-'+x+'" hidden></section>').join('')+'</main><div id="sheetroot"></div>';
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
  app.innerHTML='<header><h1>🍳 ¿Qué como hoy?</h1><p class="sub">Entra para compartir la despensa y el menú con tu hermana.</p></header>'+
   '<main class="center"><div class="seg" style="margin-bottom:14px"><button data-act="authmode" data-v="in" aria-pressed="'+!up+'">Entrar</button><button data-act="authmode" data-v="up" aria-pressed="'+up+'">Crear cuenta</button></div>'+
   '<form id="authform">'+(up?'<input class="field" id="a-name" placeholder="Tu nombre" autocomplete="name" required>':'')+
   '<input class="field" id="a-mail" type="email" placeholder="Correo electrónico" autocomplete="email" required>'+
   '<input class="field" id="a-pass" type="password" minlength="6" placeholder="Contraseña (mínimo 6)" autocomplete="'+(up?'new-password':'current-password')+'" required>'+
   '<p class="err" id="a-err">'+esc(S.authErr)+'</p>'+
   '<button class="btn main" style="width:100%" type="submit">'+(up?'Crear cuenta':'Entrar')+'</button></form></main>';
}
function renderHousehold(app){
  app.dataset.main='';
  app.innerHTML='<header><h1>🏠 Vuestra casa</h1><p class="sub">Una de las dos crea la casa y la otra se une con el código.</p></header><main class="center">'+
   '<div class="panel"><h2 style="margin-top:0">Crear una casa nueva</h2><input class="field" id="h-name" placeholder="Nombre (ej. Casa de Sami y…)" value="Nuestra casa"><button class="btn main" data-act="createhh">Crear</button></div>'+
   '<div class="panel"><h2 style="margin-top:0">Unirme con un código</h2><input class="field" id="h-code" placeholder="Código de invitación" autocapitalize="none"><button class="btn main" data-act="joinhh">Unirme</button></div>'+
   '<p class="err" id="h-err">'+esc(S.authErr)+'</p><button class="btn small" data-act="logout">Cerrar sesión</button></main>';
}

function renderIng(soft){
  const root=$('s-ing');
  if(!root.dataset.built){
    root.innerHTML='<p class="note">Marca lo que tienes en casa. Se comparte al momento con tu hermana. Doy por hecho aceite, sal, pimienta y especias.</p>'+
     '<input id="q" class="field" type="search" placeholder="Buscar o añadir (ej. tofu, calabacín…)" autocomplete="off"><div id="ing-head"></div><div id="ing-list"></div>';
    root.dataset.built='1';
  }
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
  return '<div class="chips" style="margin:10px 0 4px"><button class="chip" aria-pressed="'+!!S.f.r+'" data-act="filter" data-v="r">⚡ ≤ 15 min</button><button class="chip" aria-pressed="'+!!S.f.p+'" data-act="filter" data-v="p">💪 Alta en proteína</button><button class="chip" aria-pressed="'+!!S.f.s+'" data-act="filter" data-v="s">🧊 Sin nada fresco</button></div>';
}
function statusTag(r){const m=miss(r).length;return m?'<span class="tag warn">Te falta'+(m>1?'n '+m:' 1')+'</span>':'<span class="tag ok">Lo tienes todo</span>';}
function cardHTML(i){const r=R[i];return '<button class="card" data-act="open" data-i="'+i+'"><span class="em">'+r.e+'</span><span><span class="t">'+esc(r.n)+'</span><br>'+statusTag(r)+'<span class="meta">'+r.t+' min · '+r.kc+' kcal'+(r.p?' · 💪':'')+'</span></span></button>';}
function renderIdeas(){
  let h='<div class="row"><div class="seg" role="group"><button aria-pressed="'+(S.mom==='d')+'" data-act="mom" data-v="d">Desayuno</button><button aria-pressed="'+(S.mom==='c')+'" data-act="mom" data-v="c">Comida / cena</button></div><button class="btn main" data-act="surprise">🎲 Sorpréndeme</button></div>'+filtersHTML();
  if(!S.have.length)h+='<p class="note" style="margin-top:12px">Aún no hay nada en la despensa. Mientras, te enseño todas las ideas.</p>';
  const idx=R.map((r,i)=>i).filter(i=>R[i].m===S.mom&&pass(R[i]));
  idx.sort((a,b)=>miss(R[a]).length-miss(R[b]).length||R[a].t-R[b].t);
  const g0=idx.filter(i=>!miss(R[i]).length),g1=idx.filter(i=>miss(R[i]).length===1),g2=idx.filter(i=>miss(R[i]).length>1);
  if(!idx.length)h+='<div class="empty" style="margin-top:12px">Con esos filtros no hay ideas.</div>';
  if(g0.length)h+='<h2>✅ Puedes hacerlo ya ('+g0.length+')</h2><div class="cards">'+g0.map(cardHTML).join('')+'</div>';
  if(g1.length)h+='<h2>🛒 Te falta solo 1 cosa ('+g1.length+')</h2><div class="cards">'+g1.map(cardHTML).join('')+'</div>';
  if(g2.length){
    if(S.more||(!g0.length&&!g1.length))h+='<h2>Con algo más de compra ('+g2.length+')</h2><div class="cards">'+g2.map(cardHTML).join('')+'</div>';
    else h+='<p style="margin-top:14px"><button class="btn small" data-act="more">Ver '+g2.length+' más</button></p>';
  }
  $('s-ideas').innerHTML=h;
}
function renderPlan(){
  const kind=S.pk,p=S.plans[kind],days=planDays(kind);
  let h='<div class="row"><div class="seg" role="group"><button aria-pressed="'+(kind==='week')+'" data-act="pk" data-v="week">Semana</button><button aria-pressed="'+(kind==='month')+'" data-act="pk" data-v="month">Mes (4 semanas)</button></div></div>'+filtersHTML();
  h+='<div class="row" style="margin:12px 0"><button class="btn main" data-act="gen">'+(days?'🔄 Generar otro':'✨ Generar '+(kind==='week'?'la semana':'el mes'))+'</button>'+
     (days?'<button class="btn" data-act="copyplan">📋 Copiar</button><button class="btn" data-act="gotoshop">🛒 Lista de la compra</button>':'')+'</div><div id="copybox"></div>';
  if(!days){h+='<div class="empty">Pulsa el botón y preparo comida y cena para '+(kind==='week'?'7':'28')+' días, compartido con tu hermana.</div>';$('s-plan').innerHTML=h;return;}
  const today=isoToday();
  days.forEach((row,d)=>{
    const date=addDays(p.start_date,d);
    h+='<div class="day'+(date===today?' today':'')+'"><h3>'+dayLabel(date)+(date===today?' · hoy':'')+' <span class="meta">≈ '+dayKcal(days,d)+' kcal · '+dayProt(days,d)+' g prot.</span></h3>';
    row.forEach((i,s)=>{
      h+='<div class="slot"><span class="lbl">'+SLOTS[s]+'</span>';
      if(i==null)h+='<span class="nm meta">Sin ideas con estos filtros</span>';
      else{const ok=!miss(R[i]).length;h+='<span class="dot '+(ok?'ok':'warn')+'"></span><button class="nm" data-act="open" data-i="'+i+'">'+R[i].e+' '+esc(R[i].n)+'</button>';}
      h+='<button class="ghost" aria-label="Cambiar" data-act="reroll" data-d="'+d+'" data-s="'+s+'">🔄</button></div>';
    });
    h+='</div>';
  });
  $('s-plan').innerHTML=h;
}
function renderShop(){
  const kind=S.shopKind,p=S.plans[kind];
  let h='<div class="row"><div class="seg" role="group"><button aria-pressed="'+(kind==='week')+'" data-act="sk" data-v="week">Semana</button><button aria-pressed="'+(kind==='month')+'" data-act="sk" data-v="month">Mes</button></div></div>';
  if(!p){h+='<div class="empty" style="margin-top:12px">Primero genera el menú en la pestaña «Menú».</div>';$('s-shop').innerHTML=h;return;}
  const c=shopping(kind),k=Object.keys(c),checked=new Set(p.checked||[]);
  h+='<h2>🛒 Lista de la compra</h2>';
  if(k.length){
    h+='<p class="note">Toca lo que ya hayas comprado. Lo ven las dos al momento.</p><div class="shop">';
    k.sort((a,b)=>c[b]-c[a]).forEach(x=>{
      if(isTok(x))h+='<span class="chip">'+esc(nm(x))+' <small>×'+c[x]+'</small></span>';
      else h+='<button class="chip" aria-pressed="'+checked.has(x)+'" data-act="check" data-id="'+x+'">'+esc(nm(x))+' <small>×'+c[x]+'</small></button>';
    });
    h+='</div>';
    if([...checked].some(x=>k.includes(x)))h+='<p style="margin-top:16px"><button class="btn main" data-act="tostock">✅ Pasar lo comprado a la despensa</button></p>';
  }else h+='<div class="empty">No te falta nada 🎉</div>';
  $('s-shop').innerHTML=h;
}

// ---------- Macros ----------
const MSLOT={comida:'Comida',cena:'Cena',otro:'Otro'};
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
  if(error){toast('No se pudo guardar: '+error.message);return;}
  const {data}=await sb.from('meal_log').select('*').eq('household_id',S.hh.id).gte('day',addDays(isoToday(),-35)).order('created_at',{ascending:true});
  S.log=data||[];S.madd=false;render();
}
function bar(label,val,goal,unit){
  const pct=goal?Math.min(100,Math.round(val/goal*100)):0;
  return '<div style="margin:8px 0"><div class="row" style="justify-content:space-between"><span>'+label+'</span><span class="meta"><b style="color:var(--ink)">'+val+'</b>'+(goal?' / '+goal:'')+' '+unit+'</span></div>'+
    (goal?'<div style="height:8px;border-radius:99px;background:var(--chip);overflow:hidden"><div style="height:100%;width:'+pct+'%;background:'+(val>goal*1.1?'var(--warn)':'var(--ok)')+'"></div></div>':'')+'</div>';
}
function renderMac(){
  if(arguments[0]&&S.madd&&document.activeElement&&$('s-mac').contains(document.activeElement)&&document.activeElement.tagName!=='BUTTON')return;
  const date=S.mdate||isoToday(),uid=S.muser||S.user.id,mine=uid===S.user.id;
  const m=S.members.find(x=>x.user_id===uid)||{};
  const tot=sumLog(uid,date,date);
  let h='<p class="note">Cuenta aproximada de lo que come cada uno. Los valores de las recetas son estimaciones por ración, no un cálculo nutricional exacto.</p>';
  h+='<div class="row" style="justify-content:space-between;margin-bottom:10px"><button class="btn small" data-act="mday" data-v="-1">◀</button><b style="text-transform:capitalize">'+dayLabel(date)+(date===isoToday()?' · hoy':'')+'</b><button class="btn small" data-act="mday" data-v="1">▶</button></div>';
  h+='<div class="chips" style="margin-bottom:10px">'+S.members.map(x=>'<button class="chip" aria-pressed="'+(x.user_id===uid)+'" data-act="muser" data-id="'+x.user_id+'">'+esc(x.display_name||'?')+(x.user_id===S.user.id?' (yo)':'')+'</button>').join('')+'</div>';
  h+='<div class="panel"><b>Total del día de '+esc(m.display_name||'?')+'</b>'+bar('🔥 Calorías',tot.kcal,m.kcal_goal,'kcal')+bar('💪 Proteína',tot.protein,m.protein_goal,'g')+bar('🍚 Hidratos',tot.carbs,0,'g')+bar('🥑 Grasas',tot.fat,0,'g')+
    (!m.kcal_goal&&mine?'<p class="meta">Puedes fijar tus objetivos diarios en Ajustes.</p>':'')+'</div>';
  if(S.members.length>1){
    h+='<div class="panel"><b>Comparativa del día</b>'+S.members.map(x=>{const t=sumLog(x.user_id,date,date);return '<div class="row" style="justify-content:space-between;margin-top:6px"><span>'+esc(x.display_name||'?')+'</span><span class="meta">'+t.kcal+' kcal · '+t.protein+' g prot. · '+t.carbs+' g hid. · '+t.fat+' g gras.</span></div>';}).join('')+'</div>';
  }
  const entries=S.log.filter(e=>e.user_id===uid&&e.day===date);
  h+='<h2>Lo registrado</h2>';
  h+=entries.length?'<div class="cards">'+entries.map(e=>'<div class="card"><span class="em">'+(e.slot==='cena'?'🌙':e.slot==='comida'?'🍽️':'🍎')+'</span><span style="flex:1"><span class="t">'+esc(e.name)+'</span><br><span class="meta">'+MSLOT[e.slot]+(e.servings!==1?' · ×'+String(e.servings).replace('.',','):'')+' · '+e.kcal+' kcal · '+e.protein+' g prot. · '+e.carbs+' hid. · '+e.fat+' gras.</span></span>'+(mine?'<button class="ghost" aria-label="Borrar" data-act="dellog" data-id="'+e.id+'">🗑️</button>':'')+'</div>').join('')+'</div>':'<div class="empty">Nada registrado este día.</div>';
  if(mine){
    const menu=menuFor(date);
    h+='<h2>Añadir</h2><div class="row" style="margin-bottom:8px"><span class="meta">Ración:</span><div class="seg" role="group">'+[0.5,1,1.5,2].map(k=>'<button aria-pressed="'+(S.mserv===k)+'" data-act="mserv" data-v="'+k+'">'+fmtNum(k)+'</button>').join('')+'</div></div>';
    if(menu){
      h+='<div class="cards">';
      menu.forEach((i,si)=>{if(i==null)return;const r=R[i];const slot=si===0?'comida':'cena';h+='<button class="card" data-act="logmenu" data-i="'+i+'" data-slot="'+slot+'"><span class="em">'+r.e+'</span><span><span class="t">Comí: '+esc(r.n)+'</span><br><span class="meta">'+MSLOT[slot]+' del menú · +'+Math.round(r.kc*S.mserv)+' kcal</span></span></button>';});
      h+='</div>';
    }else h+='<p class="note">No hay menú para este día. Puedes añadir una receta o algo a mano.</p>';
    h+='<p style="margin-top:10px"><button class="btn" data-act="madd">'+(S.madd?'Cerrar':'➕ Otra receta o algo a mano')+'</button></p>';
    if(S.madd){
      h+='<div class="form"><label>Receta <select id="m-rec"><option value="">— elegir —</option>'+R.map((r,i)=>'<option value="'+i+'">'+esc(r.e+' '+r.n)+'</option>').join('')+'</select></label>'+
        '<button class="btn main" data-act="logrecipe">Añadir esa receta</button><hr style="border:0;border-top:1px solid var(--line);width:100%">'+
        '<label>O escribe lo que has comido<input class="field" id="m-name" placeholder="Ej. Bocadillo, fruta, café con leche" maxlength="80" style="margin:0"></label>'+
        '<div class="row"><input class="field" id="m-kcal" type="number" inputmode="numeric" min="0" max="5000" placeholder="kcal" style="width:48%;margin:0"><input class="field" id="m-prot" type="number" inputmode="numeric" min="0" max="400" placeholder="Proteína g" style="width:48%;margin:0"></div>'+
        '<div class="row"><input class="field" id="m-carb" type="number" inputmode="numeric" min="0" max="800" placeholder="Hidratos g" style="width:48%;margin:0"><input class="field" id="m-fat" type="number" inputmode="numeric" min="0" max="400" placeholder="Grasas g" style="width:48%;margin:0"></div>'+
        '<div class="row"><select id="m-slot"><option value="otro">Otro</option><option value="comida">Comida</option><option value="cena">Cena</option></select><button class="btn main" data-act="logmanual">Añadir</button></div></div>';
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
  let h='<div class="panel"><b>Casa compartida</b><p class="note" style="margin:6px 0">Dile a tu hermana que cree su cuenta y se una con este código:</p><div class="row"><span class="code">'+esc(S.hh.invite_code)+'</span><button class="btn small" data-act="sharecode">Compartir</button></div>'+
    '<p class="meta" style="margin-top:8px">Miembros: '+S.members.map(m=>esc(m.display_name||'?')).join(', ')+'</p></div>';
  h+='<div class="panel"><b>🔔 Avisos del menú</b>';
  const ios=/iphone|ipad/i.test(navigator.userAgent),standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  if(!S.push.supported||(ios&&!standalone))h+='<p class="note" style="margin:6px 0">'+(ios&&!standalone?'En iPhone primero añade la app a la pantalla de inicio (Compartir → «Añadir a pantalla de inicio») y ábrela desde ahí para poder activar los avisos.':'Este navegador no admite notificaciones.')+'</p>';
  else{
    h+='<p class="note" style="margin:6px 0">Cada día recibes en este dispositivo el menú de hoy.</p><div class="row"><label>Hora: <select id="hour" class="field" style="width:auto;margin:0">'+Array.from({length:24},(_,i)=>'<option value="'+i+'"'+(i===S.push.hour?' selected':'')+'>'+String(i).padStart(2,'0')+':00</option>').join('')+'</select></label>'+
      (S.push.on?'<button class="btn danger" data-act="pushoff">Desactivar</button>':'<button class="btn main" data-act="pushon">Activar avisos</button>')+'</div>';
  }
  h+='</div>';
  const me=S.members.find(x=>x.user_id===S.user.id)||{};
  h+='<div class="panel"><b>🎯 Mis objetivos diarios</b><p class="note" style="margin:6px 0">Opcionales. Solo sirven para las barras de la pestaña Macros.</p><div class="row"><input class="field" id="g-kcal" type="number" inputmode="numeric" placeholder="kcal" value="'+(me.kcal_goal||'')+'" style="width:48%;margin:0"><input class="field" id="g-prot" type="number" inputmode="numeric" placeholder="Proteína g" value="'+(me.protein_goal||'')+'" style="width:48%;margin:0"></div><p style="margin-top:10px"><button class="btn" data-act="savegoals">Guardar objetivos</button></p></div>';
  h+='<div class="panel"><b>Cuenta</b><p class="meta" style="margin:6px 0">'+esc(S.user.email)+'</p><button class="btn" data-act="logout">Cerrar sesión</button></div>';
  $('s-set').innerHTML=h;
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
  root.innerHTML='<div class="overlay" data-act="closesheet" data-bg="1"><div class="sheet" role="dialog" aria-modal="true"><h3>'+r.e+' '+esc(r.n)+'</h3><div class="meta">'+r.t+' min</div>'+
   '<div class="ing">'+chips+'</div><div class="macro">≈ '+r.kc+' kcal · '+r.pr+' g de proteína por ración</div>'+
   '<h4>Ingredientes</h4><div class="row" style="margin-bottom:6px"><span class="meta">Raciones:</span><div class="seg">'+[1,2,3,4].map(k=>'<button aria-pressed="'+(S.serv===k)+'" data-act="serv" data-v="'+k+'">'+k+'</button>').join('')+'</div></div>'+
   '<ul class="q">'+r.q.map(it=>'<li>'+esc(fmtQ(it,S.serv))+'</li>').join('')+'</ul><h4>Preparación</h4><ol>'+r.s.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol>'+
   (r.k?'<div class="tip">💡 '+esc(r.k)+'</div>':'')+'<p class="meta">Calorías y proteína aproximadas por ración, sin contar opcionales.</p>'+
   '<div class="row"><button class="btn main" data-act="closesheet">Cerrar</button><button class="btn" data-act="other">🎲 Otra idea</button></div></div></div>';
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
  open:d=>{S.serv=1;S.sheet=+d.i;render();},
  closesheet:(d,e)=>{if(d.bg&&e.target!==e.currentTarget)return;S.sheet=null;render();},
  serv:d=>{S.serv=+d.v;render();},
  other:()=>{const p=candidates(R[S.sheet].m,S.sheet);if(p.length){S.sheet=p[Math.floor(Math.random()*p.length)];render();}},
  mday:d=>{const t=addDays(S.mdate||isoToday(),+d.v);if(t>isoToday()&&+d.v>0)return;S.mdate=t;S.madd=false;render();},
  muser:d=>{S.muser=d.id;S.madd=false;render();},
  mserv:d=>{S.mserv=+d.v;render();},
  madd:()=>{S.madd=!S.madd;render();},
  logmenu:d=>{const r=R[+d.i],m=macrosOf(r),k=S.mserv;logMeal({slot:d.slot,name:r.n,servings:k,kcal:Math.round(m.kcal*k),protein:Math.round(m.protein*k),carbs:Math.round(m.carbs*k),fat:Math.round(m.fat*k)});},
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
  const f=A[t.dataset.act];if(f){e.preventDefault();f(t.dataset,e);}
});
document.addEventListener('input',e=>{if(e.target.id==='q'){S.q=e.target.value;S.adding=false;renderIng(true);}});
document.addEventListener('change',e=>{if(e.target.id==='hour')setHour(+e.target.value);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.sheet!=null){S.sheet=null;render();}});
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
