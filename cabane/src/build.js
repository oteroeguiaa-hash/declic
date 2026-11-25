// Construction libre : chaque pièce (branche, perche, rondin, planche, feuillage, pierre, échelle, lit, feu)
// se pose où l'on vise et s'oriente librement avec les réglettes (rotation, inclinaison, bascule, longueur, hauteur).
// Pas de grille : on peut faire un appentis, un tipi, une plateforme dans un arbre, un toit de feuillage…
import * as THREE from "three";
import { mergeGeometries } from "../vendor/addons/BufferGeometryUtils.js";
import { mulberry32 } from "./noise.js";
import { Builder, UV, V, tint, vegUniforms } from "./trees.js";
import { makeRock, HALF } from "./world.js";
import { plankTexture } from "./textures.js";
import { segSeg, closestOnBox } from "./physics.js";

// shape : cap (capsule le long de z), box (boîte, longueur sur z, largeur x, épaisseur y), sph, fire
// L : [min, max, défaut] ; fixed : reste debout (seule la rotation compte)
export const PIECES = {
  branche:  { name: "Branche", shape: "cap", r: 0.035, L: [0.4, 3.2, 2.0], cost: { branches: 1 }, desc: "Fine et légère : armatures, tipis, claies." },
  perche:   { name: "Perche", shape: "cap", r: 0.065, L: [1, 5, 3.0], cost: { rondins: 1 }, desc: "Poutre droite : faîtage, chevrons, poteaux." },
  rondin:   { name: "Rondin", shape: "cap", r: 0.13, L: [0.6, 4, 2.5], cost: { rondins: 2 }, desc: "Gros bois : murs empilés, fondations, bancs." },
  planche:  { name: "Planche", shape: "box", w: 0.24, t: 0.035, L: [0.4, 3, 2.0], cost: { planches: 1 }, desc: "Plancher, plateforme dans les arbres, porte." },
  feuillage:{ name: "Feuillage", shape: "box", w: 1.2, t: 0.12, L: [0.8, 2.4, 1.6], cost: { feuillage: 2 }, desc: "Panneau de branchages feuillus : toit et murs." },
  pierre:   { name: "Pierre", shape: "sph", r: 0.17, cost: { pierres: 1 }, fixed: true, desc: "Muret, foyer, cale." },
  echelle:  { name: "Échelle", shape: "box", w: 0.52, t: 0.09, L: [1.5, 7, 3.5], cost: { rondins: 1, branches: 3 }, climb: true, pitch: 72, anchor: "bout", desc: "Pour monter dans les arbres." },
  lit:      { name: "Lit de feuilles", shape: "box", w: 0.95, t: 0.2, L: [2, 2, 2], cost: { feuillage: 3, branches: 2 }, fixed: true, desc: "Dormir jusqu'au matin, réapparaître ici." },
  feu:      { name: "Feu de camp", shape: "fire", cost: { branches: 3, pierres: 3 }, fixed: true, desc: "Chaleur, lumière la nuit, cuisson." },
};
export const RES_NAMES = { branches: "Branches", rondins: "Rondins", planches: "Planches", feuillage: "Feuillage", pierres: "Pierres" };
export const RES_ONE = { branches: "branche", rondins: "rondin", planches: "planche", feuillage: "feuillage", pierres: "pierre" };

const D2R = Math.PI / 180;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3(), _t = new THREE.Vector3();

export class Construction {
  constructor(scene, forest, colliders, renderer) {
    this.scene = scene; this.forest = forest; this.col = colliders;
    this.pieces = []; this.nextId = 1; this.geoCache = new Map();
    this.vegMat = forest.vegMat; this.vegDepth = forest.vegDepth;
    const pt = plankTexture(renderer);
    this.plankMat = new THREE.MeshStandardMaterial({ map: pt.map, normalMap: pt.normal, roughness: 0.82, vertexColors: true });
    this.endMat = forest.stumpMat;
    this.rockMat = forest.rockMat;
    this.ashMat = new THREE.MeshStandardMaterial({ color: 0x1c1814, roughness: 1 });
    this.flameMat = new THREE.ShaderMaterial({
      uniforms: { uTime: vegUniforms.uTime },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec2 p = vUv; float t = uTime;
          float q = n(vec2(p.x * 5.0, p.y * 3.0 - t * 3.2)) * 0.6 + n(vec2(p.x * 11.0, p.y * 7.0 - t * 5.0)) * 0.4;
          float w = 1.0 - abs(p.x - 0.5) * 2.0;
          float shape = w * (1.0 - p.y) * 1.8 - p.y * 0.35 + q * 0.55 - 0.45;
          float a = smoothstep(0.0, 0.35, shape);
          vec3 c = mix(vec3(1.0, 0.25, 0.03), vec3(1.0, 0.85, 0.45), smoothstep(0.2, 0.9, shape));
          gl_FragColor = vec4(c * a * 1.6, a);
        }`,
    });
    // fantôme (aperçu de la pièce)
    this.ghostVeg = new THREE.MeshBasicMaterial({ map: forest.atlas, alphaTest: 0.4, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide });
    this.ghostPlain = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false });
    this.ghost = null; this.ghostKey = "";
    this.state = { type: "branche", yaw: 0, pitch: 0, roll: 0, lift: 0, anchor: "centre", magnet: true, follow: true, L: {} };
    for (const [k, p] of Object.entries(PIECES)) if (p.L) this.state.L[k] = p.L[2];
    this.valid = false; this.preview = null;
    // lumières des feux (nombre fixe : pas de recompilation des shaders)
    this.fireLights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xff8a3a, 0, 14, 1.6); scene.add(l); this.fireLights.push(l); }
    this.fires = [];
  }

  // ---------- Géométries ----------
  geometry(type, L, variant = 0) {
    const key = type + ":" + (L ?? 0).toFixed(2) + ":" + variant;
    let g = this.geoCache.get(key);
    if (g) return g;
    g = this.makeGeometry(type, L, variant);
    this.geoCache.set(key, g);
    return g;
  }
  makeGeometry(type, L, variant) {
    const P = PIECES[type];
    const rand = mulberry32(Math.round((L || 1) * 1000) + variant * 7919 + type.length * 13);
    const parts = [];   // [geometry, material]
    if (P.shape === "cap") {
      const b = new Builder();
      const n = Math.max(3, Math.round(L / 0.3));
      const crook = type === "branche" ? 0.035 : type === "perche" ? 0.014 : 0.006;
      const pts = [], radii = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, e = i === 0 || i === n ? 0 : 1;
        pts.push(V((rand() - 0.5) * crook * 2 * e, (rand() - 0.5) * crook * 2 * e, -L / 2 + t * L));
        radii.push(P.r * (1.06 - 0.16 * t));
      }
      const barkUV = type === "branche" ? UV.beechBark : type === "perche" ? (variant % 2 ? UV.birch : UV.beechBark) : UV.oakBark;
      const bc = type === "rondin" ? tint(0xc8bca8) : tint(0xc0b4a4);
      b.tube(pts, radii, type === "rondin" ? 12 : type === "perche" ? 8 : 6, barkUV, bc);
      if (type === "branche") {      // petits rameaux cassés
        for (let k = 0; k < 2 + Math.floor(rand() * 2); k++) {
          const q = pts[1 + Math.floor(rand() * (n - 1))], a = rand() * Math.PI * 2;
          const d = V(Math.cos(a), Math.sin(a), 0.6).normalize();
          b.tube([q, q.clone().addScaledVector(d, 0.12), q.clone().addScaledVector(d, 0.2)], [0.014, 0.01, 0.005], 3, UV.beechBark, bc);
        }
      }
      parts.push([b.build(), "veg"]);
      // bois de bout aux extrémités
      const caps = [];
      for (const s of [-1, 1]) {
        const c = new THREE.CircleGeometry(radii[s < 0 ? 0 : n] * 1.01, 12);
        if (s < 0) c.rotateY(Math.PI);
        c.translate(pts[s < 0 ? 0 : n].x, pts[s < 0 ? 0 : n].y, s * L / 2);
        caps.push(c);
      }
      parts.push([mergeGeometries(caps), "end"]);
    } else if (type === "planche") {
      const g = new THREE.BoxGeometry(P.w, P.t, L).toNonIndexed();
      const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, n = p.count;
      const col = new Float32Array(n * 3), k = 0.85 + rand() * 0.3, off = rand();
      for (let i = 0; i < n; i++) {
        const nz = Math.abs(nr.getZ(i)) > 0.5;
        uv.setXY(i, nz ? p.getX(i) * 2 + off : (p.getX(i) + p.getY(i)) * 1.6 + off, nz ? p.getY(i) * 2 : p.getZ(i) * 0.9);
        col[i * 3] = k; col[i * 3 + 1] = k * 0.97; col[i * 3 + 2] = k * 0.93;
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      parts.push([g, "plank"]);
    } else if (type === "feuillage") {
      const b = new Builder();
      const W = P.w;
      for (const x of [-W * 0.4, 0, W * 0.4]) b.tube([V(x, -0.03, -L / 2), V(x + (rand() - 0.5) * 0.04, -0.02, 0), V(x, -0.03, L / 2)], [0.022, 0.02, 0.016], 5, UV.beechBark, tint(0xb0a490));
      for (const z of [-L * 0.42, L * 0.42]) b.tube([V(-W / 2, -0.01, z), V(W / 2, -0.01, z)], [0.018, 0.015], 4, UV.beechBark, tint(0xb0a490));
      const nx = Math.ceil(W / 0.42), nz = Math.ceil(L / 0.38);
      for (let layer = 0; layer < 2; layer++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = -W / 2 + (i + 0.5) * (W / nx) + (rand() - 0.5) * 0.12, z = -L / 2 + (j + 0.5) * (L / nz) + (rand() - 0.5) * 0.12;
        const ang = (rand() - 0.5) * 0.8 + (layer ? 0.5 : 0);
        const up = V(Math.sin(ang), (rand() - 0.5) * 0.25 - 0.15, -Math.cos(ang)).normalize();
        const right = new THREE.Vector3().crossVectors(up, V(0, 1, 0)).normalize();
        const c = V(x, 0.01 + layer * 0.035 + rand() * 0.02, z);
        const uvr = rand() < 0.5 ? UV.beechLeaves : UV.oakLeaves;
        b.card(c, right, up, 0.62, 0.62, uvr, tint(0xd4e2a0, 0.62 + rand() * 0.35 - layer * 0.05), c.clone().add(V(0, -1, 0)), 1.2);
      }
      parts.push([b.build(), "veg"]);
    } else if (type === "echelle") {
      const b = new Builder();
      const bc = tint(0xc0b4a4);
      for (const x of [-0.22, 0.22]) b.tube([V(x, 0, -L / 2), V(x + (rand() - 0.5) * 0.02, 0, 0), V(x, 0, L / 2)], [0.045, 0.042, 0.038], 7, UV.beechBark, bc);
      for (let z = -L / 2 + 0.3; z < L / 2 - 0.1; z += 0.34) b.tube([V(-0.27, 0.035, z), V(0.27, 0.035, z + (rand() - 0.5) * 0.02)], [0.024, 0.022], 5, UV.oakBark, bc);
      parts.push([b.build(), "veg"]);
    } else if (type === "lit") {
      const b = new Builder();
      const bc = tint(0xc8bca8);
      const w = P.w / 2, l = 1.0;
      for (const [p0, p1] of [[V(-w, -0.04, -l), V(-w, -0.04, l)], [V(w, -0.04, -l), V(w, -0.04, l)], [V(-w, -0.02, -l), V(w, -0.02, -l)], [V(-w, -0.02, l), V(w, -0.02, l)]]) b.tube([p0, p1], [0.06, 0.055], 8, UV.oakBark, bc);
      for (let i = 0; i < 40; i++) {
        const x = (rand() - 0.5) * (P.w - 0.15), z = (rand() - 0.5) * 1.85;
        const ang = rand() * Math.PI * 2;
        const up = V(Math.sin(ang), 0.1, Math.cos(ang)).normalize(), right = new THREE.Vector3().crossVectors(up, V(0, 1, 0)).normalize();
        const c = V(x, 0.0 + rand() * 0.08, z);
        b.card(c, right, up, 0.55, 0.55, rand() < 0.6 ? UV.fern : UV.small, tint(rand() < 0.5 ? 0xc8d890 : 0xd8c890, 0.6 + rand() * 0.3), c.clone().add(V(0, -1, 0)), 1.5);
      }
      parts.push([b.build(), "veg"]);
    } else if (type === "pierre") {
      const g = makeRock(31 + variant, P.r, true);
      parts.push([g, "rock"]);
    } else if (type === "feu") {
      const stones = [];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2, g = makeRock(40 + i, 0.12 + rand() * 0.04, false);
        g.translate(Math.cos(a) * 0.48, 0.06, Math.sin(a) * 0.48);
        stones.push(g);
      }
      parts.push([mergeGeometries(stones), "rock"]);
      const b = new Builder();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rand() * 0.3;
        b.tube([V(Math.cos(a) * 0.34, 0.02, Math.sin(a) * 0.34), V(Math.cos(a) * 0.05, 0.42, Math.sin(a) * 0.05)], [0.035, 0.025], 5, UV.oakBark, tint(i % 2 ? 0x605048 : 0x8a7a68));
      }
      parts.push([b.build(), "veg"]);
      const ash = new THREE.CircleGeometry(0.4, 16); ash.rotateX(-Math.PI / 2); ash.translate(0, 0.012, 0);
      parts.push([ash, "ash"]);
    }
    return parts;
  }
  meshFrom(parts, ghost = false) {
    const grp = new THREE.Group();
    for (const [g, m] of parts) {
      const mat = ghost ? (m === "veg" ? this.ghostVeg : this.ghostPlain) : m === "veg" ? this.vegMat : m === "plank" ? this.plankMat : m === "end" ? this.endMat : m === "rock" ? this.rockMat : this.ashMat;
      const mesh = new THREE.Mesh(g, mat);
      if (!ghost) { mesh.castShadow = m !== "ash"; mesh.receiveShadow = true; if (m === "veg") mesh.customDepthMaterial = this.vegDepth; }
      mesh.renderOrder = ghost ? 5 : 0;
      grp.add(mesh);
    }
    return grp;
  }

  // ---------- Placement ----------
  // Pose calculée à partir du point visé, des réglettes et de la direction du regard
  computePose(hit, camYaw) {
    const S = this.state, P = PIECES[S.type];
    const L = P.L ? S.L[S.type] : 0;
    const q = new THREE.Quaternion();
    const yaw = (S.follow ? camYaw : 0) + S.yaw * D2R;
    if (P.fixed || P.shape === "fire") q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    else q.setFromEuler(new THREE.Euler(S.pitch * D2R, yaw, S.roll * D2R, "YXZ"));
    const n = hit.normal.clone();
    let p = hit.point.clone();
    // épaisseur : la pièce repose sur la surface visée
    if (P.shape === "cap") p.addScaledVector(n, P.r);
    else if (P.shape === "sph") p.addScaledVector(n, P.r * 0.6);
    else if (P.shape === "box" && !P.fixed) p.addScaledVector(n, P.t / 2);
    else if (P.fixed && P.shape === "box") p.y += P.t / 2;
    // aimant : accroche aux extrémités des pièces déjà posées
    let snapped = false;
    if (S.magnet && P.shape !== "fire" && !P.fixed) {
      let best = null, bd = 0.32 * 0.32;
      for (const pc of this.pieces) {
        if (!pc.ends) continue;
        for (const e of pc.ends) { const d = e.distanceToSquared(p); if (d < bd) { bd = d; best = e; } }
      }
      if (best) { p.copy(best); snapped = true; }
    }
    p.y += S.lift;
    const center = p.clone();
    const anchor = S.anchor === "bout" && L && !P.fixed ? "bout" : "centre";
    if (anchor === "bout") center.add(new THREE.Vector3(0, 0, -L / 2).applyQuaternion(q));
    return { type: S.type, L, q, center, snapped };
  }
  colliderFor(pose) {
    const P = PIECES[pose.type];
    if (P.shape === "cap") {
      const ax = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.q).multiplyScalar(pose.L / 2 - P.r * 0.5);
      return { type: "cap", a: pose.center.clone().sub(ax), b: pose.center.clone().add(ax), r: P.r, kind: "piece" };
    }
    if (P.shape === "sph") return { type: "sph", c: pose.center.clone(), r: P.r, kind: "piece" };
    if (P.shape === "fire") return { type: "sph", c: pose.center.clone().add(new THREE.Vector3(0, 0.1, 0)), r: 0.45, kind: "piece" };
    const hx = P.w / 2, hy = P.t / 2, hz = (P.L ? pose.L : 2) / 2;
    return { type: "box", c: pose.center.clone(), q: pose.q.clone(), h: new THREE.Vector3(hx, hy, hz), kind: "piece", climb: !!P.climb };
  }
  // la pièce chevauche-t-elle le joueur ?
  hitsPlayer(col, feet, radius = 0.28, height = 1.7) {
    _a.set(feet.x, feet.y + 0.25, feet.z); _b.set(feet.x, feet.y + height - 0.1, feet.z);
    if (col.type === "cap") return segSeg(_a, _b, col.a, col.b, _c1, _c2) < (radius + col.r) ** 2;
    if (col.type === "sph") { _t.copy(col.c); _t.y = Math.max(_a.y, Math.min(_b.y, _t.y)); return _t.distanceToSquared(col.c) < (radius + col.r) ** 2; }
    this.col.prepare(col);
    for (let k = 0; k <= 4; k++) { _t.lerpVectors(_a, _b, k / 4); closestOnBox(_t, col, _c1); if (_c1.distanceToSquared(_t) < radius * radius) return true; }
    return false;
  }
  updatePreview(hit, camYaw, affordable, feet) {
    const S = this.state;
    if (!hit) { this.hidePreview(); return; }
    const pose = this.computePose(hit, camYaw);
    const P = PIECES[pose.type];
    const variant = 0;
    const key = pose.type + ":" + pose.L.toFixed(2);
    if (key !== this.ghostKey) {
      if (this.ghost) this.scene.remove(this.ghost);
      this.ghost = this.meshFrom(this.geometry(pose.type, pose.L, variant), true);
      this.ghostKey = key;
      this.scene.add(this.ghost);
    }
    this.ghost.visible = true;
    this.ghost.position.copy(pose.center); this.ghost.quaternion.copy(pose.q);
    const col = this.colliderFor(pose);
    const inside = Math.abs(pose.center.x) < HALF + 1 && Math.abs(pose.center.z) < HALF + 1;
    const ok = affordable && inside && !this.hitsPlayer(col, feet) && pose.center.y > this.forest.height(pose.center.x, pose.center.z) - 0.6;
    this.valid = ok;
    this.reason = !affordable ? "Pas assez de matériaux" : !inside ? "Trop près des ronces" : !ok ? "Tu es dans le passage" : "";
    const c = ok ? (pose.snapped ? 0x8fe3ff : 0x9cf07a) : 0xff6a5a;
    this.ghostVeg.color.setHex(c); this.ghostPlain.color.setHex(c);
    this.preview = pose;
  }
  hidePreview() { if (this.ghost) this.ghost.visible = false; this.preview = null; this.valid = false; }

  place(pose = this.preview, variant) {
    if (!pose) return null;
    const P = PIECES[pose.type];
    variant ??= Math.floor(Math.random() * 3);
    const grp = this.meshFrom(this.geometry(pose.type, pose.L, variant));
    grp.position.copy(pose.center); grp.quaternion.copy(pose.q);
    grp.updateMatrixWorld(true);
    this.scene.add(grp);
    const col = this.col.add(this.colliderFor(pose));
    const piece = { id: this.nextId++, type: pose.type, L: pose.L, center: pose.center.clone(), q: pose.q.clone(), variant, mesh: grp, col };
    col.piece = piece;
    if (P.L && !P.fixed) {
      const ax = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.q).multiplyScalar(pose.L / 2);
      piece.ends = [pose.center.clone().sub(ax), pose.center.clone().add(ax)];
      if (P.shape === "box" && P.w > 0.5) {     // coins des panneaux
        const ar = new THREE.Vector3(1, 0, 0).applyQuaternion(pose.q).multiplyScalar(P.w / 2);
        for (const e of [...piece.ends]) piece.ends.push(e.clone().add(ar), e.clone().sub(ar));
      }
    }
    if (P.shape === "fire") {
      const fl = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.9), this.flameMat);
        pl.position.y = 0.42; pl.rotation.y = (i / 3) * Math.PI;
        fl.add(pl);
      }
      grp.add(fl);
      piece.fire = { flames: fl, phase: Math.random() * 10 };
      this.fires.push(piece);
    }
    this.pieces.push(piece);
    return piece;
  }
  remove(piece) {
    this.scene.remove(piece.mesh);
    this.col.remove(piece.col);
    this.pieces.splice(this.pieces.indexOf(piece), 1);
    if (piece.fire) this.fires.splice(this.fires.indexOf(piece), 1);
  }

  update(dt, camPos, time) {
    // les 3 feux les plus proches éclairent
    const near = this.fires.map((f) => [f, f.center.distanceToSquared(camPos)]).sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < this.fireLights.length; i++) {
      const l = this.fireLights[i], f = near[i]?.[0];
      if (!f) { l.intensity = 0; continue; }
      l.position.copy(f.center).add(_t.set(0, 0.6, 0));
      const fl = 0.8 + Math.sin(time * 13 + f.fire.phase) * 0.08 + Math.sin(time * 23.7 + f.fire.phase * 2) * 0.06 + Math.random() * 0.06;
      l.intensity = 9 * fl;
    }
    for (const f of this.fires) f.fire.flames.rotation.y += dt * 0.4;
  }
  // feu le plus proche (chaleur)
  nearestFire(p) {
    let d = Infinity;
    for (const f of this.fires) d = Math.min(d, f.center.distanceTo(p));
    return d;
  }

  serialize() {
    return this.pieces.map((p) => ({ t: p.type, L: +p.L.toFixed(2), v: p.variant, c: p.center.toArray().map((x) => +x.toFixed(3)), q: p.q.toArray().map((x) => +x.toFixed(4)) }));
  }
  load(list) {
    for (const p of [...this.pieces]) this.remove(p);
    for (const s of list || []) {
      if (!PIECES[s.t]) continue;
      this.place({ type: s.t, L: s.L || 0, center: new THREE.Vector3().fromArray(s.c), q: new THREE.Quaternion().fromArray(s.q) }, s.v || 0);
    }
  }
}
