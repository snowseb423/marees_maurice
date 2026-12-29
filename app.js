// Données : data/tides.json, mis à jour le 1er et le 15 de chaque mois par GitHub Actions.
// Format d'une ligne : [jour, PM1 heure, PM1 cm, PM2 heure, PM2 cm, BM1 heure, BM1 cm, BM2 heure, BM2 cm]

const MU = 4*3600e3, DAY = 864e5;
const WD = ["dim.","lun.","mar.","mer.","jeu.","ven.","sam."];
const WDL = ["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"];
const MO = {"01":"janvier","02":"février","03":"mars","04":"avril","05":"mai","06":"juin","07":"juillet","08":"août","09":"septembre","10":"octobre","11":"novembre","12":"décembre"};
const pad = n => String(n).padStart(2,"0");
const dayStartMs = (y,m,d) => Date.UTC(y,m-1,d) - MU;
const toMs = (y,m,d,hhmm) => { const [h,mi]=hhmm.split(":").map(Number); return Date.UTC(y,m-1,d,h,mi) - MU; };

// Build day records and a sorted event list
let days = [], events = [], dayIndex = {}, meta = {};
function build(RAW){
days = []; events = [];
for (const key of Object.keys(RAW).sort()) {
  const [y,m] = key.split("-").map(Number);
  for (const r of RAW[key]) {
    const d = r[0];
    const rec = { key:`${key}-${pad(d)}`, y, m, d, month:key, start:dayStartMs(y,m,d),
      H:[[r[1],r[2]],[r[3],r[4]]], L:[[r[5],r[6]],[r[7],r[8]]] };
    const hs = rec.H.filter(x=>x[0]).map(x=>x[1]), ls = rec.L.filter(x=>x[0]).map(x=>x[1]);
    rec.maxH = hs.length? Math.max(...hs):null; rec.minL = ls.length? Math.min(...ls):null;
    rec.range = (rec.maxH!=null && rec.minL!=null) ? rec.maxH-rec.minL : null;
    days.push(rec);
    for (const [type,list] of [["H",rec.H],["L",rec.L]]) for (const [t,h] of list)
      if (t) events.push({ t:toMs(y,m,d,t), time:t, h, type, day:rec.key });
  }
}
events.sort((a,b)=>a.t-b.t);
dayIndex = Object.fromEntries(days.map((d,i)=>[d.key,i]));
}

function heightAt(t){
  if (!events.length || t < events[0].t || t > events[events.length-1].t) return null;
  let lo=0, hi=events.length-1;
  while (hi-lo>1){ const mid=(lo+hi)>>1; if (events[mid].t<=t) lo=mid; else hi=mid; }
  const a=events[lo], b=events[hi];
  if (b.t===a.t) return a.h;
  if (b.t-a.t > 30*36e5) return null; // trou dans les données (mois manquant)
  const f=(t-a.t)/(b.t-a.t);
  return a.h + (b.h-a.h)*(1-Math.cos(Math.PI*f))/2;
}

function muNow(){ return Date.now(); }
function muKey(ms){ const x=new Date(ms+MU); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth()+1)}-${pad(x.getUTCDate())}`; }
function fmtDur(ms){ const m=Math.round(ms/6e4); const h=Math.floor(m/60); return h? `${h} h ${pad(m%60)}` : `${m} min`; }
function weekday(rec){ return new Date(Date.UTC(rec.y,rec.m-1,rec.d)).getUTCDay(); }
const longDate = r => `${r.d} ${MO[pad(r.m)]} ${r.y}`;
const typeLabel = t => t==="H" ? "Pleine mer" : "Basse mer";

let selected, month, filter="all";
const todayKey = () => muKey(muNow());

// Deux pages partagent ce script (<body data-page>) : l'accueil montre le mois en cours et le suivant,
// les archives montrent les mois passés (le plus récent d'abord) dans une liste déroulante.
const ARCHIVE = document.body.dataset.page==="archive";
function pageMonths(){
  const all=[...new Set(days.map(d=>d.month))], cur=todayKey().slice(0,7);
  if (ARCHIVE) return all.filter(m=>m<cur).reverse();
  const live=all.filter(m=>m===cur || m===nextMonth(cur));
  return live.length ? live : all.slice(-1);
}
const pageDays = () => { const ms=pageMonths(); return days.filter(d=>ms.includes(d.month)); };
const onPage = key => pageDays().some(d=>d.key===key);
const monthLabel = (m, year) => { const [y,mm]=m.split("-"); return MO[mm][0].toUpperCase()+MO[mm].slice(1)+(year==="long"?` ${y}`:year?` ${y.slice(2)}`:""); };

/* ---------- Now panel ---------- */
function renderNow(){
  if (ARCHIVE) return;
  const el=document.getElementById("now");
  const now=muNow(), h=heightAt(now), tk=todayKey(), rec=days[dayIndex[tk]];
  if (h==null || !rec){
    el.innerHTML=`<div class="now-main"><div class="state">Hors période</div><div class="next">${days.length?`Les prédictions disponibles vont du ${longDate(days[0])} au ${longDate(days[days.length-1])}.`:"Aucune donnée disponible pour le moment."}</div></div><div class="now-list"></div>`;
    return;
  }
  const rising = heightAt(now+6e5) > h;
  const nxt = events.find(e=>e.t>now);
  const todays = events.filter(e=>e.day===tk);
  el.innerHTML = `
    <div class="now-main">
      <div class="state"><span class="arrow" aria-hidden="true">${rising?"↑":"↓"}</span>Marée ${rising?"montante":"descendante"}</div>
      <div class="bigh">≈ ${Math.round(h)}<small>cm</small></div>
      ${nxt?`<div class="next">${typeLabel(nxt.type)} à <b>${nxt.time}</b> (${nxt.h} cm)${nxt.day!==tk?" demain":""}, dans <b>${fmtDur(nxt.t-now)}</b></div>`:""}
      ${skyState!=="loading" ? springLine() : ""}
    </div>
    <div class="now-list">
      <h3>Aujourd'hui · ${WDL[weekday(rec)]} ${rec.d} ${MO[pad(rec.m)]}</h3>
      ${todays.map(e=>`<div class="ev${e.t<now?" past":""}"><span class="t">${e.time}</span><span class="pill ${e.type}">${typeLabel(e.type)}</span><span class="h">${e.h} cm</span></div>`).join("")}
    </div>`;
}

/* ---------- Chart ---------- */
let W=720,H=300;const PL=38,PR=14,PT=26,PB=70, YMIN=-10, YMAX=80; // PB : heures + bandes soleil et lune
const X = (t,start) => PL + (t-start)/DAY*(W-PL-PR);
const Y = h => PT + (YMAX-h)/(YMAX-YMIN)*(H-PT-PB);

function renderChart(){
  const rec=days[dayIndex[selected]], start=rec.start, end=start+DAY;
  const svg=document.getElementById("chart");
  W=Math.round(Math.max(340,Math.min(900,svg.clientWidth||720))); H=W<520?270:300;
  svg.setAttribute("viewBox",`0 0 ${W} ${H}`);
  const tk=todayKey();
  const isToday = selected===tk, astro = skyState!=="loading";
  const season = astro && tideSeasons().byDay[selected], dp = astro ? dayPhase(selected) : {E:null};
  const moonTxt = dp.E==null ? "" : dp.ph ? `${PH_NAME[dp.ph.code].toLowerCase()} à ${dp.ph.time}` : `lune : ${phaseName(dp.E).toLowerCase()}, ${Math.round(illum(dp.E)*100)} %`;
  const calc = astro && (riseSetDay("sun",selected).calc || riseSetDay("moon",selected).calc);
  const info = [!ARCHIVE && (isToday ? "Aujourd'hui" : onPage(tk) ? `<button class="today-btn" id="goToday">Revenir à aujourd'hui</button>` : ""),
    rec.range!=null && `marnage ${rec.range} cm`, season && SEASON[season], moonTxt,
    calc && `<span class="calc" title="Période non publiée par Météo Maurice : valeurs calculées">soleil et lune calculés</span>`].filter(Boolean);
  document.getElementById("chartTitle").innerHTML =
    `${WDL[weekday(rec)]} ${rec.d} ${MO[pad(rec.m)]}${ARCHIVE?` ${rec.y}`:""}<span>${info.join(" · ")}</span>`;
  const gt=document.getElementById("goToday");
  if (gt) gt.onclick=()=>select(tk,true);
  const pd=pageDays(), i=pd.findIndex(d=>d.key===selected);
  document.getElementById("prev").disabled = i<=0;
  document.getElementById("next").disabled = i<0 || i===pd.length-1;

  let s="";
  const sun = astro && dayCourse("sun", selected);
  if (sun && sun.segs.length) { // nuit : du coucher au lever du soleil
    let t0=start;
    const night=(a,b)=>`<rect class="night" x="${X(a,start).toFixed(1)}" y="${PT}" width="${(X(b,start)-X(a,start)).toFixed(1)}" height="${Y(YMIN)-PT}"/>`;
    for (const [a,b] of sun.segs){ if (a>t0) s+=night(t0,a); t0=b; }
    if (t0<end) s+=night(t0,end);
  }
  for (const g of [0,20,40,60]) {
    s+=`<line class="${g===0?"zero":"grid"}" x1="${PL}" x2="${W-PR}" y1="${Y(g)}" y2="${Y(g)}"/>`;
    s+=`<text class="axis" x="${PL-6}" y="${Y(g)+4}" text-anchor="end">${g}</text>`;
  }
  s+=`<text class="axis" x="${PL-6}" y="${PT-12}" text-anchor="end">cm</text>`;
  for (let hr=0; hr<=24; hr+=3){
    const x=X(start+hr*36e5,start);
    s+=`<line class="grid" x1="${x}" x2="${x}" y1="${Y(YMIN)}" y2="${Y(YMIN)+4}"/>`;
    s+=`<text class="axis" x="${x}" y="${Y(YMIN)+18}" text-anchor="${hr===0?"start":hr===24?"end":"middle"}">${pad(hr%24)}h</text>`;
  }
  // curve
  const pts=[];
  for (let t=start; t<=end; t+=6e5){ const h=heightAt(t); if (h!=null) pts.push([X(t,start),Y(h)]); }
  if (pts.length>1){
    const line = pts.map((p,i)=>`${i?"L":"M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
    const base=Y(YMIN);
    s+=`<defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".03"/></linearGradient></defs>`;
    s+=`<path d="${line}L${pts[pts.length-1][0]},${base}L${pts[0][0]},${base}Z" fill="url(#wg)"/>`;
    s+=`<path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>`;
  }
  // extremes
  for (const e of events.filter(e=>e.day===selected)){
    const x=X(e.t,start), y=Y(e.h), col=e.type==="H"?"var(--high)":"var(--low)";
    const anchor = x<PL+50?"start":x>W-PR-50?"end":"middle";
    const ly = e.type==="H" ? y-12 : y+22;
    s+=`<circle cx="${x}" cy="${y}" r="5" fill="var(--surface)" stroke="${col}" stroke-width="2.5"/>`;
    s+=`<text class="lbl" x="${x}" y="${ly}" text-anchor="${anchor}" fill="${col}">${e.time} · ${e.h} cm</text>`;
  }
  // Bandes : périodes où le soleil et la lune sont levés, avec les heures de lever (↑) et de coucher (↓)
  if (astro) {
    const strip=(body, y, icon)=>{
      const dc=dayCourse(body, selected);
      let t=`${icon}<line class="track" x1="${PL}" x2="${W-PR}" y1="${y}" y2="${y}"/>`;
      for (const [a,b] of dc.segs) t+=`<line class="up ${body}" x1="${X(a,start).toFixed(1)}" x2="${X(b,start).toFixed(1)}" y1="${y}" y2="${y}"/>`;
      for (const e of dc.events){
        const x=X(e.t,start), anchor=x<PL+26?"start":x>W-PR-26?"end":"middle";
        t+=`<text class="axis strip-lbl${dc.calc?" calc":""}" x="${x.toFixed(1)}" y="${y-7}" text-anchor="${anchor}">${e.type==="rise"?"↑":"↓"} ${e.time}</text>`;
      }
      return t;
    };
    const ys=Y(YMIN)+42, ym=Y(YMIN)+64;
    s+=strip("sun", ys, `<circle class="sun-dot" cx="${PL-20}" cy="${ys}" r="5"><title>Soleil</title></circle>`);
    s+=strip("moon", ym, dp.E==null ? "" : `<g class="moon" transform="translate(${PL-27} ${ym-7}) scale(.35)"><title>Lune</title>${moonDisc(dp.E)}</g>`);
  }
  // now marker
  const now=muNow();
  if (now>=start && now<end){
    const h=heightAt(now);
    const x=X(now,start);
    s+=`<line x1="${x}" x2="${x}" y1="${PT-6}" y2="${astro?Y(YMIN)+68:Y(YMIN)}" stroke="var(--now)" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    if (h!=null) s+=`<circle cx="${x}" cy="${Y(h)}" r="6" fill="var(--now)" stroke="var(--surface)" stroke-width="2"/>`;
    s+=`<text class="lbl" x="${x}" y="${PT-10}" text-anchor="${x>W-80?"end":x<PL+40?"start":"middle"}" fill="var(--now)">maintenant</text>`;
  }
  svg.innerHTML=s;
}

/* ---------- Table ---------- */
function cell(pair){
  return pair[0] ? `<td class="c"><div class="t">${pair[0]}</div><div class="h">${pair[1]} cm</div></td>` : `<td class="c na">—</td>`;
}
function astroCells(d){
  const r=riseSetDay("sun",d.key), {E,ph}=dayPhase(d.key), pc=!pub.phaseMonths.has(d.month);
  const sun=`<td class="c${r.calc?" calc":""}"${r.calc?` title="Valeurs calculées"`:""}><div class="t">↑ ${r.rise??"—"}</div><div class="t">↓ ${r.set??"—"}</div></td>`;
  const moon = E==null ? `<td class="c na">—</td>` : `<td class="mc${pc?" calc":""}" title="${phaseName(E,ph)}${pc?" (calculé)":""}">${moonSvg(E,18)}<span>${ph?`<b>${PH_SHORT[ph.code]}</b> ${ph.time}`:`${Math.round(illum(E)*100)} %`}</span></td>`;
  return {html:sun+moon, calc:r.calc||pc};
}
function renderTable(){
  const tk=todayKey(), astro=skyState!=="loading", seasons=astro ? tideSeasons().byDay : {};
  const list=days.filter(d=>d.month===month).filter(d=>
    filter==="all" ? true : filter==="spring" ? (d.range!=null && d.range>=60) : (d.minL!=null && d.minL<=5));
  const tb=document.getElementById("tbody");
  let calc=false;
  tb.innerHTML = list.length ? list.map(d=>{
    const lo=d.minL??0, hi=d.maxH??0, se=seasons[d.key], ac=astro ? astroCells(d) : {html:"<td></td><td></td>"};
    const l=(lo-YMIN)/(YMAX-YMIN)*100, w=Math.max(2,(hi-lo)/(YMAX-YMIN)*100);
    calc ||= ac.calc;
    return `<tr tabindex="0" data-k="${d.key}" class="${d.key===tk?"today ":""}${d.key===selected?"sel":""}">
      <td class="d"><b>${d.d}</b><span>${WD[weekday(d)]}</span>${d.key===tk?"<em>auj.</em>":""}${se?`<small class="tag ${se}">${SEASON[se]}</small>`:""}</td>
      ${cell(d.H[0])}${cell(d.H[1])}${cell(d.L[0])}${cell(d.L[1])}
      <td>${d.range!=null?`<div class="range"><div class="bar"><i style="left:${l}%;width:${w}%"></i></div><span>${d.range} cm</span></div>`:`<span class="c na">—</span>`}</td>
      ${ac.html}
    </tr>`;}).join("") : `<tr><td colspan="8" class="empty">Aucun jour ne correspond à ce filtre ce mois-ci.</td></tr>`;
  document.getElementById("count").textContent =
    (filter==="all" ? `${list.length} jours` : `${list.length} jour${list.length>1?"s":""} correspondant${list.length>1?"s":""}`)
    + (calc ? " · soleil et lune en italique : valeurs calculées (période non publiée par Météo Maurice)" : "");
}

/* ---------- Soleil et lune ---------- */
// Données : data/sun_moon.json (Météo Maurice), mis à jour avec les marées le 1er et le 15 de chaque mois.
// sun, moon : { "AAAA-MM": [[jour, lever, coucher], …] } — null : pas de lever ou de coucher ce jour-là
// phases : { "AAAA-MM": [[jour, heure, "NM" | "FQ" | "FM" | "LQ"], …] }
// Hors de la période publiée, astro.js calcule les mêmes valeurs ; elles sont signalées « calculé ».
const SYN = 29.530589*DAY;                    // mois synodique moyen
const PH_E = {NM:0, FQ:90, FM:180, LQ:270};   // élongation Lune–Soleil de chaque phase (degrés)
const PH_NAME = {NM:"Nouvelle lune", FQ:"Premier quartier", FM:"Pleine lune", LQ:"Dernier quartier"};
const PH_SHORT = {NM:"NL", FQ:"PQ", FM:"PL", LQ:"DQ"};
const MOS = ["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const CALC = `<i class="calc-tag" title="Période non publiée par Météo Maurice : valeurs calculées">calculé</i>`;
let pub = {sun:{}, moon:{}, phases:[], phaseMonths:new Set()}, skyState = "loading", memo = new Map(), seasonsCache = null;
const cached = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
const parts = key => key.split("-").map(Number);
const addDays = (key, n) => muKey(dayStartMs(...parts(key)) + (n+.5)*DAY);
const nextMonth = (k, n=1) => { const [y,m]=parts(k), i=y*12+m-1+n; return `${Math.floor(i/12)}-${pad(i%12+1)}`; };

function buildSky(data){
  pub = {sun:{}, moon:{}, phases:[], phaseMonths:new Set(Object.keys(data.phases||{}))};
  for (const body of ["sun","moon"])
    for (const [key,rows] of Object.entries(data[body]||{}))
      for (const [d,rise,set] of rows) pub[body][`${key}-${pad(d)}`] = {rise, set};
  for (const [key,rows] of Object.entries(data.phases||{})) {
    const [y,m]=parts(key);
    for (const [d,time,code] of rows) pub.phases.push({t:toMs(y,m,d,time), code, calc:false});
  }
  memo.clear(); seasonsCache = null;
}

// Lever et coucher d'un jour : Météo Maurice si publié, sinon calcul astronomique (calc)
function riseSetDay(body, key){
  const p = pub[body][key];
  if (p) return {...p, calc:false};
  return cached(body+key, () => window.Astro ? {...Astro.riseSet(body, ...parts(key)), calc:true} : {rise:null, set:null, calc:true});
}
// Levers et couchers successifs, de `before` jours avant à `after` jours après le jour de t
function bodyEvents(body, t, before=2, after=2){
  const ev=[];
  for (let i=-before; i<=after; i++) {
    const key=muKey(t+i*DAY), r=riseSetDay(body,key), [y,m,d]=parts(key);
    for (const type of ["rise","set"]) if (r[type]) ev.push({t:toMs(y,m,d,r[type]), type, time:r[type], calc:r.calc});
  }
  return ev.sort((a,b)=>a.t-b.t);
}
// Phases entre deux instants : Météo Maurice pour les mois publiés, calcul pour les autres
function phaseList(from, to){
  const out = pub.phases.filter(p=>p.t>=from && p.t<=to);
  for (let k=muKey(from).slice(0,7); window.Astro && k<=muKey(to).slice(0,7); k=nextMonth(k)) {
    if (pub.phaseMonths.has(k)) continue;
    const [y,m]=parts(k);
    for (const p of cached("ph"+k, () => Astro.phases(dayStartMs(y,m,1), dayStartMs(y,m+1,1)-1)))
      if (p.t>=from && p.t<=to && !out.some(o=>o.code===p.code && Math.abs(o.t-p.t)<DAY/2)) out.push({...p, calc:true});
  }
  return out.sort((a,b)=>a.t-b.t).map(p=>({...p, time:hhmm(p.t), day:muKey(p.t)}));
}

// Course en cours : levé (du dernier lever au prochain coucher) ou couché (du dernier coucher au prochain lever)
function course(body, now){
  const ev=bodyEvents(body, now);
  let i=-1; while (i+1<ev.length && ev[i+1].t<=now) i++;
  const prev=ev[i], to=prev && ev.slice(i+1).find(e=>e.type!==prev.type);
  return to ? {up:prev.type==="rise", from:prev, to} : null;
}
// Périodes où l'astre est levé pendant un jour, et ses levers et couchers ce jour-là
function dayCourse(body, key){
  const start=dayStartMs(...parts(key)), end=start+DAY, ev=bodyEvents(body, start+DAY/2, 1, 1);
  const events=ev.filter(e=>e.t>=start && e.t<end), segs=[];
  let from = ev.filter(e=>e.t<start).pop()?.type==="rise" ? start : null;
  for (const e of events) {
    if (e.type==="rise") from=e.t;
    else if (from!=null) { segs.push([from,e.t]); from=null; }
  }
  if (from!=null) segs.push([from,end]);
  return {segs, events, calc:riseSetDay(body,key).calc};
}

// Élongation estimée (0° à la nouvelle lune, 180° à la pleine lune) : interpolation entre les deux phases
// qui encadrent t ; l'illumination qui en découle est juste à environ 2 % près.
function elongation(t){
  const ev=phaseList(t-10*DAY, t+10*DAY), i=ev.findIndex(e=>e.t>t), a=ev[i-1], b=ev[i];
  if (!a || !b) return null;
  let d=(PH_E[b.code]-PH_E[a.code]+360)%360 || 360;
  d += 360*Math.round(((b.t-a.t)/SYN*360-d)/360); // phase manquante entre a et b
  return (PH_E[a.code]+d*(t-a.t)/(b.t-a.t))%360;
}
const illum = E => (1-Math.cos(E*Math.PI/180))/2;

// Dernière (dir = -1) ou prochaine (dir = 1) phase d'un type
function phaseEvent(code, now, dir){
  const ev=phaseList(now-32*DAY, now+32*DAY).filter(e=>e.code===code);
  return dir>0 ? ev.find(e=>e.t>now) : ev.filter(e=>e.t<=now).pop();
}
// Phase d'un jour : élongation à midi et phase principale éventuelle ce jour-là
function dayPhase(key){
  const noon=dayStartMs(...parts(key))+DAY/2;
  return {E:elongation(noon), ph:phaseList(noon-DAY, noon+DAY).find(e=>e.day===key)};
}
function phaseName(E, ph){
  if (ph) return PH_NAME[ph.code];
  return E<90?"Premier croissant":E<180?"Gibbeuse croissante":E<270?"Gibbeuse décroissante":"Dernier croissant";
}

// Vives-eaux : les 3 jours consécutifs de plus fort marnage entre l'avant-veille et le surlendemain de chaque
// nouvelle ou pleine lune (sans prédictions de marées : la veille, le jour et le lendemain).
// Mortes-eaux : la veille, le jour et le lendemain de chaque quartier.
function tideSeasons(){
  if (seasonsCache) return seasonsCache;
  const byDay={}, springs=[], range=k=>days[dayIndex[k]]?.range;
  if (days.length) for (const p of phaseList(days[0].start-4*DAY, days[days.length-1].start+5*DAY)) {
    if (p.code==="FQ" || p.code==="LQ") { for (const i of [-1,0,1]) byDay[addDays(p.day,i)]="ME"; continue; }
    let best=null;
    for (let s=-2; s<=1; s++) {
      const keys=[s,s+1,s+2].map(i=>addDays(p.day,i)), rs=keys.map(range);
      if (rs.some(r=>r==null)) continue;
      const sum=rs[0]+rs[1]+rs[2], dist=Math.abs(dayStartMs(...parts(keys[1]))+DAY/2-p.t-DAY);
      if (!best || sum>best.sum || (sum===best.sum && dist<best.dist)) best={keys, sum, dist, max:Math.max(...rs)};
    }
    const keys = best ? best.keys : [-1,0,1].map(i=>addDays(p.day,i));
    for (const k of keys) byDay[k]="VE";
    springs.push({from:keys[0], to:keys[2], phase:p, max:best?.max});
  }
  return seasonsCache = {byDay, springs};
}
const SEASON = {VE:"vives-eaux", ME:"mortes-eaux"};

const hhmm = t => { const x=new Date(t+MU); return `${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`; };
const dayMonth = t => { const x=new Date(t+MU); return `${x.getUTCDate()} ${MOS[x.getUTCMonth()]}`; };
const keyDay = key => dayMonth(dayStartMs(...parts(key))+DAY/2);
const fmtWhen = t => `${WD[new Date(t+MU).getUTCDay()]} ${dayMonth(t)} · ${hhmm(t)}`;
function fmtSpan(ms){ const h=Math.floor(ms/36e5); return h<24 ? fmtDur(ms) : `${Math.floor(h/24)} j${h%24?` ${h%24} h`:""}`; }
function atDay(t, now){
  const k=muKey(t), d=k===muKey(now)?"À":k===muKey(now+DAY)?"Demain à":k===muKey(now-DAY)?"Hier à":`Le ${dayMonth(t)} à`;
  return `${d} ${hhmm(t)}`;
}

// Ligne « vives-eaux » du panneau des marées : période en cours ou prochaine
function springLine(){
  const tk=todayKey(), sp=tideSeasons().springs.find(s=>s.to>=tk);
  if (!sp) return "";
  const [a,b]=[sp.from,sp.to].map(keyDay), when = a.split(" ")[1]===b.split(" ")[1] ? `${parseInt(a)} au ${b}` : `${a} au ${b}`;
  return `<div class="next">${sp.from<=tk ? `Vives-eaux en cours, jusqu'au <b>${b}</b>` : `Prochaines vives-eaux du <b>${when}</b>`}
    (${PH_NAME[sp.phase.code].toLowerCase()} le ${keyDay(sp.phase.day)})${sp.max?`, marnage jusqu'à ${sp.max} cm`:""}</div>`;
}

const SUN_ICO = `<svg viewBox="0 0 24 24" style="width:20px;height:20px" aria-hidden="true"><circle cx="12" cy="12" r="4.6" fill="currentColor"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
// Lune vue de l'hémisphère sud (Maurice) : croissante, elle est éclairée à gauche.
function moonPath(E, cx, cy, r){
  const left=E<180, tx=r*Math.abs(Math.cos(E*Math.PI/180)), term=(illum(E)<.5)===left?1:0;
  return `M${cx},${cy-r}A${r},${r} 0 0 ${left?0:1} ${cx},${cy+r}A${tx.toFixed(2)},${r} 0 0 ${term} ${cx},${cy-r}Z`;
}
const moonDisc = E => `<circle cx="20" cy="20" r="18" class="moon-dark"/><path d="${moonPath(E,20,20,18)}" class="moon-lit"/>`;
const moonSvg = (E, size) => `<svg class="moon" viewBox="0 0 40 40" style="width:${size}px;height:${size}px" aria-hidden="true">${moonDisc(E)}</svg>`;

// Course schématique : au-dessus de l'horizon, du lever (à gauche) au coucher (à droite) ; en dessous, le retour.
function arcSvg(c, now, body){
  const W=340, base=80, x0=50, x1=W-50, cx=W/2, rx=(x1-x0)/2, ry=64, rl=18;
  const f=Math.min(1,Math.max(0,(now-c.from.t)/(c.to.t-c.from.t)));
  const th=c.up ? Math.PI*(1-f) : -Math.PI*f;
  const px=(cx+rx*Math.cos(th)).toFixed(1), py=(base-(c.up?ry:rl)*Math.sin(th)).toFixed(1);
  const [rise,set]=c.up ? [c.from,c.to] : [c.to,c.from];
  return `<svg class="arc" viewBox="0 0 ${W} ${base+rl+8}" aria-hidden="true">
    <path class="course" d="M${x0},${base}A${rx},${ry} 0 0 1 ${x1},${base}"/>
    <path class="course low" d="M${x1},${base}A${rx},${rl} 0 0 1 ${x0},${base}"/>
    ${c.up ? `<path class="done" d="M${x0},${base}A${rx},${ry} 0 0 1 ${px},${py}"/>` : `<path class="done low" d="M${x1},${base}A${rx},${rl} 0 0 1 ${px},${py}"/>`}
    <line class="horizon" x1="${x0-8}" x2="${x1+8}" y1="${base}" y2="${base}"/>
    <text class="axis" x="${x0-12}" y="${base+4}" text-anchor="end">${rise.time}</text>
    <text class="axis" x="${x1+12}" y="${base+4}">${set.time}</text>
    <g${c.up?"":` class="low"`}>${body(+px,+py)}</g>
  </svg>`;
}

function renderBody(which){
  const el=document.getElementById(which), isSun=which==="sun", e=isSun?"":"e", name=isSun?"Soleil":"Lune";
  const now=muNow(), c=skyState==="loading" ? null : course(which,now);
  if (!c){ el.innerHTML=`<div class="astro-head"><h2>${name}</h2></div><div class="next">${skyState==="loading"?"Chargement…":"Données indisponibles pour le moment."}</div>`; return; }
  const tk=todayKey(), today=riseSetDay(which,tk), mark=ev=>ev.calc ? ` · <span class="calc">calculé</span>` : "";
  const time=(v,what)=> v ? `<b>${v}</b>` : `<b title="Pas de ${what} de lune ce jour-là">—</b>`;
  const head=`<div class="astro-head"><h2>${name}</h2><span>Lever ${time(today.rise,"lever")} · Coucher ${time(today.set,"coucher")}${today.calc?` · ${CALC}`:""}</span></div>`;
  const E=isSun ? null : elongation(now); // phase : uniquement si les heures des phases sont connues
  const ico = isSun ? `<span class="ico${c.up?"":" off"}" aria-hidden="true">${SUN_ICO}</span>`
                    : E!=null ? `<span class="ico moonico">${moonSvg(E,30)}</span>` : `<span class="ico off" aria-hidden="true">☾</span>`;
  const sub = isSun ? (c.up ? `${Math.round((now-c.from.t)/(c.to.t-c.from.t)*100)} % de la journée écoulée` : `Nuit de ${fmtDur(c.to.t-c.from.t)}`)
                    : E!=null ? `${phaseName(E, dayPhase(tk).ph)}, ≈ ${Math.round(illum(E)*100)} % éclairée` : "";
  const body = (x,y)=>`<circle class="halo" cx="${x}" cy="${y}" r="15"/>` + (E!=null
    ? `<g class="moon" transform="translate(${x-10} ${y-10}) scale(.5)">${moonDisc(E)}</g>`
    : `<circle class="disc" cx="${x}" cy="${y}" r="8"/>`);
  const [a,b] = c.up ? ["Depuis le lever","Avant le coucher"] : ["Depuis le coucher","Avant le lever"];
  const [y,m,d]=parts(tk), len=today.rise && today.set ? toMs(y,m,d,today.set)-toMs(y,m,d,today.rise) : 0;
  el.innerHTML = `${head}
    <div class="state">${ico}<div>${name} ${c.up?`levé${e}`:`couché${e}`}${sub?`<small>${sub}</small>`:""}</div></div>
    ${arcSvg(c,now,body)}
    <div class="duo">
      <div><span>${a}</span><b>${fmtDur(now-c.from.t)}</b><em>${atDay(c.from.t,now)}${mark(c.from)}</em></div>
      <div><span>${b}</span><b>${fmtDur(c.to.t-now)}</b><em>${atDay(c.to.t,now)}${mark(c.to)}</em></div>
    </div>
    ${isSun&&len>0?`<div class="astro-foot">Durée du jour aujourd'hui : <b>${fmtDur(len)}</b></div>`:""}`;
}

function lunation(now, a, b){
  const span=b.t-a.t, pos=t=>`${Math.min(100,Math.max(0,(t-a.t)/span*100)).toFixed(2)}%`;
  const inner=phaseList(a.t+1, b.t-1);
  const marks=[{code:"NM", t:a.t}, ...["FQ","FM","LQ"].map(code=>({code, t:inner.find(e=>e.code===code)?.t ?? a.t+span*PH_E[code]/360})), {code:"NM", t:b.t}];
  return `<div class="luna" role="img" aria-label="Cycle lunaire du ${dayMonth(a.t)} au ${dayMonth(b.t)}">
    <div class="luna-track"><i style="width:${pos(now)}"></i></div>
    ${marks.map(m=>`<div class="luna-mark" style="left:${pos(m.t)}" title="${PH_NAME[m.code]} : ${fmtWhen(m.t)}">${moonSvg(PH_E[m.code],14)}<span>${dayMonth(m.t)}</span></div>`).join("")}
    <div class="luna-now" style="left:${pos(now)}" title="Maintenant"></div>
  </div>`;
}

function renderPhase(){
  const el=document.getElementById("phase"), now=muNow(), E=skyState==="loading" ? null : elongation(now);
  if (E==null){ el.innerHTML=`<div class="phase-main"><div><h2>Phase de la Lune</h2><div class="next">${skyState==="loading"?"Chargement…":"Données indisponibles pour le moment."}</div></div></div>`; return; }
  const today=dayPhase(todayKey()).ph, lastNM=phaseEvent("NM",now,-1), nextNM=phaseEvent("NM",now,1);
  const tile=(label,p,dir)=> p ? `<div><span>${label}</span><b>${dir>0?"dans":"il y a"} ${fmtSpan(Math.abs(p.t-now))}</b><em>${fmtWhen(p.t)}${p.calc?" · calculé":""}</em></div>` : "";
  el.innerHTML = `
    <div class="phase-main">
      ${moonSvg(E,96)}
      <div>
        <h2>Phase de la Lune</h2>
        <div class="phase-name">${phaseName(E, today)}</div>
        <div class="bigh">≈ ${Math.round(illum(E)*100)}<small>%</small></div>
        <div class="next">éclairée · lune ${E<180?"croissante":"décroissante"}</div>
        ${today?`<div class="next">${PH_NAME[today.code]} aujourd'hui à <b>${today.time}</b>${today.calc?` ${CALC}`:""}</div>`:""}
      </div>
    </div>
    <div class="phase-side">
      ${lastNM&&nextNM ? lunation(now,lastNM,nextNM) : ""}
      <div class="quad">
        ${tile("Dernière nouvelle lune",lastNM,-1)}${tile("Prochaine pleine lune",phaseEvent("FM",now,1),1)}
        ${tile("Dernière pleine lune",phaseEvent("FM",now,-1),-1)}${tile("Prochaine nouvelle lune",nextNM,1)}
      </div>
    </div>`;
}
function renderSky(){ if (ARCHIVE) return; renderBody("sun"); renderBody("moon"); renderPhase(); }

/* ---------- Calendrier lunaire ---------- */
let calMonth = null; // "AAAA-MM" affiché ; null = mois en cours
function renderCal(){
  if (ARCHIVE) return;
  const k=calMonth||todayKey().slice(0,7), [y,m]=parts(k), tk=todayKey(), astro=skyState!=="loading";
  const n=new Date(Date.UTC(y,m,0)).getUTCDate(), lead=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7;
  const seasons=astro ? tideSeasons().byDay : {};
  document.getElementById("calTitle").innerHTML = `${MO[pad(m)][0].toUpperCase()+MO[pad(m)].slice(1)} ${y}<span>Calendrier lunaire${astro && !pub.phaseMonths.has(k) ? " · phases calculées" : ""}</span>`;
  let s=["lun.","mar.","mer.","jeu.","ven.","sam.","dim."].map(w=>`<div class="cal-wd">${w}</div>`).join("") + "<div></div>".repeat(lead);
  for (let d=1; d<=n; d++) {
    const key=`${k}-${pad(d)}`, {E,ph}=astro ? dayPhase(key) : {E:null}, tide=dayIndex[key]!=null;
    const what = E==null ? "" : `${phaseName(E,ph)}${ph?` à ${ph.time}`:`, ${Math.round(illum(E)*100)} %`}${seasons[key]==="VE"?" · vives-eaux":""}`;
    s += `<button class="cal-day${key===tk?" today":""}${seasons[key]==="VE"?" ve":""}${key===selected?" sel":""}" data-k="${key}"${tide?"":" disabled"} title="${d} ${MO[pad(m)]} : ${what}${tide?"":" (pas de prédictions de marées)"}">
      <span class="n">${d}</span>${E!=null?moonSvg(E,24):""}<span class="p">${ph?`${PH_SHORT[ph.code]}<i> ${ph.time}</i>`:""}</span></button>`;
  }
  document.getElementById("cal").innerHTML = s;
}

let skyFetch=0, skyStamp=null;
async function loadSky(){
  const res = await fetch("data/sun_moon.json",{cache:"no-cache"});
  if (!res.ok) throw new Error("HTTP "+res.status);
  const data = await res.json();
  skyFetch = Date.now();
  const stamp = JSON.stringify([data.sun,data.moon,data.phases]);
  if (stamp!==skyStamp){ skyStamp=stamp; buildSky(data); }
  skyState = "ok";
  renderAstro();
}
// Tout ce qui dépend du soleil et de la lune (panneaux, courbe, tableau, calendrier)
function renderAstro(){
  renderSky(); renderCal();
  if (days.length){ renderNow(); renderChart(); renderTable(); }
}

function syncControls(){
  document.querySelectorAll(".seg button").forEach(b=>b.setAttribute("aria-pressed", b.dataset.m===month));
  const ms=document.getElementById("monthSelect"); if (ms) ms.value=month;
  document.querySelectorAll(".chip").forEach(b=>b.setAttribute("aria-pressed", b.dataset.f===filter));
}
function select(key, scroll){
  selected=key; month=days[dayIndex[key]].month;
  syncControls(); renderChart(); renderTable(); renderCal();
  if (ARCHIVE) history.replaceState(null, "", `#${key}`);
  if (scroll) document.getElementById("chartPanel").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
}

document.querySelectorAll(".chip").forEach(b=>b.onclick=()=>{ filter=b.dataset.f; syncControls(); renderTable(); });
// Jour précédent / suivant, sans sortir des mois de la page
const step = n => { const pd=pageDays(), i=pd.findIndex(d=>d.key===selected); if (pd[i+n]) select(pd[i+n].key); };
document.getElementById("prev").onclick=()=>step(-1);
document.getElementById("next").onclick=()=>step(1);
// Archives : le jour est dans l'adresse (#AAAA-MM-JJ) ; la suivre si elle change
if (ARCHIVE) addEventListener("hashchange", ()=>{ const k=location.hash.slice(1); if (k!==selected && onPage(k)) select(k); });
const tbody=document.getElementById("tbody");
tbody.addEventListener("click",e=>{ const tr=e.target.closest("tr[data-k]"); if (tr) select(tr.dataset.k,true); });
tbody.addEventListener("keydown",e=>{ if (e.key==="Enter"||e.key===" "){ const tr=e.target.closest("tr[data-k]"); if (tr){ e.preventDefault(); select(tr.dataset.k,true);} } });

function renderMeta(){
  const months=pageMonths(), pd=pageDays(), f=pd[0], l=pd[pd.length-1];
  if (ARCHIVE) {
    const sel=document.getElementById("monthSelect");
    sel.innerHTML=months.map(m=>`<option value="${m}">${monthLabel(m,"long")}</option>`).join("");
    sel.onchange=()=>select(days.find(d=>d.month===sel.value).key);
    const [a,b]=[months[months.length-1],months[0]].map(m=>m && monthLabel(m,"long").toLowerCase());
    document.getElementById("period").textContent = !b ? "Aucun mois archivé" : a===b ? `Mois archivé : ${b}`
      : `Mois archivés : de ${a.slice(-4)===b.slice(-4) ? a.slice(0,-5) : a} à ${b}`;
  } else {
    const seg=document.querySelector(".seg"), years=new Set(months.map(m=>m.slice(0,4)));
    seg.innerHTML=months.map(m=>`<button id="m-${m}" data-m="${m}">${monthLabel(m, years.size>1)}</button>`).join("");
    seg.querySelectorAll("button").forEach(b=>b.onclick=()=>{ month=b.dataset.m; syncControls(); renderTable(); });
    document.getElementById("archiveLink").hidden = !days.some(d=>d.month<todayKey().slice(0,7));
    document.getElementById("period").textContent = f ? `Prédictions du ${f.d} ${MO[pad(f.m)]} au ${longDate(l)}` : "Prédictions";
  }
  syncControls();
  const fmt = iso => iso ? new Date(iso).toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric",timeZone:"Indian/Mauritius"}) : "—";
  document.getElementById("status").textContent = `Données du ${fmt(meta.updated_at)} · vérifiées le ${fmt(meta.checked_at)}${navigator.onLine===false?" · hors ligne":""}`;
  if (ARCHIVE) return;
  // Alerte quand la période publiée touche à sa fin
  const banner=document.getElementById("banner");
  const last=days[days.length-1], left = last ? Math.ceil((last.start+DAY-muNow())/DAY) : 0;
  if (!last || left<=0){ banner.hidden=false; banner.innerHTML="<b>Plus de prédictions disponibles.</b> Météo Maurice n'a pas encore publié la période suivante ; la mise à jour se fera automatiquement dès sa parution."; }
  else if (left<=5){ banner.hidden=false; banner.innerHTML=`<b>Plus que ${left} jour${left>1?"s":""} de prédictions.</b> La période suivante sera ajoutée automatiquement dès sa publication par Météo Maurice.`; }
  else banner.hidden=true;
}

let lastFetch=0, lastStamp=null;
async function loadData(){
  const res = await fetch("data/tides.json",{cache:"no-cache"});
  if (!res.ok) throw new Error("HTTP "+res.status);
  const data = await res.json();
  lastFetch = Date.now();
  const stamp = JSON.stringify(data.months);
  meta = data;
  if (stamp===lastStamp){ renderMeta(); return; }
  lastStamp = stamp;
  build(data.months||{});
  seasonsCache = null;
  if (!days.length) throw new Error("vide");
  renderMeta();
  const pd=pageDays(), tk=todayKey(), hash=location.hash.slice(1);
  if (!pd.length) { // archives encore vides
    document.getElementById("chartPanel").hidden = true;
    document.getElementById("count").textContent = "Aucun mois archivé pour le moment : les mois passés apparaîtront ici.";
    return;
  }
  select(onPage(selected) ? selected : ARCHIVE ? (onPage(hash) ? hash : pd.find(d=>d.month===pageMonths()[0]).key) : onPage(tk) ? tk : pd[0].key);
  renderNow();
}

loadData().catch(err=>{
  const b=document.getElementById("banner"); b.hidden=false;
  b.innerHTML="<b>Impossible de charger les marées.</b> Vérifiez la connexion puis rouvrez l'application.";
  console.error(err);
});
renderSky(); renderCal();
loadSky().catch(err=>{ // sans les données de Météo Maurice, tout est calculé
  if (skyState!=="ok"){ skyState="error"; renderAstro(); }
  console.error(err);
});
if (!ARCHIVE) {
  document.getElementById("cal").addEventListener("click",e=>{
    const b=e.target.closest("button[data-k]"), k=b && !b.disabled && b.dataset.k;
    if (k && onPage(k)) select(k,true);
    else if (k && k.slice(0,7)<todayKey().slice(0,7)) location.href=`archive.html#${k}`; // mois passé : archives
  });
  for (const [id,n] of [["calPrev",-1],["calNext",1]])
    document.getElementById(id).onclick=()=>{ calMonth=nextMonth(calMonth||todayKey().slice(0,7), n); renderCal(); };
}
// Chaque minute, et au retour dans l'application : temps réel ; au changement de jour, tableau et calendrier aussi
let shownDay=todayKey();
function tick(){
  const newDay=todayKey()!==shownDay; shownDay=todayKey();
  if (newDay && days.length && !ARCHIVE) {
    renderMeta();
    const tk=todayKey(), pd=pageDays();
    if (!onPage(selected) || !pageMonths().includes(month)) select(onPage(tk) ? tk : pd[0].key);
  }
  if (days.length){ renderNow(); renderChart(); if (newDay) renderTable(); }
  renderSky(); if (newDay) renderCal();
}
document.addEventListener("visibilitychange",()=>{
  if (document.visibilityState!=="visible") return;
  tick();
  if (Date.now()-skyFetch > 6*36e5) loadSky().catch(()=>{});
  if (days.length && Date.now()-lastFetch > 6*36e5) loadData().catch(()=>{});
});
addEventListener("online",()=>{ loadData().catch(()=>{}); loadSky().catch(()=>{}); });
addEventListener("resize",()=>{clearTimeout(window._rz);window._rz=setTimeout(()=>days.length&&renderChart(),150);});
setInterval(tick, 60000);

if ("serviceWorker" in navigator) {
  addEventListener("load",()=>navigator.serviceWorker.register("sw.js").then(r=>r.update()).catch(()=>{}));
}
