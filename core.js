/* GeoVisit Sales — aplikasi kunjungan sales dengan auto geotag
   Semua data disimpan lokal di perangkat (IndexedDB). Geocoding: OpenStreetMap Nominatim (gratis). */
'use strict';

const HARI = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
const BULAN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const HASIL = ['Kunjungan rutin','Tagih / Penagihan','Promosi','Lainnya'];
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
function visitedToday(c){ const t=S.visits.filter(v=>v.customerId===c.id && sameDay(v.time,Date.now())); return t.length>0 && !t.some(v=>v.status==='in'); }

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
  if(first && ['route','home','customers','dash','visit'].includes(S.tab)) render(); else if(window.drawNear) drawNear();
  if(CI.active) CI.update();
}

/* hemat baterai: GPS mati saat aplikasi di latar belakang, hidup lagi saat dibuka */
let gpsPaused=false;
window.appPause=function(){ if(watchId!=null){ navigator.geolocation.clearWatch(watchId); watchId=null; gpsPaused=true; } };
window.appResume=function(){ if(gpsPaused){ gpsPaused=false; startGPS(); } };
document.addEventListener('visibilitychange',()=>{ document.hidden? appPause() : appResume(); });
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
/* ---------------- CUSTOMER DETAIL (sheet) ---------------- */
function openSheet(html){ const s=$('#sheet'); $('.sheet-body',s).innerHTML='<div class="grabber"></div>'+html; s.classList.remove('hidden'); $('.sheet-backdrop',s).onclick=closeSheet; return $('.sheet-body',s); }
let sheetMap=null;
function closeSheet(){ if(sheetMap){ sheetMap.remove(); sheetMap=null; } $('#sheet').classList.add('hidden'); }
function waNumber(t){ let n=String(t||'').replace(/\D/g,''); if(n.startsWith('0')) n='62'+n.slice(1); return n; }
function confirmBox(msg){ return window.confirm(msg); }

/* ---------------- MAP ---------------- */
function tiles(){ return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}); }
function meIcon(){ return L.divIcon({className:'',html:'<div class="me-dot"></div>',iconSize:[18,18],iconAnchor:[9,9]}); }
function photoName(v){ const d=new Date(v.time); return `GeoVisit_${String(v.customerName).replace(/[^A-Za-z0-9]+/g,'_')}_${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.jpg`; }
function normRow(r){
  const g=(...keys)=>{ for(const k of Object.keys(r)){ const lk=k.toLowerCase(); if(keys.some(x=>lk.includes(x))) return r[k]; } return ''; };
  const nama=String(g('nama','name')||'').trim(); if(!nama) return null;
  const lat=parseFloat(String(g('latitude','lat')).replace(',','.')); const lng=parseFloat(String(g('longitude','lng','long')).replace(',','.'));
  let id=String(g('id customer','id')||'').trim(); if(!id) id='C-'+nama.replace(/\W+/g,'_').toUpperCase();
  return { id, nama, kota:String(g('kota','city')||''), alamat:String(g('alamat','address')||''), lat:isNaN(lat)?null:lat, lng:isNaN(lng)?null:lng,
    hari:String(g('tags','hari','jadwal')||''), telp:String(g('telepon','phone','hp')||''), kode:String(g('kode','code')||'') };
}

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
  x.fillText((info.label?info.label+' · ':'')+String(info.cust.nama).slice(0,48),tx,ty); ty+=titleH*.35+lineH*.9;
  for(const [k,l] of lines){
    if(k==='s'){ x.font=`700 ${Math.round(15.5*u)}px ${font}`; x.fillStyle= info.dist==null?'#fde68a': info.inRadius?'#6ee7b7':'#fda4af'; }
    else { x.font=`${k==='addr'?600:500} ${Math.round(15.5*u)}px ${font}`; x.fillStyle= k==='addr'?'#fff':'rgba(255,255,255,.88)'; }
    x.fillText(l,tx,ty); ty+=lineH;
  }
  // watermark
  x.shadowBlur=6*u; x.font=`800 ${Math.round(17*u)}px ${font}`; x.fillStyle='rgba(255,255,255,.92)';
  const wm='📍 '+(info.watermark||'GeoVisit'); x.fillText(wm, W-m-x.measureText(wm).width, m+Math.round(20*u));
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

