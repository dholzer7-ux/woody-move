'use strict';
// ---------- Radtypen ----------
const BIKES={tour:{n:'Tourenrad',v:17,c:420},familie:{n:'Mit Kindern',v:11,c:220},ebike:{n:'E-Bike',v:20,c:800},mtb:{n:'MTB',v:13,c:480}};
let _bike='tour';const setBike=k=>_bike=BIKES[k]?k:'tour';
/** Fahrzeit und Paddelzeit in Stunden, ohne Pausen */
function movePace(len,up,mode){if(mode==='sup')return len/4000;const b=BIKES[_bike];return len/1000/b.v+up/b.c*.75}
/** Grobe Schätzung des E-Bike-Verbrauchs in Wh, wenn der Motor rund 60 Prozent leistet */
function ebikeWh(len,up,T){const m=110*9.81,wh=(m*up+m*.01*len+.5*1.2*.6*5.5**2*len)/3600;return wh*.6/.75*(T!==null&&T<5?1.2:1)}

// ---------- Untergrund und Verkehr ----------
const PAVED=/^(asphalt|paved|concrete|paving_stones|sett|chipseal|concrete:plates|concrete:lanes|metal|wood)$/,CARS=/^(primary|secondary|tertiary|trunk)(_link)?$/;
const free=t=>/^(yes|designated|permissive|destination)$/.test(t.bicycle||'');
/** 0 Asphalt, 1 Schotter, 2 Naturweg */
const ground=t=>t.surface?PAVED.test(t.surface)?0:/^(compacted|fine_gravel|gravel|pebblestone|unpaved)$/.test(t.surface)?1:2:t.highway==='track'?t.tracktype==='grade1'?0:/grade[45]/.test(t.tracktype||'')?2:1:/^(path|bridleway)$/.test(t.highway||'')?2:0;
/** Forststraßen und Waldwege brauchen in Österreich eine Freigabe. Ohne Eintrag zählt der Abschnitt als ungeklärt. */
const unclear=t=>/^(track|path|bridleway|footway)$/.test(t.highway||'')&&!free(t);
const mtbScale=t=>{const v=parseInt(t['mtb:scale'],10);return isFinite(v)?v:-1};
function tally(list){const r={g:[0,0,0],cars:0,unc:0,mtb:-1};for(const[t,d]of list){r.g[ground(t)]+=d;if(CARS.test(t.highway||''))r.cars+=d;if(unclear(t))r.unc+=d;r.mtb=Math.max(r.mtb,mtbScale(t))}return r}
function rideInfo(members,wt,t){const l=members.filter(m=>m.type==='way'&&m.geometry&&wt[m.ref]).map(m=>[wt[m.ref],lineLen(geo(m))]);const r=tally(l);r.mtb=Math.max(r.mtb,mtbScale(t));return{ride:r,official:1,kind:t.route==='mtb'?'mtb':'rad'}}
const MTBN=['Leichter Trail (S0)','Leichter Trail (S1)','Mittlerer Trail (S2)','Schwerer Trail (S3)','Sehr schwerer Trail (S4)','Extremer Trail (S5)','Extremer Trail (S6)'];

// ---------- Wegsuche am Handy ----------
const WAYF={path:1,footway:1,pedestrian:1.05,steps:1.2,bridleway:1.05,track:1.1,cycleway:1.2,living_street:1.3,service:1.35,residential:1.4,unclassified:1.5,tertiary:2.2};
const RIDEF={cycleway:1,living_street:1.1,residential:1.15,service:1.2,track:1.2,unclassified:1.2,tertiary:1.8,secondary:3,primary:6,path:1.4,bridleway:2,pedestrian:1.6,footway:3,steps:14};
function footCost(t){if(t.route==='ferry')return t.foot==='no'||/^(no|private)$/.test(t.access||'')?0:3;if(t.foot==='no'||(/^(no|private)$/.test(t.access||'')&&!/^(yes|designated|permissive)$/.test(t.foot||'')))return 0;const s=SAC.indexOf(t.sac_scale);return(WAYF[t.highway]||9)*(s>=4?6:s===3?2:1)}
function rideCost(t,o){if(t.route==='ferry')return t.bicycle==='no'||/^(no|private)$/.test(t.access||'')?0:3;if(/^(no|dismount|use_sidepath)$/.test(t.bicycle||'')&&t.highway!=='steps')return 0;if(/^(no|private)$/.test(t.access||t.vehicle||'')&&!free(t))return 0;let f=RIDEF[t.highway];if(!f)return 0;const m=mtbScale(t),g=ground(t),b=o.bike;
 if(SAC.indexOf(t.sac_scale)>=2&&!free(t)&&m<0)return 0;if(m>(b==='mtb'?2:b==='ebike'?1:0))return 0;if(free(t)&&/^(path|footway|track|pedestrian)$/.test(t.highway))f=1.05;else if(unclear(t))f*=2.5;
 if(CARS.test(t.highway)&&/^(track|lane|separate)$/.test(t.cycleway||t['cycleway:both']||t['cycleway:right']||''))f=Math.min(f,1.4);if(b==='familie'&&CARS.test(t.highway))f*=2;if(b!=='mtb')f*=[1,1.15,1.7][g];return Math.max(1,o.art==='kurz'?Math.pow(f,.45):f)}
const TURNT={residential:1,living_street:1,unclassified:1,tertiary:1,secondary:1,primary:1,cycleway:1,service:1,track:1,path:1};
function graph(ways,cost,ride){const id=new Map(),pt=[],adj=[],up=[];const find=i=>{while(up[i]!==i)i=up[i]=up[up[i]];return i};const nd=g=>{const k=g[0]+','+g[1];let i=id.get(k);if(i===undefined){i=pt.length;id.set(k,i);pt.push(g);adj.push([]);up.push(i)}return i};
 for(const w of ways){const t=w.tags||{},f=cost(t);if(!f)continue;const one=ride&&(t.oneway==='yes'||t.junction==='roundabout')&&t['oneway:bicycle']!=='no'&&!/opposite/.test(t.cycleway||''),g=geo(w);for(let i=1;i<g.length;i++){const a=nd(g[i-1]),b=nd(g[i]),d=dist(g[i-1],g[i]);if(a===b)continue;adj[a].push([b,d,f,t]);if(!one)adj[b].push([a,d,f,t]);up[find(a)]=find(b)}}
 const n=new Map();for(let i=0;i<pt.length;i++){const c=find(i);n.set(c,(n.get(c)||0)+1)}let big=-1,bn=0;for(const[c,k]of n)if(k>bn){bn=k;big=c}return{pt,adj,main:i=>find(i)===big}}
const nearest=(G,p)=>{let b=-1,d=1e12;for(let i=0;i<G.pt.length;i++){if(!G.main(i))continue;const x=dist(p,G.pt[i]);if(x<d){d=x;b=i}}return[b,d]};
/** A*-Suche. used: schon befahrene Kanten kosten mehr, damit Runden nicht hin und zurück gehen. H: Höhen für flache Routen. */
function astar(G,s,e,o={}){const n=G.pt.length,g=new Float64Array(n).fill(Infinity),pre=new Int32Array(n).fill(-1),pe=new Array(n),Q=[[0,s]],done=new Uint8Array(n);g[s]=0;
 const push=x=>{let i=Q.push(x)-1;while(i){const p=(i-1)>>1;if(Q[p][0]<=Q[i][0])break;[Q[p],Q[i]]=[Q[i],Q[p]];i=p}},pop=()=>{const r=Q[0],l=Q.pop();if(Q.length){Q[0]=l;let i=0;for(;;){let c=2*i+1;if(c>=Q.length)break;if(c+1<Q.length&&Q[c+1][0]<Q[c][0])c++;if(Q[c][0]>=Q[i][0])break;[Q[c],Q[i]]=[Q[i],Q[c]];i=c}}return r};
 while(Q.length){const[,u]=pop();if(done[u])continue;done[u]=1;if(u===e)break;for(const a of G.adj[u]){const[v,d,f]=a;let w=d*f;if(o.H)w+=Math.max(0,o.H[v]-o.H[u])*22;if(o.used&&o.used.has(u<v?u*n+v:v*n+u))w*=5;if(g[u]+w<g[v]){g[v]=g[u]+w;pre[v]=u;pe[v]=a;push([g[v]+dist(G.pt[v],G.pt[e]),v])}}}
 if(g[e]===Infinity)return null;const N0=[],E=[];for(let u=e;u!==s;u=pre[u]){N0.push(u);E.push(pe[u])}N0.push(s);return{n:N0.reverse(),e:E.reverse()}}
/** Abzweigungen mit Straßennamen, nur an echten Kreuzungen */
function turnsOf(G,n,e){const o=[];let c=0;const ln=[0];for(const a of e)ln.push(c+=a[1]);const line=n.map(i=>G.pt[i]);for(let i=1;i<n.length-1;i++){if(new Set(G.adj[n[i]].map(a=>a[0])).size<3)continue;const p=line[i],a=bear(at(line,ln,ln[i]-18),p),b=bear(p,at(line,ln,ln[i]+18)),d=((b-a+540)%360)-180;if(Math.abs(d)<40)continue;const l=o[o.length-1];if(l&&ln[i]-l.at<25)continue;const nm=e[i][3].name;if(e[i][3].route==='ferry'){o.push({at:ln[i],p,ic:'ship',t:'zur Fähre'});continue}const w=Math.abs(d)<70?'halb ':Math.abs(d)>130?'scharf ':'';o.push({at:ln[i],p,ic:d>0?'right':'left',t:w+(d>0?'rechts':'links')+(nm&&nm!==e[i-1][3].name?' auf '+nm:'')})}return o}
async function ways(a,b,ride,m,fer){const D=dist(a,b);const k=ride?Object.keys(RIDEF).filter(x=>D<9000||!/^(steps|footway|path|bridleway|pedestrian)$/.test(x)).filter(x=>D<17000||!/^(service|residential|living_street|track)$/.test(x)):Object.keys(WAYF);return overpass(`(${fer?`way["route"="ferry"]["motor_vehicle"!="only"](${bb(a,b,m)});`:''}way["highway"~"^(${k.join('|')})$"]["service"!~"^(parking_aisle|driveway|drive-through)$"]["area"!="yes"](${bb(a,b,m)}););out geom;`)}
const build=(G,segs)=>{const n=[segs[0].n[0]],e=[];for(const s of segs){n.push(...s.n.slice(1));e.push(...s.e)}const r=tally(e.filter(a=>a[3].route!=='ferry').map(a=>[a[3],a[1]]));return{line:n.map(i=>G.pt[i]),ferry:ferriesOf(e),sac:Math.max(-1,...e.map(a=>SAC.indexOf(a[3].sac_scale))),turns:turnsOf(G,n,e),ride:r}};
async function route(a,b,o={}){const ride=o.mode==='rad';if(dist(a,b)>(ride?35000:15000))throw new Error(`Das liegt mehr als ${ride?35:15} km Luftlinie auseinander. Setz im Routenplaner ein Zwischenziel dazwischen.`);
 const G=graph(await ways(a,b,ride,ride?Math.max(1500,dist(a,b)*.18):Math.max(1500,dist(a,b)*.22),o.fer!==false),ride?t=>rideCost(t,o):footCost,ride);if(!G.pt.length)throw new Error('In der Umgebung ist kein passender Weg eingezeichnet.');
 const[s,ds]=nearest(G,a),[e,de]=nearest(G,b);if(s<0||ds>800)throw new Error('In der Nähe vom Start ist kein passender Weg eingezeichnet.');if(de>500)throw new Error('In der Nähe vom Ziel ist kein passender Weg eingezeichnet.');if(s===e)throw new Error('Start und Ziel liegen am selben Punkt.');
 const H=o.art==='flach'?await Promise.all(G.pt.map(p=>height(p))).catch(()=>null):null;const r=astar(G,s,e,{H});if(!r)throw new Error('Zwischen Start und Ziel gibt es keine durchgehende Verbindung auf passenden Wegen.');return build(G,[r])}
const dest=(p,b,m)=>[p[0]+m*Math.cos(b*rad)/(rad*R),p[1]+m*Math.sin(b*rad)/(rad*R*Math.cos(p[0]*rad))];
/** Rundtour in der gewünschten Länge. Mehrere Richtungen werden probiert, die passendste gewinnt. turn dreht die Auswahl weiter. */
async function roundTrip(p,km,o,turn=0){const ft=o.mode==='wandern',r0=km*1000/(2*Math.PI*1.25),c1=[dest(p,225,r0*2.3*1.42),dest(p,45,r0*2.3*1.42)];if(!_loop||_loop.k!==[p,km,ft,o.bike,o.art].join()){const G=graph(await ways(c1[0],c1[1],!ft,200),ft?footCost:t=>rideCost(t,o),!ft);if(!G.pt.length)throw new Error('In der Umgebung sind zu wenige passende Wege eingezeichnet.');const H=o.art==='flach'?await Promise.all(G.pt.map(q=>height(q))).catch(()=>null):null;_loop={k:[p,km,ft,o.bike,o.art].join(),G,H}}
 const{G,H}=_loop,[s,ds]=nearest(G,p);if(s<0||ds>800)throw new Error('In der Nähe vom Start ist kein passender Weg eingezeichnet.');const c=[],n=G.pt.length;
 for(let k=0;k<16;k++){const be=(k%8)*45,rr=(k<8?1:.68)*r0,m=dest(p,be,rr),v=[s];for(const q of[be+180+90,be+180+180,be+180+270]){const[i,d]=nearest(G,dest(m,q,rr));if(d<rr*.7&&i!==v[v.length-1])v.push(i)}if(v.length<3)continue;v.push(s);const used=new Set(),sg=[];let len=0,rep=0,ok=true;for(let i=1;i<v.length;i++){const r=astar(G,v[i-1],v[i],{H,used});if(!r){ok=false;break}for(let j=1;j<r.n.length;j++){const a=r.n[j-1],b=r.n[j],q=a<b?a*n+b:b*n+a;len+=r.e[j-1][1];if(used.has(q))rep+=r.e[j-1][1];used.add(q)}sg.push(r)}if(!ok)continue;const t=trim(sg);len=t.e.reduce((q,a)=>q+a[1],0);rep=0;const u2=new Set();for(let j=1;j<t.n.length;j++){const a=t.n[j-1],b=t.n[j],q=a<b?a*n+b:b*n+a;if(u2.has(q))rep+=t.e[j-1][1];u2.add(q)}if(len>1000)c.push({sg:[t],len,sc:Math.abs(len/1000-km)/km+rep/len*1.5})}
 if(!c.length)throw new Error('Hier geht sich keine Runde in dieser Länge aus. Probier eine andere Länge.');c.sort((a,b)=>a.sc-b.sc);if(o.all){const k=[],set=x=>new Set(x.sg[0].n);for(const x of c){const s=set(x);if(k.every(y=>{let g=0;for(const v of y.s)if(s.has(v))g++;return g/Math.min(s.size,y.s.size)<.6})&&Math.abs(x.len/1000-km)<=km*.35)k.push({s,x});if(k.length===3)break}if(!k.length)throw new Error('Hier geht sich keine Runde in dieser Länge aus. Probier eine andere Länge.');return k.map(y=>build(G,y.x.sg))}const x=c[turn%Math.min(4,c.length)];return{...build(G,x.sg),more:Math.min(4,c.length)}}
/** Entfernt Stichstrecken, die nur hin und gleich wieder zurück gehen */
function trim(sg){const n=[sg[0].n[0]],e=[];for(const s of sg)for(let j=1;j<s.n.length;j++){if(n.length>1&&n[n.length-2]===s.n[j]){n.pop();e.pop()}else{n.push(s.n[j]);e.push(s.e[j-1])}}return{n,e}}
let _loop=null;

// ---------- Wind ----------
const WD=['Nord','Nordost','Ost','Südost','Süd','Südwest','West','Nordwest'],windName=d=>WD[Math.round(d/45)%8];
/** Anteil der Strecke mit Gegenwind und stärkster Gegenwind. row je Punkt, t Ankunftszeit je Punkt. */
function headwind(line,rows,marks,ts){let hd=0,all=0,mx=0;for(let i=1;i<marks.length;i++){const w=at1(rows[i],ts[i]);if(!w||w.dir===undefined)continue;const seg=line.slice(marks[i-1],marks[i]+1);for(let k=1;k<seg.length;k++){const d=dist(seg[k-1],seg[k]),c=w.wind*Math.cos((w.dir-bear(seg[k-1],seg[k]))*rad);all+=d;if(c>8)hd+=d;mx=Math.max(mx,c)}}return all?{share:hd/all,max:mx}:null}

// ---------- Paddeln ----------
/** Vorsichtige Richtwerte: ruhig bis 11 km/h, ab 20 km/h Wind oder 30 km/h Böen bleibt das Board an Land. 0 grün, 1 gelb, 2 rot */
function supLevel(x,off=false){if(!x)return 3;if(x.cape>300&&x.rain>.1||x.cape>=999)return 2;const w=x.wind??x.gust/1.6;if(w>=20||x.gust>=30)return 2;if(w>=12||x.gust>=20)return off?2:1;return 0}
const SL=['ruhig','nur für Geübte','nicht aufs Wasser','unbekannt'],SC=['#8BD48B','#FFD257','#F07A6A','#fff'];
/** Bestes Zeitfenster bei Tageslicht in den nächsten 36 Stunden, mindestens 2 Stunden */
function bestWindow(row,p){const now=Date.now(),l=row.filter(x=>x.t>=now-18e5&&x.t<now+1296e5).map(x=>{const s=sun(p[0],p[1],new Date(x.t));return{...x,lv:x.t>=s.rise&&x.t+36e5<=s.set?supLevel(x):3}});let b=null,c=null;for(const x of l){if(x.lv===0){if(c&&x.t-c.to<=0)c.to=x.t+36e5;else c={from:x.t,to:x.t+36e5};if(!b||c.to-c.from>b.to-b.from)b=c}else c=null}return b&&b.to-b.from>=72e5?b:null}
const ringIn=(r,p)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][0]>p[0])!==(r[j][0]>p[0])&&p[1]<(r[j][1]-r[i][1])*(p[0]-r[i][0])/(r[j][0]-r[i][0])+r[i][1])c=!c;return c};
const inLake=(L,p)=>L.out.some(r=>ringIn(r,p))&&!L.inn.some(r=>ringIn(r,p));
function shore(L,p){let b={d:1e12};for(const r of[...L.out,...L.inn]){const c=r._c||(r._c=cumul(r)),q=project(r,c,p);if(q.d<b.d)b={d:q.d,p:at(r,c,q.at)}}return b}
async function lakeGeo(l){return(await cached(keyOf('see',l.id.replace('/','')),7776e6,async()=>{const[t,i]=l.id.split('/');const e=(await overpass(`${t==='relation'?'rel':'way'}(id:${i});out geom;`))[0];if(!e)throw new Error('See fehlt');const rings=(parts)=>{const o=[];parts=parts.filter(x=>x.length>1).slice();while(parts.length){let r=parts.shift().slice(),go=true;while(go&&dist(r[0],r[r.length-1])>1){go=false;for(let k=0;k<parts.length;k++){const q=parts[k],z=r[r.length-1];if(dist(z,q[0])<1)r=r.concat(q.slice(1));else if(dist(z,q[q.length-1])<1)r=r.concat(q.slice().reverse().slice(1));else continue;parts.splice(k,1);go=true;break}}if(r.length>3)o.push(r)}return o};
 if(e.geometry)return{out:rings([geo(e)]),inn:[]};const g=x=>rings(e.members.filter(m=>m.type==='way'&&(x?m.role==='inner':m.role!=='inner')).map(geo));return{out:g(0),inn:g(1)}})).v}
const SPT=t=>t.leisure==='slipway'?'Slipstelle':t.canoe==='put_in'?'Einstieg für Boote':t.amenity==='boat_rental'?'Verleih':t.natural==='beach'?'Strand':'Badeplatz';
async function spotsAt(l){const b=[l.box[0]-.002,l.box[1]-.003,l.box[2]+.002,l.box[3]+.003].map(v=>v.toFixed(4)).join(',');return(await cached(keyOf('spots',l.id.replace('/','')),2592e6,async()=>{const r=await overpass(`(nwr["leisure"~"^(slipway|swimming_area|beach_resort|bathing_place)$"](${b});nwr["natural"="beach"](${b});nwr["canoe"="put_in"](${b});nwr["amenity"="boat_rental"](${b}););out tags center 150;(nwr["leisure"="nature_reserve"]["name"](${b});nwr["boundary"="protected_area"]["name"](${b}););out tags 20;`);
 return{s:r.filter(e=>e.center||e.lat).map(e=>{const t=e.tags,c=e.center||e;return{p:[c.lat,c.lon],k:SPT(t),name:t.name||'',priv:/^(private|customers|no)$/.test(t.access||''),fee:t.fee==='yes',tel:t.phone||t['contact:phone']||'',web:t.website||t['contact:website']||''}}),nature:[...new Set(r.filter(e=>!e.center&&!e.lat&&(e.tags.leisure==='nature_reserve'||e.tags.boundary==='protected_area')).map(e=>e.tags.name))]}})).v}
/** Wind am Einstieg: off treibt auf den See hinaus, on treibt ans Ufer */
function windAt(L,p,dir){const q=shore(L,p).p;if(!q)return'';const a=inLake(L,dest(q,dir+180,120)),b=inLake(L,dest(q,dir,120));return a&&!b?'off':b&&!a?'on':'side'}
