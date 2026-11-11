// Les gens et les véhicules : piétons, joggeurs, cyclistes, voitures, péniches.
// Tous se déplacent le long de la boucle (s, lat) et sont animés simplement.
import * as THREE from "three";

const mats = new Map();
function mat(color, extra) {
  const k = color + (extra ? JSON.stringify(extra) : "");
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra }));
  return mats.get(k);
}
const pick = (rng, a) => a[Math.floor(rng() * a.length)];
const SKIN = [0xf1c7a5, 0xd9a77e, 0xa8714a, 0x7a4b2c, 0x5a3520, 0xe8b996];
const SHIRT = [0xc0392b, 0x2e86de, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xecf0f1, 0x34495e, 0xe67e22, 0x16a085, 0xd35400, 0x2c3e50, 0xff6b9d];
const PANTS = [0x2c3e50, 0x1b1f24, 0x34495e, 0x5d6d7e, 0x7f8c8d, 0x3b5998, 0x6e4b3a];
const HAIR = [0x1a1a1a, 0x3b2a1d, 0x6b4a2b, 0xc9a66b, 0x8a8a8a];

const G = {};
function geos() {
  if (G.torso) return G;
  G.torso = new THREE.CapsuleGeometry(0.16, 0.32, 4, 10).scale(1, 1, 0.62);
  G.head = new THREE.SphereGeometry(0.105, 14, 10);
  G.hair = new THREE.SphereGeometry(0.112, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  G.arm = new THREE.CylinderGeometry(0.05, 0.042, 0.6, 8).translate(0, -0.3, 0);
  G.leg = new THREE.CylinderGeometry(0.075, 0.055, 0.88, 8).translate(0, -0.44, 0);
  G.shoe = new THREE.BoxGeometry(0.1, 0.07, 0.24).translate(0, -0.9, 0.05);
  G.wheel = new THREE.TorusGeometry(0.31, 0.028, 8, 28).rotateY(Math.PI / 2);
  return G;
}

export function makePerson(rng, o = {}) {
  const g = geos();
  const root = new THREE.Group();
  const skin = mat(o.skin ?? pick(rng, SKIN)), shirt = mat(o.shirt ?? pick(rng, SHIRT)), pants = mat(o.pants ?? pick(rng, PANTS));
  const upper = new THREE.Group(); upper.position.y = 0.92; root.add(upper);
  const torso = new THREE.Mesh(g.torso, shirt); torso.position.y = 0.33; upper.add(torso);
  const head = new THREE.Mesh(g.head, skin); head.position.y = 0.74; upper.add(head);
  const hair = new THREE.Mesh(g.hair, mat(o.hair ?? pick(rng, HAIR))); hair.position.y = 0.76; upper.add(hair);
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(s * 0.22, 0.56, 0); a.rotation.z = s * 0.06;
    a.add(new THREE.Mesh(g.arm, shirt)); upper.add(a); arms.push(a);
    const l = new THREE.Group(); l.position.set(s * 0.09, 0.92, 0);
    l.add(new THREE.Mesh(g.leg, pants), new THREE.Mesh(g.shoe, mat(0x222222))); root.add(l); legs.push(l);
  }
  const sc = o.scale ?? 0.9 + rng() * 0.2;
  root.scale.setScalar(sc);
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { root, upper, arms, legs, phase: rng() * 6 };
}

export function walk(p, v, dt) {
  const run = v > 2.3;
  p.phase += dt * (run ? 3.2 + v * 0.9 : v * 4.2);
  const A = v < 0.05 ? 0 : run ? 0.9 : 0.42 + v * 0.05;
  const s = Math.sin(p.phase);
  p.legs[0].rotation.x = A * s; p.legs[1].rotation.x = -A * s;
  p.arms[0].rotation.x = -A * s * (run ? 1.1 : 0.7); p.arms[1].rotation.x = A * s * (run ? 1.1 : 0.7);
  if (run) { p.arms[0].children[0].rotation.x = p.arms[1].children[0].rotation.x = 0; }
  p.upper.rotation.x = run ? 0.16 : 0.02;
  p.upper.position.y = 0.92 + Math.abs(Math.cos(p.phase)) * (run ? 0.06 : 0.02);
}

export function makeCyclist(rng, o = {}) {
  const g = geos();
  const root = new THREE.Group();
  const frameM = mat(o.frame ?? pick(rng, [0xc0392b, 0x2e86de, 0x111111, 0xf1c40f, 0x27ae60, 0xecf0f1]), { metalness: 0.4, roughness: 0.4 });
  const tireM = mat(0x161616);
  const wheels = [];
  for (const z of [-0.52, 0.52]) { const w = new THREE.Mesh(g.wheel, tireM); w.position.set(0, 0.34, z); root.add(w); wheels.push(w); }
  const T = (a, b, r = 0.022) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 6), frameM);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
    root.add(m);
  };
  T([0, 0.34, -0.52], [0, 0.4, 0]); T([0, 0.4, 0], [0, 0.92, -0.18]); T([0, 0.4, 0], [0, 0.95, 0.4]);
  T([0, 0.9, -0.15], [0, 0.95, 0.4]); T([0, 0.34, -0.52], [0, 0.9, -0.16]); T([0, 0.34, 0.52], [0, 1.0, 0.4]);
  T([-0.25, 1.05, 0.4], [0.25, 1.05, 0.4], 0.016);
  const p = makePerson(rng, { ...o, scale: 1 });
  p.root.position.set(0, 0.05, -0.22);
  p.upper.rotation.x = 0.45;
  p.arms.forEach((a) => (a.rotation.x = -1.05));
  root.add(p.root);
  if (rng() < 0.6) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(pick(rng, [0xffffff, 0x111111, 0xe74c3c, 0x3498db]))); h.position.y = 0.77; p.upper.add(h); }
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { root, person: p, wheels, phase: rng() * 6 };
}
export function pedal(c, v, dt) {
  c.phase += dt * (v / 0.34 / 2.2 + 0.1);
  for (const w of c.wheels) w.rotation.x += (v * dt) / 0.34;
  const s = Math.sin(c.phase);
  c.person.legs[0].rotation.x = -0.45 + 0.32 * s;
  c.person.legs[1].rotation.x = -0.45 - 0.32 * s;
  c.person.upper.position.y = 0.92;
}

export function makeCar(rng, o = {}) {
  const root = new THREE.Group();
  const paint = mat(o.color ?? pick(rng, [0xecf0f1, 0x1b1f24, 0x7f8c8d, 0xc0392b, 0x2e86de, 0x2c3e50, 0xbdc3c7, 0x8e44ad, 0x16a085]), { metalness: 0.5, roughness: 0.35 });
  const glass = mat(0x1d2730, { metalness: 0.6, roughness: 0.1 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.62, 4.3), paint); body.position.y = 0.62;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.2, 1.0), paint); nose.position.set(0, 0.98, 1.5); nose.rotation.x = 0.12;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.6, 2.2), glass); cabin.position.set(0, 1.22, -0.25);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.05, 1.9), paint); roof.position.set(0, 1.54, -0.3);
  root.add(body, nose, cabin, roof);
  const wheels = [];
  const wg = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 18).rotateZ(Math.PI / 2);
  for (const x of [-0.82, 0.82]) for (const z of [-1.35, 1.35]) { const w = new THREE.Mesh(wg, mat(0x141414)); w.position.set(x, 0.33, z); root.add(w); wheels.push(w); }
  const head = mat(0xffffff, { emissive: 0xfff2cc, emissiveIntensity: 0.3 });
  const tail = mat(0x550000, { emissive: 0xff2020, emissiveIntensity: 0.6 });
  for (const x of [-0.65, 0.65]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.05), head); h.position.set(x, 0.75, 2.16); root.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.05), tail); t.position.set(x, 0.8, -2.16); root.add(t);
  }
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { root, wheels, head, tail };
}

export function makeBarge(rng) {
  const root = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 38), mat(0x5b1f1f)); hull.position.y = 0.4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.6, 26), mat(0x2b2f36)); deck.position.set(0, 1.2, 3);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 5), mat(0xf0f0f0)); cab.position.set(0, 2.0, -15.5);
  root.add(hull, deck, cab);
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { root };
}

// étiquette flottante au-dessus du compagnon
export function makeLabel() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(2.6, 0.65, 1); sp.renderOrder = 10;
  sp.setText = (txt, color = "#ff8a3d") => {
    const g = c.getContext("2d");
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = "#0d1117d0"; g.beginPath(); g.roundRect(8, 14, 496, 100, 40); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.fillStyle = "#fff"; g.font = "bold 50px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(txt, 256, 66);
    tex.needsUpdate = true;
  };
  return sp;
}

export const SPEED = { pieton: [1.1, 1.6], joggeur: [2.4, 3.3], spectateur: [0, 0] };

export function makeAgent(kind, rng, o = {}) {
  if (kind === "voiture") return { kind, ...makeCar(rng, o), len: 2.2, wid: 0.95 };
  if (kind === "peniche") return { kind, ...makeBarge(rng), len: 19, wid: 2.6 };
  if (kind === "cycliste") return { kind, ...makeCyclist(rng, o), len: 0.9, wid: 0.35 };
  const p = makePerson(rng, o);
  return { kind, root: p.root, person: p, len: 0.3, wid: 0.3 };
}

export function animateAgent(a, v, dt) {
  if (a.kind === "voiture") { for (const w of a.wheels) w.rotation.x += (v * dt) / 0.33; return; }
  if (a.kind === "cycliste") return pedal(a, v, dt);
  if (a.person) walk(a.person, v, dt);
}
