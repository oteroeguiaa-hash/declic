// Ciel, soleil, lune, brume du sous-bois, lumière d'ambiance, cycle jour / nuit, pluie.
import * as THREE from "three";
import { Sky } from "../vendor/addons/Sky.js";
import { smoothstep, clamp, mulberry32 } from "./noise.js";
import { vegUniforms } from "./trees.js";

export const DAY_SECONDS = 24 * 60;   // une journée = 24 minutes réelles

export class Atmosphere {
  constructor(renderer, scene, Q) {
    this.renderer = renderer; this.scene = scene; this.Q = Q;
    this.sky = new Sky();
    this.sky.scale.setScalar(900);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 4; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.85;
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xfff2dd, 3);
    this.sun.castShadow = true;
    const S = this.sun.shadow;
    S.mapSize.set(Q.shadowMap, Q.shadowMap);
    S.camera.left = -Q.shadowBox; S.camera.right = Q.shadowBox; S.camera.top = Q.shadowBox; S.camera.bottom = -Q.shadowBox;
    S.camera.near = 1; S.camera.far = 160;
    S.bias = -0.0004; S.normalBias = 0.04;
    scene.add(this.sun); scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbfd4e8, 0x3a3020, 0.6);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0x9fb0a0, Q.fog);

    // étoiles
    const rand = mulberry32(8), n = 1500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, y = rand() * 0.95 + 0.05, r = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(a) * r * 500; pos[i * 3 + 1] = y * 500; pos[i * 3 + 2] = Math.sin(a) * r * 500;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat);
    scene.add(this.stars);

    // pluie : traits autour de la caméra
    const rn = Q.rain, rp = new Float32Array(rn * 6);
    for (let i = 0; i < rn; i++) {
      const x = (rand() - 0.5) * 30, y = rand() * 18, z = (rand() - 0.5) * 30;
      rp.set([x, y, z, x + 0.03, y - 0.45, z], i * 6);
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.BufferAttribute(rp, 3));
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: { uTime: vegUniforms.uTime, uCam: { value: new THREE.Vector3() }, uOpacity: { value: 0 }, uShelter: { value: 0 } },
      transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime; uniform vec3 uCam; varying float vA; uniform float uShelter;
        void main(){
          vec3 p = position;
          float fall = mod(p.y - uTime * 11.0, 18.0);
          float dy = fall - p.y;
          p.y = fall - 6.0;
          p.x = mod(p.x - uCam.x + 15.0, 30.0) - 15.0;
          p.z = mod(p.z - uCam.z + 15.0, 30.0) - 15.0;
          vec3 w = vec3(uCam.x + p.x, uCam.y + p.y, uCam.z + p.z);
          float d = length(p.xz);
          vA = smoothstep(15.0, 6.0, d) * (1.0 - uShelter * (1.0 - smoothstep(2.5, 4.5, d)));
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `uniform float uOpacity; varying float vA; void main(){ gl_FragColor = vec4(0.75, 0.8, 0.85, uOpacity * vA * 0.35); }`,
    });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    scene.add(this.rain);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky(); this.envSky.scale.setScalar(100);
    this.envScene.add(this.envSky);
    this.envTimer = 0; this.envRT = null;
    this.lightDir = new THREE.Vector3();
    this.rainLevel = 0; this.rainTarget = 0; this.weatherTimer = 120;
    this.dayFactor = 1;
  }

  // Rayons de soleil dans le sous-bois : longues lames de lumière qui tombent des trouées du feuillage
  initShafts(heightAt, half) {
    const rand = mulberry32(77), n = this.Q.shafts ?? 28;
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1, 1, 8);
    base.translate(0.5, 0.5, 0);
    g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
    const pos = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = (rand() - 0.5) * 2 * (half - 4), z = (rand() - 0.5) * 2 * (half - 4);
      pos.set([x, heightAt(x, z), z, 0.8 + rand() * 2.4], i * 4);
    }
    g.setAttribute("aPos", new THREE.InstancedBufferAttribute(pos, 4));
    g.instanceCount = n;
    this.shaftMat = new THREE.ShaderMaterial({
      uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uI: { value: 0 }, uTime: vegUniforms.uTime, uCol: { value: new THREE.Color(0xfff0c8) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aPos; uniform vec3 uSun; varying vec2 vUv; varying float vF;
        void main(){
          vUv = uv;
          vec3 axis = normalize(uSun);
          float L = 30.0;
          vec3 c = aPos.xyz + axis * (uv.y * L);
          vec3 toCam = normalize(cameraPosition - c);
          vec3 side = normalize(cross(axis, toCam));
          vec3 wp = c + side * (uv.x - 0.5) * aPos.w * (1.0 + uv.y * 0.6);
          float d = length(cameraPosition - wp);
          vF = smoothstep(1.5, 6.0, d) * (1.0 - smoothstep(30.0, 70.0, d));
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `uniform float uI; uniform float uTime; uniform vec3 uCol; varying vec2 vUv; varying float vF;
        void main(){
          float x = abs(vUv.x - 0.5) * 2.0;
          float a = (1.0 - x * x) * smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.35, 0.95, vUv.y));
          a *= 0.75 + 0.25 * sin(vUv.y * 9.0 + uTime * 0.6 + vUv.x * 3.0);
          gl_FragColor = vec4(uCol * a * uI * vF, 1.0);
        }`,
    });
    this.shafts = new THREE.Mesh(g, this.shaftMat);
    this.shafts.frustumCulled = false; this.shafts.renderOrder = 3;
    this.scene.add(this.shafts);
  }

  // t : heure (0–24)
  update(dt, hour, camPos, sheltered) {
    const phi = ((hour - 6) / 12) * Math.PI;              // lever à 6 h, coucher à 18 h
    const elev = Math.sin(phi), az = phi * 0.9 + 0.6;
    const sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(Math.asin(clamp(elev, -1, 1))), elev, Math.sin(az) * Math.cos(Math.asin(clamp(elev, -1, 1)))).normalize();
    const day = smoothstep(-0.12, 0.18, elev);
    this.dayFactor = day;
    const golden = smoothstep(0.35, 0.02, elev) * day;
    const rain = this.rainLevel;
    // météo : averses de temps en temps
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) { this.rainTarget = Math.random() < 0.3 ? 0.6 + Math.random() * 0.4 : 0; this.weatherTimer = 150 + Math.random() * 240; }
    this.rainLevel += (this.rainTarget - this.rainLevel) * Math.min(1, dt * 0.08);

    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(sunDir).multiplyScalar(100);
    u.turbidity.value = 4 + rain * 8; u.rayleigh.value = 1.4 - rain * 0.9;
    this.envSky.material.uniforms.sunPosition.value.copy(u.sunPosition.value);
    this.envSky.material.uniforms.turbidity.value = u.turbidity.value;
    this.envSky.material.uniforms.rayleigh.value = u.rayleigh.value;

    // lumière : soleil le jour, lune bleutée la nuit
    const moon = 1 - day;
    const lightDir = elev > -0.05 ? sunDir : new THREE.Vector3(-sunDir.x, Math.max(0.35, -sunDir.y), -sunDir.z).normalize();
    this.lightDir.copy(lightDir);
    this.sun.position.copy(camPos).addScaledVector(lightDir, 80);
    this.sun.target.position.copy(camPos);
    const sc = new THREE.Color(0xfff4e0).lerp(new THREE.Color(0xffa860), golden);
    if (moon > 0.5) sc.set(0x8aa0d0);
    this.sun.color.copy(sc);
    this.sun.intensity = (day * (4.4 - golden * 1.6) + moon * 0.25) * (1 - rain * 0.6);
    this.hemi.intensity = (day * 0.42 + moon * 0.1) * (1 - rain * 0.2);
    this.hemi.color.set(0xb0cce0).lerp(new THREE.Color(0xffc49a), golden * 0.5);
    if (moon > 0.5) this.hemi.color.set(0x4a5a80);
    this.hemi.groundColor.set(0x2e3a1c);

    // brume du sous-bois : verte et lumineuse le jour, bleu nuit la nuit
    const fogDay = new THREE.Color(0x6d8466).lerp(new THREE.Color(0xa08a64), golden * 0.6).lerp(new THREE.Color(0x737c78), rain * 0.7);
    const fogNight = new THREE.Color(0x0b1018);
    this.scene.fog.color.copy(fogNight).lerp(fogDay, day);
    this.scene.fog.density = this.Q.fog * (1 + rain * 0.6) * (0.9 + 0.3 * (1 - day));
    this.starMat.opacity = smoothstep(0.4, 0.95, moon) * (1 - rain);
    this.stars.position.copy(camPos);
    this.sky.position.copy(camPos);
    this.renderer.toneMappingExposure = (0.6 + day * 0.4) * (1 - rain * 0.15);

    vegUniforms.uSunDir.value.copy(lightDir);
    vegUniforms.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.3);
    vegUniforms.uWind.value.set(1, 0.5 + rain * 0.9 + Math.sin(performance.now() * 0.0001) * 0.2, 0.4);

    this.rainMat.uniforms.uCam.value.copy(camPos);
    this.rainMat.uniforms.uOpacity.value = rain;
    this.rainMat.uniforms.uShelter.value += ((sheltered ? 1 : 0) - this.rainMat.uniforms.uShelter.value) * Math.min(1, dt * 4);
    this.rain.visible = rain > 0.02;
    if (this.shafts) {
      this.shaftMat.uniforms.uSun.value.copy(sunDir);
      this.shaftMat.uniforms.uI.value = day * smoothstep(0.08, 0.3, elev) * (1 - rain) * 0.16;
      this.shaftMat.uniforms.uCol.value.copy(sc);
      this.shafts.visible = this.shaftMat.uniforms.uI.value > 0.002;
    }

    // reflets d'ambiance (ciel) : recalculés de temps en temps
    this.envTimer -= dt;
    if (this.envTimer <= 0) {
      this.envTimer = 4;
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 200);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = (0.12 + day * 0.22) * (moon > 0.5 ? 0.3 : 1);
    }
    return { day, elev, rain };
  }
}
