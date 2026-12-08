// Harita kurucu: her görev için biyom, siper, bina, bitki örtüsü ve hedef işaretleri
import * as THREE from './vendor/three.module.js';
import { BIOMES } from './data.js';

import { GLTFLoader } from './vendor/GLTFLoader.js';
const TAU = Math.PI * 2;
// özel çevre modelleri (manifest.props): house, building, tower, tent, container, truck, car, ...
const PROPS = {};
export async function loadProps(manifest) {
  const loader = new GLTFLoader(), jobs = [];
  for (const [type, v] of Object.entries((manifest && manifest.props) || {})) {
    const spec = typeof v === 'string' ? { file: v } : v;
    jobs.push(loader.loadAsync(spec.file).then((g) => {
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene), size = box.getSize(new THREE.Vector3());
      PROPS[type] = { scene: g.scene, size, minY: box.min.y, rotY: spec.rotY || 0, fitH: !!spec.fitHeight };
    }).catch((e) => console.warn('Özel çevre modeli yüklenemedi:', spec.file, e)));
  }
  await Promise.all(jobs);
  return Object.keys(PROPS).length;
}
function drawProp(def, g) {
  const P = PROPS[def.type]; if (!P) return false;
  const m = P.scene.clone(true), rot = Math.abs(Math.sin(P.rotY)) > 0.9, sx = rot ? P.size.z : P.size.x, sz = rot ? P.size.x : P.size.z;
  const k = P.fitH ? def.h / P.size.y : Math.min(def.w / sx, def.d / sz);
  m.scale.setScalar(k); m.rotation.y = P.rotY; m.position.y = -P.minY * k;
  m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(m); return true;
}
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const matCache = new Map();
export function mat(color, opts) {
  const key = color + (opts ? JSON.stringify(opts) : '');
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.86, metalness: 0.05 }, opts || {})));
  return matCache.get(key);
}
export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 10, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  cone: new THREE.ConeGeometry(1, 1, 8),
  cone4: new THREE.ConeGeometry(1, 1, 4),
  ico: new THREE.IcosahedronGeometry(1, 0)
};
function mesh(geo, color, sx, sy, sz, x, y, z, parent, opts) {
  const m = new THREE.Mesh(geo, mat(color, opts));
  m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m); return m;
}

function groundTexture(pal, snow) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = pal[0]; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.45 ? pal[1] : v < 0.8 ? pal[0] : pal[2];
    g.globalAlpha = 0.35 + Math.random() * 0.3;
    g.fillRect(Math.random() * 512, Math.random() * 512, Math.random() < 0.8 ? 1 : 3, Math.random() < 0.8 ? 1 : 3);
  }
  g.globalAlpha = 0.22;
  for (let i = 0; i < 30; i++) { g.fillStyle = pal[1]; g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, 12 + Math.random() * 44, 5 + Math.random() * 20, Math.random() * 3, 0, TAU); g.fill(); }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function windowTexture(w, h, seed) {
  const R = rng(seed), c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = '#12141c'; g.fillRect(0, 0, 128, 256);
  const cols = Math.max(2, Math.round(w / 2.6)), rows = Math.max(3, Math.round(h / 3));
  const cw = 128 / cols, rh = 256 / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const lit = R() < 0.35; g.fillStyle = lit ? (R() < 0.5 ? '#ffd98a' : '#9ed0ff') : '#1d2230';
    g.fillRect(i * cw + cw * 0.22, j * rh + rh * 0.25, cw * 0.56, rh * 0.5);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ---------- engel çizimleri ---------- */
function drawObstacle(def, g, R, biome) {
  const { w, d, h, type } = def;
  if (type !== 'sandbag' && drawProp(def, g)) return;
  const snow = biome === 'snow';
  if (type === 'container') {
    const c = def.color || '#4d5a43';
    mesh(GEO.box, c, w, h, d, 0, h / 2, 0, g);
    mesh(GEO.box, '#2d3626', w + 0.05, 0.18, d + 0.05, 0, h - 0.12, 0, g);
    for (let i = -w / 2 + 0.6; i < w / 2; i += 0.8) mesh(GEO.box, '#3d4935', 0.08, h - 0.2, d + 0.06, i, h / 2, 0, g);
  } else if (type === 'sandbag') {
    mesh(GEO.box, '#6f6848', w, h, d, 0, h / 2, 0, g);
    mesh(GEO.box, '#7d7654', w + 0.04, 0.18, d + 0.04, 0, h + 0.02, 0, g);
    const horiz = w >= d;
    for (let i = -(horiz ? w : d) / 2 + 0.4; i < (horiz ? w : d) / 2; i += 0.8) {
      if (horiz) mesh(GEO.sphere, '#77704e', 0.38, 0.32, d / 2 + 0.04, i, h * 0.6, 0, g);
      else mesh(GEO.sphere, '#77704e', w / 2 + 0.04, 0.32, 0.38, 0, h * 0.6, i, g);
    }
  } else if (type === 'truck' || type === 'car') {
    const col = def.color || (type === 'truck' ? '#55604a' : '#6a3c34');
    mesh(GEO.box, col, w, h * 0.55, d, 0, h * 0.42, 0, g);
    mesh(GEO.box, type === 'truck' ? '#3c4632' : '#2a2f3a', w * 0.55, h * 0.5, d - 0.1, type === 'truck' ? -w * 0.18 : 0, h * 0.82, 0, g);
    for (const sx of [-w * 0.32, w * 0.32]) for (const sz of [-d / 2, d / 2]) { const wh = mesh(GEO.cyl, '#15160f', 0.32, 0.22, 0.32, sx, 0.32, sz, g); wh.rotation.x = Math.PI / 2; }
  } else if (type === 'barrier') {
    mesh(GEO.box, '#77776a', w, h, d, 0, h / 2, 0, g);
    mesh(GEO.box, '#a8934a', w + 0.02, 0.22, d + 0.02, 0, h * 0.45, 0, g);
  } else if (type === 'wall') {
    const col = def.color || '#5c5d50';
    mesh(GEO.box, col, w, h, d, 0, h / 2, 0, g);
    mesh(GEO.box, '#6a6b5c', w + 0.04, 0.2, d + 0.04, 0, h - 0.1, 0, g);
    if (def.battlements) for (let i = -w / 2 + 0.8; i < w / 2; i += 1.8) mesh(GEO.box, col, 0.9, 0.7, d + 0.1, i, h + 0.3, 0, g);
  } else if (type === 'crate') {
    mesh(GEO.box, '#6b5433', w, h, d, 0, h / 2, 0, g);
    mesh(GEO.box, '#554126', w + 0.04, 0.1, d + 0.04, 0, h * 0.5, 0, g);
    mesh(GEO.box, '#554126', 0.1, h + 0.04, d + 0.04, 0, h / 2, 0, g);
  } else if (type === 'barrel') {
    mesh(GEO.cyl, def.color || '#5a4b32', w / 2, h, d / 2, 0, h / 2, 0, g);
    mesh(GEO.cyl, '#2d2a20', w / 2 + 0.02, 0.1, d / 2 + 0.02, 0, h * 0.75, 0, g);
  } else if (type === 'rock') {
    const r = mesh(GEO.ico, snow ? '#9aa6b2' : '#66675a', w / 2, h / 2, d / 2, 0, h / 2.4, 0, g);
    r.rotation.set(R() * 3, R() * 3, R() * 3);
  } else if (type === 'house') {
    const wall = def.color || (snow ? '#8a6a4a' : '#7a6a58');
    mesh(GEO.box, wall, w, h, d, 0, h / 2, 0, g);
    const roof = mesh(GEO.cone4, snow ? '#e8eef4' : '#5a2f28', Math.max(w, d) * 0.78, 1.8, Math.max(w, d) * 0.78, 0, h + 0.9, 0, g);
    roof.rotation.y = Math.PI / 4; roof.scale.x = w * 0.78; roof.scale.z = d * 0.78;
    mesh(GEO.box, '#2a1d14', 1.1, 1.7, 0.12, 0, 0.85, d / 2 + 0.02, g);
    mesh(GEO.box, '#ffd98a', 0.7, 0.6, 0.1, w * 0.28, h * 0.62, d / 2 + 0.02, g, { emissive: '#ffb050', emissiveIntensity: 0.7 });
    mesh(GEO.box, '#ffd98a', 0.7, 0.6, 0.1, -w * 0.28, h * 0.62, d / 2 + 0.02, g, { emissive: '#ffb050', emissiveIntensity: 0.7 });
  } else if (type === 'building') {
    const m = new THREE.MeshStandardMaterial({ color: def.color || '#3a3f4e', roughness: 0.8, map: windowTexture(Math.max(w, d), h, Math.floor(def.x * 7 + def.z * 13)), emissiveMap: null });
    const tex = m.map; m.emissive = new THREE.Color(0xffffff); m.emissiveMap = tex; m.emissiveIntensity = 0.55;
    const b = new THREE.Mesh(GEO.box, m); b.scale.set(w, h, d); b.position.y = h / 2; b.castShadow = true; b.receiveShadow = true; g.add(b);
    mesh(GEO.box, '#22252e', w + 0.3, 0.4, d + 0.3, 0, h + 0.2, 0, g);
  } else if (type === 'tower') {
    mesh(GEO.cyl, def.color || '#58504a', w / 2, h, d / 2, 0, h / 2, 0, g);
    mesh(GEO.cyl, '#3a3430', w / 2 + 0.35, 0.8, d / 2 + 0.35, 0, h + 0.2, 0, g);
    mesh(GEO.cone, '#4a2a2a', w / 2 + 0.5, 3, d / 2 + 0.5, 0, h + 2.1, 0, g);
    mesh(GEO.sphere, '#ffb050', 0.22, 0.22, 0.22, w / 2 + 0.05, h * 0.8, 0, g, { emissive: '#ff8a30', emissiveIntensity: 1.4 });
  } else if (type === 'pillar') {
    mesh(GEO.cyl, '#8a8a80', w / 2, h, d / 2, 0, h / 2, 0, g);
  } else if (type === 'tent') {
    mesh(GEO.box, '#5a6446', w, h * 0.55, d, 0, h * 0.28, 0, g);
    const r = mesh(GEO.cone4, '#4a553a', Math.max(w, d) * 0.75, h * 0.7, Math.max(w, d) * 0.75, 0, h * 0.9, 0, g); r.rotation.y = Math.PI / 4; r.scale.x = w * 0.75; r.scale.z = d * 0.75;
  }
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
}

/* ---------- ana kurucu ---------- */
export function buildWorld(scene, lights, mission, opts = {}) {
  const B = BIOMES[mission.biome], R = rng(mission.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const group = new THREE.Group(); scene.add(group);
  const world = { group, obstacles: [], bound: { x: mission.bound[0], z: mission.bound[1] }, B, tick: [], depots: [], hq: null, zoneMesh: null, extractMesh: null, anim: [] };
  const [bx, bz] = mission.bound;

  // ışık / gökyüzü / sis
  scene.background = new THREE.Color(B.sky); scene.fog = new THREE.Fog(B.sky, B.fog[0], B.fog[1]);
  lights.hemi.color.set(B.hemi[0]); lights.hemi.groundColor.set(B.hemi[1]); lights.hemi.intensity = B.hemi[2];
  lights.sun.color.set(B.sun[0]); lights.sun.intensity = B.sun[1]; lights.sunOffset.set(...B.sun[2]);
  lights.amb.intensity = B.night ? 0.5 : 0.35;

  // zemin
  const gt = groundTexture(B.ground, mission.biome === 'snow'); gt.repeat.set((bx * 2 + 80) / 14, (bz * 2 + 80) / 14);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(bx * 2 + 80, bz * 2 + 80), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);

  // uzak dağlar / siluet halkası
  const mcol = { desert: '#7a7458', forest: '#2a4030', snow: '#aab6c6', city: '#161a26', castle: '#3a2c34' }[mission.biome];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + R() * 0.1, r = Math.max(bx, bz) + 38 + R() * 16, hh = 14 + R() * 22;
    const m = mesh(GEO.cone, mcol, 14 + R() * 10, hh, 14 + R() * 10, Math.cos(a) * r * (bx / Math.max(bx, bz) * 0.5 + 0.55), hh / 2 - 1, Math.sin(a) * r * (bz / Math.max(bx, bz) * 0.5 + 0.55), group);
    m.castShadow = false; m.receiveShadow = false;
  }

  /* engel ekleme */
  function add(def) {
    def.x = def.x || 0; def.z = def.z || 0;
    const o = { type: def.type, h: def.h, minX: def.x - def.w / 2, maxX: def.x + def.w / 2, minZ: def.z - def.d / 2, maxZ: def.z + def.d / 2, camPass: !!def.camPass };
    if (def.rot) { /* döndürülmüş engeller AABB olarak ele alınır */ }
    world.obstacles.push(o);
    const g = new THREE.Group(); g.position.set(def.x, 0, def.z); if (def.rot) g.rotation.y = def.rot;
    drawObstacle(def, g, R, mission.biome); group.add(g);
    o.group = g; return o;
  }
  world.add = add;
  const free = (x, z, r) => { // serbest alan kontrolü
    if (Math.abs(x) > bx - 3 || Math.abs(z) > bz - 3) return false;
    for (const o of world.obstacles) if (x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r) return false;
    for (const k of world.keep || []) if (Math.hypot(x - k[0], z - k[1]) < k[2]) return false;
    return true;
  };
  world.free = free;
  world.keep = [[mission.start[0], mission.start[1], 9]];
  for (const c of mission.camps || []) world.keep.push([c[0], c[1], 7]);
  for (const dp of mission.depots || []) world.keep.push([dp[0], dp[1], 6]);
  if (mission.hostage) world.keep.push([mission.hostage[0], mission.hostage[1], 8], [mission.extract[0], mission.extract[1], 8]);
  if (mission.zone) world.keep.push([mission.zone[0], mission.zone[1], mission.zone[2] + 2]);
  if (mission.bossPos) world.keep.push([mission.bossPos[0], mission.bossPos[1], 10]);
  if (mission.type === 'defend') world.keep.push([0, 0, 10]);
  const AK = 2.1; // büyük alan: dekor yoğunluğu
  const scatter = (n, fn, tries = 40) => { let c = 0; for (let i = 0; i < n * tries && c < n; i++) { const x = (R() * 2 - 1) * (bx - 4), z = (R() * 2 - 1) * (bz - 4); if (fn(x, z)) c++; } };

  /* instanced ağaçlar */
  const trees = [];
  function addTree(x, z, kind) { trees.push({ x, z, kind, s: 0.8 + R() * 0.8 }); world.obstacles.push({ type: 'tree', h: 6, minX: x - 0.45, maxX: x + 0.45, minZ: z - 0.45, maxZ: z + 0.45, camPass: true }); }
  function flushTrees() {
    if (!trees.length) return;
    const trunkM = mat(mission.biome === 'forest' ? '#4a3524' : '#3a2e24'), n = trees.length;
    const trunk = new THREE.InstancedMesh(GEO.cyl, trunkM, n), f1 = new THREE.InstancedMesh(GEO.cone, mat(mission.biome === 'snow' ? '#dfe9f2' : '#1f4a2a'), n), f2 = new THREE.InstancedMesh(GEO.cone, mat(mission.biome === 'snow' ? '#c9d9e8' : '#2a5a32'), n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    trees.forEach((t, i) => {
      const s = t.s;
      m4.compose(p.set(t.x, 1.1 * s, t.z), q, sc.set(0.28 * s, 2.2 * s, 0.28 * s)); trunk.setMatrixAt(i, m4);
      m4.compose(p.set(t.x, 3.0 * s, t.z), q, sc.set(1.9 * s, 3.4 * s, 1.9 * s)); f1.setMatrixAt(i, m4);
      m4.compose(p.set(t.x, 4.9 * s, t.z), q, sc.set(1.35 * s, 2.8 * s, 1.35 * s)); f2.setMatrixAt(i, m4);
    });
    for (const m of [trunk, f1, f2]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }
  }

  /* ----- biyom / görev yerleşimi ----- */
  const T = mission.type;
  const sb = (x, z, w, d) => add({ x, z, w, d, h: 1, type: 'sandbag' });
  if (mission.id === 'karakol') {
    // eski karakol haritası
    const L = [
      [-6, -7, 7, 1, 1, 'sandbag'], [6, -7, 7, 1, 1, 'sandbag'], [-8, 0, 1, 6, 1, 'sandbag'], [8, 0, 1, 6, 1, 'sandbag'], [-6, 7, 7, 1, 1, 'sandbag'], [6, 7, 7, 1, 1, 'sandbag'],
      [-18, -12, 10, 5, 3, 'container'], [18, 12, 10, 5, 3, 'container'], [22, -16, 5, 10, 3, 'container'], [-22, 16, 5, 10, 3, 'container'],
      [14, -6, 6, 2.8, 2.4, 'truck'], [-14, 8, 6, 2.8, 2.4, 'truck'], [-12, -2, 4, 0.8, 1.2, 'barrier'], [12, 2, 4, 0.8, 1.2, 'barrier'], [-4, -14, 0.8, 5, 1.2, 'barrier'], [4, 14, 0.8, 5, 1.2, 'barrier'],
      [0, -24, 16, 1, 2.4, 'wall'], [0, 24, 16, 1, 2.4, 'wall'], [-28, 0, 1, 14, 2.4, 'wall'], [28, 0, 1, 14, 2.4, 'wall'],
      [-20, -4, 2.2, 2.2, 1.6, 'crate'], [-20, -1.5, 2.2, 2.2, 1.2, 'crate'], [20, -4, 2.2, 2.2, 1.6, 'crate'], [6, -18, 2.2, 2.2, 1.6, 'crate'], [-8, 18, 2.2, 2.2, 1.6, 'crate'],
      [-24, -20, 1.2, 1.2, 1.4, 'barrel'], [24, 20, 1.2, 1.2, 1.4, 'barrel'], [30, -28, 3, 2.4, 1.6, 'rock'], [-30, 28, 3, 2.4, 1.6, 'rock'],
      [-40, 8, 7, 4, 2.2, 'tent'], [38, -8, 7, 4, 2.2, 'tent'], [42, 26, 3.4, 2.6, 1.8, 'rock'], [-42, -26, 3.4, 2.6, 1.8, 'rock']
    ];
    for (const [x, z, w, d, h, type] of L) add({ x, z, w, d, h, type });
    // asfalt yol
    const road = new THREE.Mesh(new THREE.PlaneGeometry(bx * 2 + 40, 7), new THREE.MeshStandardMaterial({ color: 0x3a3c34, roughness: 0.95 })); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.015, -18); road.receiveShadow = true; group.add(road);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(bx * 2 + 40, 0.18), new THREE.MeshBasicMaterial({ color: 0x8f8a60 })); stripe.rotation.x = -Math.PI / 2; stripe.position.set(0, 0.02, -18); group.add(stripe);
    scatter(Math.round(16 * AK), (x, z) => { if (!free(x, z, 3)) return false; add({ x, z, w: 2 + R() * 2, d: 2 + R() * 2, h: 1.1 + R(), type: 'rock' }); return true; });
    buildHQ(world, group);
  } else if (mission.id === 'vadi') {
    // dere + köprü benzeri açıklık, depo kampları
    const river = new THREE.Mesh(new THREE.PlaneGeometry(bx * 2 + 40, 5), new THREE.MeshStandardMaterial({ color: 0x2c5a78, roughness: 0.25, metalness: 0.2 })); river.rotation.x = -Math.PI / 2; river.position.set(0, 0.02, 22); group.add(river);
    for (const x of [-8, 8]) { /* geçiş taşları */ const bridge = new THREE.Mesh(GEO.box, mat('#6b5433')); bridge.scale.set(5, 0.2, 5.4); bridge.position.set(x * 2.2, 0.06, 22); bridge.receiveShadow = true; group.add(bridge); }
    scatter(Math.round(70 * AK), (x, z) => { if (!free(x, z, 2.2) || Math.abs(z - 22) < 4) return false; addTree(x, z); return true; });
    scatter(Math.round(18 * AK), (x, z) => { if (!free(x, z, 2.5)) return false; add({ x, z, w: 2 + R() * 2.4, d: 2 + R() * 2, h: 1.2 + R() * 1.2, type: 'rock' }); return true; });
    for (const [x, z] of mission.depots) {
      add({ x: x - 4, z: z + 3, w: 5, d: 2.5, h: 2.4, type: 'tent' });
      sb(x - 5, z - 5, 5, 1); sb(x + 5, z - 5, 5, 1); sb(x + 7, z, 1, 5);
      add({ x: x + 5, z: z + 5, w: 2, d: 2, h: 1.5, type: 'crate' });
    }
    add({ x: -20, z: 40, w: 8, d: 3, h: 2.4, type: 'truck' });
    for (let i = 0; i < 6; i++) add({ x: -30 + i * 12, z: 8 + (i % 2) * 6, w: 1.1, d: 1.1, h: 1.3, type: 'barrel' });
  } else if (mission.id === 'rehine') {
    // köy: evler, çitler, meydan
    const houses = [[-22, -14, 7, 6], [22, -12, 7, 6], [-24, 14, 8, 6], [26, 10, 6, 6], [-12, -30, 8, 6], [12, -30, 8, 6], [0, -38, 9, 6], [-34, -2, 6, 5], [34, -4, 6, 5], [-8, 4, 5, 5], [10, 12, 6, 5]];
    for (const [x, z, w, d] of houses) add({ x, z, w, d, h: 3.4, type: 'house' });
    // hedef ev: duvarlı avlu
    const [hx, hz] = mission.hostage;
    add({ x: hx - 7, z: hz, w: 1, d: 12, h: 2.4, type: 'wall', color: '#7a8088' }); add({ x: hx + 7, z: hz, w: 1, d: 12, h: 2.4, type: 'wall', color: '#7a8088' });
    add({ x: hx - 4, z: hz - 6, w: 6, d: 1, h: 2.4, type: 'wall', color: '#7a8088' }); add({ x: hx + 4, z: hz - 6, w: 6, d: 1, h: 2.4, type: 'wall', color: '#7a8088' });
    add({ x: hx - 5, z: hz + 6, w: 4, d: 1, h: 2.4, type: 'wall', color: '#7a8088' }); add({ x: hx + 5, z: hz + 6, w: 4, d: 1, h: 2.4, type: 'wall', color: '#7a8088' });
    scatter(Math.round(60 * AK), (x, z) => { if (!free(x, z, 2.5)) return false; addTree(x, z); return true; });
    scatter(Math.round(16 * AK), (x, z) => { if (!free(x, z, 3)) return false; add({ x, z, w: 2.4, d: 2, h: 1.3, type: 'crate' }); return true; });
    scatter(Math.round(10 * AK), (x, z) => { if (!free(x, z, 3)) return false; add({ x, z, w: 2.6 + R() * 2, d: 2.2, h: 1.2, type: 'rock' }); return true; });
    add({ x: 14, z: 32, w: 5, d: 2.4, h: 1.5, type: 'car', color: '#8a8a90' }); add({ x: -16, z: 30, w: 5, d: 2.4, h: 1.5, type: 'car', color: '#6a3c34' });
  } else if (mission.id === 'sehir') {
    // şehir ızgarası: caddeler (x,z = -36,-18,0,18,36 hatları arası boşluk)
    const cells = [-44, -26, 0, 26, 44];
    const bld = [];
    for (const cx of [-64, -40, -22, 22, 40, 64]) for (const cz of [-70, -46, -24, 12, 28, 44, 66]) {
      if (Math.abs(cx) < 15 && Math.abs(cz) < 15) continue;
      if (Math.abs(cz - mission.start[1]) < 8 && Math.abs(cx) < 12) continue;
      bld.push([cx + (R() - 0.5) * 3, cz + (R() - 0.5) * 3, 9 + R() * 5, 9 + R() * 5, 10 + R() * 16]);
    }
    for (const [x, z, w, d, h] of bld) if (free(x, z, 1)) add({ x, z, w, d, h, type: 'building', color: ['#3a3f4e', '#454a58', '#2f3646', '#503c3c'][Math.floor(R() * 4)] });
    // yollar
    const roadM = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.95 });
    for (const x of [0, -31, 31]) { const r = new THREE.Mesh(new THREE.PlaneGeometry(10, bz * 2 + 20), roadM); r.rotation.x = -Math.PI / 2; r.position.set(x, 0.015, 0); r.receiveShadow = true; group.add(r); }
    for (const z of [-34, 18]) { const r = new THREE.Mesh(new THREE.PlaneGeometry(bx * 2 + 20, 9), roadM); r.rotation.x = -Math.PI / 2; r.position.set(0, 0.016, z); r.receiveShadow = true; group.add(r); }
    // sokak lambaları (emissive)
    for (let i = -5; i <= 5; i++) for (const sx of [-5.6, 5.6]) { const x = sx, z = i * 10; if (Math.abs(z) > bz - 4) continue; mesh(GEO.cyl, '#2a2c34', 0.08, 5, 0.08, x, 2.5, z, group); mesh(GEO.sphere, '#fff2c0', 0.28, 0.28, 0.28, x, 5.1, z, group, { emissive: '#ffd58a', emissiveIntensity: 2 }); }
    // meydan: kule, barikat, araçlar
    const [zx, zz] = mission.zone;
    add({ x: zx, z: zz, w: 2.6, d: 2.6, h: 16, type: 'pillar' });
    mesh(GEO.sphere, '#ff4a3a', 0.5, 0.5, 0.5, zx, 16.4, zz, group, { emissive: '#ff2a1a', emissiveIntensity: 2.2 });
    for (const [x, z, w, d] of [[-8, -12, 6, 1], [8, -12, 6, 1], [-8, 0, 1, 6], [8, 0, 1, 6]]) add({ x: zx + x, z: zz + z + 6, w, d, h: 1, type: 'sandbag' });
    scatter(Math.round(10 * AK), (x, z) => { if (!free(x, z, 3) || (Math.abs(x) < 5 || Math.abs(x - 31) < 5 || Math.abs(x + 31) < 5)) return false; add({ x, z, w: 4.8, d: 2.2, h: 1.5, type: 'car', color: ['#6a2c2c', '#2c4a6a', '#6a6a30', '#444'][Math.floor(R() * 4)] }); return true; });
    scatter(Math.round(14 * AK), (x, z) => { if (!free(x, z, 2.5)) return false; add({ x, z, w: 1.2, d: 1.2, h: 1.3, type: 'barrel', color: '#3a4a5a' }); return true; });
    scatter(Math.round(10 * AK), (x, z) => { if (!free(x, z, 3)) return false; add({ x, z, w: 4, d: 0.8, h: 1.2, type: 'barrier' }); return true; });
    // yıldızlar
    const sp = []; for (let i = 0; i < 260; i++) { const a = R() * TAU, e = 0.15 + R() * 1.2; sp.push(Math.cos(a) * 160, 30 + Math.sin(e) * 90, Math.sin(a) * 160); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.4, sizeAttenuation: false, fog: false })); group.add(stars);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(6, 14, 10), new THREE.MeshBasicMaterial({ color: 0xe8eeff, fog: false })); moon.position.set(-90, 80, -110); group.add(moon);
  } else if (mission.id === 'kale') {
    // dış sur (ön kapı açıklığı), kuleler, avlu, iç kale
    const W = 'wall', col = '#5a5048';
    for (const s of [-1, 1]) {
      add({ x: s * 25, z: 26, w: 22, d: 2, h: 5, type: W, color: col, battlements: true });        // ön sur (kapı: |x|<14)
      add({ x: s * 40, z: -6, w: 2, d: 62, h: 5, type: W, color: col, battlements: true });          // yan sur
    }
    add({ x: 0, z: -50, w: 80, d: 2, h: 5, type: W, color: col, battlements: true });               // arka sur
    for (const [x, z] of [[-40, 26], [40, 26], [-40, -50], [40, -50], [-14, 26], [14, 26]]) add({ x, z, w: 6, d: 6, h: 8, type: 'tower' });
    // iç kale + avlu duvarları
    add({ x: -14, z: -22, w: 22, d: 1.6, h: 4, type: W, color: '#4a4038', battlements: true }); add({ x: 14, z: -22, w: 22, d: 1.6, h: 4, type: W, color: '#4a4038', battlements: true });
    add({ x: 0, z: -46, w: 22, d: 8, h: 7, type: 'building', color: '#3a2c34' });
    for (const x of [-10, 10]) add({ x, z: -26, w: 2.2, d: 2.2, h: 5, type: 'pillar' });
    for (const [x, z] of [[-26, 8], [26, 8], [-26, -14], [26, -14], [-6, 12], [6, 12], [0, -8]]) add({ x, z, w: 3, d: 2.4, h: 1.5, type: 'crate' });
    for (const [x, z] of [[-30, 14], [30, 14], [-32, -10], [32, -10]]) add({ x, z, w: 6, d: 1.2, h: 1.2, type: 'barrier' });
    scatter(Math.round(14 * AK), (x, z) => { if (!free(x, z, 3) || z > 24) return false; add({ x, z, w: 2 + R() * 2, d: 2 + R() * 2, h: 1 + R(), type: 'rock' }); return true; });
    scatter(Math.round(26 * AK), (x, z) => { if (!free(x, z, 2.5) || z < 30 || Math.abs(x) < 8) return false; addTree(x, z); return true; }, 50);
    // meşaleler
    for (const [x, z] of [[-14, 24.2], [14, 24.2], [-12, -21], [12, -21]]) { const t = mesh(GEO.sphere, '#ffb050', 0.28, 0.4, 0.28, x, 4.2, z, group, { emissive: '#ff7a1a', emissiveIntensity: 2.4 }); t.castShadow = false; }
  } else {
    scatter(Math.round(50 * AK), (x, z) => { if (!free(x, z, 2.5)) return false; addTree(x, z); return true; });
  }
  flushTrees();

  // sınır dışı: çevre direkleri / görünmez duvar yok (oyuncu clamp)
  // hedef işaretleri
  const ringMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  function ring(x, z, r, color) {
    const g = new THREE.Group(); g.position.set(x, 0.06, z);
    const rg = new THREE.Mesh(new THREE.RingGeometry(r - 0.28, r, 48), ringMat(color)); rg.rotation.x = -Math.PI / 2; g.add(rg);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false })); fill.rotation.x = -Math.PI / 2; g.add(fill);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 14, 8, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false })); beam.position.y = 7; g.add(beam);
    group.add(g); g.userData = { rg, fill, beam }; return g;
  }
  if (mission.zone) { world.zoneMesh = ring(mission.zone[0], mission.zone[1], mission.zone[2], 0xffd84a); }
  if (mission.extract) { world.extractMesh = ring(mission.extract[0], mission.extract[1], 5, 0x4ad8ff); world.extractMesh.visible = false; }
  if (mission.hostage) { world.hostageRing = ring(mission.hostage[0], mission.hostage[1], 3, 0x6aff8a); }

  // depolar (yok edilecek hedefler)
  for (const [x, z] of mission.depots || []) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    mesh(GEO.box, '#5a4a30', 3.2, 1.8, 3.2, 0, 0.9, 0, g); mesh(GEO.box, '#6b5a3a', 2.4, 1.4, 2.4, 0.4, 2.4, 0.2, g);
    for (const [bx2, bz2] of [[-2.2, 1.4], [2.2, -1.2], [1.6, 2.0]]) mesh(GEO.cyl, '#8a2a24', 0.55, 1.3, 0.55, bx2, 0.65, bz2, g, { emissive: '#4a0a08', emissiveIntensity: 0.3 });
    mesh(GEO.box, '#ff3a2a', 0.5, 0.5, 0.06, 0, 3.4, 1.7, g, { emissive: '#ff2a1a', emissiveIntensity: 1.6 });
    group.add(g);
    const o = { type: 'depot', h: 3.2, minX: x - 1.8, maxX: x + 1.8, minZ: z - 1.8, maxZ: z + 1.8, camPass: false };
    o.depot = { x, z, hp: 380, maxHp: 380, group: g, dead: false, obstacle: o };
    world.obstacles.push(o); world.depots.push(o.depot);
  }

  // atmosferik parçacıklar (kar / kıvılcım)
  if (mission.biome === 'snow' || mission.biome === 'castle' || mission.biome === 'desert') {
    const n = mission.biome === 'snow' ? 700 : 160, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (R() * 2 - 1) * 45; pos[i * 3 + 1] = R() * 22; pos[i * 3 + 2] = (R() * 2 - 1) * 45; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: mission.biome === 'snow' ? 0xffffff : mission.biome === 'castle' ? 0xffa050 : 0xe8d9a0, size: mission.biome === 'snow' ? 0.16 : 0.1, transparent: true, opacity: 0.85, depthWrite: false }));
    pts.frustumCulled = false; group.add(pts);
    world.anim.push((dt, cx, cz, t) => {
      const a = geo.attributes.position.array, fall = mission.biome === 'snow' ? 2.4 : -0.7;
      for (let i = 0; i < n; i++) {
        a[i * 3 + 1] -= fall * dt; a[i * 3] += Math.sin(t * 0.6 + i) * dt * 0.5; a[i * 3 + 2] += (mission.biome === 'desert' ? 1.6 : 0.2) * dt;
        if (a[i * 3 + 1] < 0) a[i * 3 + 1] += 22; if (a[i * 3 + 1] > 22) a[i * 3 + 1] -= 22;
        if (a[i * 3] - cx > 45) a[i * 3] -= 90; else if (a[i * 3] - cx < -45) a[i * 3] += 90;
        if (a[i * 3 + 2] - cz > 45) a[i * 3 + 2] -= 90; else if (a[i * 3 + 2] - cz < -45) a[i * 3 + 2] += 90;
      }
      geo.attributes.position.needsUpdate = true;
    });
  }
  // hedef halkalarını nabız gibi canlandır
  world.anim.push((dt, cx, cz, t) => {
    for (const r of [world.zoneMesh, world.extractMesh, world.hostageRing]) if (r && r.visible) { const k = 1 + Math.sin(t * 3) * 0.04; r.userData.rg.scale.setScalar(k); r.userData.beam.material.opacity = 0.3 + Math.sin(t * 4) * 0.1; }
  });

  world.dispose = () => {
    scene.remove(group);
    group.traverse((m) => { if (m.isMesh || m.isPoints) { if (m.geometry && !Object.values(GEO).includes(m.geometry)) m.geometry.dispose(); if (m.material && m.material.map) m.material.map.dispose(); } });
  };
  return world;
}

function buildHQ(world, scene) {
  const g = new THREE.Group();
  mesh(GEO.box, '#4d5a3c', 6, 2.2, 4.4, 0, 1.1, 0, g);
  const roof = mesh(GEO.cone4, '#3d4a2d', 4.4, 1.3, 2.8, 0, 2.8, 0, g); roof.rotation.y = Math.PI / 4; roof.scale.set(4.6, 1.3, 3.2);
  mesh(GEO.box, '#2c3622', 1.4, 1.6, 0.16, 0, 0.8, 2.22, g);
  mesh(GEO.cyl, '#8c9276', 0.08, 7, 0.08, 2.4, 3.5, -1.2, g);
  mesh(GEO.sphere, '#c8d194', 0.18, 0.18, 0.18, 2.4, 7.1, -1.2, g, { emissive: '#c8d194', emissiveIntensity: 1.2 });
  mesh(GEO.cyl, '#8c9276', 0.06, 5, 0.06, -2.6, 2.5, -1.4, g);
  mesh(GEO.box, '#a53b32', 1.6, 0.9, 0.05, -1.8, 4.5, -1.4, g);
  for (let a = 0; a < TAU; a += Math.PI / 8) { if (Math.sin(a) > 0.6) continue; const b = mesh(GEO.box, '#6f6848', 1.1, 0.5, 0.5, Math.cos(a) * 5.4, 0.25, Math.sin(a) * 5.4, g); b.rotation.y = -a; }
  scene.add(g);
  world.hq = { pos: new THREE.Vector3(0, 0, 0), radius: 3, group: g };
}
