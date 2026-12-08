(() => {
"use strict";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const eur = e => e.toLocaleString("da-DK",{minimumFractionDigits:2,maximumFractionDigits:2}) + " EUR";
const kr = v => v.toLocaleString("da-DK",{minimumFractionDigits:v%1?2:0,maximumFractionDigits:2}) + " kr.";
const MDR = ["jan.","feb.","mar.","apr.","maj","jun.","jul.","aug.","sep.","okt.","nov.","dec."];
const UGEDAGE = ["Mandag","Tirsdag","Onsdag","Torsdag","Fredag","Lørdag","Søndag"];
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const V_KEY = "demo-valgt", D_KEY = "demo-data";
// Data der gemmes på telefonen i demoen.
let data = store.get(D_KEY, null) || { favs: {}, egne: [], kurv: {}, t: 0 };
data.kurv = data.kurv || {};
let favs = data.favs, egne = data.egne;
function gemData() {
  data.favs = favs; data.egne = egne; data.t = Date.now();
  store.set(D_KEY, data); planlaegPush();
}
let uger = [];
const ugeCache = {};
let plan = null;
let cur = 0;

const slugify = s => s.toLowerCase().replace(/æ/g,"ae").replace(/ø/g,"o").replace(/å/g,"aa").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const datoTxt = d => d ? `${d.getDate()}. ${MDR[d.getMonth()]}` : "";
const visMsg = t => { $("msg").textContent = t; $("msg").hidden = !t; };

/* ---------- planer ---------- */
function ugePlan(u) {
  const [y, m, d] = u.start.split("-").map(Number);
  const start = new Date(y, m - 1, d);
  const dage = u.D.map((x, i) => {
    const dt = new Date(start); dt.setDate(dt.getDate() + i);
    return { ...x, dato: dt, ugeId: u.id, ugeKort: u.kort, K: u.K, butikker: butikkerFor(x, u.S) };
  });
  return { id: "uge:" + u.id, egen: false, titel: u.titel, kort: u.kort, periode: u.periode, lede: u.lede,
    indkobNote: u.indkob_note, kilder: u.kilder, note: u.note, K: u.K, S: u.S, dage, T: u.T, B: u.B };
}
function butikkerFor(dish, S) {
  const b = {};
  dish.i.forEach(i => { if (i[1] && S[i[1]]) b[i[1]] = S[i[1]]; });
  return b;
}
function egenPlan(e) {
  const S = {}; let K = 7.46;
  const dage = e.dage.map((r, i) => r ? { ...r, k: UGEDAGE[i].slice(0, 3), d: UGEDAGE[i], dato: null } : null);
  dage.forEach(r => { if (r) { Object.assign(S, r.butikker || {}); K = r.K || K; } });
  // indkøbsliste ud fra ingredienserne, samlet pr. butik
  const pr = {}, basis = [];
  dage.forEach(r => {
    if (!r) return;
    r.i.forEach(i => {
      const note = `${r.d}, ${r.n}`;
      if (i[1] && S[i[1]]) (pr[i[1]] = pr[i[1]] || []).push([i[0], note, null, null, i[2], r.ugeKort]);
      else basis.push(`${i[0]} (${r.d})`);
    });
  });
  const keys = Object.keys(pr);
  const dk = keys.filter(k => !S[k].de), de = keys.filter(k => S[k].de);
  const T = [];
  if (dk.length) T.push({ h: "Danske butikker", x: "Tilbuddene er fra den uge, retten blev gemt. Tjek ugens aviser, før du handler.", s: dk.map(k => [k, pr[k]]) });
  if (de.length) T.push({ h: "Handewitt", x: "Tilbuddene er fra den uge, retten blev gemt. Tjek ugens tilbud, før du handler.", s: de.map(k => [k, pr[k]]) });
  return { id: "egen:" + e.id, egen: true, titel: e.navn, kort: e.navn, periode: "Egen madplan",
    lede: "Din egen madplan sat sammen af favoritter og ugeretter. Priser og tilbud er fra den uge, hver ret kommer fra.",
    indkobNote: "Indkøbslisten er samlet pr. butik ud fra opskrifterne. Tilbuddene kan være udløbet, så tjek ugens aviser.",
    kilder: [...new Set(dage.filter(Boolean).map(r => r.ugeKort ? "Retter fra " + r.ugeKort.toLowerCase() : "Egne retter"))],
    note: "Næringsværdierne er omtrentlige tabelværdier pr. 100 g rå vare.", K, S, dage, T, B: basis };
}

async function hentUge(id) {
  if (ugeCache[id]) return ugeCache[id];
  const r = await fetch(`data/uger/${encodeURIComponent(id)}.json`, { cache: "no-cache" });
  if (!r.ok) throw new Error("Kunne ikke hente " + id);
  return (ugeCache[id] = await r.json());
}

async function vaelg(v, skift = true) {
  try {
    if (v.startsWith("egen:")) {
      const e = egne.find(x => "egen:" + x.id === v);
      if (!e) throw new Error("Planen findes ikke længere");
      plan = egenPlan(e);
    } else {
      const id = v.startsWith("uge:") ? v.slice(4) : (uger[0] && uger[0].id);
      const u = uger.find(x => x.id === id) || {};
      const vv = data.butikker || "alle";
      const fil = (u.varianter && u.varianter[vv]) || (u.varianter && u.varianter.alle) || id;
      plan = ugePlan(await hentUge(fil));
      plan.valg = "uge:" + id;
      plan.variantMangler = vv !== "alle" && !(u.varianter && u.varianter[vv]);
    }
    plan.valg = plan.valg || plan.id;
    store.set(V_KEY, plan.valg);
    visMsg("");
  } catch (err) {
    visMsg("Planen kunne ikke hentes. Tjek forbindelsen og prøv igen.");
    return;
  }
  cur = idagIndex();
  fyldValg();
  tegnAlt();
  if (skift) route();
}

/* ---------- visning ---------- */
const dkk = (x, K) => x[2] != null ? x[2] : (x[3] != null ? Math.round(x[3] * K * 100) / 100 : 0);
const prisTxt = (s, p, K) => !p ? "" : s.de ? `${eur(p[0])} ${p[1]} (ca. ${kr(Math.round(p[0] * K * 100) / 100)})` : `${kr(p[0])} ${p[1]}`;
const offer = (i, S, K) => {
  if (!i[1] || !S[i[1]]) return `<span class="off n">Normalpris, basisvare</span>`;
  const s = S[i[1]];
  return `<span class="off${s.de ? " de" : ""}">${esc(s.n)}, ${esc(s.a)}. ${esc(prisTxt(s, i[2], K))}, ${esc(s.g)}</span>`;
};
const favId = r => (r.ugeId || "egen") + ":" + slugify(r.n);
const heartSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>';

function opskrift(r, medHjerte) {
  const S = r.butikker || {};
  const fid = favId(r), er = !!favs[fid];
  const dag = r.d ? `<b>${esc(r.d)}${r.dato ? " " + datoTxt(r.dato) : ""}</b> · ` : (r.ugeKort ? `<b>Fra ${esc(r.ugeKort.toLowerCase())}</b> · ` : "");
  return `<article class="card"><div class="ctop"><div><div class="meta">${dag}${r.t} minutter · 5 portioner</div><h3>${esc(r.n)}</h3></div>${medHjerte ? `<button class="heart" type="button" data-fav="${esc(fid)}" aria-pressed="${er}" aria-label="${er ? "Fjern fra favoritter" : "Gem som favorit"}">${heartSvg}</button>` : ""}</div>
  <div class="chips"><span>${r.kc} kcal</span><span class="p">${r.p} g protein</span><span>${r.f} g fedt</span><span>${r.c} g kulhydrat</span></div>
  <h4>Ingredienser</h4><ul class="ing">${r.i.map(i => `<li>${esc(i[0])}${offer(i, S, r.K || 7.46)}</li>`).join("")}</ul>
  <h4>Sådan gør du</h4><ol class="steps">${r.s.map(s => `<li><span>${esc(s)}</span></li>`).join("")}</ol></article>`;
}

function tegnOversigt() {
  const p = plan, K = p.K, dage = p.dage.filter(Boolean);
  $("titel").textContent = p.egen ? "Madplanen" : p.titel.replace(/, kun Tyskland$/, "");
  const bv = data.butikker || "alle";
  $("butikker").hidden = p.egen;
  document.querySelectorAll("#butikvalg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.butik === bv)));
  $("butiknote").textContent = p.variantMangler ? "Denne uge findes kun med alle butikker, så den vises her." : "";
  $("periode").textContent = p.periode;
  $("lede").textContent = p.lede;
  const avg = k => dage.length ? Math.round(dage.reduce((a, x) => a + x[k], 0) / dage.length) : 0;
  let figs;
  if (p.egen) {
    figs = [[String(dage.length), "retter i planen"], [avg("kc") + " kcal", "i snit pr. portion"], [avg("p") + " g", "protein i snit pr. portion"]];
  } else {
    const all = p.T.flatMap(t => t.s.flatMap(([k, v]) => v.map(x => ({ k, x }))));
    const tot = all.reduce((a, o) => a + dkk(o.x, K), 0);
    const de = all.filter(o => p.S[o.k] && p.S[o.k].de);
    figs = [[kr(Math.round(tot)), "tilbudsvarer i alt"], [kr(Math.round(tot / 35)), "pr. portion uden basisvarer"],
      de.length === all.length ? [eur(de.reduce((a, o) => a + (o.x[3] || 0), 0)), "i euro, alt købes i Handewitt"] :
      [kr(Math.round(de.reduce((a, o) => a + dkk(o.x, K), 0))), `heraf i Handewitt (${eur(de.reduce((a, o) => a + (o.x[3] || 0), 0))})`],
      [avg("kc") + " kcal", `og ${avg("p")} g protein pr. portion`]];
  }
  $("figs").innerHTML = figs.map(f => `<div><b>${esc(f[0])}</b><span>${esc(f[1])}</span></div>`).join("");
  const MAX = 650, lo = 550, hi = 600;
  $("week").style.gridTemplateColumns = `repeat(${Math.max(p.dage.length, 1)},minmax(0,1fr))`;
  $("week").innerHTML = p.dage.map((x, i) => {
    const target = `<div class="target" style="bottom:${lo / MAX * 100}%;height:${(hi - lo) / MAX * 100}%"></div>`;
    if (!x) return `<div class="col empty"><div class="plot">${target}</div><div class="day">${esc(UGEDAGE[i].slice(0, 3))}</div></div>`;
    const pk = x.p * 4, ck = x.c * 4, fk = x.f * 9, sum = pk + ck + fk, h = Math.min(x.kc / MAX * 100, 100);
    return `<a class="col" href="#tilberedning-${i + 1}" aria-label="${esc(x.d)}, ${x.kc} kcal"><div class="plot">${target}<div style="height:${h}%;display:flex;justify-content:center;width:100%;position:relative"><div class="kc">${x.kc}</div><div class="bars"><i style="height:${pk / sum * 100}%;background:#5fbf7f"></i><i style="height:${ck / sum * 100}%;background:var(--grain)"></i><i style="height:${fk / sum * 100}%;background:var(--car)"></i></div></div></div><div class="day">${esc(x.k)}</div></a>`;
  }).join("");
  $("dishes").innerHTML = p.dage.map((x, i) => !x ? "" :
    `<a class="row" href="#tilberedning-${i + 1}"><span><b>${esc(x.k)}</b><small>${datoTxt(x.dato)}</small></span><span>${esc(x.n)}<small>${x.t} min · ${x.p} g protein${favs[favId(x)] ? " · favorit" : ""}</small></span><span class="r">${x.kc} kcal<span class="go" aria-hidden="true">›</span></span></a>`).join("");
  $("indkobnote").textContent = p.indkobNote || "";
  const tripTot = t => t.s.reduce((a, [k, v]) => a + v.reduce((b, x) => b + dkk(x, K), 0), 0);
  $("tripsum").innerHTML = p.T.map(t => `<a class="row two" href="#indkob"><span>${esc(t.h)}<small>${esc(t.s.map(([k]) => p.S[k].n + " " + p.S[k].a.split(" ").slice(-1)[0]).join(", "))}</small></span><span class="r">${p.egen ? "" : "ca. " + kr(Math.round(tripTot(t)))}<span class="go" aria-hidden="true">›</span></span></a>`).join("");
  $("noter").innerHTML = `<p>Planen bygger på disse tilbud.</p><ul>${(p.kilder || []).map(k => `<li>${esc(k)}</li>`).join("")}</ul><p>${esc(p.note || "")}</p>`;
}

const kurv = () => (data.kurv[plan.id] = data.kurv[plan.id] || {});
function tegnIndkob() {
  const p = plan, K = p.K, st = kurv();
  const pr = x => x[3] != null ? `${eur(x[3])}<small>ca. ${kr(dkk(x, K))}</small>` : x[2] != null ? kr(x[2]) : "";
  $("trips").innerHTML = p.T.length ? p.T.map((t, ti) => `<div class="trip"><h3>${esc(t.h)}</h3><p class="sub" style="margin:0">${esc(t.x)}</p><div class="stores">${t.s.map(([k, v], si) => {
    const s = p.S[k];
    const sum = v.reduce((a, x) => a + dkk(x, K), 0), se = v.reduce((a, x) => a + (x[3] || 0), 0);
    return `<div class="store${s.de ? " de" : ""}"><header><b>${esc(s.n)}${s.de ? " (Tyskland)" : ""}</b><span>${esc(s.a)}</span><em>${esc(s.g)}</em></header>${v.map((x, vi) => {
      const id = `c${ti}-${si}-${vi}`;
      const note = p.egen && x[4] ? `${x[1]}. Tilbud ${prisTxt(s, x[4], K)} i ${String(x[5] || "").toLowerCase()}` : x[1];
      return `<label class="item${st[id] ? " done" : ""}" for="${id}"><input type="checkbox" id="${id}"${st[id] ? " checked" : ""}><span><span class="n">${esc(x[0])}</span><small>${esc(note)}</small></span><span class="pr">${pr(x)}</span></label>`;
    }).join("")}${p.egen ? "" : `<div class="sum"><span>I alt</span><span class="pr">${s.de ? eur(se) + " (ca. " + kr(Math.round(sum * 100) / 100) + ")" : kr(sum)}</span></div>`}</div>`;
  }).join("")}</div></div>`).join("") : `<p class="none">Planen har ingen tilbudsvarer.</p>`;
  if (p.egen) $("total").innerHTML = "";
  else {
    const tot = p.T.reduce((a, t) => a + t.s.reduce((b, [, v]) => b + v.reduce((c, x) => c + dkk(x, K), 0), 0), 0);
    $("total").innerHTML = `<span>Alle tilbudsvarer</span><span style="white-space:nowrap">ca. ${kr(Math.round(tot * 100) / 100)}</span>`;
  }
  $("basisbox").hidden = !p.B.length;
  $("basis").innerHTML = p.B.map(b => `<li>${esc(b)}</li>`).join("");
  prog();
}
function prog() {
  const boxes = [...document.querySelectorAll("#trips input")];
  const n = boxes.filter(b => b.checked).length;
  $("progt").textContent = `${n} af ${boxes.length} varer i kurven`;
  if (plan.egen) $("progk").textContent = n === boxes.length && n ? "Alt er købt" : "";
  else {
    const left = boxes.filter(b => !b.checked).reduce((a, b) => { const [ti, si, vi] = b.id.slice(1).split("-").map(Number); return a + dkk(plan.T[ti].s[si][1][vi], plan.K); }, 0);
    $("progk").textContent = n === boxes.length ? "Alt er købt" : `mangler ca. ${kr(Math.round(left))}`;
  }
  $("progm").style.width = (boxes.length ? n / boxes.length * 100 : 0) + "%";
}

function idagIndex() {
  const n = new Date();
  if (plan.egen) { const i = (n.getDay() + 6) % 7; return plan.dage[i] ? i : Math.max(0, plan.dage.findIndex(Boolean)); }
  const i = plan.dage.findIndex(d => d && d.dato && d.dato.toDateString() === n.toDateString());
  return i >= 0 ? i : 0;
}
function tegnDage() {
  $("days").innerHTML = plan.dage.map((x, i) => x ? `<button type="button" data-i="${i}" aria-pressed="false">${esc(x.k)}<small>${x.dato ? datoTxt(x.dato) : esc(x.n.split(" ")[0])}</small></button>` : "").join("");
}
function visDag(i) {
  if (!plan.dage[i]) i = Math.max(0, plan.dage.findIndex(Boolean));
  cur = i;
  const r = plan.dage[i];
  $("recipe").innerHTML = r ? opskrift(r, true) : `<p class="none">Planen har ingen retter endnu.</p>`;
  document.querySelectorAll("#days button").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.i === i)));
  const b = document.querySelector(`#days button[data-i="${i}"]`); if (b) b.scrollIntoView({ block: "nearest", inline: "nearest" });
  const idx = plan.dage.map((x, j) => x ? j : -1).filter(j => j >= 0);
  const pos = idx.indexOf(i);
  $("prev").disabled = pos <= 0; $("next").disabled = pos < 0 || pos >= idx.length - 1;
  $("prev").dataset.to = idx[pos - 1] ?? ""; $("next").dataset.to = idx[pos + 1] ?? "";
}

/* ---------- favoritter og egne planer ---------- */
function gemFav(fid) {
  if (favs[fid]) delete favs[fid];
  else {
    const r = plan.dage.find(x => x && favId(x) === fid) || Object.values(favs).find(x => favId(x) === fid);
    if (!r) return;
    const { dato, d, k, ...ret } = r;
    favs[fid] = { ...ret, gemt: new Date().toISOString().slice(0, 10) };
  }
  gemData();
  document.querySelectorAll(`[data-fav="${CSS.escape(fid)}"]`).forEach(b => { const er = !!favs[fid]; b.setAttribute("aria-pressed", er); b.setAttribute("aria-label", er ? "Fjern fra favoritter" : "Gem som favorit"); });
  tegnFav(); tegnOversigt();
}
function tegnFav() {
  const list = Object.entries(favs).sort((a, b) => a[1].n.localeCompare(b[1].n, "da"));
  $("favliste").innerHTML = list.length ? list.map(([fid, r]) => `<details class="fav"><summary><span><b>${esc(r.n)}</b><small>${r.kc} kcal · ${r.p} g protein · ${esc(r.ugeKort ? "fra " + r.ugeKort.toLowerCase() : "egen ret")}</small></span><span class="go" aria-hidden="true">›</span></summary>${opskrift(r, true)}</details>`).join("") : "";
  $("favliste").classList.toggle("none", !list.length);
  if (!list.length) $("favliste").textContent = "Ingen favoritter endnu. Tryk på hjertet ved en opskrift under Tilberedning.";
  $("egneliste").innerHTML = egne.map(e => `<div class="row two"><span><b>${esc(e.navn)}</b><small>${e.dage.filter(Boolean).length} retter</small></span><span class="r"><button class="btn sm" type="button" data-vis="${esc(e.id)}">Vis</button> <button class="btn sm" type="button" data-ret="${esc(e.id)}">Ret</button> <button class="btn sm warn" type="button" data-slet="${esc(e.id)}">Slet</button></span></div>`).join("");
}
let redigerer = null;
function aabnEditor(e, fraUge) {
  redigerer = e ? e.id : null;
  $("edtitel").textContent = e ? "Ret madplan" : "Ny madplan";
  $("ednavn").value = e ? e.navn : (fraUge && plan && !plan.egen ? "Min " + plan.kort.toLowerCase() : "");
  const valg = [];
  Object.entries(favs).forEach(([fid, r]) => valg.push({ v: "f:" + fid, t: r.n, g: "Favoritter", r }));
  if (plan && !plan.egen) plan.dage.forEach((r, i) => { if (r && !favs[favId(r)]) valg.push({ v: "u:" + i, t: r.n, g: plan.kort, r }); });
  editorValg = valg;
  const groups = [...new Set(valg.map(x => x.g))];
  const forvalgt = i => {
    if (e && e.dage[i]) { const m = valg.find(x => favId(x.r) === favId(e.dage[i])); return m ? m.v : "x:" + i; }
    if (fraUge && plan && !plan.egen) {
      const r = plan.dage.find(x => x && x.dato && (x.dato.getDay() + 6) % 7 === i);
      if (r) { const m = valg.find(x => favId(x.r) === favId(r)); return m ? m.v : ""; }
    }
    return "";
  };
  $("eddage").innerHTML = UGEDAGE.map((dag, i) => {
    const sel = forvalgt(i);
    const egenOpt = e && e.dage[i] && sel === "x:" + i ? `<option value="x:${i}" selected>${esc(e.dage[i].n)}</option>` : "";
    return `<label class="drow"><span>${dag}</span><select data-dag="${i}"><option value="">Ingen ret</option>${egenOpt}${groups.map(g => `<optgroup label="${esc(g)}">${valg.filter(x => x.g === g).map(x => `<option value="${esc(x.v)}"${x.v === sel ? " selected" : ""}>${esc(x.t)} (${x.r.kc} kcal)</option>`).join("")}</optgroup>`).join("")}</select></label>`;
  }).join("");
  $("editor").hidden = false;
  $("ednavn").focus();
  $("editor").scrollIntoView({ block: "start", behavior: "smooth" });
}
let editorValg = [];
function gemEditor(ev) {
  ev.preventDefault();
  const navn = $("ednavn").value.trim();
  if (!navn) return;
  const gammel = egne.find(x => x.id === redigerer);
  const dage = [...document.querySelectorAll("#eddage select")].map(s => {
    const v = s.value; if (!v) return null;
    if (v.startsWith("x:")) return gammel ? gammel.dage[+v.slice(2)] : null;
    const m = editorValg.find(x => x.v === v); if (!m) return null;
    const { dato, d, k, ...ret } = m.r; return ret;
  });
  if (gammel) { gammel.navn = navn; gammel.dage = dage; }
  else egne.push({ id: Date.now().toString(36), navn, dage });
  gemData();
  const id = gammel ? gammel.id : egne[egne.length - 1].id;
  $("editor").hidden = true; redigerer = null;
  tegnFav();
  location.hash = "oversigt";
  vaelg("egen:" + id);
}

function fyldValg() {
  $("planvalg").innerHTML = `<optgroup label="Ugeplaner">${uger.map(u => `<option value="uge:${esc(u.id)}">${esc(u.kort)}</option>`).join("")}</optgroup>${egne.length ? `<optgroup label="Mine madplaner">${egne.map(e => `<option value="egen:${esc(e.id)}">${esc(e.navn)}</option>`).join("")}</optgroup>` : ""}`;
  if (plan) $("planvalg").value = plan.valg;
}
function tegnAlt() { tegnOversigt(); tegnIndkob(); tegnDage(); visDag(cur); tegnFav(); document.title = plan.egen ? plan.titel + " · Madplanen" : plan.titel; }

/* ---------- navigation ---------- */
const VIEWS = ["oversigt", "indkob", "tilberedning", "favoritter"];
function route() {
  const h = location.hash.slice(1);
  let v = VIEWS.includes(h) ? h : "oversigt";
  if (h.startsWith("tilberedning-")) { v = "tilberedning"; const n = parseInt(h.slice(13), 10); if (n >= 1 && plan) visDag(n - 1); }
  document.querySelectorAll("[data-view]").forEach(s => s.hidden = s.dataset.view !== v);
  document.querySelectorAll(".tabs a").forEach(a => a.dataset.tab === v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  window.scrollTo(0, 0);
}

/* ---------- hændelser ---------- */
$("planvalg").addEventListener("change", e => vaelg(e.target.value, false));
$("days").addEventListener("click", e => { const b = e.target.closest("button"); if (b) location.hash = "tilberedning-" + (+b.dataset.i + 1); });
$("prev").addEventListener("click", e => { if (e.target.dataset.to !== "") location.hash = "tilberedning-" + (+e.target.dataset.to + 1); });
$("next").addEventListener("click", e => { if (e.target.dataset.to !== "") location.hash = "tilberedning-" + (+e.target.dataset.to + 1); });
document.addEventListener("click", e => {
  const h = e.target.closest("[data-fav]"); if (h) { e.preventDefault(); gemFav(h.dataset.fav); return; }
  const vis = e.target.closest("[data-vis]"); if (vis) { location.hash = "oversigt"; vaelg("egen:" + vis.dataset.vis); return; }
  const ret = e.target.closest("[data-ret]"); if (ret) { aabnEditor(egne.find(x => x.id === ret.dataset.ret)); return; }
  const sl = e.target.closest("[data-slet]");
  if (sl) {
    if (sl.dataset.sikker !== "1") { sl.dataset.sikker = "1"; sl.textContent = "Tryk igen"; setTimeout(() => { sl.dataset.sikker = ""; sl.textContent = "Slet"; }, 3000); return; }
    const id = sl.dataset.slet;
    egne = egne.filter(x => x.id !== id); delete data.kurv["egen:" + id]; gemData();
    if (plan && plan.valg === "egen:" + id) vaelg("uge:" + (uger[0] && uger[0].id), false);
    else { fyldValg(); tegnFav(); }
  }
});
$("trips").addEventListener("change", e => {
  const c = e.target; if (c.type !== "checkbox") return;
  const st = kurv(); if (c.checked) st[c.id] = true; else delete st[c.id]; gemData();
  c.closest(".item").classList.toggle("done", c.checked); prog();
});
$("reset").addEventListener("click", () => { data.kurv[plan.id] = {}; gemData(); tegnIndkob(); });
$("nyplan").addEventListener("click", () => aabnEditor(null, false));
$("nyfrauge").addEventListener("click", () => aabnEditor(null, true));
$("edannuller").addEventListener("click", () => { $("editor").hidden = true; redigerer = null; });
$("editor").addEventListener("submit", gemEditor);
$("butikvalg").addEventListener("click", e => {
  const b = e.target.closest("button[data-butik]"); if (!b || b.dataset.butik === (data.butikker || "alle")) return;
  data.butikker = b.dataset.butik; gemData(); vaelg(plan.valg, false);
});
window.addEventListener("hashchange", route);

/* ---------- start ---------- */
async function startApp() {
  try {
    const r = await fetch("data/uger.json", { cache: "no-cache" });
    uger = await r.json();
  } catch (err) { uger = []; }
  if (!uger.length && !egne.length) { visMsg("Der er ingen madplaner endnu. Tjek forbindelsen og prøv igen."); route(); return; }
  const valgt = store.get(V_KEY, "");
  // en ny ugeplan vises altid først, når den kommer
  const nyeste = uger[0] ? "uge:" + uger[0].id : "";
  const sidstNyeste = store.get("demo-sidst-nyeste", "");
  let start = valgt && (valgt.startsWith("egen:") ? egne.some(e => "egen:" + e.id === valgt) : uger.some(u => "uge:" + u.id === valgt)) ? valgt : nyeste;
  if (nyeste && nyeste !== sidstNyeste) { start = nyeste; store.set("demo-sidst-nyeste", nyeste); }
  await vaelg(start || ("egen:" + egne[0].id));
  route();
}

/* ---------- demo ---------- */
function planlaegPush() {}
startApp();

if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
})();
