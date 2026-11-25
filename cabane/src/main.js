// Sous-bois : boucle de jeu, interactions, survie, construction, sauvegarde, interface.
import * as THREE from "three";
import { Colliders } from "./physics.js";
import { Forest, HALF } from "./world.js";
import { Construction, PIECES, RES_NAMES, RES_ONE } from "./build.js";
import { Atmosphere, DAY_SECONDS } from "./sky.js";
import { Player } from "./player.js";
import { Input } from "./input.js";
import { Sounds } from "./audio.js";
import { vegUniforms, Builder, UV, V, tint } from "./trees.js";

const $ = (id) => document.getElementById(id);
const SAVE_KEY = "sousbois-v1";
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// Au-delà de la zone des ombres calculées, le soleil reste en grande partie arrêté par le feuillage :
// on assombrit la lumière directe (sinon les troncs lointains brillent comme en plein champ).
{
  const c = THREE.ShaderChunk.shadowmap_pars_fragment;
  const i = c.indexOf("float getShadow(");
  const j = c.indexOf("return mix( 1.0, shadow, shadowIntensity );", i);
  if (i >= 0 && j > i) THREE.ShaderChunk.shadowmap_pars_fragment = c.slice(0, j) + "float sEdge = min(min(shadowCoord.x, 1.0 - shadowCoord.x), min(shadowCoord.y, 1.0 - shadowCoord.y));\n\t\tshadow = mix(0.38, shadow, smoothstep(0.0, 0.12, sEdge));\n\t\t" + c.slice(j);
}

// ---------- Qualité ----------
const PRESETS = {
  rapide:    { pr: 1.0, atlas: 0.5, groundTex: 512, groundSeg: 120, shadowMap: 1024, shadowBox: 26, lod0: 14, lod1: 40, cover: 3200, herb: 2200, fern: 900, shrub: 170, litter: 500, young: 80, sticks: 110, stones: 60, mush: 30, underR: 22, fog: 0.022, rain: 1200, a2c: false, msaa: false },
  equilibre: { pr: 1.5, atlas: 1, groundTex: 1024, groundSeg: 184, shadowMap: 2048, shadowBox: 32, lod0: 20, lod1: 55, cover: 5200, herb: 3600, fern: 1600, shrub: 240, litter: 1100, young: 130, sticks: 130, stones: 70, mush: 40, underR: 28, fog: 0.019, rain: 2500, a2c: true, msaa: true },
  beau:      { pr: 2.0, atlas: 1, groundTex: 1024, groundSeg: 192, shadowMap: 4096, shadowBox: 38, lod0: 30, lod1: 70, cover: 9000, herb: 6000, fern: 2300, shrub: 300, litter: 1800, young: 170, sticks: 140, stones: 75, mush: 45, underR: 36, fog: 0.016, rain: 4000, a2c: true, msaa: true },
};
const touch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
if (touch) document.body.classList.add("touch");
const urlQ = new URLSearchParams(location.search).get("q");
let qName = store.get("sousbois-q") || urlQ || (touch ? "equilibre" : "beau");
if (!PRESETS[qName]) qName = "equilibre";
$("quality").value = qName; $("pQuality").value = qName;
const Q = { ...PRESETS[qName] };
for (const el of [$("quality"), $("pQuality")]) el.addEventListener("change", (e) => {
  store.set("sousbois-q", e.target.value);
  if (G.started) saveGame();
  location.reload();
});

// ---------- Rendu ----------
const canvas = $("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.msaa, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pr));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(touch ? 74 : 70, innerWidth / innerHeight, 0.05, 420);
scene.add(camera);
let pr = Math.min(devicePixelRatio, Q.pr);
addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const colliders = new Colliders();
const forest = new Forest(renderer, scene, colliders, Q);
const atmo = new Atmosphere(renderer, scene, Q);
const input = new Input(canvas, $("joy"), $("knob"));
const sounds = new Sounds();
let build, player;

// ---------- État de la partie ----------
const RES = Object.keys(RES_NAMES);
const G = {
  started: false, paused: true, mode: "survie",
  inv: { branches: 0, rondins: 0, planches: 0, feuillage: 0, pierres: 0 },
  tools: { hache: false, torche: false }, tool: "main",
  stats: { sante: 100, faim: 100, soif: 100, chaleur: 90, energie: 100 },
  hour: 9, day: 1, spawn: null, building: false, removing: false, undo: [], felled: [],
};
const creative = () => G.mode === "creatif";

// ---------- Objets tenus en main (hache, torche) ----------
const hand = new THREE.Group();
camera.add(hand);
hand.position.set(0.32, -0.3, -0.55);
const handItems = {};
{
  const b = new Builder();
  b.tube([V(0, -0.28, 0), V(0.005, 0, 0), V(0, 0.2, 0)], [0.018, 0.017, 0.016], 6, UV.beechBark, tint(0xb8a890), 0.6);
  const axe = new THREE.Group();
  const handle = new THREE.Mesh(b.build(), null);
  axe.add(handle);
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.06, 0), null);
  head.scale.set(1.6, 0.8, 0.5); head.position.set(0.06, 0.17, 0);
  axe.add(head);
  const lash = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 5, 10), new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 1 }));
  lash.rotation.x = Math.PI / 2; lash.position.y = 0.16; axe.add(lash);
  axe.rotation.set(0.25, -0.3, 0.35);
  handItems.hache = axe;
  const tb = new Builder();
  tb.tube([V(0, -0.3, 0), V(0, 0.12, 0)], [0.022, 0.02], 6, UV.oakBark, tint(0x9a8a74), 0.6);
  const torch = new THREE.Group();
  torch.add(new THREE.Mesh(tb.build(), null));
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.22), null);
  fl.position.y = 0.2; torch.add(fl);
  const fl2 = fl.clone(); fl2.rotation.y = Math.PI / 2; torch.add(fl2);
  torch.rotation.set(0.15, 0, 0.2);
  torch.userData.flames = [fl, fl2];
  handItems.torche = torch;
  for (const it of Object.values(handItems)) { it.visible = false; hand.add(it); }
}
const torchLight = new THREE.PointLight(0xffa050, 0, 13, 1.5);
camera.add(torchLight); torchLight.position.set(0.3, 0.1, -0.4);
let swing = 0;

// ---------- Interface ----------
const ICONS = {
  sante: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor"/>',
  faim: '<path d="M12 7c-4 0-6 3-6 6.5S8.5 20 12 20s6-3 6-6.5S16 7 12 7z" fill="currentColor"/><path d="M12 7c0-2 1-3.5 3-4" stroke="currentColor" stroke-width="2" fill="none"/>',
  soif: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" fill="currentColor"/>',
  chaleur: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z" fill="currentColor"/>',
  energie: '<path d="M13 2 5 13h6l-1 9 8-11h-6z" fill="currentColor"/>',
};
const BAR_COL = { sante: "var(--health)", faim: "var(--food)", soif: "var(--water)", chaleur: "var(--warmth)", energie: "var(--energy)" };
const BAR_NAME = { sante: "Santé", faim: "Faim", soif: "Soif", chaleur: "Chaleur", energie: "Énergie" };
$("bars").innerHTML = Object.keys(ICONS).map((k) => `<div class="bar" id="bar-${k}" title="${BAR_NAME[k]}"><svg viewBox="0 0 24 24" style="color:${BAR_COL[k]}">${ICONS[k]}</svg><b><i style="background:${BAR_COL[k]}"></i></b></div>`).join("");
const TOOL_ICONS = {
  main: '<path d="M8 13V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2 7-6 7-3 0-4.5-2-6-5l-1.5-3a1.5 1.5 0 0 1 2.6-1.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  hache: '<path d="M5 21 15 8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M12 5c3-2 7-1 8 2-2 0-4 1-5 4z" fill="currentColor"/>',
  torche: '<path d="M10 22h4l1-11H9z" fill="currentColor"/><path d="M12 2c2 3 4 4 3 7H9c-1-3 1-4 3-7z" fill="var(--accent)"/>',
};
const TOOL_NAMES = { main: "Main", hache: "Hache", torche: "Torche" };
function renderInv() {
  const res = RES.map((k) => `<div class="res"><b>${creative() ? "∞" : G.inv[k]}</b>${RES_NAMES[k]}</div>`).join("");
  const tools = ["main", "hache", "torche"].map((t, i) => `<button class="tool ${G.tool === t ? "sel" : ""}" data-tool="${t}" ${t !== "main" && !G.tools[t] && !creative() ? "disabled" : ""} title="${TOOL_NAMES[t]} (${i + 1})"><svg viewBox="0 0 24 24">${TOOL_ICONS[t]}</svg>${TOOL_NAMES[t]}</button>`).join("");
  $("inv").innerHTML = res + '<div class="sep"></div>' + tools;
  $("inv").querySelectorAll(".tool").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));
  renderCatalog();
}
function setTool(t) {
  if (t !== "main" && !G.tools[t] && !creative()) { toast(t === "hache" ? "Fabrique d'abord une hache (Sac)" : "Fabrique d'abord une torche (Sac)"); return; }
  G.tool = t;
  for (const [k, it] of Object.entries(handItems)) it.visible = k === t && !G.building;
  renderInv();
}
let toastN = 0;
function toast(msg, ms = 2400) {
  const d = document.createElement("div"); d.textContent = msg;
  $("toast").appendChild(d);
  while ($("toast").children.length > 3) $("toast").firstChild.remove();
  setTimeout(() => d.remove(), ms);
}
const resLabel = (k, n) => (n === 1 || k === "feuillage" ? RES_ONE[k] : RES_NAMES[k].toLowerCase());
const fmtCost = (c) => Object.entries(c).map(([k, n]) => `${n} ${resLabel(k, n)}`).join(" + ");
const has = (c) => creative() || Object.entries(c).every(([k, n]) => G.inv[k] >= n);
const pay = (c) => { if (creative()) return; for (const [k, n] of Object.entries(c)) G.inv[k] -= n; };
const refund = (c) => { if (creative()) return; for (const [k, n] of Object.entries(c)) G.inv[k] += n; };

// pièces : petits dessins
const PIECE_SVG = {
  branche: '<path d="M2 14 L32 8" stroke="#a08a6c" stroke-width="2.2" stroke-linecap="round"/><path d="M14 12l4-6M22 10l5 4" stroke="#a08a6c" stroke-width="1.3" stroke-linecap="round"/>',
  perche: '<path d="M2 13 L32 9" stroke="#b49e80" stroke-width="3.6" stroke-linecap="round"/>',
  rondin: '<rect x="3" y="5" width="26" height="10" rx="5" fill="#8a7458"/><ellipse cx="29" cy="10" rx="3" ry="5" fill="#d0aa70"/>',
  planche: '<rect x="2" y="8" width="30" height="5" rx="1" fill="#b48a56"/><path d="M4 10.5h26" stroke="#8a6638" stroke-width="0.6"/>',
  feuillage: '<path d="M3 15c4-8 9-10 14-10s10 3 14 10z" fill="#6f9a3e"/><path d="M6 14c5-5 10-6 20-1" stroke="#4e7428" fill="none"/>',
  pierre: '<path d="M8 16c-3 0-4-3-2-6s6-5 10-4 7 3 6 6-3 4-7 4z" fill="#8f8c82"/>',
  echelle: '<path d="M10 18 14 2M20 18 24 2" stroke="#b49e80" stroke-width="2" stroke-linecap="round"/><path d="M11 14h10M12 10h10M13 6h10" stroke="#a08a6c" stroke-width="1.5"/>',
  lit: '<rect x="3" y="9" width="28" height="7" rx="2" fill="#8a7458"/><path d="M5 10c6-4 18-4 24 0z" fill="#7aa048"/>',
  feu: '<path d="M17 2c3 4 6 6 4 11h-8c-2-5 2-7 4-11z" fill="#f08a2a"/><path d="M17 7c1.5 2 3 3 2 6h-4c-1-3 1-4 2-6z" fill="#ffd36a"/><path d="M6 17h22" stroke="#8f8c82" stroke-width="3" stroke-linecap="round"/>',
};
function renderCatalog() {
  if (!build) return;
  $("catalog").innerHTML = Object.entries(PIECES).map(([k, p]) => `<button class="pc ${build.state.type === k ? "sel" : ""} ${has(p.cost) ? "" : "poor"}" data-k="${k}"><svg viewBox="0 0 34 20">${PIECE_SVG[k]}</svg><b>${p.name}</b><span>${creative() ? "gratuit" : fmtCost(p.cost)}</span></button>`).join("");
  $("catalog").querySelectorAll(".pc").forEach((b) => b.addEventListener("click", () => selectPiece(b.dataset.k)));
}
function selectPiece(k) {
  const s = build.state, P = PIECES[k];
  s.type = k;
  if (P.pitch !== undefined) s.pitch = P.pitch; else if (P.fixed) s.pitch = 0;
  if (P.anchor) s.anchor = P.anchor;
  G.removing = false;
  syncSliders(); renderCatalog();
}
// réglettes ↔ état
const fmtDeg = (v) => `${Math.round(v)}°`;
function syncSliders() {
  const s = build.state, P = PIECES[s.type];
  $("pname").textContent = P.name; $("pdesc").textContent = P.desc;
  $("rYaw").value = s.yaw; $("oYaw").textContent = fmtDeg(s.yaw);
  $("rPitch").value = s.pitch; $("oPitch").textContent = fmtDeg(s.pitch);
  $("rRoll").value = s.roll; $("oRoll").textContent = fmtDeg(s.roll);
  $("rLift").value = s.lift; $("oLift").textContent = `${Math.round(s.lift * 100)} cm`;
  $("slPitch").classList.toggle("off", !!P.fixed); $("slRoll").classList.toggle("off", !!P.fixed);
  const hasL = P.L && P.L[0] !== P.L[1];
  $("slLen").classList.toggle("off", !hasL);
  if (P.L) { $("rLen").min = P.L[0]; $("rLen").max = P.L[1]; $("rLen").value = s.L[s.type]; $("oLen").textContent = `${s.L[s.type].toFixed(1).replace(".", ",")} m`; }
  else $("oLen").textContent = "—";
  $("tAnchor").textContent = s.anchor === "bout" ? "Point : bout" : "Point : centre";
  $("tAnchor").classList.toggle("on", s.anchor === "bout");
  $("tMagnet").classList.toggle("on", s.magnet); $("tFollow").classList.toggle("on", s.follow);
  $("bRemove").classList.toggle("on", G.removing);
}
function bindSlider(id, key, fn = (v) => v) {
  $(id).addEventListener("input", (e) => {
    const v = parseFloat(e.target.value);
    if (key === "L") build.state.L[build.state.type] = v; else build.state[key] = fn(v);
    syncSliders();
  });
}
bindSlider("rYaw", "yaw"); bindSlider("rPitch", "pitch"); bindSlider("rRoll", "roll"); bindSlider("rLen", "L"); bindSlider("rLift", "lift");
$("tAnchor").onclick = () => { build.state.anchor = build.state.anchor === "bout" ? "centre" : "bout"; syncSliders(); };
$("tMagnet").onclick = () => { build.state.magnet = !build.state.magnet; syncSliders(); };
$("tFollow").onclick = () => { build.state.follow = !build.state.follow; if (!build.state.follow) build.state.yaw = Math.round(((player.yaw * 180 / Math.PI) % 360 + 540) % 360 - 180); else build.state.yaw = 0; syncSliders(); };
$("tReset").onclick = () => { Object.assign(build.state, { yaw: 0, pitch: PIECES[build.state.type].pitch ?? 0, roll: 0, lift: 0 }); syncSliders(); };
$("bPlace").onclick = () => placePiece();
$("bUndo").onclick = () => undo();
$("bRemove").onclick = () => { G.removing = !G.removing; syncSliders(); };
// les réglettes ne doivent pas faire tourner la vue
for (const el of document.querySelectorAll("#buildUI, .tr, .inv, .modal, .tb")) {
  for (const ev of ["touchstart", "touchmove", "mousedown"]) el.addEventListener(ev, (e) => e.stopPropagation());
}

function setBuilding(on) {
  G.building = on; G.removing = false;
  document.body.classList.toggle("building", on);
  $("buildUI").classList.toggle("hidden", !on);
  $("bBuild").classList.toggle("on", on);
  $("cross").classList.toggle("dot", on);
  if (!on) { build.hidePreview(); removeHighlight(); }
  setTool(G.tool);
  syncSliders(); renderCatalog();
}
$("bBuild").onclick = () => setBuilding(!G.building);

// ---------- Sac & fabrication ----------
const RECIPES = [
  { id: "hache", name: "Hache en pierre", cost: { branches: 2, pierres: 1 }, desc: "Abattre les arbres, faire des planches.", tool: true },
  { id: "torche", name: "Torche", cost: { branches: 1, feuillage: 1 }, desc: "Éclaire la nuit, réchauffe un peu.", tool: true },
  { id: "planches", name: "4 planches", cost: { rondins: 1 }, desc: "Fendre un rondin (hache).", needs: "hache", gives: { planches: 4 } },
  { id: "perches", name: "Rondin → 6 branches", cost: { rondins: 1 }, desc: "Débiter en petit bois (hache).", needs: "hache", gives: { branches: 6 } },
];
function renderBag() {
  $("bagRes").innerHTML = RES.map((k) => `<div class="stat">${RES_NAMES[k]} : <b>${creative() ? "∞" : G.inv[k]}</b></div>`).join("");
  $("recipes").innerHTML = RECIPES.map((r) => {
    const done = r.tool && (G.tools[r.id] || creative());
    const ok = !done && has(r.cost) && (!r.needs || G.tools[r.needs] || creative());
    return `<button class="recipe ${done ? "done" : ""}" data-id="${r.id}" ${ok ? "" : "disabled"}><b>${r.name}${done ? " ✓" : ""}</b><span>${fmtCost(r.cost)} · ${r.desc}</span></button>`;
  }).join("");
  $("recipes").querySelectorAll(".recipe").forEach((b) => b.addEventListener("click", () => craft(b.dataset.id)));
}
function craft(id) {
  const r = RECIPES.find((x) => x.id === id);
  if (!has(r.cost)) return;
  pay(r.cost);
  if (r.tool) { G.tools[r.id] = true; setTool(r.id); toast(`${r.name} fabriquée`); }
  if (r.gives) for (const [k, n] of Object.entries(r.gives)) G.inv[k] += creative() ? 0 : n;
  sounds.place("wood");
  renderBag(); renderInv();
}
function openBag(on) {
  $("bag").classList.toggle("hidden", !on);
  G.paused = on || !$("pause").classList.contains("hidden");
  if (on) { renderBag(); if (document.exitPointerLock) document.exitPointerLock(); }
}
$("bBag").onclick = () => openBag(true);
$("bBagClose").onclick = () => openBag(false);
$("bag").addEventListener("click", (e) => { if (e.target === $("bag")) openBag(false); });

// ---------- Pause ----------
function openPause(on) {
  $("pause").classList.toggle("hidden", !on);
  G.paused = on;
  if (on) {
    if (document.exitPointerLock) document.exitPointerLock();
    const n = build.pieces.length;
    $("pStats").innerHTML = `<div class="stat">Pièces posées : <b>${n}</b></div><div class="stat">Arbres abattus : <b>${G.felled.length}</b></div><div class="stat">Jour : <b>${G.day}</b></div><div class="stat">Mode : <b>${creative() ? "créatif" : "survie"}</b></div>`;
    saveGame();
  }
}
$("bPause").onclick = () => openPause(true);
$("bResume").onclick = () => openPause(false);
$("pVol").oninput = (e) => { sounds.setVolume(+e.target.value); store.set("sousbois-vol", e.target.value); };
$("pSens").oninput = (e) => { input.sens = +e.target.value; store.set("sousbois-sens", e.target.value); };
{ const v = store.get("sousbois-vol"); if (v) { $("pVol").value = v; sounds.setVolume(+v); } const s = store.get("sousbois-sens"); if (s) { $("pSens").value = s; input.sens = +s; } }
$("bHome").onclick = () => { saveGame(); location.reload(); };
let wipeArmed = false;
$("bWipe").onclick = () => {
  if (!wipeArmed) { wipeArmed = true; $("bWipe").firstChild.textContent = "Sûr ? Touche encore pour tout effacer"; return; }
  store.del(SAVE_KEY); location.reload();
};

// ---------- Rayons (viser) ----------
const _ro = new THREE.Vector3(), _rd = new THREE.Vector3();
function terrainRay(ro, rd, maxD) {
  let prev = 0, t = 0.2;
  const step = 0.15;
  if (ro.y - forest.height(ro.x, ro.z) < 0) return null;
  while (t < maxD) {
    const x = ro.x + rd.x * t, y = ro.y + rd.y * t, z = ro.z + rd.z * t;
    if (y < forest.height(x, z)) {
      let a = prev, b = t;
      for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (ro.y + rd.y * m < forest.height(ro.x + rd.x * m, ro.z + rd.z * m)) b = m; else a = m; }
      const p = ro.clone().addScaledVector(rd, b);
      return { t: b, point: p, normal: forest.normal(p.x, p.z), terrain: true };
    }
    prev = t; t += step * (1 + t * 0.08);
  }
  return null;
}
function waterRay(ro, rd, maxD) {
  if (rd.y >= -0.01) return null;
  let best = null;
  for (const p of forest.pools) {
    const t = (p.level - ro.y) / rd.y;
    if (t < 0 || t > maxD) continue;
    const x = ro.x + rd.x * t, z = ro.z + rd.z * t;
    if (Math.hypot(x - p.x, z - p.z) < p.r * 1.5 && forest.height(x, z) < p.level && (!best || t < best.t)) best = { t, point: new THREE.Vector3(x, p.level, z), normal: new THREE.Vector3(0, 1, 0), water: p };
  }
  return best;
}
function aim(maxD, filter) {
  camera.getWorldPosition(_ro); camera.getWorldDirection(_rd);
  const hits = [colliders.raycast(_ro, _rd, maxD, filter), terrainRay(_ro, _rd, maxD), waterRay(_ro, _rd, maxD)].filter(Boolean);
  hits.sort((a, b) => a.t - b.t);
  return hits[0] || null;
}

// ---------- Actions ----------
let target = null, actCool = 0;
function describe(h) {
  if (!h) return null;
  if (h.water) return { label: "Boire", act: "drink" };
  const c = h.col;
  if (c) {
    if (c.kind === "pick") {
      if (c.what === "stick") return { label: "Ramasser la branche", act: "pick" };
      if (c.what === "stone") return { label: "Ramasser la pierre", act: "pick" };
      if (c.what === "mushroom") return { label: "Manger le cèpe", act: "pick" };
      if (c.what === "berry") return c.ref.berries ? { label: "Cueillir les mûres", act: "berry" } : { label: "Plus de mûres pour l'instant", act: null };
    }
    if (c.kind === "tree" && h.t < 3) {
      if (G.tool === "hache") return { label: "Couper l'arbre", act: "chop" };
      return { label: G.tools.hache || creative() ? "Prends la hache (2) pour couper" : "Il faut une hache pour couper", act: null, climb: c.climb };
    }
    if (c.kind === "piece") {
      const p = c.piece;
      if (p.type === "lit") return { label: "Dormir", act: "sleep" };
      if (p.type === "echelle") return { label: "Monter à l'échelle", act: "climb" };
      if (p.type === "feu") return { label: "Se réchauffer au feu", act: null };
      return null;
    }
    return null;
  }
  if (h.terrain && h.t < 3.2) {
    // plantes à couper autour du point visé
    for (const n of ["shrub", "fern", "herb", "herb2"]) {
      for (const it of forest.scatters[n].items) if (it.alive && (it.x - h.point.x) ** 2 + (it.z - h.point.z) ** 2 < (n === "shrub" ? 1.4 : 0.8) ** 2) return { label: n === "shrub" ? "Couper des branchages" : n === "fern" ? "Cueillir des fougères" : "Arracher des herbes", act: "harvest" };
    }
  }
  return null;
}
function addRes(k, n, label) { if (!creative()) G.inv[k] += n; toast(`+${n} ${label || resLabel(k, n)}`, 1500); renderInv(); }
function doAction() {
  if (G.paused || !G.started) return;
  if (G.building) { if (G.removing) removeAimed(); else placePiece(); return; }
  if (actCool > 0) return;
  const h = aim(3.6, (c) => true);
  const d = describe(h);
  if (G.tool !== "main" && !d?.act) { swing = 1; }
  if (!d?.act) return;
  const S = G.stats;
  switch (d.act) {
    case "drink": S.soif = Math.min(100, S.soif + 22); sounds.drink(); toast("Tu bois l'eau de la mare", 1400); actCool = 0.6; break;
    case "pick": {
      const c = h.col;
      forest.takePick(c); sounds.pick();
      if (c.what === "stick") addRes("branches", 1);
      else if (c.what === "stone") addRes("pierres", 1);
      else { S.faim = Math.min(100, S.faim + 10); sounds.eat(); toast("Un cèpe bien ferme. Faim +10", 1500); }
      actCool = 0.25; break;
    }
    case "berry": forest.eatBerries(h.col); S.faim = Math.min(100, S.faim + 14); S.soif = Math.min(100, S.soif + 4); sounds.eat(); toast("Des mûres sucrées. Faim +14", 1500); actCool = 0.5; break;
    case "harvest": {
      const r = forest.harvestNear(h.point, 1.4);
      if (r) { sounds.place("leaf"); addRes("feuillage", r.name === "shrub" ? 2 : 1); if (r.name === "shrub") addRes("branches", 1); }
      actCool = 0.35; break;
    }
    case "chop": {
      swing = 1; actCool = 0.5;
      const t = h.col.tree;
      setTimeout(() => {
        sounds.chop();
        const dir = new THREE.Vector3(t.x - player.pos.x, 0, t.z - player.pos.z).normalize();
        const r = forest.hitTree(t, dir);
        if (r.done) {
          sounds.crack();
          G.felled.push(forest.trees.indexOf(t));
          addRes("rondins", r.logs); if (r.branches) addRes("branches", r.branches); if (r.leaves) addRes("feuillage", r.leaves);
          G.stats.energie = Math.max(0, G.stats.energie - 3);
          toast("L'arbre tombe !", 1800);
        } else toast(`Encore ${r.left} coup${r.left > 1 ? "s" : ""}`, 700);
      }, 160);
      break;
    }
    case "sleep": sleep(h.col.piece); break;
    case "climb": player.climbing = true; break;
  }
}
input.on("click", (b) => { if (b === 2 && G.building) { G.removing = !G.removing; syncSliders(); } else if (b === 0) doAction(); });
input.on("tap", () => doAction());
const holdBtn = (id, on, off) => {
  const el = $(id);
  el.addEventListener("touchstart", (e) => { e.preventDefault(); el.classList.add("held"); on(); }, { passive: false });
  el.addEventListener("touchend", (e) => { e.preventDefault(); el.classList.remove("held"); off && off(); });
  el.addEventListener("mousedown", () => on()); el.addEventListener("mouseup", () => off && off());
};
let jumpQ = false, climbReq = false, runToggle = false;
holdBtn("bAct", () => doAction());
holdBtn("bJump", () => (jumpQ = true));
holdBtn("bClimb", () => { if (player.climbing) jumpQ = true; else climbReq = true; });
holdBtn("bRun", () => { runToggle = !runToggle; $("bRun").classList.toggle("acc", runToggle); });

// ---------- Construction ----------
let highlight = null;
function removeHighlight() { if (highlight) { scene.remove(highlight); highlight = null; } }
function placePiece() {
  if (!build.preview) return;
  if (!build.valid) { toast(build.reason || "Impossible ici", 1400); return; }
  const P = PIECES[build.preview.type];
  pay(P.cost);
  const p = build.place();
  G.undo.push(p.id);
  sounds.place(p.type === "feuillage" || p.type === "lit" ? "leaf" : p.type === "pierre" || p.type === "feu" ? "stone" : "wood");
  if (p.type === "lit") toast("Lit installé : tu réapparaîtras ici", 2000);
  renderInv();
}
function undo() {
  while (G.undo.length) {
    const id = G.undo.pop();
    const p = build.pieces.find((x) => x.id === id);
    if (p) { build.remove(p); refund(PIECES[p.type].cost); sounds.place("leaf"); renderInv(); return; }
  }
  toast("Rien à annuler", 1000);
}
function removeAimed() {
  const h = aim(7, (c) => c.kind === "piece");
  if (!h || !h.col || h.col.kind !== "piece") { toast("Vise une pièce à démonter", 1200); return; }
  const p = h.col.piece;
  build.remove(p); refund(PIECES[p.type].cost);
  sounds.place("wood"); removeHighlight(); renderInv();
}
function updateBuild() {
  if (G.removing) {
    build.hidePreview();
    const h = aim(7, (c) => c.kind === "piece");
    const p = h?.col?.kind === "piece" ? h.col.piece : null;
    if (!p) { removeHighlight(); setHint("Vise une pièce à démonter"); return; }
    if (!highlight || highlight.userData.p !== p) {
      removeHighlight();
      highlight = new THREE.BoxHelper(p.mesh, 0xff6a5a);
      highlight.userData.p = p;
      scene.add(highlight);
    }
    setHint(`${touch ? "Touche" : "Clic"} : démonter ${PIECES[p.type].name.toLowerCase()}`);
    return;
  }
  removeHighlight();
  let h = aim(7.5, (c) => c.kind !== "pick");
  if (!h || h.water) {
    camera.getWorldPosition(_ro); camera.getWorldDirection(_rd);
    h = { point: _ro.clone().addScaledVector(_rd, h?.water ? h.t : 3.5), normal: new THREE.Vector3(0, 1, 0), t: 3.5 };
  }
  const P = PIECES[build.state.type];
  build.updatePreview(h, player.yaw, has(P.cost), player.pos);
  $("bPlace").classList.toggle("no", !build.valid);
  const lbl = build.valid ? `Poser : ${P.name.toLowerCase()}` : build.reason || "Impossible";
  if ($("bPlace").textContent !== lbl) $("bPlace").textContent = lbl;
  setHint(build.valid ? "" : build.reason);
}
input.on("key", (code, e) => {
  if (!G.started) return;
  if (code === "Escape") { if (!$("bag").classList.contains("hidden")) openBag(false); else if (G.building && !input.locked) setBuilding(false); else if (!input.locked) openPause($("pause").classList.contains("hidden")); return; }
  if (code === "Tab") { openBag($("bag").classList.contains("hidden")); return; }
  if (G.paused) return;
  if (code === "KeyB") setBuilding(!G.building);
  if (code === "KeyE" || code === "Enter") doAction();
  if (code === "Digit1") setTool("main"); if (code === "Digit2") setTool("hache"); if (code === "Digit3") setTool("torche");
  if (G.building) {
    const s = build.state, sh = e.shiftKey ? -1 : 1;
    const wrap = (v) => ((v + 180) % 360 + 360) % 360 - 180;
    if (code === "KeyR") s.yaw = wrap(s.yaw + 15 * sh);
    if (code === "KeyF") s.pitch = Math.max(-90, Math.min(90, s.pitch + 15 * sh));
    if (code === "KeyV") s.roll = Math.max(-90, Math.min(90, s.roll + 15 * sh));
    if (code === "KeyC") s.anchor = s.anchor === "bout" ? "centre" : "bout";
    if (code === "KeyM") s.magnet = !s.magnet;
    if (code === "KeyX") G.removing = !G.removing;
    if (code === "KeyU" || (code === "KeyZ" && (e.ctrlKey || e.metaKey))) undo();
    if (code === "PageUp") s.lift = Math.min(3, s.lift + 0.1);
    if (code === "PageDown") s.lift = Math.max(-1, s.lift - 0.1);
    const keys = Object.keys(PIECES);
    if (code === "BracketRight" || code === "Period") selectPiece(keys[(keys.indexOf(s.type) + 1) % keys.length]);
    if (code === "BracketLeft" || code === "Comma") selectPiece(keys[(keys.indexOf(s.type) + keys.length - 1) % keys.length]);
    syncSliders();
  }
});
input.on("lock", (l) => { if (!l && G.started && !G.building && $("bag").classList.contains("hidden") && !G.sleeping) openPause(true); });

// ---------- Dormir ----------
function sleep(bed) {
  const S = G.stats;
  if (!(G.hour > 19 || G.hour < 6) && S.energie > 60) { toast("Pas encore fatigué. On dort la nuit ou quand on est épuisé.", 2200); return; }
  G.sleeping = true;
  G.spawn = bed.center.toArray();
  $("fade").textContent = "Tu dors…"; $("fade").classList.add("on");
  setTimeout(() => {
    if (G.hour > 7) G.day++;
    G.hour = 7;
    S.energie = 100; S.faim = Math.max(5, S.faim - 22); S.soif = Math.max(5, S.soif - 28); S.chaleur = Math.max(S.chaleur, 60); S.sante = Math.min(100, S.sante + 30);
    $("fade").classList.remove("on"); G.sleeping = false;
    toast(`Jour ${G.day}. Le soleil filtre à travers les feuilles.`, 2600);
    saveGame();
  }, 1600);
}

// ---------- Sauvegarde ----------
function saveGame() {
  if (!G.started) return;
  const data = {
    v: 1, mode: G.mode, inv: G.inv, tools: G.tools, tool: G.tool, stats: G.stats, hour: G.hour, day: G.day, spawn: G.spawn,
    felled: G.felled, pieces: build.serialize(), player: [player.pos.x, player.pos.y, player.pos.z, player.yaw, player.pitch],
    st: build.state, savedAt: Date.now(),
  };
  store.set(SAVE_KEY, JSON.stringify(data));
}
function loadSave() { try { return JSON.parse(store.get(SAVE_KEY) || "null"); } catch { return null; } }

// ---------- Démarrage ----------
let last = performance.now(), saveT = 10, hintT = 0, statT = 0, stepAcc = 0, frames = 0, fpsT = 0, dynT = 0;
async function boot() {
  const bar = $("loadBar"), txt = $("loadText");
  try {
    await forest.build((f, l) => { bar.style.width = Math.round(f * 100) + "%"; txt.textContent = l; });
  } catch (err) {
    console.error(err);
    txt.textContent = "Erreur au chargement : " + err.message;
    return;
  }
  build = new Construction(scene, forest, colliders, renderer);
  atmo.initShafts((x, z) => forest.height(x, z), HALF);
  player = new Player(camera, forest, colliders);
  player.updateCamera(0, 0);
  bar.style.width = "100%"; txt.textContent = "Prêt";
  $("loading").classList.add("hidden"); $("menu").classList.remove("hidden");
  const s = loadSave();
  if (s) {
    const d = new Date(s.savedAt || Date.now());
    $("saveInfo").textContent = `${s.mode === "creatif" ? "Créatif" : "Survie"} · jour ${s.day} · ${s.pieces?.length || 0} pièces · ${d.toLocaleDateString("fr-FR")}`;
  } else $("bContinue").classList.add("hidden");
  // aperçu animé derrière l'accueil
  player.yaw = 2.6; player.pitch = 0.05;
  requestAnimationFrame(loop);
}
function start(mode, save) {
  sounds.init();
  G.mode = mode;
  if (save) {
    Object.assign(G.inv, save.inv); Object.assign(G.tools, save.tools); Object.assign(G.stats, save.stats);
    G.tool = save.tool || "main"; G.hour = save.hour ?? 9; G.day = save.day || 1; G.spawn = save.spawn || null;
    G.felled = save.felled || [];
    for (const i of G.felled) if (forest.trees[i]) forest.removeTree(forest.trees[i]);
    forest.refreshShadowCasters();
    build.load(save.pieces);
    if (save.st) Object.assign(build.state, save.st, { L: { ...build.state.L, ...(save.st.L || {}) } });
    if (save.player) { player.pos.set(save.player[0], save.player[1], save.player[2]); player.yaw = save.player[3]; player.pitch = save.player[4]; }
  } else {
    store.del(SAVE_KEY);
    build.load([]);
    G.inv = mode === "creatif" ? { branches: 0, rondins: 0, planches: 0, feuillage: 0, pierres: 0 } : { branches: 3, rondins: 0, planches: 0, feuillage: 0, pierres: 1 };
    G.tools = { hache: false, torche: false }; G.tool = "main";
    G.stats = { sante: 100, faim: 90, soif: 85, chaleur: 90, energie: 100 }; G.hour = 8.5; G.day = 1; G.spawn = null; G.felled = [];
    player.pos.set(2, forest.height(2, -1), -1); player.yaw = Math.PI * 0.85; player.pitch = -0.05;
  }
  G.started = true; G.paused = false;
  document.body.classList.add("playing");
  $("home").classList.add("hidden"); $("hud").classList.remove("hidden");
  input.enabled = true;
  renderInv(); setTool(G.tool); syncSliders();
  if (!save) setTimeout(() => toast(mode === "creatif" ? "Mode créatif : ouvre « Construire » et pose ce que tu veux." : "Ramasse des branches et une pierre, puis fabrique une hache (Sac).", 4200), 600);
  saveGame();
}
$("bContinue").onclick = () => { const s = loadSave(); start(s?.mode || "survie", s); };
$("bSurvival").onclick = () => start("survie", null);
$("bCreative").onclick = () => start("creatif", null);
document.addEventListener("visibilitychange", () => { if (document.hidden) saveGame(); });
addEventListener("pagehide", saveGame);

function setHint(t) { const el = $("hint"); if (el.textContent !== t) el.textContent = t || ""; }
const clamp100 = (v) => Math.max(0, Math.min(100, v));

function survival(dt, env) {
  const S = G.stats;
  if (creative()) { for (const k in S) S[k] = 100; return; }
  const running = env.running, climbing = player.climbing;
  S.faim = clamp100(S.faim - dt * 100 / (22 * 60) * (running ? 1.4 : 1));
  S.soif = clamp100(S.soif - dt * 100 / (16 * 60) * (running ? 1.5 : 1));
  S.energie = clamp100(S.energie - dt * 100 / (30 * 60) * (running ? 2.2 : climbing ? 1.8 : 1));
  let warmT = 40 + env.day * 45 - env.rain * (env.sheltered ? 5 : 30);
  if (env.sheltered) warmT += 20;
  if (env.fireDist < 4) warmT += 45 * (1 - env.fireDist / 4) + 15;
  if (G.tool === "torche") warmT += 8;
  if (player.inWater) warmT -= 15;
  warmT = Math.min(100, warmT);
  S.chaleur = clamp100(S.chaleur + (warmT - S.chaleur) * Math.min(1, dt / 40));
  const starving = S.faim <= 0 || S.soif <= 0 || S.chaleur <= 5 || S.energie <= 0;
  if (starving) S.sante = clamp100(S.sante - dt * 0.7);
  else if (S.faim > 40 && S.soif > 40 && S.chaleur > 40) S.sante = clamp100(S.sante + dt * 0.3);
  if (player.fallDamage) { S.sante = clamp100(S.sante - player.fallDamage); hurt(); toast("Aïe ! La chute fait mal.", 1500); player.fallDamage = 0; }
  if (S.sante <= 0) {
    G.sleeping = true;
    $("fade").textContent = "Tu t'évanouis…"; $("fade").classList.add("on");
    setTimeout(() => {
      const sp = G.spawn;
      if (sp) player.pos.set(sp[0] + 0.8, sp[1] + 0.3, sp[2]); else player.pos.set(2, forest.height(2, -1), -1);
      Object.assign(S, { sante: 60, faim: Math.max(S.faim, 50), soif: Math.max(S.soif, 50), chaleur: 70, energie: 70 });
      $("fade").classList.remove("on"); G.sleeping = false;
    }, 1800);
  }
}
let hurtT = 0;
function hurt() { $("hurt").style.opacity = 1; hurtT = 0.5; }

function updateHUD(env) {
  for (const k of Object.keys(ICONS)) {
    const v = G.stats[k], el = $("bar-" + k);
    el.querySelector("i").style.width = v + "%";
    el.classList.toggle("low", v < 20 && !creative());
  }
  const h = Math.floor(G.hour), m = Math.floor((G.hour - h) * 60);
  $("clock").textContent = `Jour ${G.day} · ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const st = $("status");
  let txt = "", cls = "";
  if (env.fireDist < 4) { txt = "Au chaud près du feu"; cls = "good"; }
  else if (env.sheltered) { txt = env.rain > 0.2 ? "À l'abri de la pluie" : "À l'abri"; cls = "good"; }
  else if (env.rain > 0.2) { txt = "Il pleut"; cls = "warn"; }
  else if (env.day < 0.3 && !creative()) { txt = "Il fait froid la nuit"; cls = "warn"; }
  st.textContent = txt; st.className = "chip " + cls + (txt ? "" : " hidden");
}

const env = { day: 1, rain: 0, sheltered: false, fireDist: 99, running: false };
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  vegUniforms.uTime.value += dt;
  const playing = G.started && !G.paused && !G.sleeping;

  if (playing) {
    G.hour += dt * 24 / DAY_SECONDS;
    if (G.hour >= 24) { G.hour -= 24; G.day++; }
    const run = (input.down("ShiftLeft") || input.down("ShiftRight") || runToggle) && G.stats.energie > 5;
    const wantJump = input.down("Space") || jumpQ; jumpQ = false;
    const wantClimb = input.down("KeyC") || climbReq; climbReq = false;
    env.running = run && player.moving;
    player.update(dt, input, run, wantJump, wantClimb, G.stats.energie < 15 && !creative() ? 0.75 : 1);
    if (player.moving) { stepAcc += Math.hypot(player.vel.x, player.vel.z) * dt; if (stepAcc > (run ? 0.95 : 0.75)) { stepAcc = 0; sounds.step(player.inWater); } }
    if (player.climbing) { stepAcc += dt; if (stepAcc > 0.5) { stepAcc = 0; sounds.burst("bandpass", 900, 2, 0.1, 0.005, 0.08); } }
    $("bClimb").classList.toggle("hidden", !player.climbable() && !player.climbing);
    $("bClimb").textContent = player.climbing ? "Lâcher" : "Grimper";
    if (G.building) updateBuild();
    else {
      hintT -= dt;
      if (hintT <= 0) {
        hintT = 0.1;
        const h = aim(3.6, () => true);
        const d = describe(h);
        target = d;
        let txt = d ? (d.act ? (touch ? d.label : `${d.label}  [E]`) : d.label) : "";
        if (!d && player.climbable() && !player.climbing) txt = touch ? "Grimper" : "Grimper  [C]";
        if (player.climbing) txt = touch ? "Avance pour monter · Saut pour lâcher" : "Z / S monter, descendre · Espace pour lâcher";
        if (player.blocked) txt = "Les ronces sont infranchissables par là";
        setHint(txt);
      }
    }
    actCool -= dt;
    statT -= dt;
    if (statT <= 0) { statT = 0.5; env.sheltered = player.sheltered(); env.fireDist = build.nearestFire(player.pos); }
    survival(dt, env);
    saveT -= dt; if (saveT <= 0) { saveT = 15; saveGame(); }
  } else if (!G.started) {
    // accueil : lente rotation du regard dans la clairière
    player.yaw += dt * 0.03;
    player.updateCamera(dt, 0);
  }

  // objets en main
  swing = Math.max(0, swing - dt * 3.2);
  hand.rotation.x = -Math.sin(swing * Math.PI) * 1.1;
  hand.position.y = -0.3 + Math.sin(player?.bob * 2 || 0) * 0.01;
  const torch = G.tool === "torche" && G.started && !G.building;
  torchLight.intensity = torch ? 3.2 + Math.sin(now * 0.02) * 0.3 + Math.random() * 0.3 : 0;
  if (handItems.torche.visible) for (const f of handItems.torche.userData.flames) { f.material = build?.flameMat; f.scale.y = 0.9 + Math.random() * 0.2; }
  if (handItems.hache.children[0].material !== forest.vegMat) { handItems.hache.children[0].material = forest.vegMat; handItems.hache.children[1].material = forest.rockMat; handItems.torche.children[0].material = forest.vegMat; }

  const a = atmo.update(playing ? dt : dt * 0.2, G.hour, camera.position, env.sheltered);
  env.day = a.day; env.rain = a.rain;
  forest.update(dt, camera.position);
  build?.update(dt, camera.position, vegUniforms.uTime.value);
  sounds.update(dt, { rain: a.rain, day: a.day, sheltered: env.sheltered, fireDist: env.fireDist });
  if (hurtT > 0) { hurtT -= dt; if (hurtT <= 0) $("hurt").style.opacity = 0; }
  if (G.started) { statT2 -= dt; if (statT2 <= 0) { statT2 = 0.25; updateHUD(env); } }

  renderer.render(scene, camera);

  // résolution dynamique : on baisse si ça rame, on remonte quand ça va mieux
  frames++; fpsT += dt;
  if (fpsT > 1.5) {
    const fps = frames / fpsT; frames = 0; fpsT = 0;
    const maxPr = Math.min(devicePixelRatio, Q.pr);
    let np = pr;
    if (fps < 38 && pr > 0.6) np = Math.max(0.6, pr - 0.15);
    else if (fps > 56 && pr < maxPr) np = Math.min(maxPr, pr + 0.1);
    if (np !== pr) { pr = np; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); }
    window.__fps = fps;
  }
}
let statT2 = 0;
window.__game = { G, forest, scene, camera, renderer, get build() { return build; }, get player() { return player; }, start, colliders, atmo };
boot();
