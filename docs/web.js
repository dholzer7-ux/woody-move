'use strict';
// Woody Move im Browser: dieselbe Oberfläche, hier mit den Mitteln des Browsers statt der Android-Brücke
(()=>{
const VERSION='1.7-3eb89851',mem=new Map(),W={ios:/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1,app:matchMedia('(display-mode: standalone)').matches||navigator.standalone===true};window.WEB=W;W.kach=k=>kachel(k);
let db=null,watch=null,lock=null,sizeB=0,busyT=null;
const ev=(k,v='')=>setTimeout(()=>window.__ev&&__ev(k,v),0),cb=(i,ok,t)=>window.__cb&&__cb(i,ok,t);
const open=()=>new Promise((a,b)=>{const r=indexedDB.open('woody',1);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onsuccess=()=>a(r.result);r.onerror=()=>b(r.error)});
const put=(k,v)=>{mem.set(k,v);if(db){const t=db.transaction('s','readwrite');t.onabort=()=>ev('track','disk');t.objectStore('s').put(v,k)}return true};
const del=k=>{mem.delete(k);if(db)db.transaction('s','readwrite').objectStore('s').delete(k)};
const g=k=>mem.get(k);
const HOSTS=['overpass-api.de','overpass.private.coffee','dataset.api.hub.geosphere.at','warnungen.zamg.at','api.met.no','avalanche.report','static.avalanche.report','static.lawinen-warnung.eu','nominatim.openstreetmap.org','valhalla1.openstreetmap.de'];
const KL={karte:'bmaphidpi/normal',luft:'bmaporthofoto30cm/normal',hoehe:'bmapgrau/normal',gel:'bmapgelaende/grau',ober:'bmapoberflaeche/grau',namen:'bmapoverlay/normal'},kachel=k=>`https://mapsneu.wien.gv.at/basemap/${KL[k]}/google3857/{z}/{y}/{x}.${k==='namen'||k==='hoehe'?'png':'jpeg'}`;
const real=p=>{const m=/^\/(?:tile\/([a-z]+)|(dem))\/(\d+)\/(\d+)\/(\d+)$/.exec(p);return!m||m[1]&&!KL[m[1]]?null:m[2]?`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${m[3]}/${m[4]}/${m[5]}.png`:kachel(m[1]).replace('{z}',m[3]).replace('{x}',m[4]).replace('{y}',m[5])};
const total=async()=>{try{sizeB=g('_off')||0}catch(e){}};

// ---------- Aufzeichnung: läuft nur, solange die Seite sichtbar ist ----------
let track='',lastRec=0,turns=[],ti=0,offSince=0,route=[],hidden=0;
const readTurns=s=>{ti=0;turns=(s||'').split('|').map(x=>x.split(';')).filter(q=>q.length>2).map(q=>[+q[0],+q[1],q.slice(2).join(';')])};
const readRoute=s=>{const q=(s||'').split(',').map(Number);route=[];for(let i=0;i+1<q.length;i+=2)route.push([q[i],q[i+1]])};
const mtr=(a,b,c,d)=>Math.hypot((c-a)*110574,(d-b)*111320*Math.cos(a*Math.PI/180));
function nextTurn(la,lo,sp){const near0=Math.min(220,Math.max(45,(sp||0)*((g('t_int')||15)+7)));for(let k=ti;k<turns.length&&k<ti+3;k++){const[a,o,t]=turns[k],plain=t[0]==='!',d=mtr(la,lo,a,o);if(d<(plain?350:near0)){ti=k+1;return plain?t.slice(1):d<25?'Jetzt '+t:`In ${Math.max(20,Math.round(d/10)*10)} Metern ${t}`}}return null}
function record(c,t){if(!g('t_on')||g('t_pause'))return;const s=(g('t_int')||15)*1000;if(t-lastRec<s*.8||c.accuracy>60)return;lastRec=t;track+=[c.latitude.toFixed(6),c.longitude.toFixed(6),c.altitude===null?-9999:c.altitude.toFixed(1),Math.round(t),c.accuracy.toFixed(0)].join(',')+'\n';put('t_data',track);
 const x=nextTurn(c.latitude,c.longitude,c.speed);if(x)N.speak(x);
 if(route.length>1){let b=1e9;for(let i=1;i<route.length;i++)b=Math.min(b,seg(route[i-1],route[i],c.latitude,c.longitude));if(b>60+c.accuracy){if(!offSince)offSince=t;else if(offSince>0&&t-offSince>4e4){offSince=-1;ev('track','off')}}else offSince=0}
 const u=g('t_turn');if(u&&u<1e14&&Date.now()>u){put('t_turn',0);ev('track','turn')}}
function seg(a,b,la,lo){const kx=111320*Math.cos(la*Math.PI/180),ky=110574,ax=(a[1]-lo)*kx,ay=(a[0]-la)*ky,dx=(b[1]-a[1])*kx,dy=(b[0]-a[0])*ky,q=dx*dx+dy*dy,t=q?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/q)):0;return Math.hypot(ax+t*dx,ay+t*dy)}
const onPos=p=>{const c=p.coords,t=p.timestamp>1e15?Date.now():p.timestamp;if(!g('perm'))put('perm',true);record(c,Date.now());if(window.__loc)__loc(+c.latitude.toFixed(6),+c.longitude.toFixed(6),c.altitude===null?null:Math.round(c.altitude),Math.round(c.accuracy),t)};
const onErr=e=>{if(e.code===1){put('perm',false);stop();ev('perm','loc:false')}};
const stop=()=>{if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null};
const GO=s=>({enableHighAccuracy:s<=30||!!g('t_on'),maximumAge:Math.min(s,30)*500,timeout:60000});
const start=s=>{stop();if(!navigator.geolocation){ev('perm','loc:false');return}watch=navigator.geolocation.watchPosition(onPos,onErr,GO(s))};
/** Bei laufender Tour bleibt der Bildschirm an, sonst endet die Aufzeichnung */
async function wake(){if(lock||!(g('t_on')||W.keep)||document.hidden||!navigator.wakeLock)return;try{lock=await navigator.wakeLock.request('screen');lock.addEventListener('release',()=>lock=null);W.lockFail=false}catch(e){W.lockFail=true}}
const unwake=()=>{if(lock&&!g('t_on')&&!W.keep){lock.release();lock=null}};
document.addEventListener('visibilitychange',()=>{if(document.hidden){hidden=Date.now();ev('pause');stop()}else{wake();if(g('t_on')&&!g('t_pause')&&hidden&&Date.now()-hidden>6e4){W.gap=(W.gap||0)+Date.now()-hidden;setTimeout(()=>window.webGap&&webGap(Math.round((Date.now()-hidden)/6e4)),400)}ev('resume')}});

let blink=null;const L6=()=>{let i=0;const f=()=>{const e=document.getElementById('blink');if(!e)return;const s=i%120,on=s<60&&s%10<2;e.style.opacity=on?1:0;i++};return setInterval(f,1000)};
const down=(n,t,ty)=>{const f=new File([t],n,{type:ty});if(W.ios&&navigator.canShare&&navigator.canShare({files:[f]})){navigator.share({files:[f]}).catch(()=>{});return}const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);ev('export','ok')};
const N=window.Native={
 load:k=>g('d_'+k)??'',save:(k,v)=>put('d_'+k,v),del:k=>del('d_'+k),
 http(i,u,b){let h;try{h=new URL(u)}catch(e){}if(!h||h.protocol!=='https:'||!HOSTS.includes(h.hostname)){cb(i,false,'Server nicht erlaubt');return}
  const c=new AbortController(),t=setTimeout(()=>c.abort(),h.hostname.startsWith('overpass')?60000:10000);fetch(u,{signal:c.signal,credentials:'omit',referrerPolicy:/nominatim|met\.no/.test(h.hostname)?'strict-origin':'no-referrer',...(b?{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:b}:{})}).then(async r=>r.ok?cb(i,true,await r.text()):cb(i,false,'HTTP '+r.status)).catch(e=>cb(i,false,e.name==='AbortError'?'Zeitlimit':'Verbindung')).finally(()=>clearTimeout(t))},
 async offline(i,l){const P=l.split('\n');let ok=0,n=0,b=0;try{const c=await caches.open('offline');const q=P.slice(),work=async()=>{while(q.length){const u=real(q.shift());try{if(u&&await c.match(u))ok++;else if(u){const r=await fetch(u,{credentials:'omit',referrerPolicy:'no-referrer'});if(r.ok){b+=(await r.clone().blob()).size;await c.put(u,r);ok++}}}catch(e){if(e.name==='QuotaExceededError')q.length=0}if(++n%10===0)ev('offline',n+'/'+P.length)}};await Promise.all([1,2,3,4].map(work));put('_off',(g('_off')||0)+b)}catch(e){}cb(i,true,ok+'/'+P.length)},
 wipeOffline(){caches.delete('offline');put('_off',0)},
 wipeAll(){caches.delete('offline');mem.clear();if(db)db.transaction('s','readwrite').objectStore('s').clear()},
 sizes:()=>(g('_off')||0)+',0',
 canLoc:()=>!!g('perm'),askLoc(){if(!navigator.geolocation){ev('perm','loc:false');return}navigator.geolocation.getCurrentPosition(p=>{onPos(p);ev('perm','loc:true')},e=>{if(e.code===1){put('perm',false);ev('perm','loc:false')}else{put('perm',true);ev('perm','loc:true')}},{enableHighAccuracy:false,timeout:15000,maximumAge:60000})},
 gpsOn:()=>true,startLoc:start,stopLoc:stop,
 trackStart(t,s,a,r,u,tt,fresh){if(fresh){track='';put('t_data','')}lastRec=0;offSince=0;W.gap=0;put('t_on',true);put('t_pause',false);put('t_int',Math.max(3,s));put('t_turn',u||0);put('t_route',r);put('t_turns',tt);readRoute(r);readTurns(tt);start(s);wake()},
 trackRoute(r,t){put('t_route',r);put('t_turns',t);readRoute(r);readTurns(t);offSince=0},trackTurns(t){put('t_turns',t);readTurns(t)},trackTips(){},trackInterval(s){put('t_int',Math.max(3,s))},
 trackPause(p){put('t_pause',p)},trackStop(){put('t_on',false);put('t_turn',0);stop();unwake()},trackOn:()=>!!g('t_on'),trackPaused:()=>!!g('t_pause'),trackData:()=>track,
 dial(n){if(/^[+0-9 ()/-]{2,30}$/.test(n))location.href='tel:'+n.replace(/[ ()/-]/g,'')},
 sms(t){location.href='sms:'+(W.ios?'&':'?')+'body='+encodeURIComponent(t)},smsTo(n,t){if(/^[+0-9 ()/-]{3,30}$/.test(n))location.href='sms:'+n.replace(/[ ()/-]/g,'')+(W.ios?'&':'?')+'body='+encodeURIComponent(t)},
 share(t){if(navigator.share)navigator.share({text:t}).catch(()=>{});else if(navigator.clipboard)navigator.clipboard.writeText(t).then(()=>window.toast&&toast('Text kopiert.'))},
 open(u){if(/^https?:\/\//.test(u))window.open(u,'_blank','noopener,noreferrer')},
 nav(a,o){const p=a.toFixed(5)+','+o.toFixed(5);if(W.ios)location.href='https://maps.apple.com/?daddr='+p;else if(/Android/.test(navigator.userAgent))location.href=`geo:${p}?q=${p}`;else N.open('https://www.openstreetmap.org/directions?to='+p)},
 versionCode:()=>1e9,canInstall:()=>false,askInstall(){},updateInfo:i=>cb(i,false,''),updateRun(){},
 exportGpx:(n,t)=>down(n,t,'application/gpx+xml'),importGpx(){const e=document.createElement('input');e.type='file';e.onchange=()=>{const f=e.files[0];if(!f)return;if(f.size>2e7){ev('export','fail');return}f.text().then(t=>ev('gpx',t))};e.click()},
 battery:()=>100,online:()=>navigator.onLine,keepOn(x){W.keep=x;x?wake():unwake()},
 signal(on){clearInterval(blink);document.getElementById('blink')?.remove();if(on){const e=document.createElement('div');e.id='blink';document.body.append(e);blink=L6()}},
 speak(t){if(!window.speechSynthesis)return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='de-DE';speechSynthesis.speak(u)},hush(){window.speechSynthesis&&speechSynthesis.cancel()},
 // Spracherkennung im Browser schickt die Aufnahme meist an einen Server. Darum bleibt sie aus.
 listen(){ev('voice','none')}};

const js=f=>new Promise((a,b)=>{const s=document.createElement('script');s.src=f;s.onload=a;s.onerror=()=>b(new Error(f));document.body.append(s)});
(async()=>{try{db=await open();await new Promise((a,b)=>{const c=db.transaction('s').objectStore('s').openCursor();c.onsuccess=()=>{const r=c.result;if(r){mem.set(r.key,r.value);r.continue()}else a()};c.onerror=()=>b(c.error)})}catch(e){W.noStore=true}
 track=g('t_data')||'';if(g('t_on')){readRoute(g('t_route'));readTurns(g('t_turns'));wake()}navigator.storage?.persist?.().catch(()=>{});
 try{for(const f of['leaflet','core','move','water','amweg','planer','hilfe','anreise','wetter','satz','handbuch','app','webui'])await js(f+'.js?v='+VERSION)}catch(e){document.getElementById('view').innerHTML='<div class="pad"><h2>Woody Move lädt nicht</h2><p>Prüfe dein Internet und öffne die Seite noch einmal.</p></div>'}
 if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{})})();
})();
