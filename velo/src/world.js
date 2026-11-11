// Les trois parcours : une rue de Bruxelles (zone 30), une piste fermée et un RAVeL le long d'un canal.
// Chaque parcours est une boucle (courbe fermée). Tout est rangé par rapport à cette courbe :
// « s » = distance le long de la boucle, « lat » = décalage latéral (positif = à gauche).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function rngFrom(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mod = (a, n) => ((a % n) + n) % n;

export class Track {
  constructor(pts, step = 1) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, "centripetal");
    const n = Math.round(curve.getLength() / step);
    const P = curve.getSpacedPoints(n);
    this.n = n;
    this.x = new Float32Array(n); this.z = new Float32Array(n);
    this.tx = new Float32Array(n); this.tz = new Float32Array(n);
    let L = 0;
    for (let i = 0; i < n; i++) {
      this.x[i] = P[i].x; this.z[i] = P[i].z;
      L += P[i].distanceTo(P[i + 1]);
    }
    this.L = L; this.step = L / n;
    for (let i = 0; i < n; i++) {
      const a = mod(i - 1, n), b = (i + 1) % n;
      let dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
  }
  wrap(s) { return mod(s, this.L); }
  // écart signé le plus court de a vers b
  delta(a, b) { return mod(b - a + this.L / 2, this.L) - this.L / 2; }
  at(s, out = {}) {
    const f = mod(s, this.L) / this.step;
    const i = Math.floor(f) % this.n, j = (i + 1) % this.n, a = f - Math.floor(f);
    out.x = this.x[i] + (this.x[j] - this.x[i]) * a;
    out.z = this.z[i] + (this.z[j] - this.z[i]) * a;
    let tx = this.tx[i] + (this.tx[j] - this.tx[i]) * a, tz = this.tz[i] + (this.tz[j] - this.tz[i]) * a;
    const l = Math.hypot(tx, tz) || 1;
    out.tx = tx / l; out.tz = tz / l;
    out.nx = out.tz; out.nz = -out.tx; // gauche
    return out;
  }
  point(s, lat, out = {}) {
    this.at(s, out);
    out.x += out.nx * lat; out.z += out.nz * lat;
    return out;
  }
  nearest(x, z, hint = -1) {
    let best = 1e18, bi = 0;
    const scan = (i) => { const dx = x - this.x[i], dz = z - this.z[i], d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } };
    if (hint < 0) for (let i = 0; i < this.n; i++) scan(i);
    else for (let k = -40; k <= 40; k++) scan(mod(hint + k, this.n));
    const dx = x - this.x[bi], dz = z - this.z[bi];
    const along = dx * this.tx[bi] + dz * this.tz[bi];
    const lat = dx * this.tz[bi] - dz * this.tx[bi];
    return { i: bi, s: this.wrap(bi * this.step + along), lat };
  }
  // virage : changement de direction sur ±span mètres (radians)
  bend(s, span = 12) {
    const a = this.at(s - span), b = this.at(s + span);
    return Math.acos(Math.min(1, a.tx * b.tx + a.tz * b.tz));
  }
}

// ---------- textures dessinées au chargement ----------
function canvasTex(size, draw) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function speckle(g, S, base, amount, n, size = 2) {
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - 0.5) * amount;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(Math.random() * S, Math.random() * S, size, size);
  }
}
const TEX = {};
function textures() {
  if (TEX.asphalt) return TEX;
  TEX.asphalt = canvasTex(256, (g, S) => speckle(g, S, "#45484d", 0.25, 9000, 2));
  TEX.bike = canvasTex(256, (g, S) => speckle(g, S, "#a5523d", 0.2, 7000, 2)); // piste cyclable « ocre-rouge » bruxelloise
  TEX.tartan = canvasTex(256, (g, S) => speckle(g, S, "#b4452f", 0.18, 9000, 2));
  TEX.grass = canvasTex(256, (g, S) => {
    speckle(g, S, "#4c7a2f", 0.35, 14000, 2);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(90,120,40,${Math.random() * 0.25})`; g.beginPath(); g.arc(Math.random() * S, Math.random() * S, 10 + Math.random() * 30, 0, 7); g.fill(); }
  });
  TEX.gravel = canvasTex(256, (g, S) => speckle(g, S, "#b3a68a", 0.45, 12000, 3));
  TEX.paving = canvasTex(256, (g, S) => {
    speckle(g, S, "#9c978e", 0.15, 5000, 2);
    g.strokeStyle = "#7d786f"; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); g.stroke(); }
    for (let r = 0; r < 4; r++) for (let i = 0; i <= 2; i++) { const x = (i + (r % 2) * 0.5) * S / 2; g.beginPath(); g.moveTo(x, r * S / 4); g.lineTo(x, (r + 1) * S / 4); g.stroke(); }
  });
  TEX.stone = canvasTex(256, (g, S) => speckle(g, S, "#8b8780", 0.3, 9000, 3));
  TEX.water = canvasTex(256, (g, S) => {
    g.fillStyle = "#2f5a6b"; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(200,230,240,${Math.random() * 0.18})`; g.lineWidth = 1 + Math.random() * 2; const x = Math.random() * S, y = Math.random() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10 + Math.random() * 30, y); g.stroke(); }
  });
  TEX.curb = canvasTex(64, (g, S) => { for (let i = 0; i < 2; i++) { g.fillStyle = i ? "#f2f2f2" : "#c8322a"; g.fillRect(0, i * S / 2, S, S / 2); } });
  // façades : 4 × 4 fenêtres (12 m), version jour et version « lumières allumées »
  const lit = [];
  for (let i = 0; i < 16; i++) lit.push(Math.random() < 0.45);
  TEX.facade = canvasTex(512, (g, S) => {
    speckle(g, S, "#e9e3d8", 0.12, 4000, 3);
    const c = S / 4;
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * c, y = Math.floor(i / 4) * c;
      g.fillStyle = "#cfc6b6"; g.fillRect(x + c * 0.22, y + c * 0.16, c * 0.56, c * 0.66);
      g.fillStyle = "#3d4955"; g.fillRect(x + c * 0.27, y + c * 0.2, c * 0.46, c * 0.58);
      g.fillStyle = "#6b7c8c"; g.fillRect(x + c * 0.27, y + c * 0.2, c * 0.46, c * 0.12);
      g.fillStyle = "#e9e3d8"; g.fillRect(x + c * 0.49, y + c * 0.2, c * 0.03, c * 0.58);
    }
    g.fillStyle = "#e9e3d8"; g.fillRect(0, 0, 3, 3); // coin uni pour les toits
  });
  TEX.facadeLit = canvasTex(512, (g, S) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, S, S);
    const c = S / 4;
    for (let i = 0; i < 16; i++) if (lit[i]) { g.fillStyle = Math.random() < 0.5 ? "#ffcf7a" : "#ffe3ad"; g.fillRect((i % 4) * c + c * 0.27, Math.floor(i / 4) * c + c * 0.2, c * 0.46, c * 0.58); }
  });
  TEX.pool = canvasTex(128, (g, S) => {
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    r.addColorStop(0, "rgba(255,210,140,0.55)"); r.addColorStop(1, "rgba(255,210,140,0)");
    g.fillStyle = r; g.fillRect(0, 0, S, S);
  });
  TEX.zone30 = canvasTex(256, (g, S) => {
    g.fillStyle = "#fff"; g.fillRect(0, 0, S, S);
    g.fillStyle = "#c81e1e"; g.beginPath(); g.arc(S / 2, S * 0.42, S * 0.3, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(S / 2, S * 0.42, S * 0.23, 0, 7); g.fill();
    g.fillStyle = "#111"; g.font = `bold ${S * 0.24}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("30", S / 2, S * 0.43); g.font = `bold ${S * 0.13}px system-ui, sans-serif`; g.fillText("ZONE", S / 2, S * 0.85);
  });
  TEX.ravel = canvasTex(256, (g, S) => {
    g.fillStyle = "#1f7a3c"; g.fillRect(0, 0, S, S);
    g.fillStyle = "#fff"; g.font = `bold ${S * 0.26}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("RAVeL", S / 2, S * 0.4); g.font = `${S * 0.12}px system-ui, sans-serif`; g.fillText("🚲 🚶 🐴", S / 2, S * 0.72);
  });
  return TEX;
}

// ---------- géométries le long de la boucle ----------
function ribbon(track, a, b, y, mat, uScale = 4, vScale = 4) {
  const n = track.n, pos = [], uv = [], nor = [], idx = [];
  const p = {};
  for (let i = 0; i <= n; i++) {
    track.at(i * track.step, p);
    const s = i * track.step;
    pos.push(p.x + p.nx * a, y, p.z + p.nz * a, p.x + p.nx * b, y, p.z + p.nz * b);
    uv.push(0, s / vScale, (b - a) / uScale, s / vScale);
    nor.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < n; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  return m;
}
function wall(track, off, y0, y1, mat) {
  const n = track.n, pos = [], uv = [], idx = [];
  const p = {};
  for (let i = 0; i <= n; i++) {
    track.at(i * track.step, p);
    const x = p.x + p.nx * off, z = p.z + p.nz * off;
    pos.push(x, y0, z, x, y1, z);
    uv.push(i * track.step / 2, 0, i * track.step / 2, 1);
  }
  for (let i = 0; i < n; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}
// rectangles posés au sol (lignes, passages piétons) : [s0, s1, lat0, lat1]
function marks(track, rects, y, mat) {
  const pos = [], idx = [];
  const a = {}, b = {};
  for (const [s0, s1, l0, l1] of rects) {
    const segs = Math.max(1, Math.ceil((s1 - s0) / 2));
    const base = pos.length / 3;
    for (let k = 0; k <= segs; k++) {
      const s = s0 + (s1 - s0) * k / segs;
      track.point(s, l0, a); track.point(s, l1, b);
      pos.push(a.x, y, a.z, b.x, y, b.z);
    }
    for (let k = 0; k < segs; k++) { const q = base + k * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  return m;
}
function dashed(track, lat, w, dash, gap, list = []) {
  for (let s = 0; s + dash < track.L; s += dash + gap) list.push([s, s + dash, lat - w / 2, lat + w / 2]);
  return list;
}

// ---------- objets ----------
function placeOn(track, s, lat, obj, faceDir = 1) {
  const p = track.point(s, lat);
  obj.position.set(p.x, obj.position.y, p.z);
  obj.rotation.y = Math.atan2(p.tx * faceDir, p.tz * faceDir);
  return obj;
}
function instanced(geo, mat, list, colorFn) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  im.count = list.length;
  list.forEach((m, i) => { im.setMatrixAt(i, m); if (colorFn) im.setColorAt(i, colorFn(i)); });
  im.castShadow = true; im.receiveShadow = true;
  return im;
}
function trees(scene, list, rng, kind = "round") {
  // list : [{x, z, h}]
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 1, 7).translate(0, 0.5, 0);
  const crownGeo = kind === "poplar" ? new THREE.IcosahedronGeometry(1, 1).scale(0.55, 1.6, 0.55) : new THREE.IcosahedronGeometry(1, 1);
  const trunkM = [], crownM = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const t of list) {
    const h = t.h, trunkH = kind === "poplar" ? h * 0.3 : h * 0.45;
    trunkM.push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, 0, t.z), q.identity(), new THREE.Vector3(1 + h * 0.03, trunkH, 1 + h * 0.03)));
    const r = kind === "poplar" ? h * 0.32 : h * 0.33;
    e.set(rng() * 0.3, rng() * 6, rng() * 0.3);
    crownM.push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, trunkH + r * (kind === "poplar" ? 1.3 : 0.75), t.z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(r, r, r)));
  }
  scene.add(instanced(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }), trunkM));
  const c = new THREE.Color();
  scene.add(instanced(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true, envMapIntensity: 0.4 }), crownM,
    () => c.setHSL(0.22 + rng() * 0.08, 0.5 + rng() * 0.2, 0.12 + rng() * 0.07).clone()));
}

function lampPosts(scene, track, list, night) {
  // list : [{s, lat}] ; la tête du lampadaire penche vers la route
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 6, 8).translate(0, 3, 0);
  const armGeo = new THREE.BoxGeometry(0.08, 0.08, 1.4).translate(0, 5.9, 0.6);
  const headGeo = new THREE.BoxGeometry(0.35, 0.12, 0.6).translate(0, 5.85, 1.25);
  const poles = [], heads = [];
  const poolGeo = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: textures().pool, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const pools = new THREE.Group();
  const o = new THREE.Object3D();
  for (const l of list) {
    const p = track.point(l.s, l.lat);
    o.position.set(p.x, 0, p.z);
    // le bras pointe vers le centre de la route
    const sgn = l.lat > 0 ? -1 : 1;
    o.rotation.set(0, Math.atan2(p.nx * sgn, p.nz * sgn), 0);
    o.updateMatrix();
    poles.push(o.matrix.clone());
    heads.push(o.matrix.clone());
    const pool = new THREE.Mesh(poolGeo, poolMat);
    const pp = track.point(l.s, l.lat + sgn * 1.4);
    pool.position.set(pp.x, 0.16, pp.z); pool.renderOrder = 2;
    pools.add(pool);
  }
  const metal = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.5, metalness: 0.6 });
  scene.add(instanced(poleGeo, metal, poles));
  scene.add(instanced(armGeo, metal, poles));
  const headMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffd28a, emissiveIntensity: 0 });
  scene.add(instanced(headGeo, headMat, heads));
  pools.visible = false; scene.add(pools);
  night.push((on) => { headMat.emissiveIntensity = on ? 3 : 0; pools.visible = on; });
}

function sign(scene, track, s, lat, tex, faceDir = 1, h = 2.4) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h, 8).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color: 0x8a9096, metalness: 0.6, roughness: 0.4 }));
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  plate.position.set(0, h + 0.2, 0.05);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshStandardMaterial({ color: 0x9aa0a6 }));
  back.position.set(0, h + 0.2, 0.04); back.rotation.y = Math.PI;
  g.add(pole, plate, back); pole.castShadow = true;
  placeOn(track, s, lat, g, -faceDir); // le panneau regarde les gens qui arrivent
  scene.add(g);
}

function buildings(scene, track, rng, side, from, night) {
  const geos = [];
  const col = new THREE.Color();
  const palette = ["#efe6d6", "#e5d3bd", "#d9c7b0", "#f2efe9", "#cdb79a", "#e8d9cf", "#c9c3b8", "#dccbb4", "#b9a28a", "#e0c9a6"];
  let s = 0;
  while (s < track.L - 10) {
    const w = 9 + rng() * 9;
    const mid = s + w / 2;
    if (track.bend(mid, 25) > 0.32) { s += 6; continue; } // carrefour/virage : place ouverte
    if (rng() < 0.08) { s += 7; continue; } // ruelle
    const d = 10 + rng() * 6, h = 9 + Math.floor(rng() * 5) * 3 + (rng() < 0.12 ? 9 : 0);
    const g = new THREE.BoxGeometry(d, h, w);
    // UV : fenêtres de 3 m
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      if (f === 2 || f === 3) { uv.setXY(i, 0.002, 0.998); continue; }
      const fw = f < 2 ? w : d;
      uv.setXY(i, uv.getX(i) * fw / 12, uv.getY(i) * h / 12);
    }
    g.translate(0, h / 2, 0);
    const p = track.point(mid, side * (from + d / 2));
    g.rotateY(Math.atan2(p.tx, p.tz));
    g.translate(p.x, 0, p.z);
    col.set(palette[Math.floor(rng() * palette.length)]);
    const c = []; for (let i = 0; i < g.attributes.position.count; i++) c.push(col.r, col.g, col.b);
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    geos.push(g);
    s += w;
  }
  const T = textures();
  const mat = new THREE.MeshStandardMaterial({ map: T.facade, vertexColors: true, roughness: 0.9, emissive: 0xffffff, emissiveMap: T.facadeLit, emissiveIntensity: 0 });
  const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh);
  night.push((on) => { mat.emissiveIntensity = on ? 1.2 : 0; });
}

function superellipse(A, B, e, count, wob = 0, rng) {
  const pts = [];
  for (let k = 0; k < count; k++) {
    const t = (k / count) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    const j = wob ? (rng() - 0.5) * wob : 0;
    pts.push([Math.sign(c) * Math.abs(c) ** e * A + j, Math.sign(s) * Math.abs(s) ** e * B + j]);
  }
  return pts;
}

// =====================================================================
export const MAPS = {
  rue: { name: "Rue à Bruxelles (zone 30)" },
  piste: { name: "Piste fermée" },
  ravel: { name: "RAVeL le long du canal" },
};

export function buildWorld(scene, id) {
  const rng = rngFrom(id === "rue" ? 7 : id === "piste" ? 11 : 23);
  const T = textures();
  const night = []; // fonctions appelées au passage jour/nuit
  const anim = [];  // fonctions appelées à chaque image
  const M = (map, uvRep, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.95, ...extra });
  const W = { id, night, anim };

  const ground = (tex, size) => {
    const g = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    g.attributes.uv.array.forEach((v, i, a) => (a[i] = v * size / 6));
    const m = new THREE.Mesh(g, M(tex)); m.position.y = -0.02; m.receiveShadow = true; scene.add(m);
  };

  if (id === "rue") {
    const track = new Track(superellipse(260, 150, 0.5, 64), 1);
    W.track = track;
    ground(T.paving, 1400);
    scene.add(ribbon(track, -4, 4, 0.0, M(T.asphalt), 4, 4));
    scene.add(ribbon(track, 4, 5.5, 0.004, M(T.bike), 1.5, 3));
    scene.add(ribbon(track, -5.5, -4, 0.004, M(T.bike), 1.5, 3));
    const pav = M(T.paving);
    scene.add(ribbon(track, 5.5, 9.5, 0.13, pav, 2, 2));
    scene.add(ribbon(track, -9.5, -5.5, 0.13, pav, 2, 2));
    const curb = new THREE.MeshStandardMaterial({ color: 0xb4b0a8, roughness: 0.9, side: THREE.DoubleSide });
    scene.add(wall(track, 5.5, 0, 0.13, curb), wall(track, -5.5, 0, 0.13, curb));
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 });
    const lines = dashed(track, 0, 0.12, 3, 6);
    lines.push([0, track.L, 3.92, 4.04], [0, track.L, -4.04, -3.92]);
    // passages piétons
    for (let s = 90; s < track.L - 20; s += 210) for (let l = -3.6; l < 3.6; l += 1) lines.push([s, s + 3.5, l, l + 0.5]);
    // vélos peints sur la piste cyclable : simples losanges
    scene.add(marks(track, lines, 0.012, white));
    buildings(scene, track, rng, 1, 9.5, night);
    buildings(scene, track, rng, -1, 9.5, night);
    const lamps = [], tl = [];
    for (let s = 0; s < track.L; s += 32) lamps.push({ s, lat: (Math.round(s / 32) % 2 ? 1 : -1) * 8.9 });
    lampPosts(scene, track, lamps, night);
    for (let s = 16; s < track.L; s += 32) for (const side of [-1, 1]) {
      if (rng() < 0.25) continue;
      const p = track.point(s + rng() * 4, side * 8.4);
      tl.push({ x: p.x, z: p.z, h: 7 + rng() * 4 });
    }
    trees(scene, tl, rng);
    for (let s = 40; s < track.L; s += 380) { sign(scene, track, s, -6.0, T.zone30, 1); sign(scene, track, s + 30, 6.0, T.zone30, -1); }
    W.bounds = [-9.2, 9.2];
    W.groundY = (lat) => (Math.abs(lat) > 5.5 ? 0.13 : 0);
    W.drag = () => 0;
    W.start = { s: 0, lat: -4.8 };
    W.lanes = { pieton: -6.2, joggeur: -6.2, cycliste: -4.25, voiture: -2 };
    W.zone = (lat) => (Math.abs(lat) > 5.5 ? "trottoir" : Math.abs(lat) > 4 ? "piste cyclable" : "route");
    W.public = true;
    W.ambient = [];
    for (let i = 0; i < 60; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      W.ambient.push({ kind: rng() < 0.85 ? "pieton" : "joggeur", s: rng() * track.L, lat: side * (7.2 + rng() * 1.6), dir: rng() < 0.5 ? 1 : -1, range: [side > 0 ? 5.8 : -9.2, side > 0 ? 9.2 : -5.8] });
    }
    for (let i = 0; i < 6; i++) W.ambient.push({ kind: "cycliste", s: rng() * track.L, lat: 4.75, dir: -1, speed: 4.5 + rng() * 2, range: [4.2, 5.3] });
    for (let i = 0; i < 12; i++) W.ambient.push({ kind: "voiture", s: (i / 12) * track.L, lat: 2, dir: -1, speed: 8.33 });
  }

  if (id === "piste") {
    const pts = [];
    for (let k = 0; k < 72; k++) {
      const t = (k / 72) * Math.PI * 2, r = 210 + 40 * Math.sin(3 * t) + 18 * Math.cos(2 * t + 1);
      pts.push([Math.cos(t) * r, Math.sin(t) * r * 0.75]);
    }
    const track = new Track(pts, 1);
    W.track = track;
    ground(T.grass, 1600);
    scene.add(ribbon(track, -3.6, 3.6, 0.0, M(T.asphalt), 4, 4));
    const curbM = new THREE.MeshStandardMaterial({ map: T.curb, roughness: 0.8 });
    scene.add(ribbon(track, 3.6, 4.3, 0.02, curbM, 1, 2), ribbon(track, -4.3, -3.6, 0.02, curbM, 1, 2));
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 });
    const lines = dashed(track, 0, 0.12, 4, 4);
    lines.push([0, track.L, 3.4, 3.52], [0, track.L, -3.52, -3.4]);
    scene.add(marks(track, lines, 0.012, white));
    // ligne de départ en damier
    const chk = [];
    for (let r = 0; r < 2; r++) for (let l = 0; l < 14; l++) if ((l + r) % 2 === 0) chk.push([r * 0.5, r * 0.5 + 0.5, -3.5 + l * 0.5, -3 + l * 0.5]);
    scene.add(marks(track, chk, 0.014, white));
    // arche de départ
    const arch = new THREE.Group();
    const archM = new THREE.MeshStandardMaterial({ color: 0x1f6feb, roughness: 0.5 });
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.5, 0.4).translate(0, 2.25, 0), archM);
    const l1 = leg.clone(); l1.position.x = 5; const l2 = leg.clone(); l2.position.x = -5;
    const top = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.9, 0.4), archM); top.position.y = 4.7;
    arch.add(l1, l2, top); arch.traverse((o) => (o.castShadow = true));
    placeOn(track, 0, 0, arch); scene.add(arch);
    const tl = [];
    for (let i = 0; i < 900; i++) {
      const s = rng() * track.L, lat = (rng() < 0.5 ? -1 : 1) * (16 + rng() * 120);
      const p = track.point(s, lat);
      const near = track.nearest(p.x, p.z);
      if (Math.abs(near.lat) < 14) continue;
      tl.push({ x: p.x, z: p.z, h: 6 + rng() * 8 });
    }
    trees(scene, tl, rng);
    W.bounds = [-40, 40];
    W.groundY = () => 0;
    W.drag = (lat) => (Math.abs(lat) > 4.3 ? 1.4 : 0);
    W.start = { s: 2, lat: -1.4 };
    W.lanes = { pieton: 1.4, joggeur: 1.4, cycliste: 1.4, voiture: 1.6 };
    W.zone = (lat) => (Math.abs(lat) > 4.3 ? "herbe" : "piste");
    W.public = false;
    W.ambient = [];
    for (let i = 0; i < 7; i++) W.ambient.push({ kind: "cycliste", s: rng() * track.L, lat: -2.8, dir: 1, speed: 5 + rng() * 3.5, range: [-3.3, -0.5] });
    for (let i = 0; i < 4; i++) W.ambient.push({ kind: "joggeur", s: rng() * track.L, lat: 6.5, dir: -1, range: [5.5, 8] });
    for (let i = 0; i < 40; i++) {
      const s = (Math.floor(rng() * 6) / 6) * track.L + rng() * 25, side = rng() < 0.7 ? 1 : -1;
      W.ambient.push({ kind: "spectateur", s, lat: side * (6 + rng() * 3), dir: rng() < 0.5 ? 1 : -1, speed: 0 });
    }
  }

  if (id === "ravel") {
    const track = new Track(superellipse(650, 110, 0.5, 72), 1);
    W.track = track;
    ground(T.grass, 1800);
    scene.add(ribbon(track, -1.5, 1.5, 0.02, M(T.asphalt), 3, 4));
    const grav = M(T.gravel);
    scene.add(ribbon(track, 1.5, 2.2, 0.015, grav, 1, 1), ribbon(track, -2.2, -1.5, 0.015, grav, 1, 1));
    // canal
    const stone = M(T.stone);
    scene.add(ribbon(track, 4.6, 5.4, 0.18, stone, 1, 1), ribbon(track, 29.4, 30.2, 0.18, stone, 1, 1));
    const sideM = new THREE.MeshStandardMaterial({ color: 0x77736b, roughness: 1, side: THREE.DoubleSide });
    scene.add(wall(track, 4.6, 0, 0.18, sideM));
    const waterMat = new THREE.MeshStandardMaterial({ map: T.water, roughness: 0.15, metalness: 0.2, color: 0xaaccdd });
    scene.add(ribbon(track, 5.4, 29.4, 0.04, waterMat, 8, 8));
    anim.push((dt, t) => { T.water.offset.set(Math.sin(t * 0.2) * 0.05, t * 0.02); });
    // route parallèle
    scene.add(ribbon(track, -12, -6, 0.01, M(T.asphalt), 4, 4));
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 });
    const lines = dashed(track, -9, 0.12, 3, 6);
    lines.push([0, track.L, -6.3, -6.18], [0, track.L, -11.82, -11.7]);
    scene.add(marks(track, lines, 0.022, white));
    // peupliers
    const tl = [];
    for (let s = 0; s < track.L; s += 9) {
      if (track.bend(s, 8) > 0.5) continue;
      for (const lat of [-3.6, 3.5]) { const p = track.point(s + rng() * 1.5, lat); tl.push({ x: p.x, z: p.z, h: 14 + rng() * 6 }); }
    }
    trees(scene, tl, rng, "poplar");
    const far = [];
    for (let i = 0; i < 700; i++) {
      const p = track.point(rng() * track.L, -(18 + rng() * 140));
      if (Math.abs(track.nearest(p.x, p.z).lat) < 16) continue;
      far.push({ x: p.x, z: p.z, h: 6 + rng() * 9 });
    }
    trees(scene, far, rng);
    // bancs et bornes
    const benchM = new THREE.MeshStandardMaterial({ color: 0x7a5534, roughness: 0.9 });
    for (let s = 120; s < track.L; s += 260) {
      const b = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.45), benchM); seat.position.y = 0.45;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 0.06), benchM); back.position.set(0, 0.7, -0.2);
      b.add(seat, back); b.traverse((o) => (o.castShadow = true));
      const p = track.point(s, 2.9);
      b.position.set(p.x, 0, p.z); b.rotation.y = Math.atan2(p.nx, p.nz); // face au canal
      scene.add(b);
    }
    for (let s = 60; s < track.L; s += 900) sign(scene, track, s, -2.5, T.ravel, 1, 1.6);
    const postM = new THREE.MeshStandardMaterial({ color: 0xf0f0f0 });
    for (let s = 0; s < track.L; s += 200) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.18).translate(0, 0.35, 0), postM);
      const p = track.point(s, -2.4); k.position.set(p.x, 0, p.z); k.castShadow = true; scene.add(k);
    }
    W.bounds = [-12.5, 4.5];
    W.groundY = () => 0.02;
    W.drag = (lat) => (lat > 2.2 || (lat < -2.2 && lat > -6) ? 0.9 : Math.abs(lat) > 1.5 && Math.abs(lat) <= 2.2 ? 0.25 : 0);
    W.start = { s: 0, lat: -0.7 };
    W.lanes = { pieton: 0.75, joggeur: 0.75, cycliste: 0.75, voiture: -10.5 };
    W.zone = (lat) => (lat < -6 ? "route" : Math.abs(lat) <= 1.5 ? "RAVeL" : Math.abs(lat) <= 2.2 ? "gravier" : "herbe");
    W.public = true;
    W.ambient = [];
    for (let i = 0; i < 28; i++) { const d = rng() < 0.5 ? 1 : -1; W.ambient.push({ kind: "pieton", s: rng() * track.L, lat: -0.65 * d, dir: d, range: [-1.4, 1.4] }); }
    for (let i = 0; i < 8; i++) { const d = rng() < 0.5 ? 1 : -1; W.ambient.push({ kind: "joggeur", s: rng() * track.L, lat: -0.6 * d, dir: d, range: [-1.4, 1.4] }); }
    for (let i = 0; i < 10; i++) { const d = rng() < 0.5 ? 1 : -1; W.ambient.push({ kind: "cycliste", s: rng() * track.L, lat: -0.7 * d, dir: d, speed: 4.2 + rng() * 2.5, range: [-1.3, 1.3] }); }
    for (let i = 0; i < 8; i++) W.ambient.push({ kind: "voiture", s: (i / 8) * track.L, lat: -7.5, dir: -1, speed: 13.9 });
    W.ambient.push({ kind: "peniche", s: 300, lat: 15, dir: 1, speed: 2.2 }, { kind: "peniche", s: 1800, lat: 21, dir: -1, speed: 2.6 });
  }
  return W;
}
