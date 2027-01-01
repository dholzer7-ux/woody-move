'use strict';
// ---------- Seen und Flüsse finden ----------
const boxDist=(p,b)=>dist(p,[Math.min(Math.max(p[0],b.minlat),b.maxlat),Math.min(Math.max(p[1],b.minlon),b.maxlon)]);
const shipTag=t=>!!t.CEMT||t.ship==='yes'||t.motorboat==='yes';
/** Seen im Umkreis R, Flüsse im kleineren Umkreis. Bäche, Teiche und private Gewässer bleiben draußen. */
async function watersNear(p,R){return cached(keyOf('wasser2',R,p[0].toFixed(2),p[1].toFixed(2)),2592e6,async()=>{const a=`${p[0]},${p[1]}`,l=await overpass(`(nwr["natural"="water"]["name"]["water"~"^(lake|reservoir)$"](around:${R},${a});nwr["natural"="water"]["name"~"([Ss]ee|[Bb]adeteich)$"](around:${R},${a});way["waterway"~"^(river|canal)$"]["name"](around:${Math.round(R*.6)},${a}););out tags bb;`);
 const lakes=[],rv={},seen={};for(const e of l){const b=e.bounds,t=e.tags||{};if(!b)continue;const dg=dist([b.minlat,b.minlon],[b.maxlat,b.maxlon]);
  if(t.waterway){const r=rv[t.name]||(rv[t.name]={name:t.name,len:0,d:1e12,ship:false,no:false,ok:false,can:true});r.len+=dg;r.d=Math.min(r.d,boxDist(p,b));r.ship=r.ship||shipTag(t);if(/^(no|private)$/.test(t.canoe||t.boat||''))r.nl=(r.nl||0)+dg;r.ok=r.ok||/^(yes|designated|permissive)$/.test(t.canoe||t.boat||'');r.can=r.can&&t.waterway==='canal';continue}
  if(/^(river|stream|canal|wastewater|moat|fish_pass|lock|fishpond|basin)$/.test(t.water||'')||/^(no|private)$/.test(t.access||''))continue;const big=/^(lake|reservoir)$/.test(t.water||'');if(dg<(big?350:250)||seen[t.name])continue;seen[t.name]=1;
  lakes.push({id:e.type+'/'+e.id,name:t.name,p:[(b.minlat+b.maxlat)/2,(b.minlon+b.maxlon)/2],box:[b.minlat,b.minlon,b.maxlat,b.maxlon],dg,ele:t.ele||'',no:/^(no|private)$/.test(t.boat||t.canoe||''),d:boxDist(p,b)})}
 lakes.sort((a,b)=>a.d/Math.sqrt(a.dg)-b.d/Math.sqrt(b.dg));
 const rivers=Object.values(rv).filter(r=>(r.ship||r.len>4000)&&!(r.can&&!r.ok&&!r.ship)).sort((a,b)=>(b.ship||b.ok)-(a.ship||a.ok)||a.d-b.d).slice(0,R>30000?14:8).map(({nl,...r})=>({...r,no:(nl||0)>r.len/2,river:1,id:`fluss/${r.name}_${p[0].toFixed(2)}_${p[1].toFixed(2)}`,p:p.slice(),R:Math.max(25000,Math.round(r.d+18000))}));
 return{lakes:lakes.slice(0,R>30000?30:20),rivers}})}

// ---------- Fluss: Verlauf, Fließrichtung, Hindernisse ----------
const OBN={dam:'Staumauer oder Damm',weir:'Wehr',waterfall:'Wasserfall',lock_gate:'Schleuse',rapids:'Stromschnelle'};
/** Fügt die Teilstücke in Fließrichtung zusammen. In OpenStreetMap zeigen Flüsse immer flussabwärts. */
function flowChains(ways){const n=ways.length,nx=i=>{const e=ways[i][ways[i].length-1],f=m=>ways.map((w,j)=>j).filter(j=>j!==i&&dist(e,ways[j][0])<m),l=f(4);return l.length?l:f(60)},len=ways.map(lineLen),memo={};
 const best=(i,use)=>{if(memo[i])return memo[i];if(use.has(i))return{l:0,c:[]};use.add(i);let b={l:0,c:[]};for(const j of nx(i)){const r=best(j,use);if(r.l>b.l)b=r}use.delete(i);return memo[i]={l:b.l+len[i],c:[i,...b.c]}};
 const has=new Set();for(let i=0;i<n;i++)nx(i).forEach(j=>has.add(j));let st=ways.map((_,i)=>i).filter(i=>!has.has(i));if(!st.length)st=[0];return st.map(i=>{const c=best(i,new Set()).c,l=ways[c[0]].slice();c.slice(1).forEach(k=>l.push(...ways[k].slice(1)));return l}).sort((a,b)=>lineLen(b)-lineLen(a))}
function obstacles(line,cum,els){const o=[];for(const e of els){const t=e.tags||{},lock=t.lock==='yes',k=lock?'lock_gate':t.waterway;if(!OBN[k])continue;const g=e.geometry?resample(geo(e),20):e.lat?[[e.lat,e.lon]]:e.bounds?[[(e.bounds.minlat+e.bounds.maxlat)/2,(e.bounds.minlon+e.bounds.maxlon)/2]]:[];let b={d:1e12};for(const p of g){const q=project(line,cum,p);if(q.d<b.d)b={...q,p}}const nm=lock?t.lock_name||'':t.name||'';if(b.d<60||nm&&b.d<250)o.push({k,name:nm,at:b.at,p:at(line,cum,b.at)})}
 o.sort((a,b)=>a.at-b.at);const r=[];for(const x of o){const l=r[r.length-1],pr=x=>(x.k==='dam'?2:x.k==='lock_gate'?1:0)+(x.name?3:0);if(l&&x.at-l.end<600){l.end=x.at;if(pr(x)>pr(l)){l.k=x.k;l.name=x.name}}else r.push({...x,end:x.at})}return r.map(x=>({...x,label:x.name||OBN[x.k]}))}
async function riverGeo(l){return(await cached(keyOf('fluss2',l.id.replace('fluss/','')),2592e6,async()=>{const y=l.R/111320,x=y/Math.cos(l.p[0]*rad),a='('+[l.p[0]-y,l.p[1]-x,l.p[0]+y,l.p[1]+x].map(v=>v.toFixed(3)).join(',')+')',nm=l.name.replace(/["\\]/g,'\\$&'),e=await overpass(`(way["waterway"="river"]["name"="${nm}"]${a};way["waterway"="canal"]["name"="${nm}"]${a};${Object.keys(OBN).map(k=>`nwr["waterway"="${k}"]${a};`).join('')});out tags geom;`);
 const w=e.filter(x=>x.geometry&&/^(river|canal)$/.test(x.tags.waterway));if(!w.length)throw new Error('Fluss fehlt');const ch=flowChains(w.map(geo)).slice(0,8).map(c=>({c,d:project(c,cumul(c),l.p).d})).sort((a,b)=>(a.d+(lineLen(a.c)<2000?8000:0))-(b.d+(lineLen(b.c)<2000?8000:0)));const line=ch[0].c,cum=cumul(line);
 const ob=obstacles(line,cum,e.filter(x=>!/^(river|canal)$/.test(x.tags?.waterway||'')||x.tags.lock==='yes'));e.filter(x=>x.geometry&&/^(river|canal)$/.test(x.tags.waterway||'')&&/^(no|private)$/.test(x.tags.canoe||x.tags.boat||'')).forEach(x=>{const q=geo(x),a=project(line,cum,q[0]),b=project(line,cum,q[q.length-1]);if(a.d<30&&b.d<30&&!ob.some(o=>o.at<b.at+300&&o.end>a.at-300))ob.push({k:'no',name:'',label:'Bootsverbot laut Karte',at:a.at,end:Math.max(a.at,b.at),p:q[0]})});ob.sort((a,b)=>a.at-b.at);return{line,ob,home:project(line,cum,l.p).at,len:cum[cum.length-1]}})).v}
const rvCum=g=>g._c||(Object.defineProperty(g,'_c',{value:cumul(g.line),enumerable:false}),g._c);
/** Nächstes Hindernis flussabwärts ab der Stelle a */
const nextOb=(g,a)=>g.ob.find(o=>o.end>a-20)||null;
/** Teilstück zwischen zwei Stellen am Fluss */
function rvCut(g,a,b){const c=rvCum(g),o=[at(g.line,c,a)];for(let i=0;i<c.length;i++)if(c[i]>a+1&&c[i]<b-1)o.push(g.line[i]);o.push(at(g.line,c,b));return o}
const SAFE=1000;
/** Strecke flussabwärts ab Stelle a, höchstens w Meter, mit 1 km Abstand vor jedem Hindernis */
function rvStretch(g,a,w){const o=nextOb(g,a),mx=Math.min(g.len-1500,o?o.at-SAFE:1e12),up=g.ob.filter(x=>x.end<a).pop();if(o&&o.at-a<SAFE+500)return{no:o.at-a<0?0:o.at-a,o};const e=Math.min(a+w,mx);if(e-a<500)return{no:-1};return{a,e,o,cut:e<a+w-50?(o&&mx===o.at-SAFE?'ob':'end'):'',up:up&&a-up.end<500?up:null}}
/** Wind gegen die Strömung stellt Wellen auf. dir: Herkunft des Windes */
function windVsFlow(g,a,w){if(!w||w.wind<8)return false;const c=rvCum(g),f=bear(at(g.line,c,Math.max(0,a-300)),at(g.line,c,Math.min(g.len,a+700)));return Math.cos((w.dir-f)*rad)>.5}
/** Hinweise für die Ansage unterwegs: 1500 m und 800 m vor jedem Hindernis */
const rvHints=(g,a,b)=>g.ob.filter(o=>o.at>a&&o.at<b+3000).flatMap(o=>[1500,800].filter(m=>o.at-m>a).map(m=>({at:o.at-m,p:at(g.line,rvCum(g),o.at-m),t:`!Achtung, ${o.label} in rund ${m===1500?'eineinhalb Kilometern':'800 Metern'}. ${m===1500?'Halte dich ans Ufer.':'Geh jetzt an Land.'}`}))).sort((x,y)=>x.at-y.at);
