// Simulateur 3D du fat bike V20 Pro : boucle de jeu, physique simple, caméra, interface.
import * as THREE from "three";
import { Sky } from "three/addons/objects/Sky.js";
import { buildWorld, MAPS, rngFrom } from "./world.js";
import { makeV20 } from "./bike.js";
import { makeAgent, animateAgent, SPEED, makeLabel } from "./agents.js";
import { Sound } from "./audio.js";

const SPEEDS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 100, 200, 300, 400, 500];
const HYPER = 300; // à partir de là : écran totalement dégagé
const COMP = { aucun: "Personne", pieton: "Piéton", joggeur: "Joggeur", cycliste: "Cycliste", voiture: "Voiture" };
const ICON = { pieton: "🚶", joggeur: "🏃", cycliste: "🚴", voiture: "🚗" };
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- réglages (gardés dans le navigateur, si possible) ----------
const settings = { map: "rue", night: 0, max: 25, comp: "voiture", compSpeed: 30, eco: true, cam: 0, lamp: 1, muted: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem("v20-settings") || "{}")); } catch {}
const save = () => { try { localStorage.setItem("v20-settings", JSON.stringify(settings)); } catch {} };

// ---------- rendu ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.62;
document.body.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.04, 2500);
camera.rotation.order = "YXZ";
addEventListener("resize", () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

const sound = new Sound();
let scene, world, bike, agents = [], comp = null, sky, daySky, sun, hemi, builtMap = null, phoneMap = null, envDay = null;
const SUN_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 32), THREE.MathUtils.degToRad(215));

const st = {
  x: 0, z: 0, y: 0, heading: 0, v: 0, steer: 0, lean: 0, s: 0, lat: 0, hint: -1,
  battery: 100, odo: 0, lampHours: 20, pedaling: false, braking: false, throttle: false, assisting: false,
  crashT: 0, shake: 0, bellT: 0, edgeT: 0, walkT: 0,
};

function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.8, 0.0, 1.0); gl_FragColor = vec4(mix(bot, top, pow(h, 0.6)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), m);
  s.frustumCulled = false; s.renderOrder = -1;
  return s;
}

function dispose(sc) {
  sc.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
  });
}

function buildScene() {
  if (scene) dispose(scene);
  scene = new THREE.Scene();
  world = buildWorld(scene, settings.map);
  builtMap = settings.map;
  sky = makeSky(); scene.add(sky);
  // ciel physique (diffusion de l'atmosphère) + éclairage d'ambiance tiré de ce ciel
  daySky = new Sky(); daySky.scale.setScalar(2000); daySky.frustumCulled = false;
  const u = daySky.material.uniforms;
  u.turbidity.value = 2.4; u.rayleigh.value = 2.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(SUN_DIR);
  scene.add(daySky);
  if (!envDay) {
    const pm = new THREE.PMREMGenerator(renderer);
    const sc = new THREE.Scene(); const sk = new Sky(); sk.scale.setScalar(1000);
    Object.keys(u).forEach((k) => sk.material.uniforms[k].value = u[k].value.clone ? u[k].value.clone() : u[k].value);
    sc.add(sk);
    envDay = pm.fromScene(sc, 0.02).texture; pm.dispose();
  }
  hemi = new THREE.HemisphereLight(0xd6e8ff, 0x4a5a32, 0.35); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffe2bd, 4.2);
  const big = !isTouch;
  sun.castShadow = true; sun.shadow.mapSize.set(big ? 4096 : 2048, big ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 320 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  bike = makeV20();
  scene.add(bike.root);
  placePlayerAtStart();

  const rng = rngFrom(99);
  agents = world.ambient.map((a) => {
    const ag = makeAgent(a.kind, rng);
    const r = SPEED[a.kind];
    ag.base = a.speed ?? (r ? r[0] + rng() * (r[1] - r[0]) : 1);
    Object.assign(ag, { s: a.s, lat: a.lat, baseLat: a.lat, dir: a.dir, range: a.range, v: ag.base });
    scene.add(ag.root);
    return ag;
  });
  makeCompanion();
  makePhoneMap();
  applyNight();
}

function placePlayerAtStart() {
  const p = world.track.point(world.start.s, world.start.lat);
  Object.assign(st, { x: p.x, z: p.z, heading: Math.atan2(p.tx, p.tz), v: 0, steer: 0, lean: 0, hint: -1 });
  const n = world.track.nearest(st.x, st.z);
  st.s = n.s; st.lat = n.lat; st.hint = n.i; st.y = world.groundY(st.lat);
}

// ---------- compagnon de comparaison ----------
function makeCompanion() {
  if (comp) { scene.remove(comp.root); comp = null; }
  $("comp").hidden = settings.comp === "aucun";
  if (settings.comp === "aucun") return;
  const kind = settings.comp;
  comp = makeAgent(kind, rngFrom(5), { shirt: 0xff7a1a, color: 0xff7a1a, frame: 0xff7a1a, pants: 0x1b1f24 });
  comp.lat = world.lanes[kind];
  comp.label = makeLabel();
  comp.label.position.y = kind === "voiture" ? 2.5 : 2.35;
  comp.root.add(comp.label);
  scene.add(comp.root);
  setCompSpeed(settings.compSpeed);
  resetCompanion();
}
function setCompSpeed(k) {
  settings.compSpeed = k; save();
  if (!comp) return;
  comp.target = k / 3.6;
  comp.label.setText(`${ICON[settings.comp]} ${COMP[settings.comp]} · ${k} km/h`);
}
function resetCompanion() {
  if (!comp) return;
  comp.s = st.s;
  comp.v = st.v > 0.5 ? comp.target : 0;
  toast(`${ICON[settings.comp]} ${COMP[settings.comp]} remis à côté de toi`);
}

// ---------- mini-carte du téléphone ----------
function makePhoneMap() {
  const T = world.track;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < T.n; i++) { minX = Math.min(minX, T.x[i]); maxX = Math.max(maxX, T.x[i]); minZ = Math.min(minZ, T.z[i]); maxZ = Math.max(maxZ, T.z[i]); }
  const rot = maxX - minX > maxZ - minZ; // le plus long côté à la verticale
  const W = 128, H = 224, pad = 14;
  const w = rot ? maxZ - minZ : maxX - minX, h = rot ? maxX - minX : maxZ - minZ;
  const k = Math.min((W - pad * 2) / w, (H - pad * 2 - 40) / h);
  const proj = (x, z) => rot
    ? [W / 2 + (z - (minZ + maxZ) / 2) * k, 40 + (H - 40) / 2 + (x - (minX + maxX) / 2) * k]
    : [W / 2 + (x - (minX + maxX) / 2) * k, 40 + (H - 40) / 2 + (z - (minZ + maxZ) / 2) * k];
  const bg = document.createElement("canvas"); bg.width = W; bg.height = H;
  const g = bg.getContext("2d");
  g.fillStyle = "#e8eef2"; g.fillRect(0, 0, W, H);
  g.strokeStyle = settings.map === "ravel" ? "#2f7a4a" : "#8a96a3"; g.lineWidth = 5; g.lineJoin = "round";
  g.beginPath();
  for (let i = 0; i <= T.n; i += 4) { const [px, py] = proj(T.x[i % T.n], T.z[i % T.n]); i ? g.lineTo(px, py) : g.moveTo(px, py); }
  g.closePath(); g.stroke();
  if (settings.map === "ravel") { g.strokeStyle = "#5aa9d6"; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= T.n; i += 4) { const p = T.point(i * T.step, 16); const [px, py] = proj(p.x, p.z); i ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); }
  phoneMap = { bg, proj };
}
function drawPhone(g) {
  if (!phoneMap) return;
  g.drawImage(phoneMap.bg, 0, 0);
  g.fillStyle = "#0d1117"; g.fillRect(0, 0, 128, 40);
  g.fillStyle = "#fff"; g.font = "bold 22px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText(`${Math.round(st.v * 3.6)} km/h`, 64, 27);
  if (comp) { const c = world.track.point(comp.s, comp.lat); const [x, y] = phoneMap.proj(c.x, c.z); g.fillStyle = "#ff7a1a"; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  const [x, y] = phoneMap.proj(st.x, st.z);
  g.fillStyle = "#1f6feb"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.stroke();
}

// ---------- jour / nuit ----------
function applyNight() {
  const n = !!settings.night;
  const horizon = n ? 0x0a1120 : 0xa9c0d8;
  scene.fog = n ? new THREE.Fog(horizon, 25, 300) : new THREE.FogExp2(horizon, 0.0008);
  sky.visible = n; daySky.visible = !n;
  scene.environment = n ? null : envDay;
  scene.environmentIntensity = 0.5;
  renderer.toneMappingExposure = n ? 1.0 : 0.62;
  sky.material.uniforms.top.value.set(n ? 0x01030a : 0x3d7fd6);
  sky.material.uniforms.bot.value.set(horizon);
  hemi.intensity = n ? 0.16 : 0.3;
  hemi.color.set(n ? 0x6f86c9 : 0xd6e8ff);
  sun.intensity = n ? 0.18 : 3.6;
  sun.color.set(n ? 0x9db4ff : 0xffe2bd);
  world.night.forEach((f) => f(n));
  for (const a of [...agents, comp]) if (a && a.head) { a.head.emissiveIntensity = n ? 4 : 0.3; a.tail.emissiveIntensity = n ? 2 : 0.6; }
  $("b-night").textContent = n ? "☀️" : "🌙";
}

// ---------- entrées ----------
const keys = new Set();
const touch = { left: false, right: false, pedal: false, brake: false, throttle: false };
let playing = false;
addEventListener("keydown", (e) => {
  if (!playing) { if (e.code === "Enter") start(); return; }
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  const d = /^Digit(\d)$/.exec(e.code) || /^Numpad(\d)$/.exec(e.code);
  if (d) { const i = d[1] === "0" ? 9 : +d[1] - 1; setMax(SPEEDS[i]); return; }
  if (e.code === "PageUp" || e.code === "KeyU") { setMax(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(settings.max) + 1)]); return; }
  if (e.code === "PageDown" || e.code === "KeyJ") { setMax(SPEEDS[Math.max(0, SPEEDS.indexOf(settings.max) - 1)]); return; }
  switch (e.code) {
    case "KeyE": settings.eco = !settings.eco; save(); toast(settings.eco ? "Assistance ÉCO" : "Assistance SPORT"); break;
    case "KeyL": cycleLamp(); break;
    case "KeyC": cycleCam(); break;
    case "KeyN": settings.night = settings.night ? 0 : 1; save(); applyNight(); break;
    case "KeyB": ringBell(); break;
    case "KeyR": resetCompanion(); break;
    case "KeyM": settings.muted = !settings.muted; save(); sound.mute(settings.muted); toast(settings.muted ? "Son coupé" : "Son activé"); break;
    case "KeyV": { const k = Object.keys(COMP); settings.comp = k[(k.indexOf(settings.comp) + 1) % k.length]; save(); makeCompanion(); if (comp) applyNight(); break; }
    case "Equal": case "NumpadAdd": case "BracketRight": stepComp(1); break;
    case "Minus": case "NumpadSubtract": case "BracketLeft": stepComp(-1); break;
    case "Escape": case "KeyP": openMenu(); break;
    case "KeyH": document.body.classList.toggle("nohud"); break;
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { keys.clear(); for (const k in touch) touch[k] = false; });
const K = (...c) => c.some((x) => keys.has(x));

for (const [id, k] of [["t-left", "left"], ["t-right", "right"], ["t-pedal", "pedal"], ["t-brake", "brake"], ["t-throttle", "throttle"]]) {
  const b = $(id);
  const on = (e) => { e.preventDefault(); touch[k] = true; b.classList.add("held"); try { b.setPointerCapture(e.pointerId); } catch {} };
  const off = () => { touch[k] = false; b.classList.remove("held"); };
  b.addEventListener("pointerdown", on);
  b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", off);
  b.addEventListener("contextmenu", (e) => e.preventDefault());
}
const isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
if (isTouch) document.body.classList.add("is-touch");

function setMax(k) {
  settings.max = k; save(); renderModes();
  toast(k >= 100 ? `🚀 ${k} km/h : mode fusée, totalement imaginaire !` : k > 25 ? `⚠️ ${k} km/h : mode débridé (jeu seulement)` : `Vitesse max : ${k} km/h`);
}
function stepComp(d) {
  const i = clamp(SPEEDS.indexOf(settings.compSpeed) + d, 0, SPEEDS.length - 1);
  setCompSpeed(SPEEDS[i]); renderCompOpts();
}
function cycleLamp() {
  settings.lamp = (settings.lamp + 1) % 3; save();
  toast(["💡 Lampe éteinte", "💡 Lampe ÉCO (≈ 20 h d'autonomie)", "💡 Lampe BOOST (≈ 5 h d'autonomie)"][settings.lamp]);
}
function cycleCam() {
  settings.cam = (settings.cam + 1) % 3; save();
  toast(["🎥 Vue sur le vélo", "🎥 Vue de derrière", "🎥 Vue de côté (comparaison)"][settings.cam]);
}
function ringBell() { sound.bell(); st.bellT = 3; }

$("b-cam").onclick = cycleCam;
$("b-lamp").onclick = cycleLamp;
$("b-bell").onclick = ringBell;
$("b-night").onclick = () => { settings.night = settings.night ? 0 : 1; save(); applyNight(); };
$("b-menu").onclick = openMenu;
$("comp").onclick = resetCompanion;

// ---------- menu ----------
function opts(id, values, cur, onPick, label = (v) => v, fast = () => false) {
  const el = $(id);
  if (values) {
    el.innerHTML = "";
    for (const v of values) { const b = document.createElement("button"); b.dataset.v = v; b.textContent = label(v); if (fast(v)) b.classList.add("fast"); el.appendChild(b); }
  }
  for (const b of el.children) {
    b.classList.toggle("on", b.dataset.v === String(cur));
    b.onclick = () => { onPick(b.dataset.v); for (const c of el.children) c.classList.toggle("on", c === b); };
  }
}
function renderCompOpts() { opts("o-cspeed", SPEEDS, settings.compSpeed, (v) => { setCompSpeed(+v); }, (v) => `${v} km/h`); }
function renderMenu() {
  opts("o-map", null, settings.map, (v) => { settings.map = v; save(); });
  opts("o-night", null, settings.night, (v) => { settings.night = +v; save(); });
  opts("o-max", SPEEDS, settings.max, (v) => { settings.max = +v; save(); renderModes(); }, (v) => (v >= HYPER ? `⚡ ${v}` : v >= 100 ? `🚀 ${v}` : `${v}`), (v) => v > 25);
  opts("o-comp", null, settings.comp, (v) => { settings.comp = v; save(); });
  renderCompOpts();
  $("go").textContent = scene ? "Reprendre" : "Rouler !";
}
function renderModes() {
  const el = $("modes");
  if (!el.children.length) for (const v of SPEEDS) {
    const b = document.createElement("button"); b.textContent = v; b.dataset.v = v; if (v > 25) b.classList.add("fast"); if (v >= 100) b.classList.add("rocket"); if (v >= HYPER) b.classList.add("hyperb");
    b.onclick = () => setMax(v); el.appendChild(b);
  }
  for (const b of el.children) b.classList.toggle("on", +b.dataset.v === settings.max);
}
function openMenu() {
  playing = false; keys.clear(); document.body.classList.remove("playing", "hyper");
  $("menu").hidden = false; $("menu").classList.add("over");
  $("hud").hidden = true;
  document.querySelectorAll(".touch").forEach((b) => (b.hidden = true));
  renderMenu();
}
async function goLandscape() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {}
  try { await screen.orientation.lock("landscape"); } catch {}
}
$("rot-go").onclick = () => goLandscape();
$("rot-skip").onclick = () => { settings.portrait = true; save(); document.body.classList.add("portrait-ok"); };
if (settings.portrait) document.body.classList.add("portrait-ok");
$("o-orient").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  settings.portrait = b.dataset.v === "v"; save();
  document.body.classList.toggle("portrait-ok", settings.portrait);
  for (const c of $("o-orient").children) c.classList.toggle("on", c === b);
};
for (const c of $("o-orient").children) c.classList.toggle("on", (c.dataset.v === "v") === !!settings.portrait);

function start() {
  sound.start(); sound.mute(settings.muted);
  const needBuild = !scene || builtMap !== settings.map;
  if (needBuild) buildScene();
  else {
    const want = settings.comp === "aucun" ? null : settings.comp;
    if ((comp ? comp.kind : null) !== want) makeCompanion(); else setCompSpeed(settings.compSpeed);
    applyNight();
  }
  $("menu").hidden = true; $("hud").hidden = false;
  document.querySelectorAll(".touch").forEach((b) => (b.hidden = false));
  renderModes();
  playing = true;
  document.body.classList.add("playing");
  if (isTouch && !settings.portrait) goLandscape();
  clock.getDelta();
  if (needBuild) setTimeout(() => toast(`${MAPS[settings.map].name} · pédale pour avancer !`), 300);
}
$("go").onclick = start;

let toastT = 0;
function toast() {} // plus de messages à l'écran : il reste le son et la secousse

// ---------- simulation ----------
const tmp = {};
function step(dt) {
  const T = world.track;
  // commandes
  const pedal = K("KeyW", "ArrowUp") || touch.pedal;
  const brake = K("KeyS", "ArrowDown", "Space") || touch.brake;
  const thr = K("ShiftLeft", "ShiftRight") || touch.throttle;
  const left = K("KeyA", "ArrowLeft") || touch.left, right = K("KeyD", "ArrowRight") || touch.right;
  st.pedaling = pedal && !brake;
  st.braking = brake;
  st.throttle = thr && !pedal && !brake;

  // moteur + jambes
  const target = settings.max / 3.6, power = st.battery > 0;
  let acc = 0, cap = Infinity;
  st.assisting = false;
  if (st.pedaling && power) {
    st.assisting = true; cap = Math.max(target, st.v);
    if (st.v < target - 0.02) acc += (settings.eco ? 1.35 : 2.3) * (1 - 0.45 * (st.v / target) ** 3) * (settings.max > 25 ? 1.25 + Math.max(0, settings.max - 50) / 30 : 1);
  } else if (st.pedaling) { // batterie vide : seulement les jambes
    if (st.v < 4.4) acc += 0.6;
  } else if (st.throttle && power) { // accélérateur : aide au démarrage limitée à 6 km/h
    st.assisting = st.v < 6 / 3.6 + 0.05; cap = Math.max(6 / 3.6, st.v);
    if (st.v < 6 / 3.6) acc += 1.1;
  }
  const holding = st.assisting && st.v >= Math.min(cap, target) - 0.03;
  if (!holding) acc -= 0.1 + 0.0032 * st.v * st.v;
  acc -= world.drag(st.lat) * (st.v > 0.1 ? 1 : 0);
  if (brake) acc -= 6.5;
  st.v = clamp(st.v + acc * dt, 0, cap);
  if (st.assisting && st.v > 0.3 && settings.max < 100) st.battery = Math.max(0, st.battery - (settings.eco ? 0.0016 : 0.0027) * st.v * dt * Math.min(6, 1 + Math.max(0, st.v - 7) / 3));
  st.odo += st.v * dt;
  if (settings.lamp) st.lampHours = Math.max(0, st.lampHours - (dt / 3600) * (settings.lamp === 2 ? 4 : 1));

  // direction (plus on va vite, plus le virage est large)
  const sIn = (left ? 1 : 0) - (right ? 1 : 0);
  st.steer += (sIn - st.steer) * Math.min(1, dt * (sIn ? 3.5 : 6));
  const R = Math.min(70, 2.8 + Math.min(st.v, 14) ** 2 * 0.11 + Math.max(0, st.v - 14) * 0.9);
  const yaw = st.v > 0.05 ? (st.steer * st.v) / R : 0;
  st.heading += yaw * dt;
  st.lean += (clamp(Math.atan((st.v * yaw) / 9.81), -0.6, 0.6) - st.lean) * Math.min(1, dt * 5);

  // déplacement
  st.x += Math.sin(st.heading) * st.v * dt;
  st.z += Math.cos(st.heading) * st.v * dt;
  let n = T.nearest(st.x, st.z, st.hint);
  st.hint = n.i;
  const [b0, b1] = world.bounds;
  if (n.lat < b0 || n.lat > b1) {
    const lat = clamp(n.lat, b0 + 0.05, b1 - 0.05);
    T.point(n.s, lat, tmp);
    st.x = tmp.x; st.z = tmp.z;
    // on se remet parallèle au bord
    const th = Math.atan2(tmp.tx, tmp.tz);
    let d = Math.atan2(Math.sin(st.heading - th), Math.cos(st.heading - th));
    if (Math.abs(d) > Math.PI / 2) d = d > 0 ? d - Math.PI : d + Math.PI;
    st.heading -= d * 0.7;
    if (st.v > 2) { st.v *= 0.55; sound.bump(); }
    if (st.edgeT <= 0) {
      toast(world.id === "ravel" && n.lat > 0 ? "🌊 Attention au canal !" : world.id === "rue" ? "🧱 Bord de la rue !" : "Hors limites");
      st.edgeT = 2;
    }
    n = T.nearest(st.x, st.z, st.hint);
  }
  st.s = n.s; st.lat = n.lat;
  st.y += (world.groundY(st.lat) - st.y) * Math.min(1, dt * 18);
  if (world.id === "rue" && Math.abs(st.lat) > 5.5 && st.v > 1.5 && st.walkT <= 0) {
    toast("🚸 Trottoir = piétons. À vélo, c'est permis seulement aux moins de 10 ans.", 3); st.walkT = 8;
  }
  st.edgeT -= dt; st.walkT -= dt; st.crashT -= dt; st.bellT -= dt; st.shake = Math.max(0, st.shake - dt * 2);

  // gens et véhicules
  const obstacles = [{ s: st.s, lat: st.lat }];
  if (comp) obstacles.push({ s: comp.s, lat: comp.lat });
  for (const a of agents) {
    let target = a.base;
    if (a.kind === "voiture") {
      let gap = 1e9;
      if (Math.abs(st.lat - a.lat) < 2) { const d = T.delta(a.s, st.s) * a.dir; if (d > 0) gap = d - 3; }
      for (const b of agents) if (b !== a && b.kind === "voiture" && Math.abs(b.lat - a.lat) < 1) { const d = T.delta(a.s, b.s) * a.dir; if (d > 0) gap = Math.min(gap, d - 5); }
      if (gap < 30) target = Math.min(target, Math.max(0, (gap - 1.5) * 0.45));
    }
    if (a.range) {
      let want = a.baseLat;
      const far = st.bellT > 0 ? 16 : 7;
      for (const o of obstacles) {
        const ds = T.delta(a.s, o.s) * a.dir;
        if (ds > -1.5 && ds < far && Math.abs(o.lat - a.lat) < 1.2) want = o.lat > a.lat ? o.lat - 1.4 : o.lat + 1.4;
      }
      a.lat += (clamp(want, a.range[0], a.range[1]) - a.lat) * Math.min(1, dt * (st.bellT > 0 ? 3.5 : 2.2));
    }
    a.v += clamp(target - a.v, -7 * dt, 2.5 * dt);
    a.s = T.wrap(a.s + a.dir * a.v * dt);
    T.point(a.s, a.lat, tmp);
    a.root.position.set(tmp.x, a.kind === "peniche" ? -0.25 : world.groundY(a.lat), tmp.z);
    if (a.kind === "spectateur") { const sg = a.lat > 0 ? -1 : 1; a.root.rotation.y = Math.atan2(tmp.nx * sg, tmp.nz * sg); }
    else a.root.rotation.y = Math.atan2(tmp.tx * a.dir, tmp.tz * a.dir);
    animateAgent(a, a.v, dt);
    // collision avec toi
    if (st.crashT <= 0 && a.kind !== "peniche") {
      const ds = T.delta(a.s, st.s);
      if (Math.abs(ds) < a.len + 0.9 && Math.abs(st.lat - a.lat) < a.wid + 0.35) {
        const rel = Math.abs(st.v - a.v * a.dir * 1);
        if (st.v > 1.2 || rel > 3) {
          toast(a.kind === "voiture" ? "💥 Accident avec une voiture ! Reste sur la piste cyclable." : a.kind === "cycliste" ? "💥 Collision avec un cycliste !" : "💥 Tu as percuté quelqu'un ! Ralentis et sonne (B).", 3);
          sound.bump(); st.shake = 1; st.crashT = 1.5;
        }
        st.v = 0;
        const push = st.lat >= a.lat ? 1 : -1;
        T.point(st.s, st.lat + push * 0.25, tmp); st.x = tmp.x; st.z = tmp.z;
      }
    }
  }

  // compagnon
  if (comp) {
    const a = { voiture: 3.2, cycliste: 1.4, joggeur: 2.2, pieton: 1.4 }[settings.comp];
    comp.v += clamp(comp.target - comp.v, -5 * dt, a * dt);
    comp.s = T.wrap(comp.s + comp.v * dt);
    T.point(comp.s, comp.lat, tmp);
    comp.root.position.set(tmp.x, world.groundY(comp.lat), tmp.z);
    comp.root.rotation.y = Math.atan2(tmp.tx, tmp.tz);
    animateAgent(comp, comp.v, dt);
  }
  world.anim.forEach((f) => f(dt, performance.now() / 1000));
  sound.update(st.v, st.assisting);
}

// ---------- caméra ----------
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
function placeCamera(dt) {
  const h = st.heading, fx = Math.sin(h), fz = Math.cos(h), lx = fz, lz = -fx;
  const shake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 0.08 : 0;
  bike.rider.visible = settings.cam !== 0;
  if (settings.cam === 0) {
    const side = Math.sin(st.lean) * 1.3;
    camera.position.set(st.x - fx * 0.25 + lx * side, st.y + 1.42 * Math.cos(st.lean) + shake, st.z - fz * 0.25 + lz * side);
    camera.rotation.set(-0.13 + shake, h + Math.PI, st.lean * 0.55);
    camera.fov = 70 + Math.min(st.v * 1.1, 16) + Math.min(22, Math.max(0, st.v - 14) * 0.3);
    camPos.copy(camera.position);
  } else {
    const far = Math.min(1.6, st.v / 30);
    const want = settings.cam === 1
      ? new THREE.Vector3(st.x - fx * (4.6 + far * 3), st.y + 2.1 + far, st.z - fz * (4.6 + far * 3))
      : new THREE.Vector3(st.x + lx * 7.5 - fx * 1.5, st.y + 2.2, st.z + lz * 7.5 - fz * 1.5);
    const first = camPos.lengthSq() === 0 || camPos.distanceTo(want) > 40;
    camPos.lerp(want, first ? 1 : 1 - Math.exp(-dt * 6));
    camera.position.copy(camPos); camera.position.y += shake;
    look.set(st.x + fx * (settings.cam === 1 ? 2 : 1), st.y + 1.0, st.z + fz * (settings.cam === 1 ? 2 : 1));
    camera.lookAt(look);
    camera.fov = 62 + Math.min(st.v * 0.6, 10);
  }
  if (window.__camOff) { // vue « photo » du vélo (outil de test)
    const [a, y, b] = window.__camOff;
    bike.rider.visible = false;
    camera.position.set(st.x + lx * a + fx * b, st.y + y, st.z + lz * a + fz * b);
    camera.lookAt(st.x, st.y + 0.6, st.z); camera.fov = 45;
  }
  camera.updateProjectionMatrix();
  sky.position.copy(camera.position); daySky.position.copy(camera.position);
  sun.position.set(st.x + SUN_DIR.x * 150, SUN_DIR.y * 150, st.z + SUN_DIR.z * 150);
  sun.target.position.set(st.x, 0, st.z);
}

// ---------- interface ----------
let hudT = 0;
function hud() {
  const hyper = settings.max >= HYPER;
  document.body.classList.toggle("hyper", hyper);
  if (hyper) { if (comp) comp.label.visible = false; return; }
  const kmh = st.v * 3.6;
  $("kmh").innerHTML = `${Math.round(kmh)}<small>km/h</small>`;
  const bar = $("bar").firstElementChild;
  bar.style.width = `${Math.min(100, (kmh / Math.max(50, settings.max)) * 100)}%`;
  bar.style.background = kmh > 25.5 ? "var(--bad)" : "var(--acc)";
  const lampTxt = settings.lamp ? ` · 💡 ${settings.lamp === 2 ? "boost" : "éco"} ${fmtH(st.lampHours / (settings.lamp === 2 ? 4 : 1))}` : "";
  $("sub").textContent = `${settings.eco ? "ÉCO" : "SPORT"} · max ${settings.max} · 🔋 ${Math.round(st.battery)} %${st.throttle ? " · 6 km/h" : ""}`;
  $("where").textContent = `${MAPS[settings.map].name} · ${world.zone(st.lat)}`;
  $("bat").textContent = `🔋 ${Math.round(st.battery)} % · ${(st.odo / 1000).toFixed(2)} km`;
  if (comp) {
    comp.label.visible = true;
    const gap = Math.round(world.track.delta(st.s, comp.s));
    const g = gap === 0 ? "pile à côté de toi" : gap > 0 ? `${gap} m devant toi` : `${-gap} m derrière toi`;
    $("comp").textContent = `${ICON[settings.comp]} ${settings.compSpeed} km/h · ${g}  ↺`;
  }
  const w = $("warn"); w.hidden = true; return;
  if (settings.max > 25) {
    w.hidden = false; w.classList.toggle("ok", !world.public);
    w.textContent = settings.max >= 100 ? `🚀 Mode fusée ${settings.max} km/h : aucun vélo ne fait ça en vrai, c'est pour le fun.` : world.public
      ? `⚠️ ${settings.max} km/h = débridé : interdit sur la voie publique. Ici, c'est un jeu.`
      : `🏁 Circuit fermé : tu peux tester le mode ${settings.max} km/h.`;
  } else if (st.battery <= 0) { w.hidden = false; w.classList.remove("ok"); w.textContent = "🪫 Batterie vide : plus d'assistance, il faut pédaler à la force des jambes."; }
  else w.hidden = true;
}
const fmtH = (h) => `${Math.floor(h)} h ${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;

// ---------- boucle ----------
const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  if (!scene) return;
  if (playing) {
    step(dt);
    hudT -= dt; if (hudT <= 0) { hudT = 0.08; hud(); }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $("toast").hidden = true; }
  }
  bike.root.position.set(st.x, st.y, st.z);
  bike.root.rotation.y = st.heading;
  bike.update(dt, { v: st.v, steer: st.steer, lean: st.lean, pedaling: st.pedaling, braking: st.braking, battery: st.battery, max: settings.max, eco: settings.eco, odo: st.odo, lamp: settings.lamp, night: !!settings.night, throttle: st.throttle, drawPhone: drawPhone });
  placeCamera(dt);
  renderer.render(scene, camera);
}

renderMenu();
renderModes();
frame();
// accès pour les tests
window.__v20 = { st, settings, get world() { return world; }, get agents() { return agents; }, get comp() { return comp; }, start };
