/* GeoVisit Sales — aplikasi kunjungan sales dengan auto geotag
   Semua data disimpan lokal di perangkat (IndexedDB). Geocoding: OpenStreetMap Nominatim (gratis). */
'use strict';

const HARI = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
const BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const HASIL = ['Order','Tidak Order','Tagih / Penagihan','Promosi','Lainnya'];
const IC = {
  pin:'<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.6"/></svg>',
  cam:'<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.8"/></svg>',
  phone:'<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  nav:'<svg viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z"/></svg>',
  wa:'<svg viewBox="0 0 24 24"><path d="M3.5 20.5 5 16a8.5 8.5 0 1 1 3 3z"/><path d="M9 9.5c.5 2.5 2.5 4.5 5 5l1.2-1.2 2 .8-.5 1.7c-4 .5-8.5-4-8-8l1.7-.5.8 2z"/></svg>',
  x:'<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back:'<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  flip:'<svg viewBox="0 0 24 24"><path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2"/><path d="M20 4v4h-4M4 20v-4h4"/></svg>',
  search:'<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  dl:'<svg viewBox="0 0 24 24"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>',
  target:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
  check:'<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>',
  up:'<svg viewBox="0 0 24 24"><path d="M12 20V9m-5 5 5-5 5 5M5 4h14"/></svg>',
};

/* ---------------- settings ---------------- */
const defaults = {salesName:'', radius:100, strict:true, autoGallery:true};
function loadSettings(){ try{ return Object.assign({}, defaults, JSON.parse(localStorage.getItem('gv_settings')||'{}')); }catch(e){ return {...defaults}; } }
let SET = loadSettings();
function saveSettings(){ try{ localStorage.setItem('gv_settings', JSON.stringify(SET)); }catch(e){} }

/* ---------------- IndexedDB ---------------- */
const DB = {
  db:null,
  open(){ return new Promise((res,rej)=>{ const r=indexedDB.open('geovisit',1);
    r.onupgradeneeded=()=>{ const d=r.result;
      d.createObjectStore('customers',{keyPath:'id'});
      d.createObjectStore('visits',{keyPath:'id',autoIncrement:true});
      d.createObjectStore('photos'); };
    r.onsuccess=()=>{ DB.db=r.result; res(); }; r.onerror=()=>rej(r.error); }); },
  tx(store,mode='readonly'){ return DB.db.transaction(store,mode).objectStore(store); },
  all(store){ return new Promise((res,rej)=>{ const q=DB.tx(store).getAll(); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
  get(store,key){ return new Promise((res,rej)=>{ const q=DB.tx(store).get(key); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
  put(store,val,key){ return new Promise((res,rej)=>{ const q=key===undefined?DB.tx(store,'readwrite').put(val):DB.tx(store,'readwrite').put(val,key); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
  putMany(store,vals){ return new Promise((res,rej)=>{ const t=DB.db.transaction(store,'readwrite'); const s=t.objectStore(store); vals.forEach(v=>s.put(v)); t.oncomplete=()=>res(); t.onerror=()=>rej(t.error); }); },
  clear(store){ return new Promise((res,rej)=>{ const q=DB.tx(store,'readwrite').clear(); q.onsuccess=()=>res(); q.onerror=()=>rej(q.error); }); },
  del(store,key){ return new Promise((res,rej)=>{ const q=DB.tx(store,'readwrite').delete(key); q.onsuccess=()=>res(); q.onerror=()=>rej(q.error); }); },
};

/* ---------------- state ---------------- */
const S = { customers:[], visits:[], pos:null, posErr:null, tab:'home', filter:'today', q:'', hist:'today', map:null, mapLayer:null, meMarker:null, addr:'' };

/* ---------------- helpers ---------------- */
const $ = (s,el=document)=>el.querySelector(s);
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = n => String(n||'?').replace(/[^A-Za-z0-9 ]/g,'').split(' ').filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'?';
const hasLoc = c => typeof c.lat==='number' && typeof c.lng==='number' && !isNaN(c.lat) && !isNaN(c.lng) && !(c.lat===0&&c.lng===0);
function haversine(a,b,c,d){ const R=6371000,t=Math.PI/180; const x=Math.sin((c-a)*t/2)**2+Math.cos(a*t)*Math.cos(c*t)*Math.sin((d-b)*t/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function distTo(c){ if(!S.pos||!hasLoc(c)) return null; return haversine(S.pos.lat,S.pos.lng,c.lat,c.lng); }
function fmtDist(m){ if(m==null) return '–'; return m<1000? Math.round(m)+' m' : (m/1000).toFixed(m<10000?1:0)+' km'; }
const pad = n => String(n).padStart(2,'0');
function tzName(d){ const o=-d.getTimezoneOffset()/60; return o===7?'WIB':o===8?'WITA':o===9?'WIT':'GMT'+(o>=0?'+':'')+o; }
function fmtDate(d){ d=new Date(d); return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; }
function fmtTime(d){ d=new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${tzName(d)}`; }
const todayName = () => HARI[new Date().getDay()];
const sameDay = (a,b) => { a=new Date(a); b=new Date(b); return a.toDateString()===b.toDateString(); };
const scheduledOn = (c,day) => String(c.hari||'').split('/').map(s=>s.trim().toLowerCase()).includes(day.toLowerCase());
function visitedToday(c){ return S.visits.some(v=>v.customerId===c.id && sameDay(v.time,Date.now())); }

let toastT;
function toast(msg,ms=2600){ const t=$('#toast'); t.textContent=msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.add('hidden'),ms); }

/* save/download file — Android uses native bridge, desktop/web uses <a download> */
function blobToB64(blob){ return new Promise(r=>{ const fr=new FileReader(); fr.onload=()=>r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); }
async function saveBlob(blob,name,silent){
  if(window.AndroidBridge && AndroidBridge.saveFile){
    const ok = AndroidBridge.saveFile(await blobToB64(blob), name, blob.type||'application/octet-stream');
    if(!silent) toast(ok? 'Tersimpan: '+name+(blob.type.startsWith('image')?' (Galeri › GeoVisit)':' (folder Download)') : 'Gagal menyimpan file');
    return;
  }
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  if(!silent) toast('Diunduh: '+name);
}
function openExternal(url){ if(window.AndroidBridge&&AndroidBridge.openUrl){ AndroidBridge.openUrl(url); } else { window.open(url,'_blank'); } }

/* ---------------- location ---------------- */
let watchId=null;
function startGPS(){
  if(!navigator.geolocation){ S.posErr='Perangkat tidak mendukung GPS'; return; }
  if(watchId!=null) navigator.geolocation.clearWatch(watchId);
  watchId = navigator.geolocation.watchPosition(p=>{
    const first=!S.pos;
    S.pos={lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy,time:p.timestamp}; S.posErr=null;
    onPos(first);
  }, e=>{
    S.posErr = e.code===1? 'Izin lokasi ditolak. Aktifkan izin Lokasi untuk aplikasi ini.' : e.code===3? 'Mencari sinyal GPS…' : 'Lokasi belum tersedia. Pastikan GPS/Location aktif.';
    if(e.code===2 && !S.pos) ipFallback();
    updateGpsCard();
  }, {enableHighAccuracy:true, maximumAge:5000, timeout:20000});
}
/* fallback lokasi perkiraan via IP (untuk laptop tanpa GPS) */
let ipTried=false;
async function ipFallback(){
  if(ipTried) return; ipTried=true;
  try{ const r=await fetch('https://ipwho.is/'); const j=await r.json();
    if(j && j.success!==false && j.latitude){ S.pos={lat:j.latitude,lng:j.longitude,acc:5000,time:Date.now(),approx:true}; onPos(true); toast('Lokasi perkiraan (tanpa GPS). Akurasi rendah.'); }
  }catch(e){}
}
let lastGeoKey='';
function onPos(first){
  updateGpsCard();
  document.querySelectorAll('[data-dist]').forEach(el=>{ const c=S.customers.find(x=>x.id===el.dataset.dist); if(c) el.textContent=fmtDist(distTo(c)); });
  if(S.meMarker && S.map){ S.meMarker.setLatLng([S.pos.lat,S.pos.lng]); }
  const k=S.pos.lat.toFixed(3)+','+S.pos.lng.toFixed(3);
  if(k!==lastGeoKey){ lastGeoKey=k; reverseGeocode(S.pos.lat,S.pos.lng).then(a=>{ S.addr=a; updateGpsCard(); }); }
  if(first && (S.tab==='customers'||S.tab==='home')) render();
  if(CI.active) CI.update();
}
const geoCache={};
async function reverseGeocode(lat,lng){
  const k=lat.toFixed(4)+','+lng.toFixed(4);
  if(geoCache[k]) return geoCache[k];
  try{
    const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),7000);
    const r=await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=id`,{signal:ctl.signal});
    clearTimeout(t);
    const j=await r.json(); const a=j.address||{};
    const parts=[ [a.road,a.house_number].filter(Boolean).join(' '), a.neighbourhood||a.hamlet||a.quarter, a.village||a.suburb, a.city_district||a.district, a.city||a.town||a.county, a.state, a.postcode ].filter(Boolean);
    const s=[...new Set(parts)].join(', ') || j.display_name || '';
    if(s) geoCache[k]=s;
    return s || 'Alamat tidak ditemukan';
  }catch(e){ return 'Alamat belum tersedia (offline)'; }
}
function updateGpsCard(){
  const el=$('#gpscard'); if(!el) return;
  const ok=!!S.pos;
  el.innerHTML = `<div class="dot ${ok?(S.pos.approx?'':'ok'):(S.posErr&&S.posErr.startsWith('Izin')?'bad':'')}"></div>
   <div style="flex:1;min-width:0"><div style="font-weight:700">${ok? (S.pos.approx?'Lokasi perkiraan':'GPS aktif')+' · akurasi ±'+Math.round(S.pos.acc)+' m' : esc(S.posErr||'Mencari lokasi…')}</div>
   <div class="sub" style="font-size:12.5px;margin-top:2px">${ok? esc(S.addr||(S.pos.lat.toFixed(6)+', '+S.pos.lng.toFixed(6))) : 'Izinkan akses lokasi agar geotag berfungsi'}</div></div>`;
}

/* ---------------- navigation ---------------- */
document.querySelectorAll('#tabbar button').forEach(b=>b.onclick=()=>go(b.dataset.tab));
function go(tab){ S.tab=tab; document.querySelectorAll('#tabbar button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab)); render(); $('#view').scrollTop=0; }
function render(){
  if(S.map){ S.map.remove(); S.map=null; S.meMarker=null; }
  const v=$('#view');
  ({home:renderHome,customers:renderCustomers,map:renderMap,history:renderHistory,settings:renderSettings})[S.tab](v);
}
/* tombol back Android */
window.appBack = function(){
  if(CI.active){ CI.close(); return true; }
  if(!$('#sheet').classList.contains('hidden')){ closeSheet(); return true; }
  if(S.tab!=='home'){ go('home'); return true; }
  return false;
};

/* ---------------- HOME ---------------- */
function renderHome(v){
  const day=todayName();
  const sched=S.customers.filter(c=>scheduledOn(c,day));
  const doneToday=S.visits.filter(v=>sameDay(v.time,Date.now()));
  const doneIds=new Set(doneToday.map(v=>v.customerId));
  const schedDone=sched.filter(c=>doneIds.has(c.id)).length;
  const sorted=[...sched].sort((a,b)=>(doneIds.has(a.id)-doneIds.has(b.id)) || ((distTo(a)??1e12)-(distTo(b)??1e12)));
  const hr=new Date().getHours(); const greet= hr<11?'Selamat pagi':hr<15?'Selamat siang':hr<18?'Selamat sore':'Selamat malam';
  const pct = sched.length? Math.round(schedDone/sched.length*100):0;
  v.innerHTML = `
  <div class="row between"><div><div class="sub">${fmtDate(Date.now())}</div><h1>${greet}${SET.salesName?', <span class="grad-text">'+esc(SET.salesName.split(' ')[0])+'</span>':''} 👋</h1></div></div>
  <div class="home-grid"><div>
  <div class="stats">
    <div class="glass stat"><b>${doneToday.length}</b><span>Kunjungan hari ini</span></div>
    <div class="glass stat"><b>${schedDone}<small style="font-size:15px;opacity:.6">/${sched.length}</small></b><span>Jadwal ${day}</span></div>
    <div class="glass stat"><b>${S.customers.length}</b><span>Total pelanggan</span></div>
  </div>
  <div class="glass card" style="margin-top:12px"><div class="row between"><b>Progres jadwal hari ini</b><span class="badge">${pct}%</span></div>
    <div style="height:10px;border-radius:6px;background:rgba(255,255,255,.12);margin-top:10px;overflow:hidden"><div style="height:100%;width:${pct}%;background:var(--grad);border-radius:6px"></div></div></div>
  ${S.customers.length?'':`<div class="glass card"><b>Belum ada data pelanggan</b><div class="sub" style="margin:6px 0 12px">Import file Excel pelanggan (format kolom: Nama, Alamat, Latitude, Longitude, Tags, Nomor Telepon).</div><button class="btn primary block" onclick="go('settings')">${IC.up} Import Excel Pelanggan</button></div>`}
  <div class="glass card gps" id="gpscard"></div>
  <button class="btn primary block" id="nearestBtn" style="margin-top:4px;padding:17px">${IC.cam} Check-in Pelanggan Terdekat</button>
  </div><div>
  <h2>Jadwal ${day} <span class="sub">(${sched.length})</span></h2>
  <div class="list">${sorted.length? sorted.map(itemHTML).join('') : `<div class="glass card empty">Tidak ada jadwal kunjungan untuk hari ${day}.<br>Lihat semua di tab Pelanggan.</div>`}</div>
  </div></div>`;
  updateGpsCard();
  bindItems(v);
  $('#nearestBtn').onclick=()=>{
    if(!S.pos) return toast('Menunggu lokasi GPS…');
    const near=S.customers.filter(hasLoc).map(c=>[c,distTo(c)]).sort((a,b)=>a[1]-b[1])[0];
    if(!near) return toast('Belum ada pelanggan dengan koordinat');
    openCustomer(near[0].id);
  };
}
function itemHTML(c){
  const d=distTo(c); const done=visitedToday(c);
  let badge = !hasLoc(c)? '<span class="badge warn">Tanpa lokasi</span>' : `<span class="badge ${d!=null&&d<=SET.radius?'ok':''}" data-dist="${esc(c.id)}">${fmtDist(d)}</span>`;
  return `<button class="glass item" data-cid="${esc(c.id)}"><div class="avatar ${done?'done':''}">${done?IC.check.replace('<svg','<svg style="width:22px;height:22px;fill:none;stroke:#fff;stroke-width:3"'):esc(initials(c.nama))}</div>
   <div class="meta"><div class="name">${esc(c.nama)}</div><div class="addr">${esc(c.alamat||'—')}</div>${c.hari?String(c.hari).split('/').map(h=>`<span class="tag">${esc(h)}</span>`).join(''):''}</div>${badge}</button>`;
}
function bindItems(root){ root.querySelectorAll('[data-cid]').forEach(b=>b.onclick=()=>openCustomer(b.dataset.cid)); }

/* ---------------- CUSTOMERS ---------------- */
function renderCustomers(v){
  const days=['today','all','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','noloc'];
  const lbl={today:'Hari ini',all:'Semua',noloc:'Tanpa lokasi'};
  v.innerHTML=`<h1>Pelanggan</h1><div class="sub">${S.customers.length} pelanggan · diurutkan dari yang terdekat</div>
   <div class="glass search">${IC.search}<input id="q" placeholder="Cari nama, alamat, kode, telepon…" value="${esc(S.q)}"></div>
   <div class="chips">${days.map(d=>`<button class="chip ${S.filter===d?'on':''}" data-f="${d}">${lbl[d]||d}</button>`).join('')}</div>
   <div class="list grid" id="clist"></div>`;
  const draw=()=>{
    const q=S.q.toLowerCase().trim(); const day=todayName();
    let list=S.customers.filter(c=>{
      if(S.filter==='today' && !scheduledOn(c,day)) return false;
      if(S.filter==='noloc' && hasLoc(c)) return false;
      if(!['today','all','noloc'].includes(S.filter) && !scheduledOn(c,S.filter)) return false;
      if(q && !(`${c.nama} ${c.alamat} ${c.kode} ${c.telp} ${c.id}`.toLowerCase().includes(q))) return false;
      return true; });
    list.sort((a,b)=>((distTo(a)??1e12)-(distTo(b)??1e12)) || a.nama.localeCompare(b.nama));
    const el=$('#clist');
    el.innerHTML = list.length? list.slice(0,300).map(itemHTML).join('') : '<div class="glass card empty">Tidak ada pelanggan yang cocok.</div>';
    bindItems(el);
  };
  $('#q').oninput=e=>{ S.q=e.target.value; draw(); };
  v.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{ S.filter=b.dataset.f; v.querySelectorAll('[data-f]').forEach(x=>x.classList.toggle('on',x===b)); draw(); });
  draw();
}

/* ---------------- CUSTOMER DETAIL (sheet) ---------------- */
function openSheet(html){ const s=$('#sheet'); $('.sheet-body',s).innerHTML='<div class="grabber"></div>'+html; s.classList.remove('hidden'); $('.sheet-backdrop',s).onclick=closeSheet; return $('.sheet-body',s); }
let sheetMap=null;
function closeSheet(){ if(sheetMap){ sheetMap.remove(); sheetMap=null; } $('#sheet').classList.add('hidden'); }
function waNumber(t){ let n=String(t||'').replace(/\D/g,''); if(n.startsWith('0')) n='62'+n.slice(1); return n; }

function openCustomer(id){
  const c=S.customers.find(x=>x.id===id); if(!c) return;
  const vs=S.visits.filter(v=>v.customerId===id).sort((a,b)=>b.time-a.time);
  const d=distTo(c);
  const b=openSheet(`
   <div class="row" style="gap:14px"><div class="avatar" style="width:56px;height:56px;font-size:19px">${esc(initials(c.nama))}</div>
    <div style="flex:1;min-width:0"><div style="font-size:20px;font-weight:800">${esc(c.nama)}</div><div class="sub">${hasLoc(c)?'Jarak dari Anda: <b data-dist="'+esc(c.id)+'">'+fmtDist(d)+'</b>':'Belum ada koordinat lokasi'}</div></div>
    <button class="iconbtn glass" id="shClose">${IC.x}</button></div>
   ${hasLoc(c)?'<div class="minimap" id="miniMap"></div>':''}
   <div class="kv"><span>Alamat</span><span>${esc(c.alamat||'—')}${c.kota?', '+esc(c.kota):''}</span>
    <span>Telepon</span><span>${esc(c.telp||'—')}</span><span>Jadwal</span><span>${esc(c.hari||'—')}</span>
    <span>Kode</span><span>${esc(c.kode||'—')} · ID ${esc(c.id)}</span>
    ${hasLoc(c)?`<span>Koordinat</span><span>${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}</span>`:''}</div>
   <button class="btn primary block" id="shCheckin" style="padding:16px">${IC.cam} Check-in Kunjungan (Foto Geotag)</button>
   <div class="btns" style="margin-top:10px">
    ${hasLoc(c)?`<button class="btn ghost" id="shNav">${IC.nav} Navigasi</button>`:''}
    ${c.telp?`<button class="btn ghost" id="shTel">${IC.phone} Telepon</button><button class="btn ghost" id="shWa">${IC.wa} WhatsApp</button>`:''}
    <button class="btn ghost" id="shLoc">${IC.target} ${hasLoc(c)?'Perbarui':'Set'} Lokasi</button>
   </div>
   <h2 style="margin-left:0">Riwayat kunjungan (${vs.length})</h2>
   ${vs.length? vs.slice(0,10).map(visitItemHTML).join('') : '<div class="sub">Belum pernah dikunjungi.</div>'}
  `);
  $('#shClose',b).onclick=closeSheet;
  $('#shCheckin',b).onclick=()=>{ closeSheet(); CI.open(c); };
  if($('#shNav',b)) $('#shNav',b).onclick=()=>openExternal(`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`);
  if($('#shTel',b)) $('#shTel',b).onclick=()=>openExternal('tel:'+c.telp);
  if($('#shWa',b)) $('#shWa',b).onclick=()=>openExternal('https://wa.me/'+waNumber(c.telp));
  $('#shLoc',b).onclick=async()=>{
    if(!S.pos || S.pos.approx) return toast('Lokasi GPS belum akurat, tunggu sebentar');
    if(!confirmBox(`Simpan lokasi Anda sekarang (±${Math.round(S.pos.acc)} m) sebagai lokasi ${c.nama}?`)) return;
    c.lat=S.pos.lat; c.lng=S.pos.lng; c.locUpdated=Date.now(); await DB.put('customers',c); toast('Lokasi pelanggan diperbarui'); openCustomer(c.id); render();
  };
  b.querySelectorAll('[data-vid]').forEach(x=>x.onclick=()=>openVisit(+x.dataset.vid));
  if(hasLoc(c)) setTimeout(()=>{
    sheetMap=L.map('miniMap',{zoomControl:false,attributionControl:false}).setView([c.lat,c.lng],16);
    tiles().addTo(sheetMap); L.circle([c.lat,c.lng],{radius:SET.radius,color:'#a855f7',weight:1,fillOpacity:.15}).addTo(sheetMap);
    L.marker([c.lat,c.lng]).addTo(sheetMap);
    if(S.pos) L.marker([S.pos.lat,S.pos.lng],{icon:meIcon()}).addTo(sheetMap);
  },60);
}
function confirmBox(msg){ return window.confirm(msg); }

/* ---------------- MAP ---------------- */
function tiles(){ return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}); }
function meIcon(){ return L.divIcon({className:'',html:'<div class="me-dot"></div>',iconSize:[18,18],iconAnchor:[9,9]}); }
function renderMap(v){
  const day=todayName();
  v.innerHTML=`<div class="row between"><div><h1>Peta</h1><div class="sub"><span style="color:#f472b6">●</span> Jadwal hari ini &nbsp;<span style="color:#34d399">●</span> Sudah dikunjungi &nbsp;<span style="color:#93c5fd">●</span> Lainnya</div></div>
    <button class="iconbtn glass" id="meBtn">${IC.target}</button></div><div class="glass mapwrap"><div id="bigmap"></div></div>`;
  const withLoc=S.customers.filter(hasLoc);
  const center = S.pos? [S.pos.lat,S.pos.lng] : withLoc.length? [withLoc[0].lat,withLoc[0].lng] : [-2.5,118];
  S.map=L.map('bigmap',{zoomControl:true}).setView(center,13); tiles().addTo(S.map);
  const pts=[];
  withLoc.forEach(c=>{
    const done=visitedToday(c), sch=scheduledOn(c,day);
    const col= done?'#34d399': sch?'#f472b6':'#93c5fd';
    const m=L.circleMarker([c.lat,c.lng],{radius:8,color:'#fff',weight:2,fillColor:col,fillOpacity:.95}).addTo(S.map);
    m.bindPopup(`<b>${esc(c.nama)}</b><br><span style="opacity:.8">${esc(c.alamat)}</span><br><button class="btn primary" style="margin-top:8px;padding:8px 12px;font-size:13px" onclick="openCustomer('${esc(c.id)}')">Buka</button>`);
    pts.push([c.lat,c.lng]);
  });
  if(S.pos) S.meMarker=L.marker([S.pos.lat,S.pos.lng],{icon:meIcon(),zIndexOffset:1000}).addTo(S.map);
  if(!S.pos && pts.length) S.map.fitBounds(pts,{padding:[30,30]});
  $('#meBtn').onclick=()=>{ if(S.pos) S.map.setView([S.pos.lat,S.pos.lng],16); else toast('Lokasi belum tersedia'); };
  setTimeout(()=>S.map&&S.map.invalidateSize(),200);
}

/* ---------------- HISTORY ---------------- */
function visitItemHTML(v){
  return `<button class="glass item" data-vid="${v.id}"><img class="thumb" src="${v.thumb}" alt="">
   <div class="meta"><div class="name">${esc(v.customerName)}</div><div class="addr">${fmtDate(v.time)} · ${fmtTime(v.time).slice(0,5)}</div><span class="tag">${esc(v.hasil||'-')}</span></div>
   <span class="badge ${v.inRadius?'ok':'bad'}">${v.distance!=null?fmtDist(v.distance):'?'}</span></button>`;
}
function filteredVisits(){
  const now=Date.now();
  return S.visits.filter(v=> S.hist==='today'? sameDay(v.time,now) : S.hist==='7'? now-v.time<7*864e5 : S.hist==='30'? now-v.time<30*864e5 : true).sort((a,b)=>b.time-a.time);
}
function renderHistory(v){
  const opts={today:'Hari ini','7':'7 hari','30':'30 hari',all:'Semua'};
  const list=filteredVisits();
  const inR=list.filter(x=>x.inRadius).length;
  v.innerHTML=`<div class="row between"><div><h1>Riwayat</h1><div class="sub">${list.length} kunjungan · ${inR} dalam radius</div></div>
   <button class="btn ghost" id="exp">${IC.dl} Excel</button></div>
   <div class="chips">${Object.entries(opts).map(([k,l])=>`<button class="chip ${S.hist===k?'on':''}" data-h="${k}">${l}</button>`).join('')}</div>
   <div class="list grid">${list.length? list.map(visitItemHTML).join('') : '<div class="glass card empty">Belum ada kunjungan pada periode ini.</div>'}</div>`;
  v.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>{ S.hist=b.dataset.h; render(); });
  v.querySelectorAll('[data-vid]').forEach(x=>x.onclick=()=>openVisit(+x.dataset.vid));
  $('#exp').onclick=()=>exportVisits(list);
}
async function openVisit(id){
  const v=S.visits.find(x=>x.id===id); if(!v) return;
  const blob=await DB.get('photos',id);
  const url= blob? URL.createObjectURL(blob) : v.thumb;
  const b=openSheet(`<div class="row between"><b style="font-size:18px">${esc(v.customerName)}</b><button class="iconbtn glass" id="shClose">${IC.x}</button></div>
   <img class="preview" src="${url}" style="margin:12px 0">
   <div class="kv"><span>Waktu</span><span>${fmtDate(v.time)}, ${fmtTime(v.time)}</span>
    <span>Sales</span><span>${esc(v.sales||'-')}</span>
    <span>Koordinat</span><span>${v.lat.toFixed(6)}, ${v.lng.toFixed(6)} (±${Math.round(v.acc)} m)</span>
    <span>Alamat GPS</span><span>${esc(v.address||'-')}</span>
    <span>Jarak</span><span><span class="badge ${v.inRadius?'ok':'bad'}">${v.distance!=null?fmtDist(v.distance):'Tanpa lokasi pelanggan'} · ${v.inRadius?'Dalam radius':'Di luar radius'}</span></span>
    <span>Hasil</span><span>${esc(v.hasil||'-')}${v.nominal?' · Rp '+Number(v.nominal).toLocaleString('id-ID'):''}</span>
    <span>Catatan</span><span>${esc(v.catatan||'-')}</span></div>
   <div class="btns"><button class="btn primary" id="dlp">${IC.dl} Simpan Foto</button><button class="btn ghost" id="maps">${IC.pin} Buka di Maps</button><button class="btn danger" id="delv">Hapus</button></div>`);
  $('#shClose',b).onclick=closeSheet;
  $('#dlp',b).onclick=()=>blob&&saveBlob(blob,photoName(v));
  $('#maps',b).onclick=()=>openExternal(`https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}`);
  $('#delv',b).onclick=async()=>{ if(!confirmBox('Hapus kunjungan ini?')) return; await DB.del('visits',id); await DB.del('photos',id); S.visits=S.visits.filter(x=>x.id!==id); closeSheet(); render(); toast('Kunjungan dihapus'); };
}
function photoName(v){ const d=new Date(v.time); return `GeoVisit_${String(v.customerName).replace(/[^A-Za-z0-9]+/g,'_')}_${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.jpg`; }

function exportVisits(list){
  if(!list.length) return toast('Tidak ada data untuk diekspor');
  const rows=list.map(v=>({ 'Tanggal':fmtDate(v.time), 'Jam':fmtTime(v.time), 'Sales':v.sales||'', 'ID Customer':v.customerId, 'Nama Customer':v.customerName,
    'Alamat Customer':v.customerAddress||'', 'Latitude Check-in':+v.lat.toFixed(6), 'Longitude Check-in':+v.lng.toFixed(6), 'Akurasi GPS (m)':Math.round(v.acc),
    'Alamat GPS':v.address||'', 'Jarak ke Customer (m)':v.distance!=null?Math.round(v.distance):'', 'Status Lokasi':v.inRadius?'Dalam radius':'Di luar radius',
    'Hasil':v.hasil||'', 'Nominal Order':v.nominal||'', 'Catatan':v.catatan||'', 'Nama File Foto':photoName(v), 'Link Maps':`https://www.google.com/maps?q=${v.lat},${v.lng}` }));
  const ws=XLSX.utils.json_to_sheet(rows); ws['!cols']=Object.keys(rows[0]).map(k=>({wch:Math.max(12,k.length+2)}));
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Kunjungan');
  const out=XLSX.write(wb,{bookType:'xlsx',type:'array'});
  const d=new Date(); saveBlob(new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`Laporan_Kunjungan_${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}.xlsx`);
}

/* ---------------- SETTINGS ---------------- */
function renderSettings(v){
  v.innerHTML=`<h1>Pengaturan</h1><div class="sub">Data tersimpan di perangkat ini</div>
  <h2>Profil sales</h2>
  <div class="glass card"><div class="field" style="margin:0"><label>Nama sales (dicetak di foto)</label><input class="input" id="sName" value="${esc(SET.salesName)}" placeholder="mis. Andrian"></div></div>
  <h2>Geotag & check-in</h2>
  <div class="glass card">
   <div class="field"><label>Radius maksimal dari lokasi pelanggan: <b id="rv">${SET.radius} m</b></label><input type="range" id="sRad" min="25" max="1000" step="25" value="${SET.radius}" style="width:100%;accent-color:#a855f7"></div>
   <div class="setrow"><div><b>Wajib dalam radius</b><div class="sub" style="font-size:12.5px">Tolak check-in jika sales terlalu jauh dari pelanggan</div></div><label class="switch"><input type="checkbox" id="sStrict" ${SET.strict?'checked':''}><i></i></label></div>
   ${window.AndroidBridge?`<div class="setrow"><div><b>Simpan foto otomatis ke Galeri</b><div class="sub" style="font-size:12.5px">Folder Pictures/GeoVisit</div></div><label class="switch"><input type="checkbox" id="sGal" ${SET.autoGallery?'checked':''}><i></i></label></div>`:''}
  </div>
  <h2>Database pelanggan</h2>
  <div class="glass card">
   <div class="sub" style="margin-bottom:12px">${S.customers.length} pelanggan, ${S.customers.filter(hasLoc).length} memiliki koordinat. Import Excel dengan format kolom yang sama (Nama, Alamat, Latitude, Longitude, Tags, Nomor Telepon, …). Pelanggan dengan ID yang sama akan diperbarui.</div>
   <div class="btns"><button class="btn primary" id="imp">${IC.up} Import Excel</button><button class="btn ghost" id="expC">${IC.dl} Export Pelanggan</button></div>
   <input type="file" id="impFile" accept=".xlsx,.xls,.csv" class="hidden">
  </div>
  <h2>Data kunjungan</h2>
  <div class="glass card"><div class="sub" style="margin-bottom:12px">${S.visits.length} kunjungan tersimpan.</div>
   <div class="btns"><button class="btn ghost" id="expAll">${IC.dl} Export Semua (Excel)</button><button class="btn danger" id="clr">Hapus Semua Kunjungan</button></div></div>
  <div class="sub" style="text-align:center;margin:26px 0 10px">GeoVisit Sales v1.0 · Peta © OpenStreetMap contributors</div>`;
  $('#sName').onchange=e=>{ SET.salesName=e.target.value.trim(); saveSettings(); toast('Nama disimpan'); };
  $('#sRad').oninput=e=>{ SET.radius=+e.target.value; $('#rv').textContent=SET.radius+' m'; saveSettings(); };
  $('#sStrict').onchange=e=>{ SET.strict=e.target.checked; saveSettings(); };
  if($('#sGal')) $('#sGal').onchange=e=>{ SET.autoGallery=e.target.checked; saveSettings(); };
  $('#imp').onclick=()=>$('#impFile').click();
  $('#impFile').onchange=e=>importCustomers(e.target.files[0]);
  $('#expC').onclick=exportCustomers;
  $('#expAll').onclick=()=>exportVisits([...S.visits].sort((a,b)=>b.time-a.time));
  $('#clr').onclick=async()=>{ if(!confirmBox('Hapus SEMUA data kunjungan dan foto? Tindakan ini tidak bisa dibatalkan.')) return; await DB.clear('visits'); await DB.clear('photos'); S.visits=[]; render(); toast('Semua kunjungan dihapus'); };
}
function normRow(r){
  const g=(...keys)=>{ for(const k of Object.keys(r)){ const lk=k.toLowerCase(); if(keys.some(x=>lk.includes(x))) return r[k]; } return ''; };
  const nama=String(g('nama','name')||'').trim(); if(!nama) return null;
  const lat=parseFloat(String(g('latitude','lat')).replace(',','.')); const lng=parseFloat(String(g('longitude','lng','long')).replace(',','.'));
  let id=String(g('id customer','id')||'').trim(); if(!id) id='C-'+nama.replace(/\W+/g,'_').toUpperCase();
  return { id, nama, kota:String(g('kota','city')||''), alamat:String(g('alamat','address')||''), lat:isNaN(lat)?null:lat, lng:isNaN(lng)?null:lng,
    hari:String(g('tags','hari','jadwal')||''), telp:String(g('telepon','phone','hp')||''), kode:String(g('kode','code')||'') };
}
async function importCustomers(file){
  if(!file) return;
  try{
    const wb=XLSX.read(await file.arrayBuffer());
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''});
    const list=rows.map(normRow).filter(Boolean);
    if(!list.length) return toast('Tidak ada data pelanggan yang terbaca');
    await DB.putMany('customers',list); S.customers=await DB.all('customers'); render();
    toast(`${list.length} pelanggan berhasil diimport`);
  }catch(e){ toast('Gagal membaca file: '+e.message); }
}
function exportCustomers(){
  const rows=S.customers.map(c=>({'ID Customer':c.id,'Nama':c.nama,'Kota':c.kota,'Alamat':c.alamat,'Latitude':c.lat,'Longitude':c.lng,'Tags (separator: /)':c.hari,'Nomor Telepon':c.telp,'Kode Eksternal Customer':c.kode}));
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Customers');
  saveBlob(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'Data_Pelanggan_GeoVisit.xlsx');
}

/* ================= CHECK-IN + AUTO GEOTAG ================= */
const CI = {
  active:false, c:null, stream:null, facing:'environment', blob:null, fix:null, addr:'', step:'locate',
  el(){ return $('#checkin'); },
  open(c){
    CI.active=true; CI.c=c; CI.blob=null; CI.fix=null; CI.addr=''; CI.step='locate';
    CI.el().classList.remove('hidden'); CI.renderLocate();
    if(!S.pos) startGPS();
  },
  close(){ CI.stopCam(); CI.active=false; CI.el().classList.add('hidden'); CI.el().innerHTML=''; render(); },
  bar(title){ return `<div class="bar"><button class="iconbtn glass" id="ciX">${IC.back}</button><b>${esc(title)}</b><span style="width:42px"></span></div>`; },
  status(){
    const c=CI.c; const p=S.pos;
    if(!p) return {ready:false, d:null, msg:S.posErr||'Mencari sinyal GPS…', cls:''};
    const d = hasLoc(c)? haversine(p.lat,p.lng,c.lat,c.lng) : null;
    const allowed = d==null? true : d<=SET.radius;
    let msg = d==null? 'Pelanggan belum punya koordinat. Lokasi check-in ini bisa disimpan sebagai lokasi pelanggan.' : allowed? `Anda berada dalam radius ${SET.radius} m dari pelanggan.` : `Anda di luar radius (${fmtDist(d)} dari pelanggan, maks ${SET.radius} m).`;
    if(p.approx) msg+=' Lokasi hanya perkiraan (tanpa GPS).';
    return {ready: allowed || !SET.strict, d, msg, cls: d==null?'warn': allowed?'ok':'bad', inRadius: d==null? false : allowed};
  },
  renderLocate(){
    const st=CI.status();
    CI.el().innerHTML = CI.bar('Check-in Kunjungan')+`<div class="pane">
      <div style="text-align:center"><div style="font-size:22px;font-weight:800">${esc(CI.c.nama)}</div><div class="sub">${esc(CI.c.alamat||'')}</div></div>
      <div class="radar"><div class="core">${IC.pin}</div></div>
      <div class="dist" id="ciDist">${st.d!=null?fmtDist(st.d):(S.pos?'—':'<span class="spinner"></span>')}</div>
      <div style="text-align:center;margin:6px 0 18px"><span class="badge ${st.cls}" id="ciBadge">${st.d==null?(S.pos?'Tanpa lokasi pelanggan':'Mencari GPS'):(st.cls==='ok'?'Dalam radius':'Di luar radius')}</span></div>
      <div class="glass card"><div id="ciMsg" style="font-size:14px">${esc(st.msg)}</div>
        <div class="sub" id="ciAcc" style="font-size:12.5px;margin-top:6px">${S.pos?`Akurasi GPS ±${Math.round(S.pos.acc)} m · ${S.pos.lat.toFixed(6)}, ${S.pos.lng.toFixed(6)}`:''}</div></div>
      <button class="btn primary block" id="ciGo" style="padding:17px" ${st.ready?'':'disabled'}>${IC.cam} Ambil Foto Geotag</button>
      ${SET.strict?'<div class="sub" style="text-align:center;margin-top:10px;font-size:12.5px">Radius & aturan bisa diubah di Pengaturan</div>':''}
    </div>`;
    $('#ciX').onclick=CI.close; $('#ciGo').onclick=CI.startCam;
  },
  update(){
    if(CI.step!=='locate') return;
    const st=CI.status(); const g=$('#ciGo'); if(!g) return;
    $('#ciDist').textContent= st.d!=null? fmtDist(st.d) : '—';
    const bd=$('#ciBadge'); bd.className='badge '+st.cls; bd.textContent= st.d==null?'Tanpa lokasi pelanggan':(st.cls==='ok'?'Dalam radius':'Di luar radius');
    $('#ciMsg').textContent=st.msg; $('#ciAcc').textContent=`Akurasi GPS ±${Math.round(S.pos.acc)} m · ${S.pos.lat.toFixed(6)}, ${S.pos.lng.toFixed(6)}`;
    g.disabled=!st.ready;
  },
  async startCam(){
    CI.step='camera';
    CI.fix={...S.pos}; CI.addrP=reverseGeocode(CI.fix.lat,CI.fix.lng).then(a=>CI.addr=a);
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ return CI.fileFallback(); }
    CI.el().innerHTML = CI.bar('Foto Kunjungan')+`<div class="cam"><video id="ciVid" autoplay playsinline muted></video>
      <div class="live glass" id="ciLive"></div><button class="shoot" id="ciShoot" aria-label="Ambil foto"></button>
      <button class="iconbtn glass flip" id="ciFlip">${IC.flip}</button></div>`;
    $('#ciX').onclick=()=>{ CI.stopCam(); CI.step='locate'; CI.renderLocate(); };
    $('#ciFlip').onclick=()=>{ CI.facing= CI.facing==='environment'?'user':'environment'; CI.openStream(); };
    $('#ciShoot').onclick=CI.capture;
    CI.liveTimer=setInterval(CI.drawLive,1000); CI.drawLive();
    await CI.openStream();
  },
  drawLive(){
    const el=$('#ciLive'); if(!el) return; const p=S.pos||CI.fix; const n=new Date();
    el.innerHTML=`<b>${esc(CI.c.nama)}</b><br>${esc(CI.addr||'Mengambil alamat…')}<br>${p.lat.toFixed(6)}, ${p.lng.toFixed(6)} · ±${Math.round(p.acc)} m<br>${fmtDate(n)} · ${fmtTime(n)}`;
  },
  async openStream(){
    CI.stopStream();
    try{
      CI.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:CI.facing},width:{ideal:1920},height:{ideal:1080}},audio:false});
      const v=$('#ciVid'); v.srcObject=CI.stream; await v.play().catch(()=>{});
    }catch(e){ toast('Kamera tidak bisa dibuka: '+(e.name==='NotAllowedError'?'izin kamera ditolak':e.message)); CI.fileFallback(); }
  },
  fileFallback(){
    CI.stopCam();
    CI.el().innerHTML = CI.bar('Foto Kunjungan')+`<div class="pane"><div class="glass card" style="text-align:center"><p>Pilih / ambil foto dari kamera perangkat.</p>
      <label class="btn primary block">${IC.cam} Buka Kamera<input type="file" accept="image/*" capture="environment" id="ciFile" class="hidden"></label></div></div>`;
    $('#ciX').onclick=()=>{ CI.step='locate'; CI.renderLocate(); };
    $('#ciFile').onchange=async e=>{ const f=e.target.files[0]; if(!f) return; const img=await loadImg(URL.createObjectURL(f)); CI.process(img,img.naturalWidth,img.naturalHeight,false); };
  },
  stopStream(){ if(CI.stream){ CI.stream.getTracks().forEach(t=>t.stop()); CI.stream=null; } },
  stopCam(){ CI.stopStream(); clearInterval(CI.liveTimer); },
  capture(){
    const v=$('#ciVid'); if(!v||!v.videoWidth) return toast('Kamera belum siap');
    CI.fix = S.pos? {...S.pos} : CI.fix; CI.time=Date.now();
    CI.process(v, v.videoWidth, v.videoHeight, CI.facing==='user');
  },
  async process(src,w,h,mirror){
    CI.stopCam(); CI.step='review';
    CI.time = CI.time || Date.now();
    CI.el().innerHTML = CI.bar('Memproses foto…')+`<div class="pane" style="text-align:center;padding-top:40vh"><span class="spinner"></span><div class="sub" style="margin-top:12px">Menambahkan geotag ke foto…</div></div>`;
    await Promise.race([CI.addrP, new Promise(r=>setTimeout(r,6000))]);
    if(!CI.addr) CI.addr= await reverseGeocode(CI.fix.lat,CI.fix.lng);
    const st=CI.status();
    const d = hasLoc(CI.c)? haversine(CI.fix.lat,CI.fix.lng,CI.c.lat,CI.c.lng) : null;
    CI.meta={ distance:d, inRadius: d!=null && d<=SET.radius };
    CI.blob = await stampPhoto(src,w,h,mirror,{ cust:CI.c, fix:CI.fix, addr:CI.addr, time:CI.time, dist:d, inRadius:CI.meta.inRadius, sales:SET.salesName });
    CI.renderReview();
  },
  renderReview(){
    const url=URL.createObjectURL(CI.blob);
    CI.el().innerHTML = CI.bar('Simpan Kunjungan')+`<div class="pane">
      <img class="preview" src="${url}">
      <div class="row" style="margin:12px 0"><span class="badge ${CI.meta.inRadius?'ok':'bad'}">${CI.meta.distance!=null?fmtDist(CI.meta.distance)+' dari pelanggan':'Pelanggan tanpa koordinat'}</span><span class="badge">±${Math.round(CI.fix.acc)} m</span></div>
      <div class="field"><label>Hasil kunjungan</label><div class="chips" style="flex-wrap:wrap;padding-top:0">${HASIL.map((h,i)=>`<button class="chip ${i===0?'on':''}" data-hs="${esc(h)}">${esc(h)}</button>`).join('')}</div></div>
      <div class="field"><label>Nominal order (opsional)</label><input class="input" id="ciNom" inputmode="numeric" placeholder="Rp"></div>
      <div class="field"><label>Catatan</label><textarea class="input" id="ciNote" placeholder="Catatan kunjungan…"></textarea></div>
      ${!hasLoc(CI.c)?`<div class="setrow"><div><b>Jadikan lokasi pelanggan</b><div class="sub" style="font-size:12.5px">Simpan koordinat ini ke data pelanggan</div></div><label class="switch"><input type="checkbox" id="ciSetLoc" ${CI.fix.approx?'':'checked'}><i></i></label></div>`:''}
      <div class="btns" style="margin-top:14px"><button class="btn ghost" id="ciRetake">${IC.cam} Foto Ulang</button><button class="btn primary" id="ciSave">${IC.check} Simpan</button></div>
    </div>`;
    let hasil=HASIL[0];
    CI.el().querySelectorAll('[data-hs]').forEach(b=>b.onclick=()=>{ hasil=b.dataset.hs; CI.el().querySelectorAll('[data-hs]').forEach(x=>x.classList.toggle('on',x===b)); });
    $('#ciNom').oninput=e=>{ const n=e.target.value.replace(/\D/g,''); e.target.value=n?Number(n).toLocaleString('id-ID'):''; };
    $('#ciX').onclick=CI.close;
    $('#ciRetake').onclick=()=>{ CI.time=null; CI.startCam(); };
    $('#ciSave').onclick=async()=>{
      $('#ciSave').disabled=true;
      const c=CI.c;
      const thumb=await makeThumb(CI.blob);
      const visit={ customerId:c.id, customerName:c.nama, customerAddress:c.alamat, time:CI.time, lat:CI.fix.lat, lng:CI.fix.lng, acc:CI.fix.acc, approx:!!CI.fix.approx,
        address:CI.addr, distance:CI.meta.distance, inRadius:CI.meta.inRadius, radius:SET.radius, hasil, nominal:$('#ciNom').value.replace(/\D/g,''), catatan:$('#ciNote').value.trim(), sales:SET.salesName, thumb };
      const id=await DB.put('visits',visit); visit.id=id; await DB.put('photos',CI.blob,id); S.visits.push(visit);
      if($('#ciSetLoc') && $('#ciSetLoc').checked){ c.lat=CI.fix.lat; c.lng=CI.fix.lng; c.locUpdated=Date.now(); await DB.put('customers',c); }
      if(window.AndroidBridge && SET.autoGallery) saveBlob(CI.blob,photoName(visit),true);
      toast('✅ Kunjungan tersimpan'); CI.close();
    };
  },
};

function loadImg(src){ return new Promise((res,rej)=>{ const i=new Image(); i.crossOrigin='anonymous'; i.onload=()=>res(i); i.onerror=rej; i.src=src; }); }
async function makeThumb(blob){
  const img=await loadImg(URL.createObjectURL(blob)); const s=200/Math.max(img.width,img.height);
  const c=document.createElement('canvas'); c.width=img.width*s; c.height=img.height*s; c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',.7);
}
function wrapText(ctx,text,maxW){
  const words=String(text).split(' '); const lines=[]; let line='';
  for(const w of words){ const t=line?line+' '+w:w; if(ctx.measureText(t).width>maxW && line){ lines.push(line); line=w; } else line=t; }
  if(line) lines.push(line); return lines;
}
function rrect(ctx,x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

/* ---- AUTO GEOTAG: cetak info lokasi ke foto ---- */
async function stampPhoto(src,w,h,mirror,info){
  const max=1920; const sc=Math.min(1,max/Math.max(w,h));
  const W=Math.round(w*sc), H=Math.round(h*sc);
  const cv=document.createElement('canvas'); cv.width=W; cv.height=H; const x=cv.getContext('2d');
  if(mirror){ x.translate(W,0); x.scale(-1,1); } x.drawImage(src,0,0,W,H); x.setTransform(1,0,0,1,0,0);

  const u=Math.max(W,H)/1000;             // unit skala
  const m=Math.round(14*u), pad_=Math.round(16*u);
  const mapS=Math.round(Math.min(W,H)*0.26);
  const font='-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
  const t=new Date(info.time); const f=info.fix;
  const lines=[];
  x.font=`600 ${Math.round(16*u)}px ${font}`;
  const textW=W-m*2-pad_*3-mapS;
  wrapText(x,info.addr||'-',textW).slice(0,3).forEach(l=>lines.push(['addr',l]));
  lines.push(['n',`Lat ${f.lat.toFixed(6)}°  Long ${f.lng.toFixed(6)}°  ±${Math.round(f.acc)} m${f.approx?' (perkiraan)':''}`]);
  lines.push(['n',`${fmtDate(t)}  ${fmtTime(t)}`]);
  const st = info.dist==null? 'Lokasi pelanggan belum terdaftar' : `Jarak ke pelanggan ${fmtDist(info.dist)} · ${info.inRadius?'DALAM RADIUS ✓':'DI LUAR RADIUS ✗'}`;
  lines.push(['s',st]);
  if(info.sales) lines.push(['n','Sales: '+info.sales]);
  const titleH=Math.round(26*u), lineH=Math.round(22*u);
  const boxH=Math.max(mapS, pad_*2+titleH+lineH*lines.length+Math.round(6*u));
  const bx=m, by=H-m-boxH, bw=W-m*2;

  // panel glass gelap
  x.save(); rrect(x,bx,by,bw,boxH,Math.round(18*u)); x.clip();
  const g=x.createLinearGradient(bx,by,bx+bw,by+boxH); g.addColorStop(0,'rgba(40,20,90,0.72)'); g.addColorStop(1,'rgba(10,30,70,0.72)');
  x.fillStyle=g; x.fillRect(bx,by,bw,boxH);
  // mini map
  const mx=bx+bw-mapS, my=by+(boxH-mapS)/2;
  try{ await drawMiniMap(x,f.lat,f.lng,mx,by,mapS,boxH,u); }catch(e){ x.fillStyle='rgba(255,255,255,.08)'; x.fillRect(mx,by,mapS,boxH); }
  x.restore();
  x.strokeStyle='rgba(255,255,255,.35)'; x.lineWidth=Math.max(1,1.2*u); rrect(x,bx,by,bw,boxH,Math.round(18*u)); x.stroke();
  // gradient accent bar
  const ag=x.createLinearGradient(bx,by,bx,by+boxH); ag.addColorStop(0,'#ff5fa2'); ag.addColorStop(.5,'#a855f7'); ag.addColorStop(1,'#38bdf8');
  x.fillStyle=ag; rrect(x,bx+pad_*.6,by+pad_,Math.round(5*u),boxH-pad_*2,3*u); x.fill();

  // teks
  let ty=by+pad_+titleH*.8; const tx=bx+pad_*1.5;
  x.fillStyle='#fff'; x.font=`800 ${Math.round(22*u)}px ${font}`; x.shadowColor='rgba(0,0,0,.5)'; x.shadowBlur=4*u;
  x.fillText(String(info.cust.nama).slice(0,48),tx,ty); ty+=titleH*.35+lineH*.9;
  for(const [k,l] of lines){
    if(k==='s'){ x.font=`700 ${Math.round(15.5*u)}px ${font}`; x.fillStyle= info.dist==null?'#fde68a': info.inRadius?'#6ee7b7':'#fda4af'; }
    else { x.font=`${k==='addr'?600:500} ${Math.round(15.5*u)}px ${font}`; x.fillStyle= k==='addr'?'#fff':'rgba(255,255,255,.88)'; }
    x.fillText(l,tx,ty); ty+=lineH;
  }
  // watermark
  x.shadowBlur=6*u; x.font=`800 ${Math.round(17*u)}px ${font}`; x.fillStyle='rgba(255,255,255,.92)';
  const wm='📍 GeoVisit'; x.fillText(wm, W-m-x.measureText(wm).width, m+Math.round(20*u));
  x.shadowBlur=0;
  return await new Promise(r=>cv.toBlob(r,'image/jpeg',0.9));
}
async function drawMiniMap(x,lat,lng,dx,dy,dw,dh,u){
  const z=17; const n=2**z;
  const fx=(lng+180)/360*n; const fy=(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*n;
  const tx=Math.floor(fx), ty=Math.floor(fy);
  // ambil 3x3 tile di sekitar titik
  const tiles=[]; for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) tiles.push([tx+i,ty+j]);
  const imgs=await Promise.all(tiles.map(([a,b])=>Promise.race([loadImg(`https://tile.openstreetmap.org/${z}/${a}/${b}.png`),new Promise((_,r)=>setTimeout(()=>r('timeout'),5000))]).catch(()=>null)));
  if(imgs.every(i=>!i)) throw new Error('no tiles');
  const scale=dw/256*1.15; // tampilkan ~0.87 tile lebar
  const cx=dx+dw/2, cy=dy+dh/2;
  x.fillStyle='#ddd'; x.fillRect(dx,dy,dw,dh);
  tiles.forEach(([a,b],k)=>{ const im=imgs[k]; if(!im) return; x.drawImage(im, cx+(a-fx)*256*scale, cy+(b-fy)*256*scale, 256*scale+1, 256*scale+1); });
  // pin
  const r=Math.round(11*u);
  x.fillStyle='rgba(168,85,247,.25)'; x.beginPath(); x.arc(cx,cy,r*2.2,0,7); x.fill();
  x.fillStyle='#ef4444'; x.strokeStyle='#fff'; x.lineWidth=3*u; x.beginPath(); x.arc(cx,cy,r,0,7); x.fill(); x.stroke();
  x.font=`600 ${Math.round(9*u)}px Arial`; x.fillStyle='rgba(0,0,0,.6)'; x.fillText('© OpenStreetMap',dx+4*u,dy+dh-5*u);
}

/* ---------------- boot ---------------- */
(async function boot(){
  try{
    await DB.open();
    S.customers=await DB.all('customers');
    if(!S.customers.length && window.SEED_CUSTOMERS){ await DB.putMany('customers',SEED_CUSTOMERS); S.customers=await DB.all('customers'); }
    S.visits=await DB.all('visits');
  }catch(e){ toast('Penyimpanan tidak tersedia: '+e.message,6000); S.customers=window.SEED_CUSTOMERS||[]; }
  render();
  startGPS();
  if(!SET.salesName) setTimeout(()=>{ const b=openSheet(`<div style="font-size:22px;font-weight:800;margin-bottom:6px">Selamat datang di <span class="grad-text">GeoVisit</span> 👋</div>
    <div class="sub" style="margin-bottom:16px">Masukkan nama Anda. Nama ini dicetak di setiap foto kunjungan.</div>
    <div class="field"><input class="input" id="wName" placeholder="Nama sales"></div><button class="btn primary block" id="wGo">Mulai</button>`);
    $('#wGo',b).onclick=()=>{ SET.salesName=$('#wName',b).value.trim(); saveSettings(); closeSheet(); render(); }; },400);
  if('serviceWorker' in navigator && location.protocol==='https:' && !window.AndroidBridge){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
})();
