// Collisions analytiques : capsules (troncs, branches, rondins), boîtes orientées (planches, feuillage, lit),
// sphères (pierres). Grille spatiale de 4 m pour ne tester que les objets proches.
import * as THREE from "three";

const CELL = 4;
const key = (i, j) => (i + 512) * 4096 + (j + 512);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion();

let stamp = 1;

export class Colliders {
  constructor() { this.grid = new Map(); this.all = new Set(); }

  // Boîte englobante en xz d'un collisionneur
  bounds(c) {
    if (c.type === "cap") return [Math.min(c.a.x, c.b.x) - c.r, Math.min(c.a.z, c.b.z) - c.r, Math.max(c.a.x, c.b.x) + c.r, Math.max(c.a.z, c.b.z) + c.r];
    if (c.type === "sph") return [c.c.x - c.r, c.c.z - c.r, c.c.x + c.r, c.c.z + c.r];
    const R = c.h.length();
    return [c.c.x - R, c.c.z - R, c.c.x + R, c.c.z + R];
  }
  prepare(c) {
    if (c.type === "box") { c.qi = c.q.clone().invert(); }
    if (c.type === "cap") {
      c.minY = Math.min(c.a.y, c.b.y) - c.r; c.maxY = Math.max(c.a.y, c.b.y) + c.r;
    } else if (c.type === "sph") { c.minY = c.c.y - c.r; c.maxY = c.c.y + c.r; }
    else { const R = c.h.length(); c.minY = c.c.y - R; c.maxY = c.c.y + R; }
    c._s = 0;
  }
  add(c) {
    this.prepare(c);
    const [x0, z0, x1, z1] = this.bounds(c);
    c.cells = [];
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = key(i, j);
        let a = this.grid.get(k);
        if (!a) this.grid.set(k, (a = []));
        a.push(c); c.cells.push(k);
      }
    this.all.add(c);
    return c;
  }
  remove(c) {
    if (!c.cells) return;
    for (const k of c.cells) { const a = this.grid.get(k); if (a) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } }
    c.cells = null;
    this.all.delete(c);
  }
  // Tous les collisionneurs dans un rectangle xz
  query(x0, z0, x1, z1, out = []) {
    const s = ++stamp;
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const a = this.grid.get(key(i, j));
        if (!a) continue;
        for (const c of a) if (c._s !== s) { c._s = s; out.push(c); }
      }
    return out;
  }

  // Rayon : renvoie le collisionneur touché le plus proche { t, point, normal, col }
  raycast(ro, rd, maxD, filter = null) {
    const ex = ro.x + rd.x * maxD, ez = ro.z + rd.z * maxD;
    const list = this.query(Math.min(ro.x, ex) - 0.5, Math.min(ro.z, ez) - 0.5, Math.max(ro.x, ex) + 0.5, Math.max(ro.z, ez) + 0.5);
    let best = null, bt = maxD;
    for (const c of list) {
      if (filter && !filter(c)) continue;
      const t = rayCollider(ro, rd, c);
      if (t >= 0 && t < bt) { bt = t; best = c; }
    }
    if (!best) return null;
    const point = ro.clone().addScaledVector(rd, bt);
    return { t: bt, point, normal: colliderNormal(best, point, rd), col: best };
  }
}

// ---------- Intersections rayon ----------
export function rayCollider(ro, rd, c) {
  if (c.type === "cap") return rayCapsule(ro, rd, c.a, c.b, c.r);
  if (c.type === "sph") return raySphere(ro, rd, c.c, c.r);
  return rayBox(ro, rd, c);
}
function raySphere(ro, rd, ce, r) {
  _o.subVectors(ro, ce);
  const b = _o.dot(rd), cc = _o.dot(_o) - r * r;
  const h = b * b - cc;
  if (h < 0) return -1;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : -1;
}
// Capsule (Inigo Quilez)
function rayCapsule(ro, rd, pa, pb, ra) {
  const bax = pb.x - pa.x, bay = pb.y - pa.y, baz = pb.z - pa.z;
  const oax = ro.x - pa.x, oay = ro.y - pa.y, oaz = ro.z - pa.z;
  const baba = bax * bax + bay * bay + baz * baz;
  const bard = bax * rd.x + bay * rd.y + baz * rd.z;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = rd.x * oax + rd.y * oay + rd.z * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const a = baba - bard * bard;
  if (a > 1e-9) {
    const b = baba * rdoa - baoa * bard;
    const c = baba * oaoa - baoa * baoa - ra * ra * baba;
    const h = b * b - a * c;
    if (h < 0) return -1;
    const t = (-b - Math.sqrt(h)) / a;
    const y = baoa + t * bard;
    if (y > 0 && y < baba) return t >= 0 ? t : -1;
    const ce = y <= 0 ? pa : pb;
    return raySphere(ro, rd, ce, ra);
  }
  const t1 = raySphere(ro, rd, pa, ra), t2 = raySphere(ro, rd, pb, ra);
  if (t1 < 0) return t2; if (t2 < 0) return t1; return Math.min(t1, t2);
}
function rayBox(ro, rd, c) {
  _o.subVectors(ro, c.c).applyQuaternion(c.qi);
  _d.copy(rd).applyQuaternion(c.qi);
  let tmin = -Infinity, tmax = Infinity;
  for (const ax of ["x", "y", "z"]) {
    const h = c.h[ax];
    if (Math.abs(_d[ax]) < 1e-9) { if (_o[ax] < -h || _o[ax] > h) return -1; continue; }
    let t1 = (-h - _o[ax]) / _d[ax], t2 = (h - _o[ax]) / _d[ax];
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (tmax < 0) return -1;
  return tmin >= 0 ? tmin : -1;
}
export function colliderNormal(c, p, rd) {
  if (c.type === "sph") return p.clone().sub(c.c).normalize();
  if (c.type === "cap") {
    _v.subVectors(c.b, c.a);
    const h = Math.max(0, Math.min(1, _w.subVectors(p, c.a).dot(_v) / _v.lengthSq()));
    return p.clone().sub(c.a.clone().addScaledVector(_v, h)).normalize();
  }
  // boîte : face la plus proche en coordonnées locales
  _o.subVectors(p, c.c).applyQuaternion(c.qi);
  let best = "x", bv = -1;
  for (const ax of ["x", "y", "z"]) { const v = Math.abs(_o[ax]) / c.h[ax]; if (v > bv) { bv = v; best = ax; } }
  const n = new THREE.Vector3(); n[best] = Math.sign(_o[best]) || 1;
  return n.applyQuaternion(c.q);
}

// ---------- Distances (déplacement du joueur) ----------
// Points les plus proches entre deux segments [p1,q1] et [p2,q2] → renvoie la distance², remplit c1, c2
export function segSeg(p1, q1, p2, q2, c1, c2) {
  const d1 = _v.subVectors(q1, p1), d2 = _w.subVectors(q2, p2), r = _o.subVectors(p1, p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let s, t;
  if (a <= 1e-9 && e <= 1e-9) { s = t = 0; }
  else if (a <= 1e-9) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
  else {
    const c = d1.dot(r);
    if (e <= 1e-9) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
    else {
      const b = d1.dot(d2), den = a * e - b * b;
      s = den !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
    }
  }
  c1.copy(p1).addScaledVector(d1, s); c2.copy(p2).addScaledVector(d2, t);
  return c1.distanceToSquared(c2);
}
// Point le plus proche d'une boîte orientée
export function closestOnBox(p, c, out) {
  _o.subVectors(p, c.c).applyQuaternion(c.qi);
  _o.x = Math.max(-c.h.x, Math.min(c.h.x, _o.x));
  _o.y = Math.max(-c.h.y, Math.min(c.h.y, _o.y));
  _o.z = Math.max(-c.h.z, Math.min(c.h.z, _o.z));
  return out.copy(_o).applyQuaternion(c.q).add(c.c);
}
