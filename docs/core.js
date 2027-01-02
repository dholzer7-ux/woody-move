'use strict';
// ---------- Brücke zu Android ----------
const N=window.Native;let _id=0;const _w={};
window.__cb=(i,ok,t)=>{const p=_w[i];delete _w[i];if(p)ok?p[0](t):p[1](new Error(t))};
const http=(u,body='')=>new Promise((a,b)=>{const i=++_id;_w[i]=[a,b];N.http(i,u,body)});
const store={get(k,d=null){try{const t=N.load(k);return t?JSON.parse(t):d}catch(e){return d}},set(k,v){return N.save(k,JSON.stringify(v))},del(k){N.del(k)}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
/** Holt Daten mit Zwischenspeicher. Ohne Netz kommt der letzte Stand mit Zeitangabe zurück. */
async function cached(key,ttl,load){const c=store.get('c_'+key);if(c&&Date.now()-c.t<ttl)return{...c,old:false};
 try{const v=await load();const r={t:Date.now(),v};store.set('c_'+key,r);return{...r,old:false}}catch(e){if(c)return{...c,old:true};throw e}}
const keyOf=(...a)=>a.join('_').replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,70);

// ---------- Geometrie ----------
const R=6371008,rad=Math.PI/180;
const dist=(a,b)=>{const x=(b[1]-a[1])*rad*Math.cos((a[0]+b[0])*rad/2),y=(b[0]-a[0])*rad;return Math.hypot(x,y)*R};
const bear=(a,b)=>{const y=(b[1]-a[1])*Math.cos((a[0]+b[0])*rad/2),x=b[0]-a[0];return(Math.atan2(y,x)/rad+360)%360};
const lineLen=l=>{let s=0;for(let i=1;i<l.length;i++)s+=dist(l[i-1],l[i]);return s};
/** Nächster Punkt auf der Linie: {d Abstand, at Meter ab Start, i Segment} */
function project(line,cum,p,from=0,to=Infinity){let best={d:1e12,at:0,i:0};const kx=Math.cos(p[0]*rad)*rad*R,ky=rad*R;
 for(let i=1;i<line.length;i++){if(cum[i]<from||cum[i-1]>to)continue;const ax=(line[i-1][1]-p[1])*kx,ay=(line[i-1][0]-p[0])*ky,dx=(line[i][1]-line[i-1][1])*kx,dy=(line[i][0]-line[i-1][0])*ky,q=dx*dx+dy*dy,t=q?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/q)):0,d=Math.hypot(ax+t*dx,ay+t*dy);if(d<best.d)best={d,at:cum[i-1]+t*(cum[i]-cum[i-1]),i}}return best}
const cumul=l=>{const c=[0];for(let i=1;i<l.length;i++)c.push(c[i-1]+dist(l[i-1],l[i]));return c};
const at=(l,c,m)=>{if(m<=0)return l[0];for(let i=1;i<l.length;i++)if(c[i]>=m){const t=(m-c[i-1])/((c[i]-c[i-1])||1);return[l[i-1][0]+t*(l[i][0]-l[i-1][0]),l[i-1][1]+t*(l[i][1]-l[i-1][1])]}return l[l.length-1]};
const resample=(l,step)=>{const c=cumul(l),n=Math.max(1,Math.round(c[c.length-1]/step)),o=[];let j=1;for(let k=0;k<=n;k++){const m=c[c.length-1]*k/n;while(j<l.length-1&&c[j]<m)j++;const t=l.length<2?0:Math.max(0,Math.min(1,(m-c[j-1])/((c[j]-c[j-1])||1)));o.push(l.length<2?l[0]:[l[j-1][0]+t*(l[j][0]-l[j-1][0]),l[j-1][1]+t*(l[j][1]-l[j-1][1])])}return o};

// ---------- Gelände (Terrarium-Kacheln) ----------
const DZ=13,_dem=new Map();
const tx=(lon,z)=>(lon+180)/360*2**z,ty=(lat,z)=>(1-Math.log(Math.tan(lat*rad)+1/Math.cos(lat*rad))/Math.PI)/2*2**z;
function demTile(z,x,y){const k=z+'/'+x+'/'+y;if(_dem.has(k))return _dem.get(k);
 const p=new Promise((ok,no)=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);const d=g.getImageData(0,0,256,256).data,f=new Float32Array(65536);for(let i=0;i<65536;i++)f[i]=d[4*i]*256+d[4*i+1]+d[4*i+2]/256-32768;ok(f)};im.onerror=()=>{_dem.delete(k);no(new Error('Höhendaten fehlen'))};im.crossOrigin='anonymous';im.src='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+k+'.png'});
 _dem.set(k,p);if(_dem.size>80)_dem.delete(_dem.keys().next().value);return p}
async function height(p,z=DZ){const X=tx(p[1],z)*256-.5,Y=ty(p[0],z)*256-.5,x0=Math.floor(X),y0=Math.floor(Y),fx=X-x0,fy=Y-y0;
 const g=async(x,y)=>(await demTile(z,x>>8,y>>8))[(y&255)*256+(x&255)];const[a,b,c,d]=await Promise.all([g(x0,y0),g(x0+1,y0),g(x0,y0+1),g(x0+1,y0+1)]);return(a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy}
/** Hangneigung in Grad und Exposition (Blickrichtung bergab) */
async function slope(p,s=20){const dy=s/(rad*R),dx=dy/Math.cos(p[0]*rad);const[n,so,e,w]=await Promise.all([height([p[0]+dy,p[1]]),height([p[0]-dy,p[1]]),height([p[0],p[1]+dx]),height([p[0],p[1]-dx])]);const gx=(e-w)/(2*s),gy=(n-so)/(2*s);return{deg:Math.atan(Math.hypot(gx,gy))/rad,asp:(Math.atan2(-gx,-gy)/rad+360)%360}}
const ASP=['N','NE','E','SE','S','SW','W','NW'],ASPD={N:'Nord',NE:'Nordost',E:'Ost',SE:'Südost',S:'Süd',SW:'Südwest',W:'West',NW:'Nordwest'};const aspOf=d=>ASP[Math.round(d/45)%8];
async function profile(line){const len=lineLen(line),pts=resample(line,Math.max(25,len/600));let h=await Promise.all(pts.map(p=>height(p)));h=h.map((_,i)=>{let s=0,n=0;for(let k=-2;k<=2;k++)if(h[i+k]!==undefined){s+=h[i+k];n++}return s/n});
 let up=0,down=0,ref=h[0];for(const v of h){if(v-ref>=4){up+=v-ref;ref=v}else if(ref-v>=4){down+=ref-v;ref=v}}
 const hi=h.indexOf(Math.max(...h));return{len,pts,h,up,down,hi,cum:cumul(pts)}}

// ---------- Gehzeit nach DIN 33466 ----------
function pace(len,up,down,mode){if(mode==='rad'||mode==='sup')return movePace(len,up,mode);const v=up/300+down/500,h=len/4000;return Math.max(v,h)+Math.min(v,h)/2}
/** Zeit in Stunden je Profilpunkt */
function times(pr,mode){const t=[0]; for(let i=1;i<pr.pts.length;i++){const e=pr.h[i]-pr.h[i-1],s=pr.cum[i]-pr.cum[i-1];if(mode==='rad'||mode==='sup'){t.push(t[i-1]+movePace(s,Math.max(0,e),mode));continue}const v=e>0?e/300:-e/500,h=s/4000;t.push(t[i-1]+Math.max(v,h)+Math.min(v,h)/2)}
 return t}

// ---------- Sonne ----------
function sun(lat,lon,date=new Date()){const n=Math.floor(date.getTime()/864e5)+2440588-2451545-lon/360,M=(357.5291+.98560028*n)%360,C=1.9148*Math.sin(M*rad)+.02*Math.sin(2*M*rad)+.0003*Math.sin(3*M*rad),L=(M+C+282.9372)%360,noon=2451545+n+.0053*Math.sin(M*rad)-.0069*Math.sin(2*L*rad),sd=Math.sin(L*rad)*Math.sin(23.44*rad),cd=Math.cos(Math.asin(sd)),w=Math.acos((Math.sin(-.833*rad)-Math.sin(lat*rad)*sd)/(Math.cos(lat*rad)*cd))/rad,ms=j=>(j-2440587.5)*864e5;return{rise:ms(noon-w/360),set:ms(noon+w/360)}}

// ---------- Wetter ----------
const r3=v=>Math.round(v*1000)/1000; // rund 100 m, mehr erfährt der Wetterdienst nicht
async function lapse(p){const o=.0045,q=[];for(const a of[-o,0,o])for(const b of[-o*1.4,0,o*1.4])q.push(height([p[0]+a,p[1]+b]));const h=await Promise.all(q);return h.reduce((a,b)=>a+b)/9}
/** Stundenwerte je Punkt: [{t,T,rain,snow,gust,cloud,cape}] */
async function weather(points){const P=points.map(p=>[r3(p[0]),r3(p[1])]);
 return cached(keyOf('wx',...P.slice(0,4).map(p=>p.join('')),P.length),36e5,async()=>{
  try{if(Date.now()-store.get('nwpaus',0)<18e5)throw new Error('Pause');const u='https://dataset.api.hub.geosphere.at/v1/timeseries/forecast/nwp-v2-1h-1km?parameters=2t,tp,sf,10fg,tcc,cape&'+P.map(p=>'lat_lon='+p[0]+','+p[1]).join('&');
   const j=JSON.parse(await http(u));if(!j.timestamps||j.timestamps.length<6||j.features.length<P.length)throw new Error('leer');
   const base=await Promise.all(P.map(p=>lapse(p).catch(()=>null))),own=await Promise.all(points.map(p=>height(p).catch(()=>null)));
   return{src:'GeoSphere Austria',rows:j.features.map((f,i)=>{const q=f.properties.parameters,g=(k,n)=>q[k]?.data?.[n]??null,c=base[i]!==null&&own[i]!==null?(base[i]-own[i])*.0065:0;return j.timestamps.slice(0,-1).map((t,n)=>({t:Date.parse(t),T:g('2t',n)===null?null:g('2t',n)+c,rain:Math.max(0,g('tp',n+1)??0),snow:Math.max(0,g('sf',n+1)??0),gust:(g('10fg',n+1)??0)*3.6,cloud:g('tcc',n)??0,cape:g('cape',n)??0}))})}}
  catch(e){if(e.message!=='Pause'&&N.online())store.set('nwpaus',Date.now());return{src:'MET Norway',rows:await metno(points,P)}}})}
/** Wetter von MET Norway. Hat Windrichtung, Böen sind dort für Österreich nicht enthalten und werden geschätzt. */
const metno=async(points,P)=>(await Promise.all(P.map((p,i)=>metLang(p,points[i])))).map(l=>l.v.filter(x=>x.d===1));
/** Alle Zeitschritte von MET Norway: erst stündlich, ab dem dritten Tag Blöcke zu sechs Stunden (d=6) */
const metLang=(p,q)=>cached(keyOf('mlang',p.join('')),36e5,async()=>{const a=await height(q).catch(()=>null);const j=JSON.parse(await http('https://api.met.no/weatherapi/locationforecast/2.0/complete?lat='+p[0]+'&lon='+p[1]+(a!==null?'&altitude='+Math.round(a):'')));
    let bis=0;return j.properties.timeseries.filter(x=>x.data.next_1_hours||x.data.next_6_hours).map(x=>{const d=x.data.instant.details,n1=x.data.next_1_hours,n=n1||x.data.next_6_hours,s=n.summary.symbol_code,z=n.details||{},r=z.precipitation_amount||0;return{t:Date.parse(x.time),d:n1?1:6,T:d.air_temperature??null,Tn:n1?undefined:z.air_temperature_min,Tx:n1?undefined:z.air_temperature_max,feel:d.apparent_air_temperature??null,hum:d.relative_humidity??null,fog:d.fog_area_fraction||0,pres:d.air_pressure_at_sea_level||0,est:d.wind_speed_of_gust===undefined,rain:r,snow:/snow/.test(s)?r:/sleet/.test(s)?r*.5:0,gust:(d.wind_speed_of_gust??d.wind_speed*1.6)*3.6,wind:d.wind_speed*3.6,dir:d.wind_from_direction,uv:d.ultraviolet_index_clear_sky||0,cloud:d.cloud_area_fraction,blitz:/thunder/.test(s),cape:/thunder/.test(s)?999:0}}).filter(x=>{if(x.t<bis)return false;bis=x.t+x.d*36e5;return true})});
/** Für Rad und Paddeln: Wind mit Richtung. Böen und Gewitterenergie von GeoSphere kommen dazu, wenn der Dienst antwortet. */
async function windWeather(points){const P=points.map(p=>[r3(p[0]),r3(p[1])]);const[m,g]=await Promise.all([cached(keyOf('wind',...P.slice(0,4).map(p=>p.join('')),P.length),36e5,async()=>({src:'MET Norway',rows:await metno(points,P)})),weather(points).catch(()=>null)]);
 const geo=g&&g.v.src==='GeoSphere Austria'?g.v.rows:null;return{t:m.t,old:m.old,est:!geo,v:{src:geo?'MET Norway und GeoSphere Austria':'MET Norway',rows:m.v.rows.map((row,i)=>row.map(x=>{const y=geo&&at1(geo[i],x.t);return y?{...x,gust:Math.max(y.gust,x.wind),cape:Math.max(x.cape,y.cape),rain:Math.max(x.rain,y.rain)}:x}))}}}
const at1=(row,t)=>{let b=null;for(const x of row)if(!b||Math.abs(x.t-t)<Math.abs(b.t-t))b=x;return b&&Math.abs(b.t-t)<54e5?b:null};
const thunder=x=>x&&x.cape>300&&x.rain>.3;
const kind=x=>!x?'cloud':thunder(x)?'bolt':x.snow>.1&&x.snow>=x.rain*.5?'snow':x.rain>.1?'rain':x.cloud<35?'sun':'cloud';
const KIND={bolt:'Gewitter möglich',snow:'Schneefall',rain:'Regen',sun:'sonnig',cloud:'bewölkt'};
/** Erster kritischer Zeitpunkt im Zeitraum */
function trouble(row,a,b){for(const x of row){if(x.t<a-18e5||x.t>b)continue;if(thunder(x))return{t:x.t,k:'bolt',x:'Gewitter möglich'};if(x.rain-x.snow>1.5)return{t:x.t,k:'rain',x:'kräftiger Regen'};if(x.snow>1)return{t:x.t,k:'snow',x:'starker Schneefall'};if(x.gust>=70)return{t:x.t,k:'wind',x:'Sturmböen'}}return null}
const WT={1:'Wind',2:'Regen',3:'Schnee',4:'Glatteis',5:'Gewitter',6:'Hitze',7:'Kälte'},WL={1:'gelbe',2:'orange',3:'rote'};
async function warnings(p){return cached(keyOf('warn2',r3(p[0]),r3(p[1])),18e5,async()=>{const j=JSON.parse(await http('https://warnungen.zamg.at/wsapp/api/getWarningsForCoords?lon='+r3(p[1])+'&lat='+r3(p[0])+'&lang=de'));
 if(j.type==='Error')throw new Error('ausland');const ort=j.properties?.location?.properties?.name||'';return(j.properties?.warnings||[]).map(w=>{const q=w.properties||w,r=q.rawinfo||{},ty=+(q.warntypid??q.wtype??r.wtype??0),l=+(q.warnstufeid??q.wlevel??r.wlevel??0);return{type:WT[ty]||'Wetter',level:WL[l]||'amtliche',l,ort,text:String(q.meteotext||q.text||'').replace(/<[^>]*>/g,' ').trim(),tun:String(q.empfehlungen||'').replace(/<[^>]*>/g,' ').split(/\*\s+/).map(x=>x.trim()).filter(Boolean).slice(0,2).join(' '),a:r.start?+r.start*1000:0,e:r.end?+r.end*1000:Date.now()+864e5}}).filter(w=>w.e>Date.now())})}
async function snow(p){return cached(keyOf('snow',r3(p[0]),r3(p[1])),216e5,async()=>{const d=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);const j=JSON.parse(await http('https://dataset.api.hub.geosphere.at/v1/timeseries/historical/snowgrid_cl-v2-1d-1km?parameters=snow_depth&start='+d(5)+'&end='+d(0)+'&lat_lon='+r3(p[0])+','+r3(p[1])));const a=j.features[0].properties.parameters.snow_depth.data;let i=a.length-1;while(i>=0&&a[i]===null)i--;if(i<0)throw new Error('leer');return{cm:Math.round(a[i]*100),day:Date.parse(j.timestamps[i])}})}

// ---------- Lawinen ----------
let _reg=null;async function regionAt(p){if(!_reg)_reg=fetch('regions.json').then(r=>r.json());const inside=(ring)=>{let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const[xi,yi]=ring[i],[xj,yj]=ring[j];if((yi>p[0])!==(yj>p[0])&&p[1]<(xj-xi)*(p[0]-yi)/(yj-yi)+xi)c=!c}return c};const f=(await _reg).find(r=>r[2].some(inside));return f?{id:f[0],name:f[1]}:null}
const LV={low:1,moderate:2,considerable:3,high:4,very_high:5},LN=['','gering','mäßig','erheblich','groß','sehr groß'],LC=['#fff','#CCFF66','#FFFF00','#FF9900','#FF0000','#8B0000'];
const PB={new_snow:'Neuschnee',wind_slab:'Triebschnee',persistent_weak_layers:'Altschnee',wet_snow:'Nassschnee',gliding_snow:'Gleitschnee',cornices:'Wechten',no_distinct_avalanche_problem:'Kein ausgeprägtes Problem',favourable_situation:'Günstige Situation'};
const strip=s=>{const d=new DOMParser().parseFromString(String(s||''),'text/html');return d.body.textContent.replace(/\s+/g,' ').trim()};
/** Höhengrenze als Zahl. "treeline" bleibt als Wort erhalten. */
const bound=e=>e===undefined||e===null?null:/^\d+$/.test(e)?+e:/tree/i.test(e)?'Waldgrenze':null;
async function avalanche(p){const r=await regionAt(p);if(!r)return{none:true};const st=r.id.slice(0,5);
 const url=st==='AT-07'||st==='AT-02'?'https://avalanche.report/bulletins/latest/'+(st==='AT-07'?'AT-07':'AT-02')+'_de_CAAMLv6.json':'https://static.lawinen-warnung.eu/bulletins/latest/'+st+'_de_CAAMLv6.json';
 let c;try{c=await cached(keyOf('lwd',st),72e5,async()=>{const j=JSON.parse(await http(url));if(!Array.isArray(j.bulletins))throw new Error('Format');return j.bulletins.map(b=>({pub:b.publicationTime,from:b.validTime?.startTime,to:b.validTime?.endTime,reg:(b.regions||[]).map(x=>x.regionID),head:strip(b.avalancheActivity?.highlights),text:strip(b.avalancheActivity?.comment),snow:strip(b.snowpackStructure?.comment),dr:(b.dangerRatings||[]).map(d=>({l:LV[d.mainValue]||0,lo:bound(d.elevation?.lowerBound),up:bound(d.elevation?.upperBound),per:d.validTimePeriod})),pr:(b.avalancheProblems||[]).map(q=>({k:PB[q.problemType]||q.problemType,lo:bound(q.elevation?.lowerBound),up:bound(q.elevation?.upperBound),asp:q.aspects||[]}))}))})}catch(e){return{fail:true,region:r}}
 const b=c.v.find(b=>b.reg.some(x=>x===r.id||x.startsWith(r.id+'-')||r.id.startsWith(x+'-')));if(!b)return{fail:true,region:r};
 return{region:r,b,t:c.t,old:c.old,expired:Date.parse(b.to)<Date.now()}}
/** Stufe in einer Höhe. Bei Waldgrenze oder Tagesgang zählt die höhere Stufe. */
const danger=(b,h)=>Math.max(0,...b.dr.filter(d=>(typeof d.lo!=='number'||h>=d.lo)&&(typeof d.up!=='number'||h<=d.up)).map(d=>d.l));
const maxDanger=b=>Math.max(0,...b.dr.map(d=>d.l));
/** Steile Stellen (ab 30 Grad) im Umkreis der Route, die Höhe und Exposition eines Problems treffen */
async function steep(pr,b){const n=Math.max(1,Math.floor(pr.pts.length/70)),o=[];for(let i=0;i<pr.pts.length;i+=n){const p=pr.pts[i];const dy=40/(rad*R),dx=dy/Math.cos(p[0]*rad);const c=await Promise.all([[0,0],[dy,0],[-dy,0],[0,dx],[0,-dx]].map(q=>slope([p[0]+q[0],p[1]+q[1]])));const s=c.reduce((a,b)=>b.deg>a.deg?b:a);if(s.deg<30)continue;const h=pr.h[i],a=aspOf(s.asp);const hit=b?b.pr.filter(q=>(typeof q.lo!=='number'||h>=q.lo)&&(typeof q.up!=='number'||h<=q.up)&&(!q.asp.length||q.asp.includes(a))).map(q=>q.k):[];o.push({p,h,deg:s.deg,a,hit,at:pr.cum[i]})}return o}

// ---------- OpenStreetMap ----------
const OV=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];let _ovq=Promise.resolve(),_ovh=0;
/** Eine Abfrage nach der anderen, damit die freien Server nicht überlastet werden. Bei Fehlern zweiter Server, dann eine zweite Runde nach der erbetenen Pause von 10 Sekunden. */
function overpass(q){const run=async()=>{const b='data='+encodeURIComponent('[out:json][timeout:45];'+q);let e;for(let k=0;k<4;k++){if(!N.online())throw new Error('Keine Verbindung');if(k&&k%2===0)await new Promise(r=>setTimeout(r,11000));const h=(_ovh+k)%2;try{const j=JSON.parse(await http(OV[h],b));if(j.remark&&/error|timed out/i.test(j.remark))throw new Error('Zeitlimit');_ovh=h;return j.elements}catch(x){e=x}}throw e};const p=_ovq.then(run,run);_ovq=p.catch(()=>{});return p}
const geo=w=>(w.geometry||[]).filter(Boolean).map(g=>[+g.lat.toFixed(6),+g.lon.toFixed(6)]);
/** Fügt Wegstücke zu einer durchgehenden Linie zusammen, sonst zählt das längste Stück. */
function stitch(parts){parts=parts.filter(p=>p.length>1).map(p=>p.slice());const out=[];while(parts.length){let l=parts.shift(),go=true;while(go){go=false;for(let i=0;i<parts.length;i++){const q=parts[i],e=l[l.length-1],s=l[0];const T=30;if(dist(e,q[0])<T)l=l.concat(q.slice(1));else if(dist(e,q[q.length-1])<T)l=l.concat(q.slice().reverse().slice(1));else if(dist(s,q[q.length-1])<T)l=q.concat(l.slice(1));else if(dist(s,q[0])<T)l=q.slice().reverse().concat(l.slice(1));else continue;parts.splice(i,1);go=true;break}}out.push(l)}
 out.sort((a,b)=>lineLen(b)-lineLen(a));const tot=out.reduce((s,l)=>s+lineLen(l),0);return{line:out[0]||[],share:tot?lineLen(out[0])/tot:0}}
const SAC=['hiking','mountain_hiking','demanding_mountain_hiking','alpine_hiking','demanding_alpine_hiking','difficult_alpine_hiking'];
const SACN=['Leicht (T1)','Mittel (T2)','Anspruchsvoll (T3)','Alpin (T4)','Sehr alpin (T5)','Extrem alpin (T6)'];
const SKD={novice:'Sehr leicht',easy:'Leicht',intermediate:'Mittel',advanced:'Schwierig',expert:'Sehr schwierig',extreme:'Extrem',freeride:'Freeride'};
async function toursNear(p,mode,R){const w=R/(mode==='rad'?12000:8000);return cached(keyOf('tours5',mode,R,p[0].toFixed(2),p[1].toFixed(2)),6048e5,async()=>{
 const rd=mode==='rad';const a=rd?`rel["type"="route"]["route"~"^(bicycle|mtb)$"]["network"!~"^(icn|ncn)$"](around:${R},${p[0]},${p[1]});`:`rel["type"="route"]["route"~"^(hiking|foot)$"]["network"!~"^(iwn|nwn)$"](around:${R},${p[0]},${p[1]});`;
 let l=await overpass(a+'out tags bb 400;');l=l.filter(e=>e.bounds).map(e=>{const b=e.bounds;return{...e,dg:dist([b.minlat,b.minlon],[b.maxlat,b.maxlon]),c:dist(p,[(b.minlat+b.maxlat)/2,(b.minlon+b.maxlon)/2])}}).filter(e=>e.dg>800&&e.dg<(rd?42000:16000)&&!(rd&&/^S ?800/.test(e.tags?.name||''))).sort((x,y)=>x.c/Math.sqrt(x.dg)-y.c/Math.sqrt(y.dg)).slice(0,Math.round((rd?14:18)*Math.min(2,(w+1)/2)));
 if(!l.length)return[];const ids=t=>l.filter(e=>e.type===t).map(e=>e.id);let q='';if(ids('relation').length)q+=`rel(id:${ids('relation')});out geom;${rd?"way(r);out tags;":'way(r)["sac_scale"];out tags;'}`;if(ids('way').length)q+=`way(id:${ids('way')});out geom;`;
 const g=await overpass(q),wt={};for(const e of g)if(e.type==='way'&&!e.geometry)wt[e.id]=e.tags||{};
 const seen={},o=[];for(const e of g){if(!e.members&&!e.geometry)continue;const parts=e.members?e.members.filter(m=>m.type==='way'&&!/alternat|excursion|approach|connection/.test(m.role)).map(geo):[geo(e)];const s=stitch(parts);if(s.line.length<2)continue;const len=lineLen(s.line);if(len<1000||len>(rd?110000:32000))continue;const t=e.tags||{};
  const sc=e.members?Math.max(-1,...e.members.map(m=>SAC.indexOf(wt[m.ref]?.sac_scale))):SAC.indexOf(t.sac_scale);const name=t.name||(t.from&&t.to?t.from+' – '+t.to:t.ref?'Weg '+t.ref:'');if(!name||seen[name])continue;seen[name]=1;
  o.push({id:'osm'+e.type[0]+e.id,name,line:s.line,len,gap:s.share<.9,loop:dist(s.line[0],s.line[s.line.length-1])<150,sac:sc,mode,...(rd?rideInfo(e.members||[],wt,t):{}),osm:e.type+'/'+e.id,web:/^https?:/.test(t.website||'')?t.website:''})}
 for(const x of o){try{let pr=await profile(x.line);if(!x.loop&&pr.down>pr.up+20){x.line=x.line.slice().reverse();pr=await profile(x.line)}x.up=Math.round(pr.up);x.down=Math.round(pr.down);x.top=Math.round(Math.max(...pr.h));x.h=pace(pr.len,pr.up,pr.down,mode)}catch(e){x.up=null}}return o})}
const bb=(a,b,m)=>{const y=m/(rad*R),x=y/Math.cos(a[0]*rad);return[Math.min(a[0],b[0])-y,Math.min(a[1],b[1])-x,Math.max(a[0],b[0])+y,Math.max(a[1],b[1])+x].map(v=>v.toFixed(4)).join(',')};
async function hutsIn(box){return cached(keyOf('huts',box),2592e6,async()=>(await overpass(`nwr["tourism"~"^(alpine_hut|wilderness_hut)$"](${box});out tags center;`)).map(e=>{const t=e.tags||{},c=e.center||e;return{id:e.type[0]+e.id,p:[c.lat,c.lon],name:t.name||'Hütte ohne Namen',wild:t.tourism==='wilderness_hut',ele:t.ele||'',hours:t.opening_hours||'',season:t.seasonal||'',winter:t.winter_room||'',beds:t.capacity||t.beds||'',tel:t.phone||t['contact:phone']||'',web:t.website||t['contact:website']||'',chk:t['check_date']||t['check_date:opening_hours']||''}}).filter(h=>h.p[0]))}
async function pistesIn(box){return cached(keyOf('piste',box),2592e6,async()=>(await overpass(`(way["piste:type"~"^(downhill|nordic|sled|connection)$"](${box});way["aerialway"~"^(gondola|cable_car|mixed_lift|chair_lift|drag_lift|t-bar|j-bar|platter|rope_tow|magic_carpet)$"](${box}););out geom;`)).map(e=>({t:e.tags['piste:type']||'lift',d:e.tags['piste:difficulty']||'',n:e.tags.name||e.tags['piste:name']||e.tags.ref||'',a:e.tags.aerialway||'',l:geo(e)})).filter(x=>x.l.length>1))}
async function skiNear(p,R){return cached(keyOf('ski2',R,p[0].toFixed(2),p[1].toFixed(2)),2592e6,async()=>{const l=await overpass(`(nwr["landuse"="winter_sports"]["name"](around:${R},${p[0]},${p[1]});rel["site"="piste"]["name"](around:${R},${p[0]},${p[1]}););out tags center 150;`);const s={};return l.map(e=>({name:e.tags.name,p:[(e.center||e).lat,(e.center||e).lon],web:e.tags.website||e.tags['contact:website']||''})).filter(e=>e.p[0]&&!s[e.name]&&(s[e.name]=1)).map(e=>({...e,d:dist(p,e.p)})).sort((a,b)=>a.d-b.d).slice(0,30)})}
const search=async q=>JSON.parse(await http('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=at,de,it,ch,si,li&accept-language=de&q='+encodeURIComponent(q))).map(x=>({name:x.name||x.display_name.split(',')[0],sub:x.display_name,p:[+x.lat,+x.lon]}));

// ---------- GPX ----------
const gpx=(name,pts)=>'<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Woody Move" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>'+esc(name)+'</name><trkseg>\n'+pts.map(p=>`<trkpt lat="${p[0]}" lon="${p[1]}">${p[2]>-9000&&p[2]!==undefined?`<ele>${p[2]}</ele>`:''}${p[3]?`<time>${new Date(p[3]).toISOString()}</time>`:''}</trkpt>`).join('\n')+'\n</trkseg></trk></gpx>';
function readGpx(t){const d=new DOMParser().parseFromString(t,'text/xml');if(d.querySelector('parsererror'))throw new Error('Keine gültige GPX-Datei');let l=[...d.getElementsByTagName('trkpt')];if(l.length<2)l=[...d.getElementsByTagName('rtept')];const line=l.map(e=>[+e.getAttribute('lat'),+e.getAttribute('lon')]).filter(p=>isFinite(p[0])&&isFinite(p[1])&&Math.abs(p[0])<=90);if(line.length<2)throw new Error('In der Datei ist keine Route');const n=d.querySelector('trk>name,rte>name,metadata>name');return{name:(n?.textContent||'Importierte Tour').slice(0,80),line}}
/** Auswertung einer Aufzeichnung */
function stats(p){let len=0,up=0,mv=0,ref=null,a=p[0];/* Ankerpunkt: erst zählen, wenn die Bewegung größer als das GPS-Rauschen ist */for(let i=1;i<p.length;i++){const d=dist(a,p[i]),s=(p[i][3]-a[3])/1000;if(d>Math.max(8,p[i][4]*.5)){if(s>0&&d/s<45){len+=d;if(d/s>.2)mv+=s}a=p[i]}}
 const h=p.filter(x=>x[2]>-9000).map(x=>x[2]);for(let i=0;i<h.length;i++){let s=0,n=0;for(let k=-3;k<=3;k++)if(h[i+k]!==undefined){s+=h[i+k];n++}const v=s/n;if(ref===null)ref=v;if(v-ref>=8){up+=v-ref;ref=v}else if(ref-v>=8)ref=v}return{len,up,mv,dur:p.length?(p[p.length-1][3]-p[0][3])/1000:0}}
const parseTrack=t=>t.split('\n').filter(Boolean).map(l=>l.split(',').map(Number)).filter(a=>a.length>=5&&a.every(isFinite));
