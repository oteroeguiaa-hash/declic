// Textures dessinées au lancement (aucune image à télécharger) : litière de feuilles, mousse,
// planches, bois de bout (cernes), roche. Chaque texture a sa normal map tirée d'un relief dessiné en même temps.
import * as THREE from "three";
import { mulberry32 } from "./noise.js";

const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const gray = (v, a = 1) => rgb(v * 255, v * 255, v * 255, a);

function pair(S) {
  const cA = document.createElement("canvas"), cH = document.createElement("canvas");
  cA.width = cA.height = cH.width = cH.height = S;
  return [cA, cH, cA.getContext("2d", { willReadFrequently: true }), cH.getContext("2d", { willReadFrequently: true })];
}
// dessine avec répétition sur les bords (texture raccordable)
function wrap(S, x, y, r, fn) {
  for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
    const X = x + dx, Y = y + dy;
    if (X + r < 0 || X - r > S || Y + r < 0 || Y - r > S) continue;
    fn(X, Y);
  }
}
function finish(renderer, cA, cH, S, strength, repeat = true) {
  const h = cH.getContext("2d").getImageData(0, 0, S, S).data;
  const nd = new Uint8Array(S * S * 4);
  const H = (x, y) => h[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = H(x + 1, y) - H(x - 1, y), dy = H(x, y + 1) - H(x, y - 1);
    const nx = -dx * strength, ny = dy * strength, len = Math.hypot(nx, ny, 1);
    const o = ((S - 1 - y) * S + x) * 4;
    nd[o] = (nx / len * 0.5 + 0.5) * 255; nd[o + 1] = (ny / len * 0.5 + 0.5) * 255; nd[o + 2] = (1 / len * 0.5 + 0.5) * 255; nd[o + 3] = 255;
  }
  const map = new THREE.CanvasTexture(cA);
  map.colorSpace = THREE.SRGBColorSpace;
  const nrm = new THREE.DataTexture(nd, S, S, THREE.RGBAFormat);
  nrm.needsUpdate = true;
  for (const t of [map, nrm]) {
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return { map, normal: nrm };
}

// Litière : terre sombre, milliers de feuilles mortes (chêne, hêtre), brindilles, faines, quelques pousses vertes
export function litterTexture(renderer, S = 1024) {
  const [cA, cH, a, h] = pair(S);
  const r = mulberry32(7);
  a.fillStyle = "#2e2419"; a.fillRect(0, 0, S, S);
  h.fillStyle = gray(0.2); h.fillRect(0, 0, S, S);
  for (let i = 0; i < 2500; i++) {         // grain de terre
    const x = r() * S, y = r() * S, R = 1 + r() * 3, v = 30 + r() * 35;
    a.fillStyle = rgb(v * 1.1, v * 0.9, v * 0.65, 0.6); a.fillRect(x, y, R, R);
  }
  const k = S / 1024;
  const leafPath = (g, L, W, oak) => {
    g.beginPath(); g.moveTo(-L / 2, 0);
    if (oak) {
      for (const s of [-1, 1]) {
        g.moveTo(-L / 2, 0);
        for (let j = 0; j < 4; j++) { const t0 = -0.5 + j * 0.25, t1 = t0 + 0.25; g.quadraticCurveTo(L * (t0 + t1) / 2, s * W * (1.15 - j * 0.1), L * t1, s * W * 0.45); }
      }
    } else { g.bezierCurveTo(-L * 0.2, -W, L * 0.25, -W, L / 2, 0); g.bezierCurveTo(L * 0.25, W, -L * 0.2, W, -L / 2, 0); }
  };
  const cols = [[120, 74, 36], [140, 92, 44], [98, 60, 32], [160, 112, 58], [86, 56, 34], [116, 90, 52], [70, 48, 30]];
  for (let layer = 0; layer < 3; layer++) {
    const n = [2200, 1800, 1300][layer];
    for (let i = 0; i < n; i++) {
      const x = r() * S, y = r() * S, oak = r() < 0.4;
      const L = (oak ? 34 : 26) * (0.7 + r() * 0.6) * k, W = L * (oak ? 0.36 : 0.32), ang = r() * 6.283;
      const c = cols[(r() * cols.length) | 0], sh = (0.55 + layer * 0.2) * (0.75 + r() * 0.5), curl = 0.5 + r() * 0.5;
      wrap(S, x, y, L, (X, Y) => {
        a.save(); a.translate(X, Y); a.rotate(ang);
        leafPath(a, L, W, oak); a.fillStyle = rgb(c[0] * sh, c[1] * sh, c[2] * sh); a.fill();
        a.strokeStyle = rgb(c[0] * sh * 0.6, c[1] * sh * 0.6, c[2] * sh * 0.6, 0.7); a.lineWidth = 1 * k;
        a.beginPath(); a.moveTo(-L / 2, 0); a.lineTo(L / 2, 0); a.stroke();
        a.fillStyle = "rgba(10,6,3,0.25)"; a.beginPath(); a.ellipse(0, W * 0.5, L * 0.45, W * 0.3, 0, 0, 7); a.fill();
        a.restore();
        h.save(); h.translate(X, Y); h.rotate(ang);
        const gr = h.createLinearGradient(0, -W, 0, W);
        const top = 0.35 + layer * 0.18;
        gr.addColorStop(0, gray(top * curl)); gr.addColorStop(0.5, gray(top + 0.1)); gr.addColorStop(1, gray(top * curl));
        leafPath(h, L, W, oak); h.fillStyle = gr; h.fill(); h.restore();
      });
    }
    // brindilles entre les couches
    for (let i = 0; i < 90; i++) {
      const x = r() * S, y = r() * S, L = (20 + r() * 70) * k, ang = r() * 6.283, w = (1.5 + r() * 2.5) * k, v = 60 + r() * 50;
      wrap(S, x, y, L, (X, Y) => {
        for (const [g, hh] of [[a, false], [h, true]]) {
          g.save(); g.translate(X, Y); g.rotate(ang); g.strokeStyle = hh ? gray(0.85) : rgb(v, v * 0.8, v * 0.6); g.lineWidth = w; g.lineCap = "round";
          g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(0, (r() - 0.5) * 8, L / 2, 0); g.stroke(); g.restore();
        }
      });
    }
  }
  for (let i = 0; i < 60; i++) {           // faines / glands
    const x = r() * S, y = r() * S, R = (3 + r() * 2) * k;
    wrap(S, x, y, R, (X, Y) => { a.fillStyle = rgb(90, 56, 30); a.beginPath(); a.ellipse(X, Y, R, R * 0.7, r() * 3, 0, 7); a.fill(); h.fillStyle = gray(0.95); h.beginPath(); h.ellipse(X, Y, R, R * 0.7, 0, 0, 7); h.fill(); });
  }
  for (let i = 0; i < 140; i++) {          // petites pousses vertes
    const x = r() * S, y = r() * S, L = (6 + r() * 8) * k, ang = r() * 6.283;
    wrap(S, x, y, L, (X, Y) => { a.fillStyle = rgb(70 + r() * 40, 110 + r() * 40, 40, 0.9); a.save(); a.translate(X, Y); a.rotate(ang); a.beginPath(); a.ellipse(0, 0, L, L * 0.4, 0, 0, 7); a.fill(); a.restore(); });
  }
  return finish(renderer, cA, cH, S, 3.2 * (1024 / S) ** 0 * 1.0);
}

// Mousse : coussins verts serrés, reflets, creux sombres
export function mossTexture(renderer, S = 512) {
  const [cA, cH, a, h] = pair(S);
  const r = mulberry32(11);
  a.fillStyle = "#2f4418"; a.fillRect(0, 0, S, S);
  h.fillStyle = gray(0.3); h.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) {
    const x = r() * S, y = r() * S, R = 4 + r() * 16;
    const g0 = 0.7 + r() * 0.5;
    wrap(S, x, y, R, (X, Y) => {
      const gr = a.createRadialGradient(X, Y - R * 0.3, 0, X, Y, R);
      gr.addColorStop(0, rgb(120 * g0, 150 * g0, 52 * g0)); gr.addColorStop(1, rgb(46 * g0, 70 * g0, 24 * g0, 0));
      a.fillStyle = gr; a.beginPath(); a.arc(X, Y, R, 0, 7); a.fill();
      const gh = h.createRadialGradient(X, Y, 0, X, Y, R);
      gh.addColorStop(0, gray(0.85)); gh.addColorStop(1, gray(0.3, 0));
      h.fillStyle = gh; h.beginPath(); h.arc(X, Y, R, 0, 7); h.fill();
    });
  }
  for (let i = 0; i < 5000; i++) {         // brins
    const x = r() * S, y = r() * S;
    a.fillStyle = rgb(140 + r() * 60, 170 + r() * 40, 60, 0.5); a.fillRect(x, y, 1, 2);
  }
  return finish(renderer, cA, cH, S, 2.5);
}

// Planche : veinage, nœuds, sciage
export function plankTexture(renderer, S = 512) {
  const [cA, cH, a, h] = pair(S);
  const r = mulberry32(5);
  a.fillStyle = "#9a7448"; a.fillRect(0, 0, S, S);
  h.fillStyle = gray(0.5); h.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) {          // veines (le long de y = longueur)
    const x0 = r() * S, w = 0.6 + r() * 2.5, v = r();
    for (const [g, hh] of [[a, false], [h, true]]) {
      g.strokeStyle = hh ? gray(0.35 + v * 0.3) : rgb(110 + v * 60, 78 + v * 40, 44 + v * 24, 0.55); g.lineWidth = w;
      g.beginPath();
      for (let y = -10; y <= S + 10; y += 16) g.lineTo(x0 + Math.sin(y * 0.01 + i) * 6 + Math.sin(y * 0.043 + i * 3) * 2, y);
      g.stroke();
    }
  }
  for (let i = 0; i < 4; i++) {            // nœuds
    const x = r() * S, y = r() * S, R = 6 + r() * 8;
    wrap(S, x, y, R * 3, (X, Y) => {
      for (let k = 4; k >= 0; k--) { a.fillStyle = rgb(70 + k * 12, 44 + k * 8, 22 + k * 4, 0.8); a.beginPath(); a.ellipse(X, Y, R * (0.3 + k * 0.25), R * (0.6 + k * 0.6), 0, 0, 7); a.fill(); }
      h.fillStyle = gray(0.2); h.beginPath(); h.ellipse(X, Y, R * 0.8, R * 1.4, 0, 0, 7); h.fill();
    });
  }
  for (let y = 0; y < S; y += 3) { a.fillStyle = `rgba(40,25,10,${0.03 + r() * 0.04})`; a.fillRect(0, y, S, 1); }   // traits de scie
  return finish(renderer, cA, cH, S, 2.0);
}

// Bois de bout : cernes concentriques, fentes de séchage, écorce au bord (non répété)
export function endGrainTexture(renderer, S = 256) {
  const [cA, cH, a, h] = pair(S);
  const r = mulberry32(3);
  const c = S / 2;
  a.fillStyle = "#3a2a1c"; a.fillRect(0, 0, S, S);
  h.fillStyle = gray(0.3); h.fillRect(0, 0, S, S);
  const R = S * 0.48;
  a.fillStyle = "#c9a26c"; a.beginPath(); a.arc(c, c, R * 0.9, 0, 7); a.fill();
  for (let k = 0; k < 26; k++) {
    const rr = R * 0.9 * (1 - k / 26) * (0.97 + r() * 0.05);
    a.strokeStyle = rgb(150 - k, 108 - k, 64, 0.55); a.lineWidth = 1 + r() * 1.5;
    a.beginPath(); a.arc(c + (r() - 0.5) * 2, c + (r() - 0.5) * 2, rr, 0, 7); a.stroke();
    h.strokeStyle = gray(0.45 + r() * 0.15); h.lineWidth = 1.5; h.beginPath(); h.arc(c, c, rr, 0, 7); h.stroke();
  }
  a.fillStyle = "#7a5634"; a.beginPath(); a.arc(c, c, 3, 0, 7); a.fill();
  for (let i = 0; i < 4; i++) {            // fentes
    const ang = r() * 6.283, L = R * (0.3 + r() * 0.5);
    for (const [g, hh] of [[a, false], [h, true]]) { g.strokeStyle = hh ? gray(0.05) : "rgba(40,24,12,0.8)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(c + Math.cos(ang) * R * 0.88, c + Math.sin(ang) * R * 0.88); g.lineTo(c + Math.cos(ang) * (R * 0.88 - L), c + Math.sin(ang) * (R * 0.88 - L)); g.stroke(); }
  }
  return finish(renderer, cA, cH, S, 2.0, false);
}

// Roche : granit moussu (taches, lichens)
export function rockTexture(renderer, S = 512) {
  const [cA, cH, a, h] = pair(S);
  const r = mulberry32(19);
  a.fillStyle = "#6c6a62"; a.fillRect(0, 0, S, S);
  h.fillStyle = gray(0.5); h.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, R = 2 + r() * 14, v = 70 + r() * 70;
    wrap(S, x, y, R, (X, Y) => {
      a.fillStyle = rgb(v, v * 0.98, v * 0.92, 0.35); a.beginPath(); a.ellipse(X, Y, R, R * (0.5 + r() * 0.5), r() * 3, 0, 7); a.fill();
      h.fillStyle = gray(0.3 + r() * 0.5, 0.35); h.beginPath(); h.arc(X, Y, R, 0, 7); h.fill();
    });
  }
  for (let i = 0; i < 90; i++) {           // lichens et mousse
    const x = r() * S, y = r() * S, R = 6 + r() * 22, moss = r() < 0.6;
    wrap(S, x, y, R, (X, Y) => { a.fillStyle = moss ? rgb(70, 96, 34, 0.55) : rgb(170, 176, 140, 0.4); a.beginPath(); a.arc(X, Y, R, 0, 7); a.fill(); });
  }
  return finish(renderer, cA, cH, S, 3.0);
}
