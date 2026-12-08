/* GeoVisit Sales v2 — login Supervisor & Sales, data tersinkron via Firebase (Auth + Firestore) */
'use strict';

const USER_DOMAIN = '@user.geovisit';   // username tanpa email → username@user.geovisit
const GEO_DEFAULTS = { radius:100, strict:true, maxAccuracy:50, allowFront:false, requireNote:false, requirePhoto:true, watermark:'GeoVisit', companyName:'', salesSeeAll:true, salesAddCustomer:true };
let SET = { ...GEO_DEFAULTS, autoGallery:true };
try{ SET.autoGallery = localStorage.getItem('gv_gallery')!=='0'; }catch(e){}

const S = { user:null, profile:null, role:null, customers:[], visits:[], team:[], pos:null, posErr:null, tab:'', filter:'today', q:'', hist:'today', histSales:'', map:null, meMarker:null, addr:'', setupDone:true };
const unsub = [];
let fb, auth, db;

/* ---------------- Firebase init ---------------- */
function initFirebase(){
  if(!window.FIREBASE_CONFIG){ return false; }
  fb = firebase.initializeApp(FIREBASE_CONFIG);
  auth = firebase.auth(); db = firebase.firestore();
  if(window.USE_EMULATOR){ auth.useEmulator('http://127.0.0.1:9099',{disableWarnings:true}); db.useEmulator('127.0.0.1',8080); }
  db.enablePersistence({synchronizeTabs:true}).catch(()=>{});
  return true;
}
const toEmail = u => { u=String(u||'').trim().toLowerCase(); return u.includes('@')? u : u.replace(/[^a-z0-9._-]/g,'')+USER_DOMAIN; };
const showUser = e => String(e||'').endsWith(USER_DOMAIN)? e.slice(0,-USER_DOMAIN.length) : e;
function authErr(e){
  const c=e&&e.code||''; return ({ 'auth/invalid-credential':'Username/email atau password salah', 'auth/wrong-password':'Password salah', 'auth/user-not-found':'Akun tidak ditemukan',
    'auth/invalid-login-credentials':'Username/email atau password salah', 'auth/email-already-in-use':'Username/email sudah dipakai', 'auth/weak-password':'Password minimal 6 karakter',
    'auth/invalid-email':'Format username/email tidak valid', 'auth/network-request-failed':'Tidak ada koneksi internet', 'auth/too-many-requests':'Terlalu banyak percobaan, coba lagi nanti',
    'permission-denied':'Akses ditolak' })[c] || (e&&e.message) || 'Terjadi kesalahan';
}

/* ---------------- navigation ---------------- */
const TABS = {
  sales: [ ['visit','Visit','<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="17" rx="3"/><path d="M9 3v3M15 3v3M8.5 13l2.5 2.5 4.5-5"/></svg>'], ['route','Pelanggan',IC.pin], ['map','Peta','<svg viewBox="0 0 24 24"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>'], ['history','Riwayat','<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>'], ['account','Akun','<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.3-6.5 8-6.5s7 2 8 6.5"/></svg>'] ],
  supervisor: [ ['dash','Dashboard','<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>'],
    ['visits','Kunjungan',IC.cam], ['map','Peta','<svg viewBox="0 0 24 24"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>'],
    ['customers','Pelanggan','<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.2c2.7.2 4.6 2 5 4.8"/></svg>'],
    ['team','Tim','<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="3.2"/><circle cx="5" cy="10" r="2.4"/><circle cx="19" cy="10" r="2.4"/><path d="M6.5 20c.5-3.5 2.7-5.5 5.5-5.5s5 2 5.5 5.5M1.5 19c.3-2.3 1.6-3.7 3.5-3.9M22.5 19c-.3-2.3-1.6-3.7-3.5-3.9"/></svg>'],
    ['geo','Setting',IC.target] ],
};
function buildTabbar(){
  const tb=$('#tabbar'); const tabs=TABS[S.role]||[];
  tb.innerHTML = `<div class="brand"><img src="icon-192.png" alt=""><span>GeoVisit<small>${S.role==='supervisor'?'Supervisor':'Sales'}</small></span></div>`+
    tabs.map(([k,l,ic])=>`<button data-tab="${k}">${ic}<span>${l}</span></button>`).join('');
  tb.classList.toggle('hidden', !tabs.length);
  tb.querySelectorAll('button').forEach(b=>b.onclick=()=>go(b.dataset.tab));
  document.body.dataset.role=S.role||'';
}
function go(tab){
  if(S.dayOff!==0 && !['visits','history'].includes(tab)){ S.dayOff=0; if(S.role==='supervisor' && S.hist==='today' && db) subscribeSupVisits(); }
  S.tab=tab; document.querySelectorAll('#tabbar button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab)); render(); $('#view').scrollTop=0; }
function render(){
  if(S.map){ S.map.remove(); S.map=null; S.meMarker=null; }
  const v=$('#view');
  if(!S.user||!S.profile) return renderLogin(v);
  const views = S.role==='supervisor'
    ? {dash:renderDash, visits:renderVisits, map:renderSupMap, customers:renderSupCustomers, team:renderTeam, geo:renderGeoSettings}
    : {visit:renderSalesVisit, route:renderRoute, map:renderSalesMap, history:renderMyVisits, account:renderAccount};
  (views[S.tab]||Object.values(views)[0])(v);
}
window.appBack = function(){
  if(CI.active){ CI.close(); return true; }
  if(!$('#sheet').classList.contains('hidden')){ closeSheet(); return true; }
  const first=(TABS[S.role]||[[]])[0][0];
  if(S.user && S.tab && S.tab!==first){ go(first); return true; }
  return false;
};

/* ---------------- LOGIN ---------------- */
function renderLogin(v){
  $('#tabbar').classList.add('hidden');
  if(!window.FIREBASE_CONFIG){
    v.innerHTML=`<div class="login"><div class="glass card login-card"><img src="icon-192.png" class="login-logo"><h1>GeoVisit</h1>
      <div class="sub">Aplikasi belum terhubung ke server. Isi <b>config.js</b> dengan konfigurasi Firebase.</div></div></div>`; return;
  }
  const setup = !S.setupDone;
  v.innerHTML=`<div class="login"><div class="glass card login-card">
    <img src="icon-192.png" class="login-logo" alt="">
    <h1 style="text-align:center">Geo<span class="grad-text">Visit</span></h1>
    <div class="sub" style="text-align:center;margin-bottom:22px">${setup?'Buat akun <b>Supervisor</b> pertama':'Masuk ke akun Anda'}</div>
    ${setup?`<div class="field"><label>Nama lengkap</label><input class="input" id="lgName" placeholder="Nama supervisor"></div>`:''}
    <div class="field"><label>${setup?'Email':'Username atau email'}</label><input class="input" id="lgUser" autocomplete="username" autocapitalize="none" placeholder="${setup?'email@perusahaan.com':'mis. andrian'}"></div>
    <div class="field"><label>Password</label><input class="input" id="lgPass" type="password" autocomplete="${setup?'new-password':'current-password'}" placeholder="••••••"></div>
    <button class="btn primary block" id="lgGo" style="padding:16px;margin-top:6px">${setup?'Buat Akun Supervisor':'Masuk'}</button>
    <div id="lgErr" class="sub" style="color:#fda4af;text-align:center;margin-top:12px;min-height:18px"></div>
    ${!setup?`<div class="sub" style="text-align:center;font-size:12.5px">Lupa password? Hubungi supervisor Anda.</div>`:''}
  </div></div>`;
  const doIt=async()=>{
    const btn=$('#lgGo'), err=$('#lgErr'); err.textContent=''; btn.disabled=true; btn.innerHTML='<span class="spinner"></span>';
    try{
      const email=toEmail($('#lgUser').value), pw=$('#lgPass').value;
      if(setup){
        const name=$('#lgName').value.trim(); if(!name) throw {message:'Isi nama lengkap'};
        const cred=await auth.createUserWithEmailAndPassword(email,pw);
        const b=db.batch();
        b.set(db.doc('meta/setup'),{owner:cred.user.uid, at:Date.now()});
        b.set(db.doc('users/'+cred.user.uid),{name, email, role:'supervisor', active:true, createdAt:Date.now()});
        b.set(db.doc('settings/geotag'),{...GEO_DEFAULTS, updatedAt:Date.now()});
        await b.commit();
        S.setupDone=true; await loadProfile(cred.user);
      } else {
        await auth.signInWithEmailAndPassword(email,pw);
      }
    }catch(e){ err.textContent=authErr(e); btn.disabled=false; btn.textContent=setup?'Buat Akun Supervisor':'Masuk'; }
  };
  $('#lgGo').onclick=doIt; $('#lgPass').onkeydown=e=>{ if(e.key==='Enter') doIt(); };
}
async function checkSetup(){
  try{ const d=await db.doc('meta/setup').get(); S.setupDone=d.exists; }catch(e){ S.setupDone=true; }
}

async function loadProfile(user){
  const snap=await db.doc('users/'+user.uid).get();
  if(!snap.exists){ toast('Akun ini belum terdaftar oleh supervisor'); await auth.signOut(); return; }
  const p=snap.data();
  if(!p.active){ toast('Akun dinonaktifkan. Hubungi supervisor.',4000); await auth.signOut(); return; }
  S.user=user; S.profile=p; S.role=p.role;
  startListeners();
  buildTabbar(); go(TABS[S.role][0][0]);
  startGPS();
}
function stopListeners(){ while(unsub.length) try{ unsub.pop()(); }catch(e){} }
function startListeners(){
  stopListeners();
  unsub.push(db.doc('settings/geotag').onSnapshot(d=>{ Object.assign(SET,GEO_DEFAULTS,d.data()||{}); if(['account','geo','route'].includes(S.tab) && !CI.active && !document.activeElement.matches('input,textarea,select')) render(); },()=>{}));
  unsub.push(db.collection('customers').onSnapshot(q=>{ S.customers=q.docs.map(d=>({id:d.id,...d.data()})); softRender(); },e=>console.warn(e)));
  unsub.push(db.doc('users/'+S.user.uid).onSnapshot(d=>{ const p=d.data(); if(p && !p.active){ toast('Akun dinonaktifkan oleh supervisor',4000); logout(); } else if(p){ S.profile=p; } },()=>{}));
  if(S.role==='supervisor'){
    subscribeSupVisits();
    unsub.push(db.collection('users').onSnapshot(q=>{ S.team=q.docs.map(d=>({uid:d.id,...d.data()})); softRender(); },()=>{}));
  } else {
    salesBackfillYm();
    unsub.push(db.collection('visits').where('salesId','==',S.user.uid).where('ym','in',[ymOf(Date.now()),ymOf(new Date().setDate(0))]).onSnapshot(q=>{ S.visits=q.docs.map(d=>({id:d.id,...d.data()})); softRender(); },e=>console.warn(e)));
  }
}
const ymOf = t => { const d=new Date(t); return d.getFullYear()+'-'+pad(d.getMonth()+1); };
const ymDone=new Set();
function backfillYm(docs){ // isi field bulan (ym) untuk kunjungan lama / dari aplikasi versi lama
  const miss=docs.filter(x=>!x.ym && !ymDone.has(x.id)); if(!miss.length) return; miss.forEach(x=>ymDone.add(x.id));
  for(let i=0;i<miss.length;i+=400){ const b=db.batch(); miss.slice(i,i+400).forEach(x=>b.update(db.doc('visits/'+x.id),{ym:ymOf(x.time)})); b.commit().catch(()=>{}); }
}
async function salesBackfillYm(){ // sekali per HP: kunjungan lama milik sales ini
  try{ if(localStorage.getItem('gv_ym_'+S.user.uid)) return; }catch(e){}
  try{ const q=await db.collection('visits').where('salesId','==',S.user.uid).get(); backfillYm(q.docs.map(d=>({id:d.id,...d.data()}))); try{ localStorage.setItem('gv_ym_'+S.user.uid,'1'); }catch(e){} }catch(e){}
}
let visitUnsub=null;
S.dayOff=0;   // 0 = hari ini, -1 = kemarin, dst.
function selDay(){ const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+S.dayOff); return d; }
function dayRange(){ const a=selDay(); const b=new Date(a); b.setDate(b.getDate()+1); return [a.getTime(),b.getTime()]; }
function dayLabel(){ return S.dayOff===0?'Hari ini':S.dayOff===-1?'Kemarin':''; }
function dayBarHTML(){
  const d=selDay(); const iso=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); const t=new Date(); const max=t.getFullYear()+'-'+pad(t.getMonth()+1)+'-'+pad(t.getDate());
  return `<div class="daybar glass"><button class="iconbtn" id="dPrev" aria-label="Hari sebelumnya">‹</button>
    <label class="dmid"><b>${fmtDate(d)}</b><span>${dayLabel()||'Ketuk untuk pilih tanggal'}</span><input type="date" id="dPick" value="${iso}" max="${max}"></label>
    <button class="iconbtn" id="dNext" aria-label="Hari berikutnya" ${S.dayOff>=0?'disabled':''}>›</button></div>`;
}
function bindDayBar(v,after){
  const set=off=>{ S.dayOff=Math.min(0,off); S.hist='today'; after(); };
  if($('#dPrev',v)) $('#dPrev',v).onclick=()=>set(S.dayOff-1);
  if($('#dNext',v)) $('#dNext',v).onclick=()=>set(S.dayOff+1);
  if($('#dPick',v)) $('#dPick',v).onchange=e=>{ if(!e.target.value) return; const [y,m,dd]=e.target.value.split('-').map(Number); const t=new Date(); t.setHours(0,0,0,0); set(Math.round((new Date(y,m-1,dd)-t)/864e5)); };
  // geser layar kiri/kanan untuk ganti tanggal
  let x0=null; v.ontouchstart=e=>{ x0=S.hist==='today'?e.touches[0].clientX:null; };
  v.ontouchend=e=>{ if(x0==null) return; const dx=e.changedTouches[0].clientX-x0; x0=null; if(Math.abs(dx)>70) set(S.dayOff+(dx>0?-1:1)); };
}
function subscribeSupVisits(){
  if(visitUnsub){ visitUnsub(); }
  let q=db.collection('visits');
  if(S.hist==='today'){ const [a,b]=dayRange(); q=q.where('time','>=',a).where('time','<',b); }
  else { const days= S.hist==='7'?7: S.hist==='30'?30: 3650; const d=new Date(); d.setHours(0,0,0,0); q=q.where('time','>=',d.getTime()-days*864e5); }
  visitUnsub=q.orderBy('time','desc').onSnapshot(q=>{ S.visits=q.docs.map(x=>({id:x.id,...x.data()})); backfillYm(S.visits); softRender(); },e=>console.warn(e));
  unsub.push(()=>visitUnsub&&visitUnsub());
}
let srT;
function softRender(){ // render ulang tanpa mengganggu input/peta/checkin
  clearTimeout(srT); srT=setTimeout(()=>{
    if(CI.active) return;
    if(document.activeElement && document.activeElement.matches('input,textarea,select') && $('#view').contains(document.activeElement)) { if(S.tab==='customers'||S.tab==='route') drawList&&drawList(); return; }
    if(!$('#sheet').classList.contains('hidden')) return;
    if(S.tab==='map') return;
    render();
  },250);
}
async function logout(){ stopListeners(); if(watchId!=null) navigator.geolocation.clearWatch(watchId); watchId=null; S.user=null; S.profile=null; S.role=null; S.visits=[]; S.customers=[]; await auth.signOut().catch(()=>{}); buildTabbar(); render(); }

/* ---------------- customers visible for sales ---------------- */
function myCustomers(){
  if(S.role!=='sales') return S.customers;
  const mine=S.customers.filter(c=>c.salesId===S.user.uid);
  return SET.salesSeeAll? S.customers.filter(c=>!c.salesId||c.salesId===S.user.uid) : mine;
}
function itemHTML(c,showSales){
  const d=distTo(c); const done=visitedToday(c);
  const sales= showSales&&c.salesId? (S.team.find(t=>t.uid===c.salesId)||{}).name : '';
  let badge = !hasLoc(c)? '<span class="badge warn">Tanpa lokasi</span>' : `<span class="badge ${d!=null&&d<=SET.radius?'ok':''}" data-dist="${esc(c.id)}">${fmtDist(d)}</span>`;
  return `<button class="glass item" data-cid="${esc(c.id)}"><div class="avatar ${done?'done':''}">${done?IC.check.replace('<svg','<svg style="width:22px;height:22px;fill:none;stroke:#fff;stroke-width:3"'):esc(initials(c.nama))}</div>
   <div class="meta"><div class="name">${esc(c.nama)}</div><div class="addr">${esc(c.alamat||'—')}</div>${c.hari?String(c.hari).split('/').map(h=>`<span class="tag">${esc(h)}</span>`).join(''):''}${sales?`<span class="tag" style="color:#c4b5fd">👤 ${esc(sales)}</span>`:''}</div>${badge}</button>`;
}
function bindItems(root){ root.querySelectorAll('[data-cid]').forEach(b=>b.onclick=()=>openCustomer(b.dataset.cid)); }

/* ================= SALES VIEWS ================= */
let drawList=null;
function renderRoute(v){
  const day=todayName(); const list=myCustomers();
  const sched=list.filter(c=>scheduledOn(c,day));
  const doneIds=new Set(S.visits.filter(x=>sameDay(x.time,Date.now())&&x.status!=='in').map(x=>x.customerId));
  v.innerHTML=`<h1>Pelanggan</h1><div class="sub" style="margin-bottom:12px">${list.length} pelanggan · jadwal hari ${day}: ${sched.length}</div>
  <div class="glass card gps" id="gpscard"></div>
  <div class="glass search">${IC.search}<input id="q" placeholder="Cari pelanggan…" value="${esc(S.q)}"></div>
  <div class="chips">${[['today','Rute '+day],['near','Terdekat'],['all','Semua'],['noloc','Tanpa lokasi']].map(([k,l])=>`<button class="chip ${S.filter===k?'on':''}" data-f="${k}">${l}</button>`).join('')}</div>
  ${SET.salesAddCustomer?`<button class="btn ghost block" id="addC" style="margin:4px 0 12px">+ Tambah Pelanggan Baru</button>`:''}
  <div class="list grid" id="clist"></div>`;
  updateGpsCard(); if($('#addC')) $('#addC').onclick=()=>customerForm();
  drawList=()=>{
    const q=S.q.toLowerCase().trim();
    let l=list.filter(c=>{
      if(S.filter==='today' && !scheduledOn(c,day)) return false;
      if(S.filter==='noloc' && hasLoc(c)) return false;
      if(q && !(`${c.nama} ${c.alamat} ${c.kode} ${c.telp}`.toLowerCase().includes(q))) return false; return true; });
    l.sort((a,b)=> (S.filter==='today'? (doneIds.has(a.id)-doneIds.has(b.id)) : 0) || ((distTo(a)??1e12)-(distTo(b)??1e12)) || a.nama.localeCompare(b.nama));
    if(S.filter==='near') l=l.slice(0,30);
    const el=$('#clist'); if(!el) return;
    el.innerHTML=l.length? l.slice(0,300).map(c=>itemHTML(c)).join('') : `<div class="glass card empty">${S.filter==='today'?'Tidak ada rute untuk hari '+day+'.':'Tidak ada pelanggan.'}</div>`;
    bindItems(el);
  };
  $('#q').oninput=e=>{ S.q=e.target.value; drawList(); };
  v.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{ S.filter=b.dataset.f; v.querySelectorAll('[data-f]').forEach(x=>x.classList.toggle('on',x===b)); drawList(); });
  drawList();
}
const isOpenV = x => x.status==='in';
function openVisitNow(){ return S.visits.filter(isOpenV).sort((a,b)=>b.time-a.time)[0]; }
function custOf(x){ return S.customers.find(c=>c.id===x.customerId) || {id:x.customerId,nama:x.customerName,alamat:x.customerAddress||''}; }
const hm = t => fmtTime(t).slice(0,5);
function stBadge(x){ return isOpenV(x)? '<span class="stb in">Check-In</span>' : x.status==='out'? '<span class="stb out">Check-Out</span>' : '<span class="stb out">Selesai</span>'; }
function vrowHTML(x,showSales){
  return `<button class="vrow ${isOpenV(x)?'open':''}" data-vid="${esc(x.id)}"><span class="vtime">${hm(x.time)}</span>
    <div class="meta"><div class="name">${esc(x.customerName)}</div><div class="vsub">${stBadge(x)}${x.outTime?`<span>${hm(x.time)} – ${hm(x.outTime)} · ${Math.max(1,Math.round((x.outTime-x.time)/60000))} mnt</span>`:''}${showSales?`<span>👤 ${esc(x.salesName)}</span>`:''}</div></div>
    <span class="vmore">${IC.more||'⋮'}</span></button>`;
}
function renderSalesVisit(v){
  const now=Date.now(); const today=S.visits.filter(x=>sameDay(x.time,now)).sort((a,b)=>a.time-b.time);
  const bengkel=new Set(today.map(x=>x.customerId)).size;
  const d0=new Date(); d0.setDate(1); d0.setHours(0,0,0,0);
  const bulan=new Set(S.visits.filter(x=>x.time>=d0.getTime()).map(x=>x.customerId)).size;
  const open=today.filter(isOpenV).length;
  v.innerHTML=`
  <div class="hero glass vhero">
    <div style="min-width:0"><div class="sub" style="color:rgba(255,255,255,.8)">${fmtDate(now)}</div>
      <div class="hero-name">Hai, ${esc(String(S.profile.name||'').split(' ')[0])} 👋</div>
      <div class="sub" style="color:rgba(255,255,255,.85)">${SET.companyName?esc(SET.companyName)+' · ':''}${bengkel} bengkel hari ini</div></div>
    <div class="bigstat"><b>${bengkel}</b><span>bengkel<br>hari ini</span></div>
  </div>
  <div class="row between" style="margin:18px 4px 8px"><h2 style="margin:0">Visit hari ini</h2><span class="sub">${today.length} visit${open?` · <b style="color:#bef264">${open} belum check-out</b>`:''}</span></div>
  <div class="vlist glass">${today.length? today.map(x=>vrowHTML(x)).join('') : '<div class="empty">Belum ada visit hari ini.<br>Tekan <b>Tambah Visit</b> untuk check-in.</div>'}</div>
  <div class="addbar"><button class="btn primary block addvisit" id="addVisit"><span class="plus">+</span> Tambah Visit</button></div>
  <div class="row between" style="margin:22px 4px 8px"><h2 style="margin:0">Bengkel terdekat</h2><button class="chip" id="nearAll">Lihat semua</button></div>
  <div class="glass card gps" id="gpscard"></div>
  <div class="list" id="nearList"></div>`;
  v.querySelectorAll('[data-vid]').forEach(x=>x.onclick=()=>openVisit(x.dataset.vid));
  $('#addVisit').onclick=startNewVisit;
  $('#nearAll').onclick=()=>{ S.filter='near'; go('route'); };
  updateGpsCard(); drawNear();
}
let nearKey='';
function drawNear(force){
  const el=$('#nearList'); if(!el) return;
  if(!S.pos){ el.innerHTML='<div class="glass card empty" style="padding:22px">Menunggu lokasi GPS…</div>'; return; }
  const k=S.pos.lat.toFixed(4)+','+S.pos.lng.toFixed(4)+':'+S.customers.length;
  if(!force && k===nearKey && el.children.length) return; nearKey=k;
  const l=myCustomers().filter(hasLoc).map(c=>[c,distTo(c)]).sort((a,b)=>a[1]-b[1]).slice(0,5).map(x=>x[0]);
  el.innerHTML=l.length? l.map(c=>itemHTML(c)).join('') : '<div class="glass card empty">Belum ada pelanggan dengan koordinat.</div>';
  bindItems(el);
}
function startNewVisit(){
  const o=openVisitNow();
  if(o){ if(confirmBox(`Anda masih check-in di ${o.customerName}.\nCheck-out dulu sekarang?`)) CI.open(custOf(o),'out',o); return; }
  pickCustomer();
}
function pickCustomer(){
  const day=todayName(); const list=myCustomers(); let q='';
  const b=openSheet(`<div class="row between"><b style="font-size:19px">Pilih Pelanggan</b><button class="iconbtn glass" id="shClose">${IC.x}</button></div>
    <div class="glass search" style="margin-top:12px">${IC.search}<input id="pq" placeholder="Cari nama / alamat / kode…"></div>
    <div class="chips" style="padding-top:0"><button class="chip on" data-pm="near">Terdekat</button><button class="chip" data-pm="today">Jadwal ${day}</button><button class="chip" data-pm="all">Semua A-Z</button></div><div id="plist"></div>`);
  let mode='near';
  b.querySelectorAll('[data-pm]').forEach(x=>x.onclick=()=>{ mode=x.dataset.pm; b.querySelectorAll('[data-pm]').forEach(y=>y.classList.toggle('on',y===x)); draw(); });
  $('#shClose',b).onclick=closeSheet;
  const draw=()=>{ const t=q.toLowerCase().trim();
    const l=list.filter(c=>(!t||`${c.nama} ${c.alamat} ${c.kode} ${c.telp}`.toLowerCase().includes(t)) && (mode!=='today'||scheduledOn(c,day)))
      .sort((a,c)=> mode==='all'? a.nama.localeCompare(c.nama) : ((distTo(a)??1e12)-(distTo(c)??1e12))||a.nama.localeCompare(c.nama)).slice(0,80);
    $('#plist',b).innerHTML=l.length? l.map(c=>itemHTML(c)).join('') : '<div class="sub" style="text-align:center;padding:20px">Tidak ditemukan</div>';
    $('#plist',b).querySelectorAll('[data-cid]').forEach(x=>x.onclick=()=>{ const c=S.customers.find(y=>y.id===x.dataset.cid); closeSheet(); setTimeout(()=>CI.open(c,'in'),60); });
  };
  $('#pq',b).oninput=e=>{ q=e.target.value; draw(); }; draw();
}
function renderSalesMap(v){ renderMapCommon(v, myCustomers(), S.visits.filter(x=>sameDay(x.time,Date.now())), false); }
function visitItemHTML(v,showSales){
  return `<button class="glass item" data-vid="${esc(v.id)}"><img class="thumb" src="${v.thumb||'icon-192.png'}" alt="">
   <div class="meta"><div class="name">${esc(v.customerName)}</div><div class="addr">${showSales?'👤 '+esc(v.salesName)+' · ':''}${fmtDate(v.time)} · ${fmtTime(v.time).slice(0,5)}</div>${stBadge(v)} ${v.hasil?`<span class="tag">${esc(v.hasil)}</span>`:''}${v._pending?'<span class="tag" style="color:#fde68a">⏳ menunggu sinyal</span>':''}</div>
   <span class="badge ${v.outTime?'ok':'warn'}" title="Durasi kunjungan">${v.outTime?'⏱ '+fmtDur(durMin(v)):'Belum check-out'}</span></button>`;
}
function periodFilter(list){
  const now=Date.now();
  return list.filter(v=> S.hist==='today'? sameDay(v.time,selDay()) : S.hist==='7'? now-v.time<7*864e5 : S.hist==='30'? now-v.time<30*864e5 : true).sort((a,b)=>b.time-a.time);
}
const PERIODS={today:'Per hari','7':'7 hari','30':'30 hari',all:'Semua'};
const oldMonths={};
function salesSource(){
  if(S.hist!=='today') return S.visits;
  const ym=ymOf(selDay()); const loaded=[ymOf(Date.now()),ymOf(new Date().setDate(0))];
  if(loaded.includes(ym)) return S.visits;
  if(!oldMonths[ym]){ oldMonths[ym]='loading';
    db.collection('visits').where('salesId','==',S.user.uid).where('ym','==',ym).get().then(q=>{ oldMonths[ym]=q.docs.map(d=>({id:d.id,...d.data()})); if(S.tab==='history') render(); }).catch(()=>{ delete oldMonths[ym]; }); }
  return Array.isArray(oldMonths[ym])? oldMonths[ym] : [];
}
function renderMyVisits(v){
  const src=salesSource(); const list=periodFilter(src); const inR=list.filter(x=>x.inRadius).length;
  const loading=S.hist==='today' && !src.length && oldMonths[ymOf(selDay())]==='loading';
  v.innerHTML=`<div class="row between"><div><h1>Kunjungan Saya</h1><div class="sub">${list.length} kunjungan · ${inR} dalam radius</div></div></div>
   <div class="chips">${Object.entries(PERIODS).map(([k,l])=>`<button class="chip ${S.hist===k?'on':''}" data-h="${k}">${l}</button>`).join('')}</div>
   ${S.hist==='today'?dayBarHTML():''}
   <div class="list grid">${list.length? list.map(x=>visitItemHTML(x)).join('') : `<div class="glass card empty">${loading?'<span class="spinner"></span> Memuat…':'Belum ada kunjungan pada tanggal / periode ini.'}</div>`}</div>`;
  v.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>{ S.hist=b.dataset.h; if(S.hist==='today') S.dayOff=0; render(); });
  bindDayBar(v,render);
  v.querySelectorAll('[data-vid]').forEach(x=>x.onclick=()=>openVisit(x.dataset.vid));
}
function renderAccount(v){
  v.innerHTML=`<h1>Akun</h1>
  <div class="glass card row" style="gap:14px;margin-top:14px"><div class="avatar" style="width:58px;height:58px;font-size:20px">${esc(initials(S.profile.name))}</div>
    <div style="min-width:0"><div style="font-size:19px;font-weight:800">${esc(S.profile.name)}</div><div class="sub">${esc(showUser(S.user.email))} · Sales</div></div></div>
  <h2>Aturan geotag <span class="sub" style="font-size:13px">(diatur supervisor)</span></h2>
  <div class="glass card">
    ${ruleRow('Radius maksimal',SET.radius+' m')}${ruleRow('Wajib dalam radius',SET.strict?'Ya':'Tidak')}${ruleRow('Akurasi GPS minimal','±'+SET.maxAccuracy+' m')}
    ${ruleRow('Kamera depan',SET.allowFront?'Boleh':'Tidak boleh')}${ruleRow('Catatan wajib',SET.requireNote?'Ya':'Tidak')}
  </div>
  ${window.AndroidBridge?`<h2>Perangkat</h2><div class="glass card"><div class="setrow"><div><b>Simpan foto ke Galeri</b><div class="sub" style="font-size:12.5px">Folder Pictures/GeoVisit</div></div><label class="switch"><input type="checkbox" id="sGal" ${SET.autoGallery?'checked':''}><i></i></label></div></div>`:''}
  <button class="btn danger block" id="lo" style="margin-top:22px">Keluar</button>
  <div class="sub" style="text-align:center;margin:22px 0 10px">GeoVisit Sales v2.9 · Peta © OpenStreetMap</div>`;
  if($('#sGal')) $('#sGal').onchange=e=>{ SET.autoGallery=e.target.checked; try{localStorage.setItem('gv_gallery',e.target.checked?'1':'0');}catch(x){} };
  $('#lo').onclick=()=>{ if(confirmBox('Keluar dari akun?')) logout(); };
}
const ruleRow=(k,v)=>`<div class="setrow"><span class="sub">${k}</span><b>${v}</b></div>`;

/* ================= SUPERVISOR VIEWS ================= */
function salesList(){ return S.team.filter(t=>t.role==='sales'); }
function renderDash(v){
  const today=S.visits.filter(x=>sameDay(x.time,Date.now()));
  const sales=salesList(); const activeIds=new Set(today.map(x=>x.salesId));
  const inR=today.filter(x=>x.inRadius).length; const doneT=today.filter(x=>x.outTime);
  const avgT=doneT.length? Math.round(doneT.reduce((a,x)=>a+durMin(x),0)/doneT.length) : null;
  const day=todayName(); const sched=S.customers.filter(c=>scheduledOn(c,day));
  const per=sales.map(s=>{ const vs=today.filter(x=>x.salesId===s.uid); const last=vs.sort((a,b)=>b.time-a.time)[0];
    const mySched=sched.filter(c=>c.salesId===s.uid).length; const dn=vs.filter(x=>x.outTime);
    return {s,n:vs.length,inR:vs.filter(x=>x.inRadius).length,last,mySched,avg:dn.length?Math.round(dn.reduce((a,x)=>a+durMin(x),0)/dn.length):null}; }).sort((a,b)=>b.n-a.n);
  v.innerHTML=`<div class="sub">${fmtDate(Date.now())}</div><h1>Dashboard <span class="grad-text">Supervisor</span></h1>
  <div class="kpis">
    <div class="glass stat"><b>${today.length}</b><span>Kunjungan hari ini</span></div>
    <div class="glass stat"><b>${activeIds.size}<small>/${sales.length}</small></b><span>Sales aktif</span></div>
    <div class="glass stat"><b>${today.length?Math.round(inR/today.length*100):0}%</b><span>Dalam radius</span></div>
    <div class="glass stat"><b>${fmtDur(avgT)}</b><span>Rata-rata durasi</span></div>
  </div>
  <div class="home-grid"><div>
    <div class="row between"><h2>Performa sales hari ini</h2><button class="chip" onclick="S.vmode='dur';go('visits')">⏱ Durasi per bengkel</button></div>
    ${per.length? per.map(p=>`<div class="glass item"><div class="avatar ${p.n?'done':''}">${esc(initials(p.s.name))}</div><div class="meta"><div class="name">${esc(p.s.name)}${p.s.active?'':' <span class="tag">nonaktif</span>'}</div>
      <div class="addr">${p.last?'Terakhir: '+esc(p.last.customerName)+' · '+fmtTime(p.last.time).slice(0,5):'Belum ada kunjungan'}</div></div>
      <div style="text-align:right"><b style="font-size:20px">${p.n}</b><div class="sub" style="font-size:11.5px">${p.inR} dlm radius${p.avg!=null?' · ⏱ '+fmtDur(p.avg):''}</div></div></div>`).join('')
      : `<div class="glass card empty">Belum ada akun sales.<br><button class="btn primary" style="margin-top:12px" onclick="go('team')">Tambah Sales</button></div>`}
    ${S.customers.length?'':`<div class="glass card" style="margin-top:12px"><b>Database pelanggan masih kosong</b><div class="sub" style="margin:6px 0 12px">Import Excel atau muat data awal ${window.SEED_CUSTOMERS?SEED_CUSTOMERS.length:''} pelanggan.</div><button class="btn primary block" onclick="go('customers')">Buka Pelanggan</button></div>`}
  </div><div>
    <h2>Kunjungan terbaru</h2>
    <div class="list">${today.length? today.sort((a,b)=>b.time-a.time).slice(0,12).map(x=>visitItemHTML(x,true)).join('') : '<div class="glass card empty">Belum ada kunjungan hari ini.</div>'}</div>
  </div></div>`;
  v.querySelectorAll('[data-vid]').forEach(x=>x.onclick=()=>openVisit(x.dataset.vid));
}
const durMin = x => x.outTime? Math.max(1,Math.round((x.outTime-x.time)/60000)) : null;
const fmtDur = m => m==null? '—' : m<60? m+' mnt' : Math.floor(m/60)+' j '+(m%60)+' mnt';
function durationHTML(list){
  const done=list.filter(x=>x.outTime); const tot=done.reduce((a,x)=>a+durMin(x),0);
  const avg=done.length? Math.round(tot/done.length) : null; const open=list.filter(isOpenV).length;
  const per=salesList().map(s=>{ const d=done.filter(x=>x.salesId===s.uid); return {s,n:d.length,avg:d.length?Math.round(d.reduce((a,x)=>a+durMin(x),0)/d.length):null,tot:d.reduce((a,x)=>a+durMin(x),0)}; }).filter(p=>p.n);
  const multiDay = S.hist!=='today';
  return `<div class="kpis">
    <div class="glass stat"><b>${done.length}</b><span>Selesai check-out</span></div>
    <div class="glass stat"><b>${fmtDur(avg)}</b><span>Rata-rata per bengkel</span></div>
    <div class="glass stat"><b>${fmtDur(tot||null)}</b><span>Total waktu di bengkel</span></div>
    <div class="glass stat"><b>${open}</b><span>Belum check-out</span></div></div>
   ${!S.histSales && per.length>1?`<h2>Rata-rata per sales</h2><div class="glass card">${per.map(p=>`<div class="setrow"><span>${esc(p.s.name)} <span class="sub">(${p.n} bengkel)</span></span><b>${fmtDur(p.avg)}</b></div>`).join('')}</div>`:''}
   <h2>Durasi per bengkel</h2>
   <div class="glass dtable"><div class="drow dhead"><span>Bengkel</span><span>In</span><span>Out</span><span>Durasi</span></div>
   ${list.length? list.slice().sort((a,b)=>b.time-a.time).map(x=>`<button class="drow" data-vid="${esc(x.id)}"><span><b>${esc(x.customerName)}</b><small>${[S.histSales?'':'👤 '+esc(x.salesName), multiDay?fmtDate(x.time):''].filter(Boolean).join(' · ')}</small></span><span>${hm(x.time)}</span><span>${x.outTime?hm(x.outTime):'<span class="stb in">Check-In</span>'}</span><span class="dur ${durMin(x)>=60?'long':''}">${fmtDur(durMin(x))}</span></button>`).join('') : '<div class="empty">Belum ada kunjungan pada periode ini.</div>'}</div>`;
}
function renderVisits(v){
  let list=periodFilter(S.visits); if(S.histSales) list=list.filter(x=>x.salesId===S.histSales);
  const inR=list.filter(x=>x.inRadius).length; S.vmode=S.vmode||'list';
  v.innerHTML=`<div class="row between"><div><h1>Kunjungan</h1><div class="sub">${list.length} kunjungan · ${inR} dalam radius</div></div><button class="btn ghost" id="exp">${IC.dl} Excel</button></div>
   <div class="seg glass"><button class="${S.vmode==='list'?'on':''}" data-vm="list">Daftar kunjungan</button><button class="${S.vmode==='dur'?'on':''}" data-vm="dur">Durasi per bengkel</button></div>
   <div class="chips">${Object.entries(PERIODS).map(([k,l])=>`<button class="chip ${S.hist===k?'on':''}" data-h="${k}">${l}</button>`).join('')}</div>
   ${S.hist==='today'?dayBarHTML():''}
   <select class="input" id="fs" style="margin-bottom:12px"><option value="">Semua sales</option>${salesList().map(s=>`<option value="${s.uid}" ${S.histSales===s.uid?'selected':''}>${esc(s.name)}</option>`).join('')}</select>
   ${S.vmode==='dur'? durationHTML(list) : `<div class="list grid">${list.length? list.map(x=>visitItemHTML(x,true)).join('') : '<div class="glass card empty">Belum ada kunjungan pada periode ini.</div>'}</div>`}`;
  v.querySelectorAll('[data-vm]').forEach(b=>b.onclick=()=>{ S.vmode=b.dataset.vm; render(); });
  v.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>{ S.hist=b.dataset.h; if(S.hist==='today') S.dayOff=0; subscribeSupVisits(); render(); });
  bindDayBar(v,()=>{ subscribeSupVisits(); render(); });
  $('#fs').onchange=e=>{ S.histSales=e.target.value; render(); };
  v.querySelectorAll('[data-vid]').forEach(x=>x.onclick=()=>openVisit(x.dataset.vid));
  $('#exp').onclick=()=>exportVisits(list);
}
function renderSupMap(v){ renderMapCommon(v, S.customers, S.visits.filter(x=>sameDay(x.time,Date.now())), true); }
function renderSupCustomers(v){
  const sales=salesList();
  v.innerHTML=`<div class="row between"><div><h1>Pelanggan</h1><div class="sub">${S.customers.length} pelanggan · ${S.customers.filter(hasLoc).length} punya koordinat</div></div></div>
   <div class="btns" style="margin-top:12px"><button class="btn primary" id="addC">+ Tambah Pelanggan</button><button class="btn ghost" id="imp">${IC.up} Import Excel</button><button class="btn ghost" id="expC">${IC.dl} Export</button>
   ${window.SEED_CUSTOMERS&&SEED_CUSTOMERS.length&&S.customers.length<SEED_CUSTOMERS.length?`<button class="btn ghost" id="seed">Muat data awal (${SEED_CUSTOMERS.length})</button>`:''}</div>
   <input type="file" id="impFile" accept=".xlsx,.xls,.csv" class="hidden">
   <div class="glass search">${IC.search}<input id="q" placeholder="Cari nama, alamat, kode…" value="${esc(S.q)}"></div>
   <div class="chips">${[['all','Semua'],['unassigned','Belum dibagi'],['noloc','Tanpa lokasi'],...sales.map(s=>[s.uid,s.name])].map(([k,l])=>`<button class="chip ${S.filter===k?'on':''}" data-f="${esc(k)}">${esc(l)}</button>`).join('')}</div>
   <div class="list grid" id="clist"></div>`;
  if(!['all','unassigned','noloc',...sales.map(s=>s.uid)].includes(S.filter)) S.filter='all';
  drawList=()=>{
    const q=S.q.toLowerCase().trim();
    const l=S.customers.filter(c=>{
      if(S.filter==='unassigned' && c.salesId) return false;
      if(S.filter==='noloc' && hasLoc(c)) return false;
      if(!['all','unassigned','noloc'].includes(S.filter) && c.salesId!==S.filter) return false;
      if(q && !(`${c.nama} ${c.alamat} ${c.kode} ${c.telp} ${c.id}`.toLowerCase().includes(q))) return false; return true; }).sort((a,b)=>a.nama.localeCompare(b.nama));
    const el=$('#clist'); if(!el) return;
    el.innerHTML=l.length? l.slice(0,400).map(c=>itemHTML(c,true)).join('') : '<div class="glass card empty">Tidak ada pelanggan.</div>'; bindItems(el);
  };
  $('#q').oninput=e=>{ S.q=e.target.value; drawList(); };
  v.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{ S.filter=b.dataset.f; v.querySelectorAll('[data-f]').forEach(x=>x.classList.toggle('on',x===b)); drawList(); });
  drawList();
  $('#addC').onclick=()=>customerForm();
  $('#imp').onclick=()=>$('#impFile').click();
  $('#impFile').onchange=e=>importCustomers(e.target.files[0]);
  $('#expC').onclick=exportCustomers;
  if($('#seed')) $('#seed').onclick=async()=>{ if(!confirmBox(`Muat ${SEED_CUSTOMERS.length} pelanggan awal ke server?`)) return; await saveCustomers(SEED_CUSTOMERS); };
}
async function saveCustomers(list){
  toast('Menyimpan '+list.length+' pelanggan…',8000);
  try{
    for(let i=0;i<list.length;i+=400){
      const b=db.batch();
      list.slice(i,i+400).forEach(c=>{ const {id,...rest}=c; const clean={}; Object.entries(rest).forEach(([k,v])=>{ if(v!==undefined) clean[k]=v; }); b.set(db.doc('customers/'+String(id).replace(/\//g,'_')),{...clean,updatedAt:Date.now()},{merge:true}); });
      await b.commit();
    }
    toast(`✅ ${list.length} pelanggan tersimpan`);
  }catch(e){ toast('Gagal: '+authErr(e),5000); }
}
async function importCustomers(file){
  if(!file) return;
  try{
    const wb=XLSX.read(await file.arrayBuffer());
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''});
    const list=rows.map(normRow).filter(Boolean);
    if(!list.length) return toast('Tidak ada data pelanggan yang terbaca');
    // kolom "Sales" (opsional) → bagi ke sales berdasarkan nama/username
    rows.forEach((r,i)=>{ const key=Object.keys(r).find(k=>/^sales$|nama sales|username sales/i.test(k)); if(key&&list[i]){ const n=String(r[key]).trim().toLowerCase(); const s=salesList().find(t=>t.name.toLowerCase()===n||showUser(t.email).toLowerCase()===n); if(s) list[i].salesId=s.uid; } });
    await saveCustomers(list);
  }catch(e){ toast('Gagal membaca file: '+e.message); }
}
function exportCustomers(){
  const rows=S.customers.map(c=>({'ID Customer':c.id,'Nama':c.nama,'Kota':c.kota,'Alamat':c.alamat,'Latitude':c.lat,'Longitude':c.lng,'Tags (separator: /)':c.hari,'Nomor Telepon':c.telp,'Kode Eksternal Customer':c.kode,'Sales':(S.team.find(t=>t.uid===c.salesId)||{}).name||''}));
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Customers');
  saveBlob(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'Data_Pelanggan_GeoVisit.xlsx');
}
function renderTeam(v){
  const team=[...S.team].sort((a,b)=>(a.role>b.role?-1:1)||a.name.localeCompare(b.name));
  v.innerHTML=`<div class="row between"><div><h1>Tim</h1><div class="sub">${salesList().length} sales · ${team.filter(t=>t.role==='supervisor').length} supervisor</div></div><button class="btn primary" id="add">+ Tambah</button></div>
   <div class="list grid" style="margin-top:14px">${team.map(t=>{ const n=S.visits.filter(x=>x.salesId===t.uid&&sameDay(x.time,Date.now())).length;
     return `<button class="glass item" data-uid="${t.uid}"><div class="avatar ${t.active?'':'off'}">${esc(initials(t.name))}</div><div class="meta"><div class="name">${esc(t.name)}</div>
     <div class="addr">${esc(showUser(t.email))} · ${t.role==='supervisor'?'Supervisor':'Sales'}</div>${t.active?'':'<span class="tag" style="color:#fda4af">Nonaktif</span>'}</div>
     ${t.role==='sales'?`<span class="badge">${n} hari ini</span>`:''}</button>`; }).join('')}</div>
   <h2>Akun saya</h2><div class="glass card row between"><div><b>${esc(S.profile.name)}</b><div class="sub">${esc(showUser(S.user.email))}</div></div><button class="btn danger" id="lo">Keluar</button></div>`;
  $('#add').onclick=addMember; $('#lo').onclick=()=>{ if(confirmBox('Keluar dari akun?')) logout(); };
  v.querySelectorAll('[data-uid]').forEach(b=>b.onclick=()=>openMember(b.dataset.uid));
}
function addMember(){
  const b=openSheet(`<div class="row between"><b style="font-size:19px">Tambah Anggota Tim</b><button class="iconbtn glass" id="shClose">${IC.x}</button></div>
   <div class="field" style="margin-top:14px"><label>Nama lengkap</label><input class="input" id="mName" placeholder="mis. Andrian Saputra"></div>
   <div class="field"><label>Username (atau email)</label><input class="input" id="mUser" autocapitalize="none" placeholder="mis. andrian"></div>
   <div class="field"><label>Password awal (min. 6 karakter)</label><input class="input" id="mPass" placeholder="mis. sales123"></div>
   <div class="field"><label>Peran</label><select class="input" id="mRole"><option value="sales">Sales</option><option value="supervisor">Supervisor</option></select></div>
   <button class="btn primary block" id="mGo">Buat Akun</button><div id="mErr" class="sub" style="color:#fda4af;margin-top:10px"></div>`);
  $('#shClose',b).onclick=closeSheet;
  $('#mGo',b).onclick=async()=>{
    const name=$('#mName',b).value.trim(), user=$('#mUser',b).value.trim(), pw=$('#mPass',b).value, role=$('#mRole',b).value;
    if(!name||!user) return $('#mErr',b).textContent='Nama dan username wajib diisi';
    $('#mGo',b).disabled=true;
    try{
      let sec=firebase.apps.find(a=>a.name==='secondary') || firebase.initializeApp(FIREBASE_CONFIG,'secondary');
      const sa=sec.auth(); if(window.USE_EMULATOR) try{ sa.useEmulator('http://127.0.0.1:9099',{disableWarnings:true}); }catch(e){}
      await sa.setPersistence(firebase.auth.Auth.Persistence.NONE);
      const email=toEmail(user);
      const cred=await sa.createUserWithEmailAndPassword(email,pw); await sa.signOut();
      await db.doc('users/'+cred.user.uid).set({name,email,role,active:true,createdAt:Date.now(),createdBy:S.user.uid});
      closeSheet(); toast(`✅ Akun ${name} dibuat. Login: ${showUser(email)}`,5000);
    }catch(e){ $('#mErr',b).textContent=authErr(e); $('#mGo',b).disabled=false; }
  };
}
function openMember(uid){
  const t=S.team.find(x=>x.uid===uid); if(!t) return;
  const custs=S.customers.filter(c=>c.salesId===uid).length;
  const vs=S.visits.filter(x=>x.salesId===uid).length;
  const self=uid===S.user.uid;
  const b=openSheet(`<div class="row" style="gap:14px"><div class="avatar" style="width:56px;height:56px;font-size:19px">${esc(initials(t.name))}</div><div style="flex:1"><div style="font-size:20px;font-weight:800">${esc(t.name)}</div><div class="sub">${esc(showUser(t.email))} · ${t.role==='supervisor'?'Supervisor':'Sales'}</div></div><button class="iconbtn glass" id="shClose">${IC.x}</button></div>
   <div class="kv"><span>Status</span><span>${t.active?'Aktif':'Nonaktif'}</span><span>Pelanggan</span><span>${custs} pelanggan dibagikan</span><span>Kunjungan</span><span>${vs} (periode terpilih)</span></div>
   <div class="field"><label>Nama</label><input class="input" id="tName" value="${esc(t.name)}"></div>
   <div class="btns"><button class="btn primary" id="tSave">Simpan Nama</button>
   ${self?'':`<button class="btn ${t.active?'danger':'ghost'}" id="tAct">${t.active?'Nonaktifkan':'Aktifkan'}</button>`}
   ${t.email.endsWith(USER_DOMAIN)?'':`<button class="btn ghost" id="tReset">Kirim Reset Password</button>`}</div>
   ${t.role==='sales'?`<button class="btn ghost block" id="tVis" style="margin-top:10px">Lihat kunjungan ${esc(t.name.split(' ')[0])}</button>`:''}
   <div class="sub" style="font-size:12.5px;margin-top:12px">Lupa password akun username? Nonaktifkan akun lama lalu buat akun baru.</div>`);
  $('#shClose',b).onclick=closeSheet;
  $('#tSave',b).onclick=async()=>{ await db.doc('users/'+uid).update({name:$('#tName',b).value.trim()}); toast('Tersimpan'); closeSheet(); };
  if($('#tAct',b)) $('#tAct',b).onclick=async()=>{ await db.doc('users/'+uid).update({active:!t.active}); toast(t.active?'Akun dinonaktifkan':'Akun diaktifkan'); closeSheet(); };
  if($('#tReset',b)) $('#tReset',b).onclick=async()=>{ try{ await auth.sendPasswordResetEmail(t.email); toast('Email reset dikirim ke '+t.email); }catch(e){ toast(authErr(e)); } };
  if($('#tVis',b)) $('#tVis',b).onclick=()=>{ closeSheet(); S.histSales=uid; go('visits'); };
}
function renderGeoSettings(v){
  const s=SET;
  v.innerHTML=`<h1>Setting Auto Geotag</h1><div class="sub">Berlaku untuk semua sales secara otomatis</div>
  <div class="home-grid"><div>
  <h2>Lokasi & radius</h2>
  <div class="glass card">
   <div class="field"><label>Radius maksimal dari lokasi pelanggan: <b id="rv">${s.radius} m</b></label><input type="range" id="gRad" min="25" max="1000" step="25" value="${s.radius}" style="width:100%;accent-color:#a855f7"></div>
   <div class="field"><label>Akurasi GPS minimal: <b id="av">±${s.maxAccuracy} m</b></label><input type="range" id="gAcc" min="10" max="500" step="10" value="${s.maxAccuracy}" style="width:100%;accent-color:#a855f7"><div class="sub" style="font-size:12px;margin-top:4px">Foto ditolak jika sinyal GPS lebih buruk dari ini</div></div>
   ${toggle('gStrict','Wajib dalam radius','Sales tidak bisa check-in jika terlalu jauh dari pelanggan',s.strict)}
  </div></div><div>
  <h2>Foto & laporan</h2>
  <div class="glass card">
   ${toggle('gFront','Izinkan kamera depan','Untuk foto selfie di lokasi',s.allowFront)}
   ${toggle('gNote','Catatan wajib diisi','Sales harus menulis catatan kunjungan',s.requireNote)}
   ${toggle('gAll','Sales lihat pelanggan yang belum dibagi','Jika mati, sales hanya melihat pelanggan miliknya',s.salesSeeAll)}
   ${toggle('gAdd','Sales boleh tambah pelanggan baru','Untuk toko baru (NOO) yang ditemukan di lapangan',s.salesAddCustomer)}
   <div class="field" style="margin-top:12px"><label>Teks watermark di foto</label><input class="input" id="gWm" value="${esc(s.watermark)}" maxlength="30"></div>
   <div class="field"><label>Nama perusahaan (opsional, dicetak di foto)</label><input class="input" id="gCo" value="${esc(s.companyName)}" maxlength="40"></div>
  </div></div></div>
  <button class="btn primary block" id="gSave" style="margin-top:16px;padding:16px">Simpan & Terapkan ke Semua Sales</button>
  <div class="sub" style="text-align:center;margin:12px 0 10px;font-size:12.5px">${s.updatedAt?'Terakhir diubah '+fmtDate(s.updatedAt)+' '+fmtTime(s.updatedAt).slice(0,5):''}</div>
  <h2>Arsip foto bulanan</h2>
  <div class="glass card">
    <div class="sub" style="font-size:13.5px;margin-bottom:10px">Download laporan Excel + semua foto kunjungan satu bulan dalam file .zip, lalu hapus foto dari server supaya kuota gratis tidak penuh. Data kunjungan, jam, durasi, dan foto kecil tetap ada di aplikasi. <b>Sebaiknya dilakukan di laptop.</b></div>
    <select class="input" id="arMonth">${archiveMonths().map(m=>`<option value="${m.v}">${m.l}</option>`).join('')}</select>
    <button class="btn primary block" id="arGo" style="margin-top:10px">${IC.dl} Download Arsip</button>
    <div class="sub" id="arMsg" style="margin-top:10px;font-size:13px"></div>
  </div><div style="height:30px"></div>`;
  $('#arGo').onclick=()=>runArchive($('#arMonth').value);
  $('#gRad').oninput=e=>$('#rv').textContent=e.target.value+' m';
  $('#gAcc').oninput=e=>$('#av').textContent='±'+e.target.value+' m';
  $('#gSave').onclick=async()=>{
    const d={ radius:+$('#gRad').value, maxAccuracy:+$('#gAcc').value, strict:$('#gStrict').checked, allowFront:$('#gFront').checked, requireNote:$('#gNote').checked, salesSeeAll:$('#gAll').checked, salesAddCustomer:$('#gAdd').checked,
      watermark:$('#gWm').value.trim()||'GeoVisit', companyName:$('#gCo').value.trim(), updatedAt:Date.now(), updatedBy:S.user.uid };
    try{ await db.doc('settings/geotag').set(d,{merge:true}); toast('✅ Setting diterapkan ke semua sales'); }catch(e){ toast('Gagal: '+authErr(e)); }
  };
}
/* ---------------- arsip bulanan ---------------- */
const BULAN_P=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
function archiveMonths(){ const out=[]; const d=new Date(); d.setDate(1);
  for(let i=0;i<24;i++){ out.push({v:d.getFullYear()+'-'+pad(d.getMonth()+1), l:BULAN_P[d.getMonth()]+' '+d.getFullYear()+(i===0?' (bulan ini)':'')}); d.setMonth(d.getMonth()-1); }
  return out; }
async function runArchive(ym){
  const msg=$('#arMsg'), btn=$('#arGo'); const say=t=>{ if(msg) msg.innerHTML=t; };
  const [y,m]=ym.split('-').map(Number); const from=new Date(y,m-1,1).getTime(), to=new Date(y,m,1).getTime();
  btn.disabled=true; say('<span class="spinner"></span> Mengambil data kunjungan…');
  try{
    const q=await db.collection('visits').where('time','>=',from).where('time','<',to).orderBy('time').get({source:'server'});
    const list=q.docs.map(d=>({id:d.id,...d.data()}));
    if(!list.length){ say('Tidak ada kunjungan di bulan ini.'); btn.disabled=false; return; }
    const files=[]; const name=`Arsip_GeoVisit_${ym}`;
    files.push({name:`${name}/Laporan_Kunjungan_${ym}.xlsx`, data:exportVisits(list,true)});
    const photoIds=[]; let n=0;
    for(const v of list){
      const sub=`${name}/${String(v.salesName||'Sales').replace(/[^A-Za-z0-9]+/g,'_')}/`;
      for(const [pid,tag,time] of [[v.id,'IN',v.time],[v.id+'_out','OUT',v.outTime]]){
        if(tag==='OUT' && v.status!=='out') continue;
        n++; say(`<span class="spinner"></span> Mengambil foto ${n}… (${list.length} kunjungan)`);
        try{ const p=await db.doc('photos/'+pid).get({source:'server'}); if(!p.exists) continue;
          const bin=atob(p.data().data); const a=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) a[i]=bin.charCodeAt(i);
          files.push({name:sub+tag+'_'+photoName({...v,time}), data:a}); photoIds.push(pid);
        }catch(e){}
      }
    }
    say('<span class="spinner"></span> Membuat file zip…');
    const zip=makeZip(files); saveBlob(zip, name+'.zip');
    const mb=(zip.size/1048576).toFixed(1);
    say(`✅ Arsip ${list.length} kunjungan, ${photoIds.length} foto (${mb} MB) sudah didownload sebagai <b>${name}.zip</b>.`);
    if(!photoIds.length){ btn.disabled=false; return; }
    await new Promise(r=>setTimeout(r,800));
    if(!confirmBox(`Pastikan file ${name}.zip sudah tersimpan dan bisa dibuka.\n\nHapus ${photoIds.length} foto ${ym} dari server sekarang? Data kunjungan & foto kecil tetap ada. Ini tidak bisa dibatalkan.`)){ say(msg.innerHTML+'<br>Foto di server tidak dihapus.'); btn.disabled=false; return; }
    say('<span class="spinner"></span> Menghapus foto dari server…');
    for(let i=0;i<photoIds.length;i+=400){ const b=db.batch(); photoIds.slice(i,i+400).forEach(id=>b.delete(db.doc('photos/'+id))); await b.commit(); }
    const vids=[...new Set(photoIds.map(id=>id.replace(/_out$/,'')))];
    for(let i=0;i<vids.length;i+=400){ const b=db.batch(); vids.slice(i,i+400).forEach(id=>b.update(db.doc('visits/'+id),{archived:true})); await b.commit(); }
    say(`✅ Selesai. ${photoIds.length} foto ${ym} sudah diarsipkan dan dihapus dari server.`); toast('Arsip selesai');
  }catch(e){ say('Gagal: '+esc(authErr(e))); }
  btn.disabled=false;
}
/* zip sederhana (tanpa kompresi; foto JPG memang sudah terkompres) */
const CRC_T=(()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
function crc32(a){ let c=0xFFFFFFFF; for(let i=0;i<a.length;i++) c=CRC_T[(c^a[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function makeZip(files){
  const enc=new TextEncoder(); const parts=[], central=[]; let off=0;
  const now=new Date(); const dt=((now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1)), dd=(((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate());
  for(const f of files){
    const nm=enc.encode(f.name), data=f.data, crc=crc32(data);
    const h=new DataView(new ArrayBuffer(30)); h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x0800,true); h.setUint16(8,0,true);
    h.setUint16(10,dt,true); h.setUint16(12,dd,true); h.setUint32(14,crc,true); h.setUint32(18,data.length,true); h.setUint32(22,data.length,true); h.setUint16(26,nm.length,true); h.setUint16(28,0,true);
    parts.push(h.buffer,nm,data);
    const c=new DataView(new ArrayBuffer(46)); c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint16(8,0x0800,true); c.setUint16(10,0,true);
    c.setUint16(12,dt,true); c.setUint16(14,dd,true); c.setUint32(16,crc,true); c.setUint32(20,data.length,true); c.setUint32(24,data.length,true); c.setUint16(28,nm.length,true);
    c.setUint32(42,off,true); central.push(c.buffer,nm);
    off+=30+nm.length+data.length;
  }
  const csize=central.reduce((a,b)=>a+(b.byteLength),0);
  const e=new DataView(new ArrayBuffer(22)); e.setUint32(0,0x06054b50,true); e.setUint16(8,files.length,true); e.setUint16(10,files.length,true); e.setUint32(12,csize,true); e.setUint32(16,off,true);
  return new Blob([...parts,...central,e.buffer],{type:'application/zip'});
}
const toggle=(id,t,d,on)=>`<div class="setrow"><div><b>${t}</b><div class="sub" style="font-size:12.5px">${d}</div></div><label class="switch"><input type="checkbox" id="${id}" ${on?'checked':''}><i></i></label></div>`;

/* ---------------- shared: map ---------------- */
function renderMapCommon(v, custs, todayVisits, sup){
  const day=todayName(); const doneIds=new Set(todayVisits.filter(x=>x.status!=='in').map(x=>x.customerId));
  v.innerHTML=`<div class="row between"><div><h1>Peta</h1><div class="sub"><span style="color:#f472b6">●</span> Rute hari ini &nbsp;<span style="color:#34d399">●</span> Sudah dikunjungi &nbsp;<span style="color:#93c5fd">●</span> Lainnya${sup?' &nbsp;<span style="color:#fbbf24">◆</span> Titik check-in':''}</div></div>
    <button class="iconbtn glass" id="meBtn">${IC.target}</button></div><div class="glass mapwrap"><div id="bigmap"></div></div>`;
  const withLoc=custs.filter(hasLoc);
  const center= S.pos? [S.pos.lat,S.pos.lng] : withLoc.length? [withLoc[0].lat,withLoc[0].lng] : [-2.5,118];
  S.map=L.map('bigmap').setView(center,13); tiles().addTo(S.map); const pts=[];
  withLoc.forEach(c=>{ const done=doneIds.has(c.id), sch=scheduledOn(c,day);
    const m=L.circleMarker([c.lat,c.lng],{radius:8,color:'#fff',weight:2,fillColor:done?'#34d399':sch?'#f472b6':'#93c5fd',fillOpacity:.95}).addTo(S.map);
    m.bindPopup(`<b>${esc(c.nama)}</b><br><span style="opacity:.8">${esc(c.alamat)}</span><br><button class="btn primary" style="margin-top:8px;padding:8px 12px;font-size:13px" onclick="openCustomer('${esc(c.id)}')">Buka</button>`); pts.push([c.lat,c.lng]); });
  if(sup) todayVisits.forEach(x=>{ const m=L.marker([x.lat,x.lng],{icon:L.divIcon({className:'',html:`<div class="ck-pin ${x.inRadius?'':'bad'}">${esc(initials(x.salesName))}</div>`,iconSize:[30,30],iconAnchor:[15,15]})}).addTo(S.map);
    m.bindPopup(`<b>${esc(x.salesName)}</b> → ${esc(x.customerName)}<br>${fmtTime(x.time)} · ${x.distance!=null?fmtDist(x.distance):'?'}<br><button class="btn primary" style="margin-top:8px;padding:8px 12px;font-size:13px" onclick="openVisit('${esc(x.id)}')">Lihat foto</button>`); });
  if(S.pos) S.meMarker=L.marker([S.pos.lat,S.pos.lng],{icon:meIcon(),zIndexOffset:1000}).addTo(S.map);
  if((!S.pos||sup) && pts.length) S.map.fitBounds(pts,{padding:[30,30]});
  $('#meBtn').onclick=()=>{ if(S.pos) S.map.setView([S.pos.lat,S.pos.lng],16); else toast('Lokasi belum tersedia'); };
  setTimeout(()=>S.map&&S.map.invalidateSize(),200);
}

/* ---------------- customer detail ---------------- */
function openCustomer(id){
  const c=S.customers.find(x=>x.id===id); if(!c) return;
  const vs=S.visits.filter(v=>v.customerId===id).sort((a,b)=>b.time-a.time);
  const sup=S.role==='supervisor'; const d=distTo(c);
  const openHere=!sup && vs.find(isOpenV);
  const b=openSheet(`
   <div class="row" style="gap:14px"><div class="avatar" style="width:56px;height:56px;font-size:19px">${esc(initials(c.nama))}</div>
    <div style="flex:1;min-width:0"><div style="font-size:20px;font-weight:800">${esc(c.nama)}</div><div class="sub">${hasLoc(c)?'Jarak dari Anda: <b data-dist="'+esc(c.id)+'">'+fmtDist(d)+'</b>':'Belum ada koordinat lokasi'}</div></div>
    <button class="iconbtn glass" id="shClose">${IC.x}</button></div>
   ${hasLoc(c)?'<div class="minimap" id="miniMap"></div>':''}
   <div class="kv"><span>Alamat</span><span>${esc(c.alamat||'—')}${c.kota?', '+esc(c.kota):''}</span><span>Telepon</span><span>${esc(c.telp||'—')}</span><span>Jadwal</span><span>${esc(c.hari||'—')}</span>
    <span>Kode</span><span>${esc(c.kode||'—')} · ID ${esc(c.id)}</span>${hasLoc(c)?`<span>Latitude</span><span>${(+c.lat).toFixed(6)}</span><span>Longitude</span><span>${(+c.lng).toFixed(6)}</span>`:''}</div>
   ${sup?`<div class="kv" style="margin-top:0"><span>Sales</span><span>${esc((S.team.find(t=>t.uid===c.salesId)||{}).name||'Belum dibagi')}</span></div><button class="btn primary block" id="cEdit">✏️ Edit Pelanggan & Titik Koordinat</button>`
   :(openHere?`<button class="btn primary block" id="shCheckin" style="padding:16px">${IC.cam} Check-out (Foto Geotag)</button>`:`<button class="btn primary block" id="shCheckin" style="padding:16px">${IC.cam} Check-in (Foto Geotag)</button>`)}
   <div class="btns" style="margin-top:10px">
    ${hasLoc(c)?`<button class="btn ghost" id="shNav">${IC.nav} Navigasi</button>`:''}
    ${c.telp?`<button class="btn ghost" id="shTel">${IC.phone} Telepon</button><button class="btn ghost" id="shWa">${IC.wa} WhatsApp</button>`:''}
    <button class="btn ghost" id="shLoc">${IC.target} ${hasLoc(c)?'Perbarui':'Set'} Lokasi</button>
   </div>
   <h2 style="margin-left:0">Riwayat kunjungan (${vs.length})</h2>
   ${vs.length? vs.slice(0,10).map(x=>visitItemHTML(x,sup)).join('') : '<div class="sub">Belum ada kunjungan.</div>'}`);
  $('#shClose',b).onclick=closeSheet;
  if($('#shCheckin',b)) $('#shCheckin',b).onclick=()=>{ closeSheet();
    if(openHere) return CI.open(c,'out',openHere);
    const o=openVisitNow(); if(o){ if(confirmBox(`Anda masih check-in di ${o.customerName}.\nCheck-out dulu sekarang?`)) CI.open(custOf(o),'out',o); return; }
    CI.open(c,'in'); };
  if($('#cEdit',b)) $('#cEdit',b).onclick=()=>{ closeSheet(); setTimeout(()=>customerForm(c),50); };
  if($('#shNav',b)) $('#shNav',b).onclick=()=>openExternal(`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`);
  if($('#shTel',b)) $('#shTel',b).onclick=()=>openExternal('tel:'+c.telp);
  if($('#shWa',b)) $('#shWa',b).onclick=()=>openExternal('https://wa.me/'+waNumber(c.telp));
  $('#shLoc',b).onclick=async()=>{
    if(!S.pos || S.pos.approx) return toast('Lokasi GPS belum akurat, tunggu sebentar');
    if(S.pos.acc>SET.maxAccuracy) return toast(`Akurasi GPS ±${Math.round(S.pos.acc)} m, perlu ≤ ±${SET.maxAccuracy} m`);
    if(!confirmBox(`Simpan lokasi Anda sekarang (±${Math.round(S.pos.acc)} m) sebagai lokasi ${c.nama}?`)) return;
    try{ await db.doc('customers/'+c.id).update({lat:S.pos.lat,lng:S.pos.lng,locUpdated:Date.now(),locBy:S.user.uid}); toast('Lokasi pelanggan diperbarui'); closeSheet(); }catch(e){ toast(authErr(e)); }
  };
  b.querySelectorAll('[data-vid]').forEach(x=>x.onclick=()=>openVisit(x.dataset.vid));
  if(hasLoc(c)) setTimeout(()=>{
    sheetMap=L.map('miniMap',{zoomControl:false,attributionControl:false}).setView([c.lat,c.lng],16);
    tiles().addTo(sheetMap); L.circle([c.lat,c.lng],{radius:SET.radius,color:'#a855f7',weight:1,fillOpacity:.15}).addTo(sheetMap);
    L.marker([c.lat,c.lng]).addTo(sheetMap); if(S.pos) L.marker([S.pos.lat,S.pos.lng],{icon:meIcon()}).addTo(sheetMap);
  },60);
}


/* ---------------- tambah / edit pelanggan ---------------- */
function parseCoords(t){
  t=String(t||'').trim(); if(!t) return null;
  try{ t=decodeURIComponent(t); }catch(e){}
  const pats=[/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|ll|query|destination|center)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/, /(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/];
  for(const re of pats){ const m=t.match(re); if(m){ const lat=+m[1], lng=+m[2]; if(Math.abs(lat)<=90 && Math.abs(lng)<=180) return {lat,lng}; } }
  return null;
}
function customerForm(c){
  const edit=!!c; c=c||{}; const sup=S.role==='supervisor';
  const days=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu']; const sel=new Set(String(c.hari||'').split('/').map(x=>x.trim()).filter(Boolean));
  let pt= hasLoc(c)? {lat:+c.lat,lng:+c.lng} : null;
  const b=openSheet(`<div class="row between"><b style="font-size:19px">${edit?'Edit':'Tambah'} Pelanggan</b><button class="iconbtn glass" id="shClose">${IC.x}</button></div>
   <div class="field" style="margin-top:14px"><label>Nama toko / pelanggan *</label><input class="input" id="fNama" value="${esc(c.nama||'')}" placeholder="mis. MAJU JAYA MOTOR"></div>
   <div class="row" style="gap:10px;align-items:flex-end"><div class="field" style="flex:1"><label>Latitude</label><input class="input" id="fLat" inputmode="decimal" placeholder="1.158428" value="${pt?pt.lat.toFixed(6):''}"></div>
     <div class="field" style="flex:1"><label>Longitude</label><input class="input" id="fLng" inputmode="decimal" placeholder="104.026459" value="${pt?pt.lng.toFixed(6):''}"></div>
     <button class="iconbtn glass" id="fGps" title="Pakai lokasi saya" style="flex:none;margin-bottom:12px">${IC.target}</button></div>
   <div class="sub" id="fKoorMsg" style="font-size:12px;margin:-4px 4px 8px">Dari Google Maps: tekan lama titik lokasi, salin angkanya (angka pertama = Latitude, kedua = Longitude). Bisa juga tempel langsung "1.15, 104.02" atau link Google Maps di kolom Latitude, nanti dipisah otomatis. Atau ketuk peta di bawah.</div>
   <div class="minimap" id="fMap" style="height:210px"></div>
   <div class="field"><label>Alamat</label><textarea class="input" id="fAlamat" style="min-height:60px" placeholder="Terisi otomatis dari titik koordinat">${esc(c.alamat||'')}</textarea></div>
   <div class="row" style="gap:10px"><div class="field" style="flex:1"><label>Kota</label><input class="input" id="fKota" value="${esc(c.kota||'')}"></div><div class="field" style="flex:1"><label>Telepon</label><input class="input" id="fTelp" inputmode="tel" value="${esc(c.telp||'')}"></div></div>
   <div class="row" style="gap:10px"><div class="field" style="flex:1"><label>Kode eksternal</label><input class="input" id="fKode" value="${esc(c.kode||'')}"></div><div class="field" style="flex:1"><label>ID pelanggan</label><input class="input" id="fId" value="${esc(c.id||'')}" ${edit?'disabled':''} placeholder="otomatis"></div></div>
   <div class="field"><label>Jadwal kunjungan</label><div class="chips" style="flex-wrap:wrap;padding-top:0">${days.map(d=>`<button class="chip ${sel.has(d)?'on':''}" data-day="${d}">${d}</button>`).join('')}</div></div>
   ${sup?`<div class="field"><label>Dibagikan ke sales</label><select class="input" id="fSales"><option value="">— Belum dibagi (semua sales bisa lihat) —</option>${salesList().map(s=>`<option value="${s.uid}" ${c.salesId===s.uid?'selected':''}>${esc(s.name)}</option>`).join('')}</select></div>`:''}
   <button class="btn primary block" id="fSave" style="padding:16px">${IC.check} ${edit?'Simpan Perubahan':'Tambah Pelanggan'}</button>
   ${edit&&sup?`<button class="btn danger block" id="fDel" style="margin-top:10px">Hapus Pelanggan</button>`:''}<div id="fErr" class="sub" style="color:#fda4af;margin-top:10px"></div>`);
  $('#shClose',b).onclick=closeSheet;
  b.querySelectorAll('[data-day]').forEach(x=>x.onclick=()=>{ const d=x.dataset.day; sel.has(d)?sel.delete(d):sel.add(d); x.classList.toggle('on'); });
  let marker=null;
  const setPt=async(p,fromMap,typed)=>{ pt=p; if(typed!=='lat') $('#fLat',b).value=p.lat.toFixed(6); if(typed!=='lng') $('#fLng',b).value=p.lng.toFixed(6);
    if(marker) marker.setLatLng([p.lat,p.lng]); else if(sheetMap){ marker=L.marker([p.lat,p.lng],{draggable:true}).addTo(sheetMap); marker.on('dragend',e=>{ const l=e.target.getLatLng(); setPt({lat:l.lat,lng:l.lng},true); }); }
    if(sheetMap && !fromMap) sheetMap.setView([p.lat,p.lng],17);
    $('#fKoorMsg',b).textContent='✓ Titik koordinat tersimpan';
    if(!$('#fAlamat',b).value.trim()){ const a=await reverseGeocode(p.lat,p.lng); if(!/offline|tidak ditemukan/i.test(a) && !$('#fAlamat',b).value.trim()) $('#fAlamat',b).value=a; } };
  const readLL=()=>{ const la=parseFloat(String($('#fLat',b).value).replace(',','.')), ln=parseFloat(String($('#fLng',b).value).replace(',','.')); return (!isNaN(la)&&!isNaN(ln)&&Math.abs(la)<=90&&Math.abs(ln)<=180)? {lat:la,lng:ln} : null; };
  const onLL=which=>e=>{ const raw=e.target.value;
    if(/[,;\s]\s*-?\d|maps|goo\.gl|@/.test(raw.trim())){ const p=parseCoords(raw); if(p) return setPt(p); if(/goo\.gl|maps\.app/.test(raw)) return $('#fKoorMsg',b).textContent='Link pendek belum bisa dibaca. Buka link-nya, lalu salin angka koordinatnya.'; }
    const p=readLL(); if(p) setPt(p,false,which); else { pt=null; $('#fKoorMsg',b).textContent=($('#fLat',b).value||$('#fLng',b).value)?'Isi Latitude dan Longitude dengan angka, contoh 1.158428 dan 104.026459':''; } };
  $('#fLat',b).oninput=onLL('lat'); $('#fLng',b).oninput=onLL('lng');
  $('#fGps',b).onclick=()=>{ if(!S.pos) return toast('Lokasi belum tersedia'); setPt({lat:S.pos.lat,lng:S.pos.lng}); };
  setTimeout(()=>{
    const ctr= pt || (S.pos?{lat:S.pos.lat,lng:S.pos.lng}:null) || (S.customers.find(hasLoc)||{lat:-2.5,lng:118});
    sheetMap=L.map('fMap',{attributionControl:false}).setView([+ctr.lat,+ctr.lng], pt?17:13); tiles().addTo(sheetMap);
    if(pt){ marker=L.marker([pt.lat,pt.lng],{draggable:true}).addTo(sheetMap); marker.on('dragend',e=>{ const l=e.target.getLatLng(); setPt({lat:l.lat,lng:l.lng},true); }); }
    sheetMap.on('click',e=>setPt({lat:e.latlng.lat,lng:e.latlng.lng},true));
  },60);
  $('#fSave',b).onclick=async()=>{
    const nama=$('#fNama',b).value.trim().toUpperCase(); if(!nama) return $('#fErr',b).textContent='Nama pelanggan wajib diisi';
    if(($('#fLat',b).value.trim()||$('#fLng',b).value.trim()) && !pt) return $('#fErr',b).textContent='Latitude / Longitude belum valid';
    let id=edit? c.id : ($('#fId',b).value.trim() || ('C'+Date.now().toString(36).toUpperCase())); id=id.replace(/\//g,'_');
    if(!edit && S.customers.some(x=>x.id===id)) return $('#fErr',b).textContent='ID pelanggan sudah dipakai';
    const data={ nama, alamat:$('#fAlamat',b).value.trim(), kota:$('#fKota',b).value.trim(), telp:$('#fTelp',b).value.trim(), kode:$('#fKode',b).value.trim(),
      hari:days.filter(d=>sel.has(d)).join('/'), lat:pt?pt.lat:null, lng:pt?pt.lng:null, updatedAt:Date.now() };
    if(sup) data.salesId=$('#fSales',b).value; else if(!edit){ data.salesId=S.user.uid; }
    if(!edit){ data.createdAt=Date.now(); data.createdBy=S.user.uid; }
    $('#fSave',b).disabled=true;
    try{ const w=db.doc('customers/'+id).set(data,{merge:true}); await Promise.race([w,new Promise(r=>setTimeout(r,2000))]);
      closeSheet(); toast(edit?'✅ Pelanggan diperbarui':'✅ Pelanggan ditambahkan & langsung muncul di HP sales'); }
    catch(e){ $('#fErr',b).textContent=authErr(e); $('#fSave',b).disabled=false; }
  };
  if($('#fDel',b)) $('#fDel',b).onclick=async()=>{ if(!confirmBox(`Hapus pelanggan ${c.nama}? Riwayat kunjungan tetap tersimpan.`)) return; await db.doc('customers/'+c.id).delete(); closeSheet(); toast('Pelanggan dihapus'); };
}

/* ---------------- visit detail ---------------- */
function b64ToBlob(b64){ const bin=atob(b64); const a=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) a[i]=bin.charCodeAt(i); return new Blob([a],{type:'image/jpeg'}); }
async function openVisit(id){
  const v=S.visits.find(x=>x.id===id); if(!v) return;
  const sup=S.role==='supervisor'; const mineOpen=!sup && isOpenV(v);
  const loc=(lat,lng,acc,addr,dist,inR,rad)=>`<span>Latitude</span><span>${(+lat).toFixed(6)}</span><span>Longitude</span><span>${(+lng).toFixed(6)}</span><span>Akurasi</span><span>±${Math.round(acc)} m</span>
    <span>Alamat GPS</span><span>${esc(addr||'-')}</span>
    <span>Jarak</span><span><span class="badge ${inR?'ok':'bad'}">${dist!=null?fmtDist(dist):'Tanpa lokasi pelanggan'} · ${inR?'Dalam radius':'Di luar radius'}</span> <span class="sub">(maks ${rad||'-'} m)</span></span>`;
  const ph=(k,thumb)=>`<div id="ph_${k}" class="phwrap"><img class="preview" src="${thumb||''}" style="filter:blur(2px)"><div class="sub" style="text-align:center;margin-top:6px"><span class="spinner"></span> Memuat foto…</div></div>`;
  const b=openSheet(`<div class="row between"><div><b style="font-size:18px">${esc(v.customerName)}</b><div class="sub">👤 ${esc(v.salesName)} · ${fmtDate(v.time)}</div></div><button class="iconbtn glass" id="shClose">${IC.x}</button></div>
   <div style="margin:10px 0">${stBadge(v)}</div>
   ${mineOpen?`<button class="btn primary block" id="doOut" style="padding:16px;margin-bottom:6px">${IC.cam} Check-out Sekarang (Foto Geotag)</button>`:''}
   <h2 style="margin-left:0">Check-in · ${hm(v.time)}</h2>${ph('in',v.thumb)}
   <div class="kv">${loc(v.lat,v.lng,v.acc,v.address,v.distance,v.inRadius,v.radius)}</div>
   <div class="btns"><button class="btn ghost" id="dl_in" disabled>${IC.dl} Simpan Foto</button><button class="btn ghost" id="maps">${IC.pin} Buka di Maps</button></div>
   ${v.status==='out'?`<h2 style="margin-left:0">Check-out · ${hm(v.outTime)} <span class="sub" style="font-size:13px">(${Math.max(1,Math.round((v.outTime-v.time)/60000))} menit)</span></h2>${ph('out',v.outThumb)}
   <div class="kv">${loc(v.outLat,v.outLng,v.outAcc,v.outAddress,v.outDistance,v.outInRadius,v.radius)}</div>
   <div class="btns"><button class="btn ghost" id="dl_out" disabled>${IC.dl} Simpan Foto</button></div>`:''}
   <div class="kv"><span>Hasil</span><span>${esc(v.hasil||'-')}</span><span>Catatan</span><span>${esc(v.catatan||'-')}</span></div>
   ${(sup||v.salesId===S.user.uid)?`<div class="btns"><button class="btn danger" id="delv">${!sup&&isOpenV(v)?'Hapus Check-in':'Hapus Kunjungan'}</button></div>`:''}`);
  $('#shClose',b).onclick=closeSheet;
  $('#maps',b).onclick=()=>openExternal(`https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}`);
  if($('#doOut',b)) $('#doOut',b).onclick=()=>{ closeSheet(); setTimeout(()=>CI.open(custOf(v),'out',v),60); };
  if($('#delv',b)) $('#delv',b).onclick=async()=>{ if(!confirmBox('Hapus kunjungan ini beserta fotonya?')) return; const bt=db.batch(); bt.delete(db.doc('visits/'+id)); bt.delete(db.doc('photos/'+id)); if(v.status==='out') bt.delete(db.doc('photos/'+id+'_out')); await bt.commit(); closeSheet(); toast('Kunjungan dihapus'); };
  const load=async(k,pid,thumb,time)=>{
    try{
      const p=await db.doc('photos/'+pid).get(); if(!p.exists) throw new Error('none');
      const blob=b64ToBlob(p.data().data); const url=URL.createObjectURL(blob);
      if($('#ph_'+k,b)) $('#ph_'+k,b).innerHTML=`<img class="preview" src="${url}">`;
      const dl=$('#dl_'+k,b); if(dl){ dl.disabled=false; dl.onclick=()=>saveBlob(blob,photoName({...v,time})); }
    }catch(e){ if($('#ph_'+k,b)) $('#ph_'+k,b).innerHTML=`<img class="preview" src="${thumb||''}"><div class="sub" style="text-align:center;margin-top:6px">${v.archived?'Foto asli sudah diarsipkan supervisor (lihat file arsip .zip)':navigator.onLine?'Foto belum ter-upload':'Offline: hanya pratinjau'}</div>`; }
  };
  load('in',id,v.thumb,v.time); if(v.status==='out') load('out',id+'_out',v.outThumb,v.outTime);
}
function exportVisits(list,asBuffer){
  if(!list.length) return asBuffer? null : toast('Tidak ada data untuk diekspor');
  const rows=list.map(v=>({ 'Tanggal':fmtDate(v.time), 'Jam':fmtTime(v.time), 'Sales':v.salesName||'', 'ID Customer':v.customerId, 'Nama Customer':v.customerName,
    'Alamat Customer':v.customerAddress||'', 'Latitude Check-in':+(+v.lat).toFixed(6), 'Longitude Check-in':+(+v.lng).toFixed(6), 'Akurasi GPS (m)':Math.round(v.acc),
    'Alamat GPS':v.address||'', 'Jarak ke Customer (m)':v.distance!=null?Math.round(v.distance):'', 'Radius (m)':v.radius||'', 'Status Lokasi':v.inRadius?'Dalam radius':'Di luar radius',
    'Status':v.status==='in'?'Belum check-out':'Selesai', 'Jam Check-out':v.outTime?fmtTime(v.outTime):'', 'Durasi (menit)':v.outTime?Math.round((v.outTime-v.time)/60000):'',
    'Latitude Check-out':v.outLat!=null?+(+v.outLat).toFixed(6):'', 'Longitude Check-out':v.outLng!=null?+(+v.outLng).toFixed(6):'', 'Jarak Check-out (m)':v.outDistance!=null?Math.round(v.outDistance):'', 'Alamat GPS Check-out':v.outAddress||'',
    'Hasil':v.hasil||'', 'Catatan':v.catatan||'', 'Link Maps':`https://www.google.com/maps?q=${v.lat},${v.lng}` }));
  const ws=XLSX.utils.json_to_sheet(rows); ws['!cols']=Object.keys(rows[0]).map(k=>({wch:Math.max(12,k.length+2)}));
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Kunjungan');
  if(asBuffer) return new Uint8Array(XLSX.write(wb,{bookType:'xlsx',type:'array'}));
  const d=new Date(); saveBlob(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`Laporan_Kunjungan_${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}.xlsx`);
}

/* ================= CHECK-IN + AUTO GEOTAG (sales) ================= */
const CI = {
  active:false, c:null, stream:null, facing:'environment', blob:null, fix:null, addr:'', step:'locate',
  el(){ return $('#checkin'); },
  mode:'in', visit:null,
  open(c,mode,visit){ CI.mode=mode||'in'; CI.visit=visit||null; CI.active=true; CI.c=c; CI.blob=null; CI.fix=null; CI.addr=''; CI.time=null; CI.step='locate'; CI.facing='environment'; CI.el().classList.remove('hidden'); CI.renderLocate(); if(!S.pos) startGPS(); },
  close(){ CI.stopCam(); CI.active=false; CI.el().classList.add('hidden'); CI.el().innerHTML=''; render(); },
  bar(t){ return `<div class="bar"><button class="iconbtn glass" id="ciX">${IC.back}</button><b>${esc(t)}</b><span style="width:42px"></span></div>`; },
  status(){
    const c=CI.c, p=S.pos;
    if(!p) return {ready:false,d:null,msg:S.posErr||'Mencari sinyal GPS…',cls:''};
    const d=hasLoc(c)? haversine(p.lat,p.lng,c.lat,c.lng) : null;
    const inR = d!=null && d<=SET.radius;
    const accOk = !p.approx && p.acc<=SET.maxAccuracy;
    let msg = d==null? 'Pelanggan belum punya koordinat. Lokasi check-in ini akan disimpan sebagai lokasi pelanggan.' : inR? `Anda berada dalam radius ${SET.radius} m dari pelanggan.` : `Anda di luar radius (${fmtDist(d)} dari pelanggan, maks ${SET.radius} m).`;
    if(!accOk) msg+= p.approx? ' Lokasi hanya perkiraan, aktifkan GPS.' : ` Akurasi GPS ±${Math.round(p.acc)} m, tunggu hingga ≤ ±${SET.maxAccuracy} m.`;
    const ready = accOk && (d==null || inR || !SET.strict);
    return {ready,d,msg,cls:d==null?'warn':inR?'ok':'bad',inRadius:inR};
  },
  renderLocate(){
    const st=CI.status();
    CI.el().innerHTML=CI.bar(CI.mode==='out'?'Check-out Kunjungan':'Check-in Kunjungan')+`<div class="pane">
      <div style="text-align:center"><div style="font-size:22px;font-weight:800">${esc(CI.c.nama)}</div><div class="sub">${esc(CI.c.alamat||'')}</div></div>
      <div class="radar"><div class="core">${IC.pin}</div></div>
      <div class="dist" id="ciDist">${st.d!=null?fmtDist(st.d):(S.pos?'—':'<span class="spinner"></span>')}</div>
      <div style="text-align:center;margin:6px 0 18px"><span class="badge ${st.cls}" id="ciBadge">${st.d==null?(S.pos?'Tanpa lokasi pelanggan':'Mencari GPS'):(st.cls==='ok'?'Dalam radius':'Di luar radius')}</span></div>
      <div class="glass card"><div id="ciMsg" style="font-size:14px">${esc(st.msg)}</div><div class="sub" id="ciAcc" style="font-size:12.5px;margin-top:6px">${S.pos?`Akurasi GPS ±${Math.round(S.pos.acc)} m · ${S.pos.lat.toFixed(6)}, ${S.pos.lng.toFixed(6)}`:''}</div></div>
      <button class="btn primary block" id="ciGo" style="padding:17px" ${st.ready?'':'disabled'}>${IC.cam} Foto ${CI.mode==='out'?'Check-out':'Check-in'}</button>
      <div class="sub" style="text-align:center;margin-top:10px;font-size:12.5px">Aturan: radius ${SET.radius} m${SET.strict?' (wajib)':''} · akurasi ≤ ±${SET.maxAccuracy} m</div></div>`;
    $('#ciX').onclick=CI.close; $('#ciGo').onclick=CI.startCam;
  },
  update(){
    if(CI.step!=='locate') return; const st=CI.status(); const g=$('#ciGo'); if(!g) return;
    $('#ciDist').textContent= st.d!=null? fmtDist(st.d) : '—';
    const bd=$('#ciBadge'); bd.className='badge '+st.cls; bd.textContent= st.d==null?'Tanpa lokasi pelanggan':(st.cls==='ok'?'Dalam radius':'Di luar radius');
    $('#ciMsg').textContent=st.msg; $('#ciAcc').textContent=`Akurasi GPS ±${Math.round(S.pos.acc)} m · ${S.pos.lat.toFixed(6)}, ${S.pos.lng.toFixed(6)}`; g.disabled=!st.ready;
  },
  async startCam(){
    CI.step='camera'; CI.fix={...S.pos}; CI.addrP=reverseGeocode(CI.fix.lat,CI.fix.lng).then(a=>CI.addr=a);
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia) return CI.fileFallback();
    CI.el().innerHTML=CI.bar(CI.mode==='out'?'Foto Check-out':'Foto Check-in')+`<div class="cam"><video id="ciVid" autoplay playsinline muted></video><div class="live glass" id="ciLive"></div><button class="shoot" id="ciShoot" aria-label="Ambil foto"></button>
      ${SET.allowFront?`<button class="iconbtn glass flip" id="ciFlip">${IC.flip}</button>`:''}</div>`;
    $('#ciX').onclick=()=>{ CI.stopCam(); CI.step='locate'; CI.renderLocate(); };
    if($('#ciFlip')) $('#ciFlip').onclick=()=>{ CI.facing=CI.facing==='environment'?'user':'environment'; CI.openStream(); };
    $('#ciShoot').onclick=CI.capture; CI.liveTimer=setInterval(CI.drawLive,1000); CI.drawLive(); await CI.openStream();
  },
  drawLive(){ const el=$('#ciLive'); if(!el) return; const p=S.pos||CI.fix; const n=new Date();
    el.innerHTML=`<b>${CI.mode==='out'?'CHECK-OUT':'CHECK-IN'} · ${esc(CI.c.nama)}</b><br>${esc(CI.addr||'Mengambil alamat…')}<br>${p.lat.toFixed(6)}, ${p.lng.toFixed(6)} · ±${Math.round(p.acc)} m<br>${fmtDate(n)} · ${fmtTime(n)}`; },
  async openStream(){ CI.stopStream();
    try{ CI.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:CI.facing},width:{ideal:1920},height:{ideal:1080}},audio:false}); const v=$('#ciVid'); v.srcObject=CI.stream; await v.play().catch(()=>{}); }
    catch(e){ toast('Kamera tidak bisa dibuka: '+(e.name==='NotAllowedError'?'izin kamera ditolak':e.message)); CI.fileFallback(); } },
  fileFallback(){ CI.stopCam();
    CI.el().innerHTML=CI.bar('Foto Kunjungan')+`<div class="pane"><div class="glass card" style="text-align:center"><p>Ambil foto dari kamera perangkat.</p><label class="btn primary block">${IC.cam} Buka Kamera<input type="file" accept="image/*" capture="environment" id="ciFile" class="hidden"></label></div></div>`;
    $('#ciX').onclick=()=>{ CI.step='locate'; CI.renderLocate(); };
    $('#ciFile').onchange=async e=>{ const f=e.target.files[0]; if(!f) return; const img=await loadImg(URL.createObjectURL(f)); CI.time=Date.now(); CI.process(img,img.naturalWidth,img.naturalHeight,false); }; },
  stopStream(){ if(CI.stream){ CI.stream.getTracks().forEach(t=>t.stop()); CI.stream=null; } },
  stopCam(){ CI.stopStream(); clearInterval(CI.liveTimer); },
  capture(){ const v=$('#ciVid'); if(!v||!v.videoWidth) return toast('Kamera belum siap'); CI.fix=S.pos?{...S.pos}:CI.fix; CI.time=Date.now();
    // ambil frame SEKARANG (sebelum kamera dimatikan), supaya foto tidak hitam
    const fr=document.createElement('canvas'); fr.width=v.videoWidth; fr.height=v.videoHeight; fr.getContext('2d').drawImage(v,0,0,fr.width,fr.height);
    CI.process(fr,fr.width,fr.height,CI.facing==='user'); },
  async process(src,w,h,mirror){
    CI.stopCam(); CI.step='review'; CI.time=CI.time||Date.now();
    CI.el().innerHTML=CI.bar('Memproses foto…')+`<div class="pane" style="text-align:center;padding-top:40vh"><span class="spinner"></span><div class="sub" style="margin-top:12px">Menambahkan geotag ke foto…</div></div>`;
    await Promise.race([CI.addrP,new Promise(r=>setTimeout(r,6000))]);
    if(!CI.addr) CI.addr=await reverseGeocode(CI.fix.lat,CI.fix.lng);
    if(/offline|tidak ditemukan|belum tersedia/i.test(CI.addr) && CI.c.alamat) CI.addr=CI.c.alamat+' (alamat pelanggan)';
    const d=hasLoc(CI.c)? haversine(CI.fix.lat,CI.fix.lng,CI.c.lat,CI.c.lng) : null;
    CI.meta={distance:d, inRadius:d!=null&&d<=SET.radius};
    CI.blob=await stampPhoto(src,w,h,mirror,{cust:CI.c,fix:CI.fix,addr:CI.addr,time:CI.time,dist:d,inRadius:CI.meta.inRadius,sales:S.profile.name+(SET.companyName?' · '+SET.companyName:''),watermark:SET.watermark,label:CI.mode==='out'?'CHECK-OUT':'CHECK-IN'});
    CI.renderReview();
  },
  renderReview(){
    const url=URL.createObjectURL(CI.blob); const out=CI.mode==='out';
    CI.el().innerHTML=CI.bar(out?'Simpan Check-out':'Simpan Check-in')+`<div class="pane"><img class="preview" src="${url}">
      <div class="row" style="margin:12px 0"><span class="badge ${CI.meta.inRadius?'ok':'bad'}">${CI.meta.distance!=null?fmtDist(CI.meta.distance)+' dari pelanggan':'Pelanggan tanpa koordinat'}</span><span class="badge">±${Math.round(CI.fix.acc)} m</span></div>
      ${out?`<div class="field"><label>Hasil kunjungan</label><div class="chips" style="flex-wrap:wrap;padding-top:0">${HASIL.map((h,i)=>`<button class="chip ${i===0?'on':''}" data-hs="${esc(h)}">${esc(h)}</button>`).join('')}</div></div>
      <div class="field"><label>Catatan${SET.requireNote?' (wajib)':''}</label><textarea class="input" id="ciNote" placeholder="Catatan kunjungan…"></textarea></div>`
      :`<div class="glass card sub" style="font-size:13.5px">Setelah selesai kunjungan, buka visit ini lagi lalu tekan <b>Check-out</b> (wajib foto juga).</div>`}
      <div class="btns" style="margin-top:14px"><button class="btn ghost" id="ciRetake">${IC.cam} Foto Ulang</button><button class="btn primary" id="ciSave">${IC.check} ${out?'Check-out':'Check-in'}</button></div></div>`;
    let hasil=HASIL[0];
    CI.el().querySelectorAll('[data-hs]').forEach(b=>b.onclick=()=>{ hasil=b.dataset.hs; CI.el().querySelectorAll('[data-hs]').forEach(x=>x.classList.toggle('on',x===b)); });
    if($('#ciNom')) $('#ciNom').oninput=e=>{ const n=e.target.value.replace(/\D/g,''); e.target.value=n?Number(n).toLocaleString('id-ID'):''; };
    $('#ciX').onclick=CI.close; $('#ciRetake').onclick=()=>{ CI.time=null; CI.startCam(); };
    $('#ciSave').onclick=async()=>{
      const note=out? $('#ciNote').value.trim() : '';
      if(out && SET.requireNote && !note) return toast('Catatan wajib diisi');
      $('#ciSave').disabled=true; $('#ciSave').innerHTML='<span class="spinner"></span>';
      try{
        const c=CI.c; const thumb=await makeThumb(CI.blob); const photo=await photoB64(CI.blob);
        const b=db.batch(); let visit;
        if(out){
          const id=CI.visit.id;
          const upd={ status:'out', outTime:CI.time, outLat:CI.fix.lat, outLng:CI.fix.lng, outAcc:CI.fix.acc, outAddress:CI.addr, outDistance:CI.meta.distance, outInRadius:CI.meta.inRadius,
            outThumb:thumb, hasil, catatan:note };
          b.update(db.doc('visits/'+id),upd); b.set(db.doc('photos/'+id+'_out'),{salesId:S.user.uid, data:photo});
          visit={...CI.visit,...upd,time:CI.time};
        } else {
          const ref=db.collection('visits').doc();
          visit={ customerId:c.id, customerName:c.nama, customerAddress:c.alamat||'', salesId:S.user.uid, salesName:S.profile.name, time:CI.time, ym:ymOf(CI.time), status:'in',
            lat:CI.fix.lat, lng:CI.fix.lng, acc:CI.fix.acc, address:CI.addr, distance:CI.meta.distance, inRadius:CI.meta.inRadius, radius:SET.radius,
            hasil:'', catatan:'', thumb, createdAt:firebase.firestore.FieldValue.serverTimestamp() };
          b.set(ref,visit); b.set(db.doc('photos/'+ref.id),{salesId:S.user.uid, data:photo});
          if(!hasLoc(c) && !CI.fix.approx) b.update(db.doc('customers/'+c.id),{lat:CI.fix.lat,lng:CI.fix.lng,locUpdated:Date.now(),locBy:S.user.uid});
        }
        const commit=b.commit();   // offline: tersimpan di antrian & terkirim otomatis saat ada sinyal
        await Promise.race([commit,new Promise(r=>setTimeout(r,2500))]);
        if(window.AndroidBridge && SET.autoGallery) saveBlob(CI.blob,(out?'OUT_':'IN_')+photoName(visit),true);
        toast((out?'✅ Check-out ':'✅ Check-in ')+(navigator.onLine?'tersimpan & terkirim ke supervisor':'tersimpan. Akan terkirim otomatis saat ada sinyal'),3500);
        if(S.role==='sales') S.tab='visit';
        CI.close(); if(S.role==='sales') go('visit');
      }catch(e){ toast('Gagal menyimpan: '+authErr(e),5000); $('#ciSave').disabled=false; $('#ciSave').textContent=out?'Check-out':'Check-in'; }
    };
  },
};
/* foto untuk server: maks ~300KB base64 (hemat kuota; foto asli tetap di galeri HP) */
async function photoB64(blob){
  const img=await loadImg(URL.createObjectURL(blob));
  for(const [max,q] of [[1280,.72],[1152,.66],[1024,.6],[900,.55],[800,.5]]){
    const s=Math.min(1,max/Math.max(img.width,img.height)); const c=document.createElement('canvas'); c.width=Math.round(img.width*s); c.height=Math.round(img.height*s);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height); const d=c.toDataURL('image/jpeg',q).split(',')[1];
    if(d.length<300000) return d;
  }
  throw new Error('Foto terlalu besar');
}
function confirmBox(m){ return window.confirm(m); }

/* ---------------- boot ---------------- */
(async function boot(){
  if(!initFirebase()){ render(); return; }
  $('#view').innerHTML='<div class="login"><span class="spinner"></span></div>';
  await checkSetup();
  auth.onAuthStateChanged(async u=>{
    if(u){ try{ await loadProfile(u); }catch(e){ toast(authErr(e),4000); S.user=null; render(); } }
    else { S.user=null; S.profile=null; S.role=null; buildTabbar(); render(); }
  });
  if('serviceWorker' in navigator && location.protocol==='https:' && !window.AndroidBridge){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
})();
