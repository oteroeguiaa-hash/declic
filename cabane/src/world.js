// La forêt : un hectare de sous-bois dense (100 × 100 m) entouré d'une lisière de forêt lointaine.
// Relief doux, mares, litière, mousse, arbres 3D avec niveaux de détail, sous-bois en couches,
// objets à ramasser (branches, pierres, champignons, baies) et collisions des troncs et des grosses branches.
import * as THREE from "three";
import { mulberry32, createNoise2D, fbm, smoothstep, clamp } from "./noise.js";
import { makeAtlas, makeTree, makeFern, makeShrub, makeGroundCover, makeLeafBush, makeLog, makeLitter, makeVegetationMaterial, makeVegetationDepthMaterial, vegUniforms, Builder, UV, V, tint } from "./trees.js";
import { litterTexture, mossTexture, rockTexture, endGrainTexture } from "./textures.js";

export const HALF = 50;          // zone jouable : 100 × 100 m
export const RING = 96;          // la forêt continue jusque-là (décor)
const TAU = Math.PI * 2;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const UPV = new THREE.Vector3(0, 1, 0);

// ---------- Petits végétaux propres à Sous-bois ----------
// Plante herbacée (balsamine, ortie, anémone…) : pousses dressées de feuilles
function makeHerb(seed) {
  const rand = mulberry32(seed);
  const b = new Builder();
  const crown = V(0, -0.4, 0);
  const n = 6 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU, lean = 0.25 + rand() * 0.6;
    const d = V(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize();
    const size = 0.38 + rand() * 0.38;
    const right = new THREE.Vector3().crossVectors(d, UPV);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0); else right.normalize();
    right.applyAxisAngle(d, (rand() - 0.5) * 1.2);
    const c = V(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08).addScaledVector(d, size * 0.5);
    b.card(c, right, d, size * 0.75, size, rand() < 0.5 ? UV.beechLeaves : UV.birchLeaves, tint(0xbadc8a, 0.7 + rand() * 0.45), crown, 1.0, [0.02, 0.6]);
  }
  return b.build();
}
// Ronces : tiges arquées et feuilles sombres (limite de la zone)
function makeBramble(seed) {
  const rand = mulberry32(seed);
  const b = new Builder();
  const crown = V(0, 0.5, 0);
  for (let i = 0; i < 9; i++) {
    const a = rand() * TAU, L = 1.2 + rand() * 1.3;
    const p0 = V(0, 0, 0), p1 = V(Math.cos(a) * L * 0.4, 0.9 + rand() * 0.6, Math.sin(a) * L * 0.4), p2 = V(Math.cos(a) * L, 0.1 + rand() * 0.4, Math.sin(a) * L);
    b.tube([p0, p1, p2], [0.012, 0.01, 0.006], 3, UV.beechBark, tint(0x7a4a50), 0.2);
    for (let k = 0; k < 4; k++) {
      const t = 0.3 + k * 0.2, p = p0.clone().lerp(p1, Math.min(1, t * 2)).lerp(p2, Math.max(0, t * 2 - 1));
      b.w = [0.05, 0.4];
      b.cluster(p, 0.6 + rand() * 0.3, UV.small, tint(0x6a8c48, 0.6 + rand() * 0.3), crown, rand, 2);
    }
  }
  b.w = [0, 0];
  return b.build();
}
// Branche morte au sol (à ramasser)
function makeStick(seed) {
  const rand = mulberry32(seed);
  const b = new Builder();
  const pts = [], rad = [];
  for (let i = 0; i <= 5; i++) { pts.push(V(-0.8 + i * 0.32, 0.035 + (rand() - 0.5) * 0.02, (rand() - 0.5) * 0.08)); rad.push(0.034 - i * 0.004); }
  b.tube(pts, rad, 5, UV.oakBark, tint(0xcdbca0), 0.3);
  for (let k = 0; k < 2; k++) {
    const q = pts[1 + k * 2], s = k ? 1 : -1;
    b.tube([q, q.clone().add(V(0.15, 0.03, s * 0.22)), q.clone().add(V(0.25, 0.05, s * 0.36))], [0.016, 0.01, 0.005], 3, UV.oakBark, tint(0xcdbca0), 0.3);
  }
  return b.build();
}
// Champignon (cèpe) : pied clair, chapeau brun
function makeMushroom() {
  const geos = [];
  const stem = new THREE.CylinderGeometry(0.022, 0.03, 0.09, 8); stem.translate(0, 0.045, 0);
  const capPts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; capPts.push(new THREE.Vector2(Math.sin(t * Math.PI / 2) * 0.065 + 0.001, Math.cos(t * Math.PI / 2) * 0.045)); }
  capPts.push(new THREE.Vector2(0.001, 0));
  const cap = new THREE.LatheGeometry(capPts, 12); cap.translate(0, 0.085, 0);
  const col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g.toNonIndexed(); };
  geos.push(col(stem, new THREE.Color(0xd8ccb0)), col(cap, new THREE.Color(0x6a3e1e)));
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const arrs = geos.map((g) => g.attributes[name].array), len = arrs.reduce((s, a) => s + a.length, 0), m = new Float32Array(len);
    let o = 0; for (const a of arrs) { m.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(m, 3));
  }
  return out;
}
// Rocher : icosaèdre déformé, mousse sur le dessus
export function makeRock(seed, R, mossy = true) {
  const rand = mulberry32(seed);
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3);
  const nz = createNoise2D(seed);
  const tmp = new THREE.Vector3();
  const sx = 1 + rand() * 0.4, sz = 0.8 + rand() * 0.4, sy = 0.55 + rand() * 0.25;
  for (let i = 0; i < n; i++) {
    tmp.fromBufferAttribute(p, i);
    const k = 1 + nz(tmp.x * 1.7 + tmp.y, tmp.z * 1.7) * 0.18 + nz(tmp.x * 5, tmp.z * 5 + tmp.y * 3) * 0.05;
    tmp.multiplyScalar(k * R); tmp.x *= sx; tmp.y *= sy; tmp.z *= sz;
    if (tmp.y < -R * 0.2) tmp.y = -R * 0.2 + (tmp.y + R * 0.2) * 0.2;
    p.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  g.computeVertexNormals();
  const nr = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    const up = nr.getY(i), m = mossy ? smoothstep(0.35, 0.8, up + nz(p.getX(i) * 2, p.getZ(i) * 2) * 0.3) : 0;
    const c = new THREE.Color(0xa8a69c).lerp(new THREE.Color(0x5a7a2a), m);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

// ---------- Nuage d'instances rechargé autour du joueur ----------
class Scatter {
  constructor(scene, geo, mat, items, opts = {}) {
    this.items = items;
    this.radius = opts.radius ?? 40;
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, opts.cap ?? items.length));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !!opts.castShadow;
    this.mesh.receiveShadow = opts.receiveShadow ?? true;
    if (opts.depthMat) this.mesh.customDepthMaterial = opts.depthMat;
    this.mesh.count = 0;
    scene.add(this.mesh);
    for (const it of items) {
      _q.setFromEuler(_e.set(it.tx || 0, it.ry, it.tz || 0));
      _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.s, it.sy ?? it.s, it.s));
      it.m = _m.toArray(new Float32Array(16));
      if (it.alive === undefined) it.alive = true;
    }
    this.cx = 1e9; this.cz = 1e9;
  }
  refill(cx, cz, force = false) {
    if (!force && Math.hypot(cx - this.cx, cz - this.cz) < 2) return;
    this.cx = cx; this.cz = cz;
    const R2 = this.radius * this.radius, arr = this.mesh.instanceMatrix.array, cap = this.mesh.instanceMatrix.count;
    let n = 0;
    for (const it of this.items) {
      if (!it.alive) continue;
      const dx = it.x - cx, dz = it.z - cz;
      if (dx * dx + dz * dz > R2) continue;
      if (n >= cap) break;
      arr.set(it.m, n * 16); n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------- La forêt ----------
export class Forest {
  constructor(renderer, scene, colliders, Q) {
    this.renderer = renderer; this.scene = scene; this.col = colliders; this.Q = Q;
    this.nA = createNoise2D(101); this.nB = createNoise2D(202); this.nC = createNoise2D(303); this.nD = createNoise2D(404);
    this.pools = [
      { x: -17, z: 13, r: 6.5 }, { x: 23, z: -16, r: 4.8 }, { x: 9, z: 31, r: 3.8 }, { x: -31, z: -27, r: 5.2 }, { x: 36, z: 22, r: 3.2 },
    ];
    for (const p of this.pools) {   // niveau de l'eau : un peu sous le bord le plus bas
      let lo = Infinity;
      for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; lo = Math.min(lo, this.height(p.x + Math.cos(a) * p.r * 1.05, p.z + Math.sin(a) * p.r * 1.05)); }
      p.level = lo - 0.12;
    }
    this.trees = []; this.scatters = {}; this.pickables = []; this.lodTimer = 0; this.fallers = [];
  }

  // Relief : ondulations douces, creux des mares
  rawHeight(x, z) {
    return fbm(this.nA, x / 48, z / 48, 3) * 1.7 + this.nB(x / 11, z / 11) * 0.28 + this.nB(x / 2.7 + 40, z / 2.7) * 0.05;
  }
  height(x, z) {
    let h = this.rawHeight(x, z);
    for (const p of this.pools) {
      const d = Math.hypot(x - p.x, z - p.z) / p.r;
      if (d < 1.5) h -= 1.0 * (1 - smoothstep(0.25, 1.45, d));
    }
    return h;
  }
  normal(x, z, out = new THREE.Vector3()) {
    const e = 0.3;
    return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize();
  }
  poolAt(x, z) {
    for (const p of this.pools) if (Math.hypot(x - p.x, z - p.z) < p.r * 1.4 && this.height(x, z) < p.level) return p;
    return null;
  }
  // distance au bord de l'eau (négatif dans l'eau)
  wetness(x, z) {
    let w = 0;
    for (const p of this.pools) w = Math.max(w, 1 - smoothstep(0.9, 1.9, Math.hypot(x - p.x, z - p.z) / p.r));
    return w;
  }
  inPlay(x, z, m = 0) { return Math.abs(x) < HALF - m && Math.abs(z) < HALF - m; }

  async build(progress) {
    const tick = async (f, label) => { progress(f, label); await new Promise((r) => setTimeout(r, 0)); };
    const Q = this.Q;
    await tick(0.05, "Feuilles et écorces…");
    this.atlas = makeAtlas(this.renderer, Q.atlas);
    this.vegMat = makeVegetationMaterial(this.atlas, { a2c: Q.a2c });
    this.vegDepth = makeVegetationDepthMaterial(this.atlas);
    await tick(0.22, "Sol de la forêt…");
    this.buildGround();
    await tick(0.35, "Arbres…");
    await this.buildTrees(tick);
    await tick(0.75, "Sous-bois…");
    this.buildUnder();
    await tick(0.9, "Mares…");
    this.buildWater();
    const eg = endGrainTexture(this.renderer);
    this.endGrain = eg;
    this.stumpMat = new THREE.MeshStandardMaterial({ map: eg.map, normalMap: eg.normal, roughness: 0.9 });
  }

  // ---------- Sol ----------
  buildGround() {
    const SEG = this.Q.groundSeg, SIZE = RING * 2;
    const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, n = p.count;
    const uv = g.attributes.uv, mix = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, this.height(x, z));
      uv.setXY(i, x / 2.4, z / 2.4);
      const wet = this.wetness(x, z);
      const moss = clamp(smoothstep(0.1, 0.6, fbm(this.nC, x / 14, z / 14, 3) + wet * 0.5), 0, 1);
      mix[i * 2] = moss; mix[i * 2 + 1] = wet;
    }
    g.setAttribute("aMix", new THREE.BufferAttribute(mix, 2));
    g.computeVertexNormals();
    const lit = litterTexture(this.renderer, this.Q.groundTex), moss = mossTexture(this.renderer, this.Q.groundTex / 2);
    const mat = new THREE.MeshStandardMaterial({ map: lit.map, normalMap: lit.normal, roughness: 0.95, metalness: 0 });
    mat.normalScale.set(1.2, 1.2);
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uMoss = { value: moss.map };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aMix;\nvarying vec2 vMix;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMix = aMix;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uMoss;\nvarying vec2 vMix;\nfloat gMoss;")
        .replace("#include <map_fragment>", `
  vec4 c1 = texture2D(map, vMapUv);
  vec4 c2 = texture2D(map, vMapUv * 0.37 + vec2(0.31, 0.71));
  vec4 lit = mix(c1, c2, 0.4);
  vec4 ms = texture2D(uMoss, vMapUv * 1.7);
  gMoss = smoothstep(0.42, 0.62, vMix.x + (c2.r - 0.3) * 0.35);
  vec4 col = mix(lit, ms, gMoss);
  col.rgb *= mix(1.0, 0.5, vMix.y);
  diffuseColor *= col;`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.45, vMix.y * 0.8);")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gMoss * 0.6));");
    };
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.ground = mesh;
  }

  // ---------- Arbres ----------
  async buildTrees(tick) {
    const rand = mulberry32(4242);
    const variants = { beech: 3, oak: 2, ancient: 1, pine: 2, fir: 1, birch: 2, young: 3, dead: 1, scots: 1 };
    this.geos = {};
    let done = 0;
    const total = Object.values(variants).reduce((s, x) => s + x, 0);
    for (const [k, nv] of Object.entries(variants)) {
      this.geos[k] = [];
      for (let v = 0; v < nv; v++) { this.geos[k].push(makeTree(k, 17 + v * 101 + k.length * 7)); done++; }
      await tick(0.35 + (done / total) * 0.25, "Arbres…");
    }
    // Essence selon l'endroit : îlot de conifères, bouleaux près de l'eau, hêtraie-chênaie ailleurs
    const pick = (x, z) => {
      const conif = fbm(this.nD, x / 38 + 3, z / 38, 2), wet = this.wetness(x, z), r = rand();
      if (wet > 0.3) return r < 0.6 ? "birch" : r < 0.85 ? "young" : "dead";
      if (conif > 0.28) return r < 0.55 ? "pine" : r < 0.8 ? "fir" : r < 0.9 ? "scots" : "young";
      if (r < 0.42) return "beech";
      if (r < 0.64) return "oak";
      if (r < 0.68) return "ancient";
      if (r < 0.77) return "birch";
      if (r < 0.95) return "young";
      return "dead";
    };
    const pts = [];
    const tooClose = (x, z, d) => pts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < d * d);
    const clearing = (x, z) => Math.hypot(x - 2, z + 3) < 7.5;
    // Grands arbres (grille irrégulière)
    const STEP = 5.6;
    for (let gx = -RING; gx <= RING; gx += STEP) for (let gz = -RING; gz <= RING; gz += STEP) {
      const x = gx + (rand() - 0.5) * STEP * 0.9, z = gz + (rand() - 0.5) * STEP * 0.9;
      const inPlay = this.inPlay(x, z, -4);
      if (Math.hypot(x, z) > RING + 4 || Math.abs(x) > RING || Math.abs(z) > RING) continue;
      if (rand() < 0.12 || clearing(x, z)) continue;
      if (this.poolAt(x, z) || this.wetness(x, z) > 0.75) continue;
      let kind = pick(x, z);
      if (kind === "young" && !inPlay) kind = "beech";
      if (tooClose(x, z, kind === "ancient" ? 6 : 2.6)) continue;
      pts.push({ x, z, kind, inPlay });
    }
    // Jeunes arbres et gaulis (sous-étage dense)
    for (let i = 0; i < this.Q.young; i++) {
      const x = (rand() - 0.5) * 2 * (HALF + 4), z = (rand() - 0.5) * 2 * (HALF + 4);
      if (clearing(x, z) || this.poolAt(x, z) || tooClose(x, z, 1.6)) continue;
      pts.push({ x, z, kind: "young", inPlay: true });
    }
    for (const p of pts) {
      const vs = this.geos[p.kind], v = Math.floor(rand() * vs.length);
      const s = p.kind === "young" ? 0.7 + rand() * 0.7 : p.kind === "ancient" ? 0.9 + rand() * 0.2 : 0.78 + rand() * 0.4;
      const y = this.height(p.x, p.z);
      const t = { kind: p.kind, v, x: p.x, y, z: p.z, ry: rand() * TAU, s, alive: true, near: p.inPlay, hits: 0, cols: [] };
      _q.setFromAxisAngle(UPV, t.ry);
      _m.compose(_p.set(t.x, t.y, t.z), _q, _s.set(s, s, s));
      t.m = _m.toArray(new Float32Array(16));
      t.matrix = _m.clone();
      this.trees.push(t);
      if (p.inPlay) this.addTreeColliders(t);
    }
    // Maillages instanciés : lod0 (près), lod1 (moyen), lointain (décor) et doublure allégée qui ne sert qu'aux ombres
    // (invisible à l'écran : ses sommets sont envoyés hors champ ; la carte d'ombres utilise customDepthMaterial).
    this.shadowOnlyMat = new THREE.ShaderMaterial({ vertexShader: "void main(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }", fragmentShader: "void main(){ gl_FragColor = vec4(0.0); }" });
    this.treeMeshes = [];
    for (const [k, vs] of Object.entries(this.geos)) vs.forEach((g, v) => {
      const list = this.trees.filter((t) => t.kind === k && t.v === v);
      if (!list.length) return;
      const mk = (geo, shadowOnly) => {
        const im = new THREE.InstancedMesh(geo, shadowOnly ? this.shadowOnlyMat : this.vegMat, list.length);
        im.count = 0; im.frustumCulled = false;
        im.receiveShadow = !shadowOnly; im.castShadow = shadowOnly;
        im.customDepthMaterial = this.vegDepth;
        this.scene.add(im);
        return im;
      };
      const e = { kind: k, v, list, lod0: mk(g[0], false), lod1: mk(g[1], false), far: mk(g[2], false), shadow: mk(g[2], true) };
      this.treeMeshes.push(e);
    });
    this.refreshShadowCasters();
  }
  addTreeColliders(t) {
    const S = this.geos[t.kind][t.v].skel;
    for (const b of S.branches) {
      if (b.level > 1) continue;
      const n = b.pts.length;
      const rad = (i) => b.radii[i] * (b.flare ? 1 + 0.55 * Math.exp(-(i / (n - 1)) * 9) : 1) * t.s;
      for (let i = 0; i < n - 1; i++) {
        const r = (rad(i) + rad(i + 1)) / 2;
        if (r < 0.055) continue;
        const a = b.pts[i].clone().applyMatrix4(t.matrix), c = b.pts[i + 1].clone().applyMatrix4(t.matrix);
        const col = this.col.add({ type: "cap", a, b: c, r: r * 0.92, kind: "tree", tree: t, climb: b.level === 0 && !b.root, trunk: b.level === 0 && !b.root });
        t.cols.push(col);
      }
    }
    // rayon du tronc à hauteur d'homme (pour couper)
    const tr = S.branches.find((b) => b.level === 0 && !b.root);
    t.trunkR = (tr ? tr.radii[1] : 0.2) * t.s;
  }
  refreshShadowCasters() {
    for (const e of this.treeMeshes) {
      const arr = e.shadow.instanceMatrix.array; let n = 0;
      for (const t of e.list) if (t.alive && Math.abs(t.x) < HALF + 30 && Math.abs(t.z) < HALF + 30) arr.set(t.m, (n++) * 16);
      e.shadow.count = n; e.shadow.instanceMatrix.needsUpdate = true;
    }
  }
  updateLOD(cam) {
    const r0 = this.Q.lod0, r1 = this.Q.lod1;
    const r02 = r0 * r0, r12 = r1 * r1;
    for (const e of this.treeMeshes) {
      const a0 = e.lod0.instanceMatrix.array, a1 = e.lod1.instanceMatrix.array, a2 = e.far.instanceMatrix.array;
      let n0 = 0, n1 = 0, n2 = 0;
      for (const t of e.list) {
        if (!t.alive) continue;
        const dx = t.x - cam.x, dz = t.z - cam.z, d2 = dx * dx + dz * dz;
        if (d2 < r02) a0.set(t.m, (n0++) * 16);
        else if (d2 < r12) a1.set(t.m, (n1++) * 16);
        else a2.set(t.m, (n2++) * 16);
      }
      e.lod0.count = n0; e.lod1.count = n1; e.far.count = n2;
      e.lod0.instanceMatrix.needsUpdate = e.lod1.instanceMatrix.needsUpdate = e.far.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------- Sous-bois ----------
  buildUnder() {
    const Q = this.Q, rand = mulberry32(777);
    const items = (n, fn, area = HALF + 6) => {
      const out = [];
      for (let i = 0; i < n * 3 && out.length < n; i++) {
        const x = (rand() - 0.5) * 2 * area, z = (rand() - 0.5) * 2 * area;
        const it = fn(x, z);
        if (it) out.push(it);
      }
      return out;
    };
    const dry = (x, z) => !this.poolAt(x, z) && this.wetness(x, z) < 0.92;
    const onGround = (x, z, s, extra = {}) => ({ x, y: this.height(x, z), z, ry: rand() * TAU, s, ...extra });
    const herbD = (x, z) => smoothstep(-0.25, 0.35, fbm(this.nC, x / 17 + 9, z / 17, 2));
    const fernD = (x, z) => smoothstep(-0.1, 0.4, fbm(this.nD, x / 21, z / 21 + 4, 2));
    const mk = (name, geo, list, opts) => (this.scatters[name] = new Scatter(this.scene, geo, opts.mat || this.vegMat, list, { depthMat: this.vegDepth, ...opts }));

    mk("cover", makeGroundCover(71), items(Q.cover, (x, z) => dry(x, z) && rand() < 0.35 + herbD(x, z) * 0.65 ? onGround(x, z, 0.8 + rand() * 0.7, { harvest: 1 }) : null), { radius: Q.underR });
    mk("herb", makeHerb(5), items(Q.herb, (x, z) => dry(x, z) && rand() < herbD(x, z) ? onGround(x, z, 0.7 + rand() * 0.8, { harvest: 1 }) : null), { radius: Q.underR });
    mk("herb2", makeHerb(19), items(Q.herb >> 1, (x, z) => dry(x, z) && rand() < herbD(x, z) ? onGround(x, z, 0.8 + rand() * 0.9, { harvest: 1 }) : null), { radius: Q.underR });
    mk("fern", makeFern(5), items(Q.fern, (x, z) => dry(x, z) && rand() < 0.15 + fernD(x, z) * 0.85 ? onGround(x, z, 0.8 + rand() * 0.7, { harvest: 1 }) : null), { radius: Q.underR + 8 });
    mk("shrub", makeShrub(61), items(Q.shrub, (x, z) => dry(x, z) && Math.hypot(x - 2, z + 3) > 6 ? onGround(x, z, 0.6 + rand() * 0.6, { harvest: 3 }) : null), { radius: 70, castShadow: false });
    mk("litter", makeLitter(91), items(Q.litter, (x, z) => dry(x, z) ? onGround(x, z, 0.8 + rand() * 0.6) : null), { radius: 26 });
    // Ronces en bordure : on ne sort pas de l'hectare
    const br = [];
    for (let i = 0; i < 260; i++) {
      const side = i % 4, t = (rand() - 0.5) * 2 * (HALF + 2), off = HALF + 0.5 + rand() * 3.5;
      const x = side === 0 ? off : side === 1 ? -off : t, z = side === 2 ? off : side === 3 ? -off : t;
      br.push(onGround(x, z, 1 + rand() * 0.6));
    }
    mk("bramble", makeBramble(3), br, { radius: 90 });

    // Buissons à baies (mûres / myrtilles) : on peut les manger
    const bushes = items(26, (x, z) => dry(x, z) && this.inPlay(x, z, 3) ? onGround(x, z, 0.9 + rand() * 0.4, { berries: true, regrow: 0 }) : null, HALF - 3);
    this.bushes = bushes;
    mk("berry", makeLeafBush(true, 9), bushes, { radius: 200 });
    mk("bushPlain", makeLeafBush(false, 9), bushes.map((b) => ({ ...b, alive: false, ref: b })), { radius: 200 });
    for (const b of bushes) this.col.add({ type: "sph", c: new THREE.Vector3(b.x, b.y + 0.55 * b.s, b.z), r: 0.65 * b.s, kind: "pick", what: "berry", ref: b });

    // Troncs couchés (moussus) et rochers
    const logs = items(16, (x, z) => dry(x, z) && this.inPlay(x, z, 2) && Math.hypot(x - 2, z + 3) > 7 ? onGround(x, z, 0.8 + rand() * 0.5) : null, HALF - 2);
    for (const l of logs) l.y += 0.02;
    mk("log", makeLog(3), logs, { radius: 200, castShadow: true });
    for (const l of logs) {
      const L = 2.1 * l.s, dx = Math.cos(l.ry) * L, dz = -Math.sin(l.ry) * L;
      const ha = this.height(l.x + dx, l.z + dz), hb = this.height(l.x - dx, l.z - dz);
      this.col.add({ type: "cap", a: new THREE.Vector3(l.x + dx, Math.max(l.y, ha) + 0.28 * l.s, l.z + dz), b: new THREE.Vector3(l.x - dx, Math.max(l.y, hb) + 0.28 * l.s, l.z - dz), r: 0.3 * l.s, kind: "log" });
    }
    const rt = rockTexture(this.renderer);
    const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: rt.map, normalMap: rt.normal, roughness: 0.92 });
    this.rockMat = rockMat;
    this.rockGeo = makeRock(5, 1);
    const rocks = items(12, (x, z) => dry(x, z) && this.inPlay(x, z, 2) && Math.hypot(x - 2, z + 3) > 6 ? onGround(x, z, 0.5 + rand() * 1.0) : null, HALF - 2);
    for (const r of rocks) r.y -= 0.1 * r.s;
    mk("rock", this.rockGeo, rocks, { radius: 200, mat: rockMat, castShadow: true });
    for (const r of rocks) this.col.add({ type: "sph", c: new THREE.Vector3(r.x, r.y - 0.25 * r.s, r.z), r: 0.95 * r.s, kind: "rock" });

    // Objets à ramasser
    const sticks = items(Q.sticks, (x, z) => dry(x, z) && this.inPlay(x, z, 1) ? onGround(x, z, 0.8 + rand() * 0.6, { what: "stick" }) : null, HALF - 1);
    mk("stick", makeStick(4), sticks, { radius: 60, castShadow: true });
    const stones = items(Q.stones, (x, z) => dry(x, z) && this.inPlay(x, z, 1) ? onGround(x, z, 0.12 + rand() * 0.08, { what: "stone" }) : null, HALF - 1);
    const stoneGeo = makeRock(9, 1, false);
    mk("stone", stoneGeo, stones, { radius: 60, mat: rockMat });
    const mush = items(Q.mush, (x, z) => dry(x, z) && this.inPlay(x, z, 1) && herbD(x, z) < 0.6 ? onGround(x, z, 0.9 + rand() * 0.6, { what: "mushroom" }) : null, HALF - 1);
    mk("mushroom", makeMushroom(), mush, { radius: 50, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }) });
    for (const s of sticks) {
      const L = 0.8 * s.s, dx = Math.cos(s.ry) * L, dz = -Math.sin(s.ry) * L;
      s.col = this.col.add({ type: "cap", a: new THREE.Vector3(s.x - dx, s.y + 0.05, s.z - dz), b: new THREE.Vector3(s.x + dx, s.y + 0.05, s.z + dz), r: 0.1, kind: "pick", what: "stick", ref: s, scatter: "stick" });
    }
    for (const s of stones) s.col = this.col.add({ type: "sph", c: new THREE.Vector3(s.x, s.y + 0.03, s.z), r: 0.18, kind: "pick", what: "stone", ref: s, scatter: "stone" });
    for (const s of mush) s.col = this.col.add({ type: "sph", c: new THREE.Vector3(s.x, s.y + 0.08, s.z), r: 0.14, kind: "pick", what: "mushroom", ref: s, scatter: "mushroom" });
    for (const sc of Object.values(this.scatters)) sc.refill(0, 0, true);
  }
  // Remet une branche / pierre / champignon ailleurs (la forêt se renouvelle)
  respawn(it) {
    it.alive = true;
    if (it.col) this.col.add(it.col);
  }
  takePick(col) {
    const it = col.ref; it.alive = false; this.col.remove(col);
    this.scatters[col.scatter].refill(this.lastX ?? 0, this.lastZ ?? 0, true);
    it.respawnAt = performance.now() + 240000 + Math.random() * 240000;
    (this.toRespawn ||= []).push(it);
  }
  eatBerries(col) {
    const b = col.ref;
    if (!b.berries) return false;
    b.berries = false; b.regrow = performance.now() + 300000;
    this.syncBushes();
    return true;
  }
  syncBushes() {
    for (const b of this.bushes) b.alive = b.berries;
    for (const p of this.scatters.bushPlain.items) p.alive = !p.ref.berries;
    this.scatters.berry.refill(0, 0, true); this.scatters.bushPlain.refill(0, 0, true);
  }
  // Fougères, herbes, arbustes près d'un point : renvoie le feuillage récolté
  harvestNear(p, r = 1.1) {
    let best = null, bd = r * r, bs = null;
    for (const name of ["shrub", "fern", "herb", "herb2", "cover"]) {
      const sc = this.scatters[name];
      for (const it of sc.items) {
        if (!it.alive) continue;
        const d = (it.x - p.x) ** 2 + (it.z - p.z) ** 2;
        if (d < bd) { bd = d; best = it; bs = sc; }
      }
      if (best && name === "shrub") break;
    }
    if (!best) return null;
    best.alive = false;
    bs.refill(this.lastX ?? 0, this.lastZ ?? 0, true);
    return { amount: best.harvest || 1, name: bs === this.scatters.shrub ? "shrub" : "plant" };
  }

  // ---------- Couper un arbre ----------
  hitTree(t, fromDir) {
    const need = Math.max(2, Math.round(t.trunkR * 16));
    t.hits++;
    if (t.hits < need) return { done: false, left: need - t.hits };
    this.fell(t, fromDir);
    const logs = t.kind === "young" ? 1 : Math.max(2, Math.round(t.trunkR * 9 * (t.kind === "ancient" ? 1.4 : 1)));
    return { done: true, logs, branches: t.kind === "young" ? 2 : 4, leaves: t.kind === "dead" ? 0 : t.kind === "young" ? 1 : 3 };
  }
  fell(t, dir) {
    t.alive = false;
    for (const c of t.cols) this.col.remove(c);
    t.cols = [];
    this.updateLOD(this.lastCam || new THREE.Vector3());
    this.refreshShadowCasters();
    // arbre qui tombe (animation), puis disparaît
    const g = this.geos[t.kind][t.v][1];
    const mesh = new THREE.Mesh(g, this.vegMat);
    mesh.customDepthMaterial = this.vegDepth; mesh.castShadow = true;
    mesh.position.set(t.x, t.y + 0.5, t.z); mesh.scale.setScalar(t.s); mesh.rotation.y = t.ry;
    const axis = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
    this.scene.add(mesh);
    this.fallers.push({ mesh, axis, t: 0, base: new THREE.Quaternion().setFromAxisAngle(UPV, t.ry) });
    // souche
    const R = t.trunkR * 1.1, H = 0.45;
    const sg = new THREE.CylinderGeometry(R, R * 1.25, H, 14);
    const bark = this.vegMat;
    const stump = new THREE.Mesh(sg, [this.stumpSideMat ||= new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 1 }), this.stumpMat, this.stumpMat]);
    stump.position.set(t.x, t.y + H / 2 - 0.05, t.z);
    stump.castShadow = stump.receiveShadow = true;
    this.scene.add(stump);
    t.stump = stump;
    this.col.add({ type: "cap", a: new THREE.Vector3(t.x, t.y - 0.2, t.z), b: new THREE.Vector3(t.x, t.y + H - 0.05 - R, t.z), r: R, kind: "stump" });
  }
  // Abattage instantané (chargement d'une sauvegarde)
  removeTree(t) {
    if (!t.alive) return;
    t.alive = false;
    for (const c of t.cols) this.col.remove(c);
    t.cols = [];
    const R = t.trunkR * 1.1, H = 0.45;
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.25, H, 14), [this.stumpSideMat ||= new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 1 }), this.stumpMat, this.stumpMat]);
    stump.position.set(t.x, t.y + H / 2 - 0.05, t.z); stump.castShadow = stump.receiveShadow = true;
    this.scene.add(stump); t.stump = stump;
    this.col.add({ type: "cap", a: new THREE.Vector3(t.x, t.y - 0.2, t.z), b: new THREE.Vector3(t.x, t.y + H - 0.05 - R, t.z), r: R, kind: "stump" });
  }

  // ---------- Eau ----------
  buildWater() {
    // Eau sombre et calme (tourbe, feuilles au fond) : transparente sur les bords, ridée par la brise
    this.waterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.03, metalness: 0.0, transparent: true, envMapIntensity: 0.4, depthWrite: false });
    this.waterMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = vegUniforms.uTime;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aDepth;\nvarying float vDepth;\nvarying vec3 vWP;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvDepth = aDepth;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uTime;\nvarying float vDepth;\nvarying vec3 vWP;")
        .replace("#include <color_fragment>", `#include <color_fragment>
  if (vDepth < 0.0) discard;
  diffuseColor.a = smoothstep(0.0, 0.14, vDepth) * 0.94;`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
  {
    vec2 p = vWP.xz;
    float a = sin(p.x * 3.1 + uTime * 0.9) * cos(p.y * 2.7 - uTime * 0.7) + sin((p.x + p.y) * 5.3 + uTime * 1.3) * 0.5;
    float b = cos(p.x * 2.3 - uTime * 0.8) * sin(p.y * 3.5 + uTime * 0.6) + cos((p.x - p.y) * 4.7 - uTime * 1.1) * 0.5;
    vec3 wn = normalize(vec3(a * 0.018, 1.0, b * 0.018));
    normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
  }`);
    };
    this.water = [];
    const shallow = new THREE.Color(0x33281a), deep = new THREE.Color(0x050604);
    for (const p of this.pools) {
      const S = p.r * 3.2, N = 48;
      const g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position, n = pos.count, dep = new Float32Array(n), col = new Float32Array(n * 3);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const d = p.level - this.height(p.x + pos.getX(i), p.z + pos.getZ(i));
        dep[i] = d;
        c.copy(shallow).lerp(deep, smoothstep(0.0, 0.45, d));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute("aDepth", new THREE.BufferAttribute(dep, 1));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, this.waterMat);
      m.position.set(p.x, p.level, p.z); m.receiveShadow = true; m.renderOrder = 2;
      this.scene.add(m); this.water.push(m);
    }
  }

  update(dt, cam) {
    this.lastCam = cam; this.lastX = cam.x; this.lastZ = cam.z;
    this.lodTimer -= dt;
    if (this.lodTimer <= 0) {
      this.lodTimer = 0.25;
      this.updateLOD(cam);
      for (const sc of Object.values(this.scatters)) sc.refill(cam.x, cam.z);
      const now = performance.now();
      if (this.toRespawn?.length) {
        const keep = [];
        for (const it of this.toRespawn) {
          if (now > it.respawnAt && Math.hypot(it.x - cam.x, it.z - cam.z) > 15) { this.respawn(it); this.scatters[it.what].refill(cam.x, cam.z, true); }
          else keep.push(it);
        }
        this.toRespawn = keep;
      }
      let ch = false;
      for (const b of this.bushes) if (!b.berries && b.regrow && now > b.regrow) { b.berries = true; ch = true; }
      if (ch) this.syncBushes();
    }
    for (let i = this.fallers.length - 1; i >= 0; i--) {
      const f = this.fallers[i];
      f.t += dt;
      const ang = Math.min(Math.PI / 2 - 0.08, 0.15 * f.t * f.t * 3.5);
      f.mesh.quaternion.setFromAxisAngle(f.axis, ang).multiply(f.base);
      if (f.t > 3.2) {
        f.mesh.scale.multiplyScalar(0.92);
        if (f.t > 4.2) { this.scene.remove(f.mesh); this.fallers.splice(i, 1); }
      }
    }
  }
}
