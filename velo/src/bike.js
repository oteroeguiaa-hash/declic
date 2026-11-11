// Le fat bike « V20 Pro » reconstruit pièce par pièce (interprétation libre, pas un plan d'usine) :
// roues 20 × 4", cadre noir, longue selle, batterie sous la selle, moteur dans le moyeu arrière,
// fourche suspendue, garde-boues, porte-bagages, écran LCD, lampe allongée rechargeable,
// grips de couleur, support téléphone sur le guidon, accélérateur au pouce.
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _d = new THREE.Vector3();

function tube(a, b, r, mat, seg = 12) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), seg), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, _d.copy(b).sub(a).normalize());
  m.castShadow = true;
  return m;
}
function limb(r0, r1, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, 1, 10), mat);
  m.castShadow = true;
  m.setEnds = (a, b) => {
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.set(1, Math.max(0.01, a.distanceTo(b)), 1);
    m.quaternion.setFromUnitVectors(UP, _d.copy(a).sub(b).normalize());
  };
  return m;
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true;
  return m;
}

function wheel(M, hubR) {
  const w = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.268, 0.062, 16, 64).rotateY(Math.PI / 2), M.tire);
  tire.scale.set(1.05, 1, 1); tire.castShadow = true; w.add(tire);
  // crampons sur la bande de roulement
  const knobs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.034, 0.016, 0.03), M.tire, 128);
  const e = new THREE.Euler(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = V(1, 1, 1);
  let k = 0;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    for (const side of [-1, 1]) {
      const x = side * (i % 2 ? 0.038 : 0.012), r = 0.326 - Math.abs(x) * 0.25;
      e.set(a, 0, side * Math.abs(x) * 4); q.setFromEuler(e);
      knobs.setMatrixAt(k++, m.compose(V(x, Math.cos(a) * r, Math.sin(a) * r), q, one));
    }
  }
  knobs.castShadow = true; w.add(knobs);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.228, 0.085, 48, 1, true).rotateZ(Math.PI / 2), M.rim);
  w.add(rim);
  // jante ajourée : bande colorée dans la jante (déco)
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.226, 0.226, 0.03, 48, 1, true).rotateZ(Math.PI / 2), M.accent);
  w.add(stripe);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(hubR, hubR, 0.13, 24).rotateZ(Math.PI / 2), M.hub);
  hub.castShadow = true; w.add(hub);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, x = i % 2 ? 0.045 : -0.045;
    w.add(tube(V(x, Math.cos(a) * hubR * 0.8, Math.sin(a) * hubR * 0.8), V(x * 0.4, Math.cos(a + 0.25) * 0.225, Math.sin(a + 0.25) * 0.225), 0.0028, M.spoke, 4));
  }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.004, 32).rotateZ(Math.PI / 2), M.disc);
  disc.position.x = 0.08; w.add(disc);
  return w;
}

function fender(r, t0, t1, M) {
  const g = new THREE.CylinderGeometry(r, r, 0.15, 32, 1, true, t0, t1 - t0).rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(g, M.fender); m.castShadow = true;
  return m;
}

export function makeV20(opts = {}) {
  const M = {
    frame: new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.55, metalness: 0.45 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.95 }),
    rim: new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.4, metalness: 0.8, side: THREE.DoubleSide }),
    hub: new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.4, metalness: 0.7 }),
    spoke: new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.3, metalness: 1 }),
    disc: new THREE.MeshStandardMaterial({ color: 0xd8dade, roughness: 0.25, metalness: 1 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe0e3e8, roughness: 0.2, metalness: 1 }),
    fender: new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }),
    seat: new THREE.MeshStandardMaterial({ color: 0x2a1f1a, roughness: 0.75 }),
    battery: new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.5, metalness: 0.3 }),
    accent: new THREE.MeshStandardMaterial({ color: opts.accent ?? 0xff7a1a, roughness: 0.5 }),
    grip: new THREE.MeshStandardMaterial({ color: opts.grip ?? 0xff7a1a, roughness: 0.9 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.7 }),
    lens: new THREE.MeshBasicMaterial({ color: 0x777777 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.4 }),
    refl: new THREE.MeshStandardMaterial({ color: 0xff8a00, emissive: 0x552200, roughness: 0.3 }),
  };
  const root = new THREE.Group();   // posé au sol, cap = +Z
  const body = new THREE.Group();   // tout le vélo, penche dans les virages
  root.add(body);

  // ---- roue arrière + moteur-moyeu ----
  const rear = wheel(M, 0.085);
  rear.position.set(0, 0.33, -0.58); body.add(rear);
  body.add(fender(0.37, 1.0, 3.75, M).translateY(0.33).translateZ(-0.58));

  // ---- cadre ----
  const F = M.frame;
  const head0 = V(0, 0.78, 0.485), head1 = V(0, 1.03, 0.415), bb = V(0, 0.38, 0);
  body.add(tube(head0, head1, 0.034, F));
  body.add(tube(V(0, 0.95, 0.44), V(0, 0.83, -0.08), 0.03, F));             // tube supérieur
  body.add(tube(V(0, 0.83, -0.08), V(0, 0.83, -0.78), 0.024, F));           // rail de selle
  body.add(tube(V(0, 0.84, 0.46), bb.clone().add(V(0, 0.02, 0.05)), 0.05, F)); // gros tube diagonal
  body.add(tube(bb, V(0, 0.84, -0.16), 0.032, F));                           // tube de selle
  for (const x of [-0.11, 0.11]) {
    body.add(tube(V(x * 0.5, 0.38, -0.02), V(x, 0.33, -0.58), 0.02, F));    // bases
    body.add(tube(V(x * 0.4, 0.82, -0.2), V(x, 0.33, -0.58), 0.018, F));    // haubans
    body.add(tube(V(x * 1.1, 0.84, -0.32), V(x * 1.1, 0.84, -0.94), 0.012, M.chrome)); // porte-bagages
    body.add(tube(V(x * 1.1, 0.84, -0.9), V(x, 0.36, -0.6), 0.01, M.chrome));
  }
  for (let z = -0.42; z > -0.95; z -= 0.13) body.add(tube(V(-0.12, 0.845, z), V(0.12, 0.845, z), 0.008, M.chrome));
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 16).rotateZ(Math.PI / 2), F);
  shell.position.copy(bb); body.add(shell);

  // batterie sous la selle (amovible, avec serrure) + bande de couleur
  const bat = box(0.15, 0.2, 0.46, M.battery, 0, 0.71, -0.36);
  body.add(bat, box(0.152, 0.03, 0.4, M.accent, 0, 0.74, -0.36), box(0.03, 0.03, 0.03, M.chrome, 0.077, 0.68, -0.18));
  // longue selle rembourrée
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.62, 6, 16).rotateX(Math.PI / 2), M.seat);
  seat.scale.set(2.1, 1, 1); seat.position.set(0, 0.92, -0.37); seat.castShadow = true; body.add(seat);
  body.add(box(0.2, 0.05, 0.62, M.black, 0, 0.865, -0.37));
  // feu arrière + catadioptre
  body.add(box(0.12, 0.05, 0.03, M.tail, 0, 0.84, -0.97));
  // béquille repliée
  body.add(tube(V(-0.07, 0.36, -0.12), V(-0.1, 0.3, -0.45), 0.012, M.black));

  // ---- transmission ----
  const crank = new THREE.Group(); crank.position.copy(bb); body.add(crank);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.007, 6, 40).rotateY(Math.PI / 2), M.chrome);
  ring.position.x = -0.09; crank.add(ring);
  const ringDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.004, 24).rotateZ(Math.PI / 2), M.black);
  ringDisc.position.x = -0.09; crank.add(ringDisc);
  crank.add(box(0.02, 0.17, 0.035, M.black, 0.13, -0.085, 0));
  crank.add(box(0.02, 0.17, 0.035, M.black, -0.13, 0.085, 0));
  body.add(tube(V(-0.09, bb.y + 0.095, 0), V(-0.09, 0.33 + 0.045, -0.58), 0.004, M.hub, 4));
  body.add(tube(V(-0.09, bb.y - 0.095, 0), V(-0.09, 0.33 - 0.045, -0.58), 0.004, M.hub, 4));
  const pedals = [];
  for (const x of [0.17, -0.17]) {
    const p = new THREE.Group();
    p.add(box(0.1, 0.022, 0.075, M.black), box(0.1, 0.012, 0.012, M.refl, 0, 0, 0.04), box(0.1, 0.012, 0.012, M.refl, 0, 0, -0.04));
    p.userData.x = x; body.add(p); pedals.push(p);
  }

  // ---- avant : direction (pivot incliné comme le tube de direction) ----
  const pivot = new THREE.Group();
  pivot.position.set(0, 0.9, 0.45);
  pivot.rotation.x = Math.atan2(head1.z - head0.z, head1.y - head0.y); // aligne l'axe avec le tube
  body.add(pivot);
  const steer = new THREE.Group(); pivot.add(steer);
  const front = new THREE.Group(); body.add(front); // construit en coordonnées « vélo » puis rattaché

  const fw = wheel(M, 0.045); fw.position.set(0, 0.33, 0.61); front.add(fw);
  front.add(fender(0.37, 0.45, 2.9, M).translateY(0.33).translateZ(0.61));
  // fourche suspendue
  for (const x of [-0.105, 0.105]) {
    front.add(tube(V(x, 0.86, 0.47), V(x, 0.6, 0.54), 0.03, M.chrome));
    front.add(tube(V(x, 0.62, 0.535), V(x, 0.33, 0.61), 0.024, M.black));
  }
  front.add(box(0.26, 0.05, 0.08, M.black, 0, 0.87, 0.468));
  // potence + guidon
  front.add(tube(V(0, 1.03, 0.415), V(0, 1.14, 0.39), 0.022, M.black));
  front.add(tube(V(-0.34, 1.165, 0.37), V(0.34, 1.165, 0.37), 0.014, M.black));
  front.add(box(0.07, 0.04, 0.05, M.black, 0, 1.15, 0.385));
  // grips (changés : couleur) + embouts
  for (const s of [-1, 1]) {
    front.add(tube(V(s * 0.255, 1.165, 0.37), V(s * 0.345, 1.165, 0.37), 0.019, M.grip));
    front.add(tube(V(s * 0.345, 1.165, 0.37), V(s * 0.355, 1.165, 0.37), 0.022, M.black));
    // leviers de frein
    front.add(tube(V(s * 0.22, 1.17, 0.38), V(s * 0.31, 1.15, 0.43), 0.007, M.chrome, 6));
  }
  // accélérateur au pouce (côté droit = x négatif quand on regarde vers +Z)
  front.add(box(0.03, 0.035, 0.02, M.black, -0.235, 1.15, 0.36));
  // sonnette
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.chrome);
  bell.position.set(0.19, 1.18, 0.37); front.add(bell);

  // écran LCD au centre
  const lcdCanvas = document.createElement("canvas"); lcdCanvas.width = 256; lcdCanvas.height = 128;
  const lcdTex = new THREE.CanvasTexture(lcdCanvas); lcdTex.colorSpace = THREE.SRGBColorSpace;
  const lcd = new THREE.Group(); lcd.position.set(0.0, 1.2, 0.36); lcd.rotation.order = "YXZ"; lcd.rotation.set(-0.75, Math.PI, 0);
  lcd.add(box(0.12, 0.065, 0.025, M.black, 0, 0, -0.013));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.108, 0.054), new THREE.MeshBasicMaterial({ map: lcdTex }));
  screen.position.z = 0.0008; lcd.add(screen);
  front.add(lcd);

  // support téléphone (accessoire ajouté sur le guidon) : mini-carte GPS
  const phCanvas = document.createElement("canvas"); phCanvas.width = 128; phCanvas.height = 224;
  const phTex = new THREE.CanvasTexture(phCanvas); phTex.colorSpace = THREE.SRGBColorSpace;
  const phone = new THREE.Group(); phone.position.set(-0.13, 1.23, 0.36); phone.rotation.order = "YXZ"; phone.rotation.set(-0.55, Math.PI, 0);
  phone.add(box(0.075, 0.135, 0.012, M.black, 0, 0, -0.006));
  const phScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.124), new THREE.MeshBasicMaterial({ map: phTex }));
  phScreen.position.z = 0.0008; phone.add(phScreen);
  phone.add(box(0.012, 0.012, 0.04, M.black, 0, -0.07, -0.03));
  front.add(phone);

  // lampe allongée rechargeable, fixée devant le guidon
  const lamp = new THREE.Group(); lamp.position.set(0.06, 1.12, 0.42);
  lamp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.17, 20).rotateX(Math.PI / 2), M.black));
  lamp.add(box(0.012, 0.03, 0.02, M.chrome, 0, 0.03, -0.02));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 20), M.lens); lens.position.z = 0.086; lamp.add(lens);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.z = 0.09; lamp.add(glow);
  front.add(lamp);
  const spot = new THREE.SpotLight(0xfff1d8, 0, 70, 0.42, 0.55, 1.2);
  spot.position.set(0.06, 1.12, 0.5);
  spot.target.position.set(0.06, 0, 9);
  front.add(spot, spot.target);
  spot.castShadow = false;

  // rattache l'avant au pivot de direction en gardant la position
  body.updateMatrixWorld(true);
  for (const c of [...front.children]) steer.attach(c);
  body.remove(front);

  // ---- cycliste (visible en vue extérieure) ----
  const rider = new THREE.Group(); body.add(rider);
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.8 });
  const jacket = new THREE.MeshStandardMaterial({ color: opts.jacket ?? 0x2f6fd6, roughness: 0.8 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.9 });
  const helmet = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 });
  const hip = V(0, 1.03, -0.27), neck = V(0, 1.5, -0.06);
  const torso = limb(0.16, 0.13, jacket); torso.setEnds(hip, neck); torso.scale.x = torso.scale.z = 1; torso.geometry.scale(1, 1, 0.7); rider.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), skin); head.position.set(0, 1.64, -0.0); head.castShadow = true;
  const hel = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet); hel.position.set(0, 1.66, -0.01); hel.castShadow = true;
  rider.add(head, hel);
  for (const s of [-1, 1]) {
    const sh = V(s * 0.19, 1.45, -0.08), el = V(s * 0.26, 1.28, 0.12), hand = V(s * 0.3, 1.17, 0.36);
    const a1 = limb(0.05, 0.045, jacket); a1.setEnds(sh, el);
    const a2 = limb(0.045, 0.04, skin); a2.setEnds(el, hand);
    rider.add(a1, a2);
  }
  const legs = [];
  for (const s of [1, -1]) {
    const th = limb(0.075, 0.06, pants), sh = limb(0.058, 0.045, pants);
    const shoe = box(0.09, 0.07, 0.2, M.black);
    rider.add(th, sh, shoe);
    legs.push({ th, sh, shoe, x: s * 0.1 });
  }

  // ---- mise à jour à chaque image ----
  const pp = V(0, 0, 0), knee = V(0, 0, 0), hipJ = V(0, 0, 0);
  let lcdTimer = 0;
  const api = {
    root, body, rider, steer, pivot, spot, lcd, phone,
    lcdCanvas, phCanvas,
    wheelAngle: 0, crankAngle: 0,
    update(dt, st) {
      // roues
      api.wheelAngle += (st.v * dt) / 0.33;
      rear.rotation.x = api.wheelAngle;
      fw.rotation.x = api.wheelAngle;
      // pédalier : tourne quand on pédale (sinon roue libre)
      if (st.pedaling) api.crankAngle += (st.v * dt) / 0.33 / 1.9 + dt * 1.2;
      crank.rotation.x = api.crankAngle;
      const c = Math.cos(api.crankAngle), s = Math.sin(api.crankAngle);
      pedals[0].position.set(0.17, bb.y - 0.17 * c, -0.17 * s);
      pedals[1].position.set(-0.17, bb.y + 0.17 * c, 0.17 * s);
      // jambes (IK à 2 segments dans le plan YZ)
      legs.forEach((L, i) => {
        const p = pedals[i].position;
        hipJ.set(L.x, hip.y - 0.02, hip.z + 0.05);
        pp.set(L.x * 1.5, p.y + 0.05, p.z);
        const dy = pp.y - hipJ.y, dz = pp.z - hipJ.z;
        const d = Math.min(0.88, Math.max(0.15, Math.hypot(dy, dz)));
        const l1 = 0.45, l2 = 0.45;
        const a = Math.acos(Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
        const base = Math.atan2(dy, dz);
        knee.set(L.x * 1.15, hipJ.y + Math.sin(base + a) * l1, hipJ.z + Math.cos(base + a) * l1);
        L.th.setEnds(hipJ, knee); L.sh.setEnds(knee, pp);
        L.shoe.position.set(pp.x, pp.y + 0.02, pp.z + 0.03);
      });
      // direction et inclinaison
      steer.rotation.y = st.steer * 0.35;
      body.rotation.z = -st.lean;
      // lampe
      const lampOn = st.lamp > 0;
      M.lens.color.setHex(lampOn ? 0xffffff : 0x777777);
      glow.material.opacity = lampOn ? (st.lamp === 2 ? 0.9 : 0.55) : 0;
      spot.intensity = lampOn ? (st.lamp === 2 ? 260 : 90) * (st.night ? 1 : 0.4) : 0;
      spot.distance = st.lamp === 2 ? 95 : 60;
      M.tail.emissiveIntensity = st.braking ? 3 : st.lamp > 0 || st.night ? 1.4 : 0.3;
      // écran
      lcdTimer -= dt;
      if (lcdTimer <= 0) { lcdTimer = 0.1; drawLCD(lcdCanvas.getContext("2d"), st); lcdTex.needsUpdate = true; if (st.drawPhone) { st.drawPhone(phCanvas.getContext("2d")); phTex.needsUpdate = true; } }
    },
  };
  return api;
}

function drawLCD(g, st) {
  g.fillStyle = "#0b1712"; g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#7dffb0"; g.textBaseline = "alphabetic";
  g.font = "bold 70px monospace"; g.textAlign = "right";
  g.fillText(String(Math.round(st.v * 3.6)).padStart(2, " "), 150, 92);
  g.font = "bold 18px monospace"; g.textAlign = "left"; g.fillText("km/h", 156, 92);
  // batterie
  g.strokeStyle = "#7dffb0"; g.lineWidth = 2; g.strokeRect(170, 12, 70, 24); g.fillRect(240, 18, 5, 12);
  const n = Math.ceil(st.battery / 20);
  for (let i = 0; i < 5; i++) if (i < n) g.fillRect(174 + i * 13.2, 16, 10.5, 16);
  g.font = "16px monospace"; g.fillText(`${Math.round(st.battery)}%`, 182, 56);
  g.font = "bold 18px monospace"; g.fillStyle = st.max > 25 ? "#ff6b5b" : "#7dffb0";
  g.fillText(`${st.eco ? "ECO" : "SPORT"}  MAX ${st.max}`, 10, 26);
  g.fillStyle = "#7dffb0"; g.font = "15px monospace";
  g.fillText(`ODO ${(st.odo / 1000).toFixed(2)} km`, 10, 118);
  if (st.lamp) g.fillText(st.lamp === 2 ? "☀ BOOST" : "☀ ECO", 160, 118);
  if (st.throttle) { g.fillStyle = "#ffd36b"; g.fillText("6 km/h ▶", 160, 74); }
}
