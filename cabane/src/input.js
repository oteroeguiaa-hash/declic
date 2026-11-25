// Commandes : clavier + souris (verrouillage du pointeur, sinon glisser), et tactile (joystick à gauche,
// regard en glissant à droite). Les boutons de l'interface s'abonnent eux-mêmes à leurs événements.
export class Input {
  constructor(canvas, joyEl, knobEl) {
    this.keys = new Set();
    this.look = { dx: 0, dy: 0 };
    this.move = { x: 0, y: 0 };
    this.touch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    this.locked = false;
    this.enabled = false;
    this.wheel = 0;
    this.sens = 1;
    this.handlers = {};
    this.canvas = canvas;

    addEventListener("keydown", (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "range") return;
      if (!this.keys.has(e.code)) this.emit("key", e.code, e);
      this.keys.add(e.code);
      if (["Space", "Tab", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());

    // Souris : verrouillage du pointeur si possible, sinon on regarde en glissant
    let drag = null;
    canvas.addEventListener("mousedown", (e) => {
      if (!this.enabled || this.touch) return;
      if (!this.locked && canvas.requestPointerLock) {
        try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {}
      }
      if (this.locked) this.emit("click", e.button);
      else drag = { x: e.clientX, y: e.clientY, moved: 0, button: e.button };
    });
    addEventListener("mousemove", (e) => {
      if (!this.enabled) return;
      if (this.locked) { this.look.dx += e.movementX * 0.0022 * this.sens; this.look.dy += e.movementY * 0.0022 * this.sens; }
      else if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        this.look.dx += dx * 0.004 * this.sens; this.look.dy += dy * 0.004 * this.sens;
        drag.x = e.clientX; drag.y = e.clientY;
      }
    });
    addEventListener("mouseup", () => { if (drag && drag.moved < 6 && !this.locked) this.emit("click", drag.button); drag = null; });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("wheel", (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === canvas;
      this.emit("lock", this.locked);
    });

    // Tactile : joystick (moitié gauche), regard (moitié droite)
    this.joy = null; this.lookT = null;
    const R = 56;
    const zone = (x) => x < innerWidth * 0.42 ? "joy" : "look";
    canvas.addEventListener("touchstart", (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (zone(t.clientX) === "joy" && !this.joy) {
          this.joy = { id: t.identifier, x: t.clientX, y: t.clientY };
          joyEl.style.left = t.clientX - 70 + "px"; joyEl.style.top = t.clientY - 70 + "px"; joyEl.classList.add("on");
          knobEl.style.transform = "translate(0px,0px)";
        } else if (!this.lookT) this.lookT = { id: t.identifier, x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t0: performance.now() };
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener("touchmove", (e) => {
      for (const t of e.changedTouches) {
        if (this.joy && t.identifier === this.joy.id) {
          let dx = t.clientX - this.joy.x, dy = t.clientY - this.joy.y;
          const d = Math.hypot(dx, dy);
          if (d > R) { dx *= R / d; dy *= R / d; }
          this.move.x = dx / R; this.move.y = -dy / R;
          knobEl.style.transform = `translate(${dx}px,${dy}px)`;
        } else if (this.lookT && t.identifier === this.lookT.id) {
          this.look.dx += (t.clientX - this.lookT.x) * 0.0052 * this.sens;
          this.look.dy += (t.clientY - this.lookT.y) * 0.0052 * this.sens;
          this.lookT.x = t.clientX; this.lookT.y = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.joy && t.identifier === this.joy.id) { this.joy = null; this.move.x = this.move.y = 0; joyEl.classList.remove("on"); }
        else if (this.lookT && t.identifier === this.lookT.id) {
          const moved = Math.hypot(t.clientX - this.lookT.sx, t.clientY - this.lookT.sy);
          if (moved < 10 && performance.now() - this.lookT.t0 < 260) this.emit("tap", t.clientX, t.clientY);
          this.lookT = null;
        }
      }
    };
    canvas.addEventListener("touchend", end); canvas.addEventListener("touchcancel", end);
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, ...a) { for (const f of this.handlers[name] || []) f(...a); }
  down(code) { return this.keys.has(code); }
  axis() {
    let x = this.move.x, y = this.move.y;
    if (this.down("KeyW") || this.down("ArrowUp")) y += 1;
    if (this.down("KeyS") || this.down("ArrowDown")) y -= 1;
    if (this.down("KeyA") || this.down("ArrowLeft")) x -= 1;
    if (this.down("KeyD") || this.down("ArrowRight")) x += 1;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  takeLook() { const l = { ...this.look }; this.look.dx = this.look.dy = 0; return l; }
  takeWheel() { const w = this.wheel; this.wheel = 0; return w; }
}
