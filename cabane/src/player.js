// Joueur : marche, course, saut, escalade (troncs et échelles), collisions avec les troncs, les branches,
// les rochers et tout ce qu'on a construit. On peut marcher sur ses planchers et ses rondins.
import * as THREE from "three";
import { segSeg, closestOnBox, rayCollider } from "./physics.js";
import { HALF } from "./world.js";

const RADIUS = 0.28, HEIGHT = 1.72, EYE = 1.6, STEP = 0.42;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3(0, -1, 0);

export class Player {
  constructor(camera, forest, colliders) {
    this.cam = camera; this.forest = forest; this.col = colliders;
    this.pos = new THREE.Vector3(2, 0, -1);
    this.pos.y = forest.height(this.pos.x, this.pos.z);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI * 0.85; this.pitch = 0;
    this.onGround = true; this.climbing = false; this.inWater = false;
    this.bob = 0; this.stepDist = 0;
    this.climbTarget = null;
  }
  get feet() { return this.pos; }

  // hauteur du sol sous un point (terrain + objets), en dessous de yMax
  groundAt(x, z, yMax) {
    let g = this.forest.height(x, z);
    _p.set(x, yMax, z);
    const list = this.col.query(x - 0.5, z - 0.5, x + 0.5, z + 0.5);
    for (const c of list) {
      if (c.kind === "pick" || c.maxY < g || c.minY > yMax) continue;
      const t = rayCollider(_p, _d, c);
      if (t >= 0) { const y = yMax - t; if (y > g) g = y; }
    }
    return g;
  }
  // collisions horizontales : on repousse le joueur hors des capsules, boîtes et sphères
  pushOut(list) {
    _a.set(this.pos.x, this.pos.y + STEP + 0.05, this.pos.z);
    _b.set(this.pos.x, this.pos.y + HEIGHT - 0.1, this.pos.z);
    let touched = null;
    for (const c of list) {
      if (c.kind === "pick" || c.maxY < _a.y || c.minY > _b.y) continue;
      let px = 0, pz = 0, pen = 0;
      if (c.type === "cap") {
        const d2 = segSeg(_a, _b, c.a, c.b, _c1, _c2), R = RADIUS + c.r;
        if (d2 < R * R) { const d = Math.sqrt(d2) || 1e-4; pen = R - d; px = (_c1.x - _c2.x) / d; pz = (_c1.z - _c2.z) / d; }
      } else if (c.type === "sph") {
        _c1.copy(c.c); _c1.y = Math.max(_a.y, Math.min(_b.y, c.c.y));
        const d2 = _c1.distanceToSquared(c.c), R = RADIUS + c.r;
        if (d2 < R * R) { const d = Math.sqrt(d2) || 1e-4; pen = R - d; px = (_c1.x - c.c.x) / d; pz = (_c1.z - c.c.z) / d; }
      } else {
        for (let k = 0; k <= 3; k++) {
          _c1.lerpVectors(_a, _b, k / 3);
          closestOnBox(_c1, c, _c2);
          const d2 = _c1.distanceToSquared(_c2);
          if (d2 < RADIUS * RADIUS) {
            const d = Math.sqrt(d2);
            let nx = _c1.x - _c2.x, nz = _c1.z - _c2.z;
            const l = Math.hypot(nx, nz);
            if (l < 1e-4) { nx = this.pos.x - c.c.x; nz = this.pos.z - c.c.z; const l2 = Math.hypot(nx, nz) || 1; nx /= l2; nz /= l2; } else { nx /= l; nz /= l; }
            if (RADIUS - d > pen) { pen = RADIUS - d; px = nx; pz = nz; }
          }
        }
      }
      if (pen > 0) {
        const hl = Math.hypot(px, pz);
        if (hl < 0.2) continue;               // contact par dessus / dessous : géré par le sol
        this.pos.x += (px / hl) * pen; this.pos.z += (pz / hl) * pen;
        if (c.climb) touched = c;
      }
    }
    return touched;
  }
  // un tronc ou une échelle juste devant ?
  climbable() {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const o = new THREE.Vector3(this.pos.x, this.pos.y + 1.0, this.pos.z), d = new THREE.Vector3(fx, 0, fz);
    const list = this.col.query(o.x - 1.2, o.z - 1.2, o.x + 1.2, o.z + 1.2);
    let best = null, bt = 0.75;
    for (const c of list) {
      if (!c.climb) continue;
      for (const dy of [0, 0.6]) {
        o.y = this.pos.y + 0.6 + dy;
        const t = rayCollider(o, d, c);
        if (t >= 0 && t < bt) { bt = t; best = c; }
      }
    }
    return best;
  }

  update(dt, input, run, wantJump, wantClimb, speedMul = 1) {
    const look = input.takeLook();
    this.yaw -= look.dx; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - look.dy));
    const ax = input.axis();
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    this.inWater = !!this.forest.poolAt(this.pos.x, this.pos.z) && this.pos.y < this.forest.poolAt(this.pos.x, this.pos.z).level + 0.1;
    let speed = (run ? 5.6 : 3.1) * speedMul * (this.inWater ? 0.55 : 1);
    const wx = (fx * ax.y + rx * ax.x) * speed, wz = (fz * ax.y + rz * ax.x) * speed;

    // escalade : on tient le tronc / l'échelle, on monte en avançant, on descend en reculant
    const target = this.climbable();
    if (this.climbing) {
      if (!target || wantJump) {
        this.climbing = false;
        if (wantJump) { this.vel.set(-fx * 2.5, 4.2, -fz * 2.5); }
      } else {
        this.vel.set(0, 0, 0);
        this.pos.y += ax.y * 1.6 * dt;
        this.pos.x += rx * ax.x * 1.2 * dt; this.pos.z += rz * ax.x * 1.2 * dt;
        const g = this.groundAt(this.pos.x, this.pos.z, this.pos.y + STEP);
        if (this.pos.y <= g) { this.pos.y = g; if (ax.y < 0) this.climbing = false; }
        const list = this.col.query(this.pos.x - 1, this.pos.z - 1, this.pos.x + 1, this.pos.z + 1);
        this.pushOut(list);
        // en haut de l'échelle : on passe dessus
        if (ax.y > 0.3 && !this.climbable()) {
          this.climbing = false;
          this.pos.x += fx * 0.45; this.pos.z += fz * 0.45; this.pos.y += 0.35;
        }
        this.onGround = false;
        this.updateCamera(dt, 0);
        return;
      }
    } else if (target && (wantClimb || (target.type === "box" && ax.y > 0.5))) {
      this.climbing = true; this.vel.set(0, 0, 0);
    }

    // marche
    const k = this.onGround ? 12 : 2.5;
    this.vel.x += (wx - this.vel.x) * Math.min(1, k * dt);
    this.vel.z += (wz - this.vel.z) * Math.min(1, k * dt);
    this.vel.y -= 19 * dt;
    if (wantJump && this.onGround) { this.vel.y = 5.2; this.onGround = false; }

    const steps = Math.ceil(Math.hypot(this.vel.x, this.vel.z) * dt / 0.12) || 1;
    for (let s = 0; s < steps; s++) {
      this.pos.x += this.vel.x * dt / steps; this.pos.z += this.vel.z * dt / steps;
      const list = this.col.query(this.pos.x - 1, this.pos.z - 1, this.pos.x + 1, this.pos.z + 1);
      this.pushOut(list);
    }
    // limites : les ronces
    const lim = HALF - 0.6;
    this.blocked = Math.abs(this.pos.x) > lim || Math.abs(this.pos.z) > lim;
    this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x)); this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));

    this.pos.y += this.vel.y * dt;
    // sol : plusieurs points sous les pieds (pour tenir sur des branches espacées)
    const top = this.pos.y + STEP;
    let g = -Infinity;
    for (const [ox, oz] of [[0, 0], [0.18, 0], [-0.18, 0], [0, 0.18], [0, -0.18]]) g = Math.max(g, this.groundAt(this.pos.x + ox, this.pos.z + oz, top));
    const wasGround = this.onGround;
    // (au sol, on suit aussi les petites descentes sans « flotter »)
    if (this.vel.y <= 0 && this.pos.y <= g + (wasGround ? 0.3 : 0.02)) {
      if (!wasGround && this.vel.y < -11) this.fallDamage = (-this.vel.y - 11) * 6;
      this.pos.y = g; this.vel.y = 0; this.onGround = true;
    } else this.onGround = false;

    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.onGround && hs > 0.5;
    if (this.moving) this.stepDist += hs * dt;
    this.updateCamera(dt, this.onGround ? hs : 0);
  }
  updateCamera(dt, hs) {
    this.bob += hs * dt * 1.9;
    const amp = Math.min(1, hs / 5) * 0.045;
    this.cam.position.set(this.pos.x, this.pos.y + EYE + Math.sin(this.bob * 2) * amp, this.pos.z);
    this.cam.rotation.set(this.pitch, this.yaw, Math.sin(this.bob) * amp * 0.25, "YXZ");
  }
  // y a-t-il un toit au-dessus de la tête ?
  sheltered() {
    const o = new THREE.Vector3(this.pos.x, this.pos.y + 1.0, this.pos.z);
    let hits = 0;
    const dirs = [[0, 1, 0], [0.35, 1, 0], [-0.35, 1, 0], [0, 1, 0.35], [0, 1, -0.35]];
    for (const [x, y, z] of dirs) {
      const d = new THREE.Vector3(x, y, z).normalize();
      const h = this.col.raycast(o, d, 5, (c) => c.kind === "piece");
      if (h) hits++;
    }
    return hits >= 4;
  }
}
