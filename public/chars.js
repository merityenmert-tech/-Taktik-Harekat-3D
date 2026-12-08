// KayKit (CC0) iskeletli karakterler: yükleme, taktik teçhizat, silah, katmanlı animasyon
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { clone } from './vendor/SkeletonUtils.js';

const NAMES = ['Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded', 'Skeleton_Warrior', 'Skeleton_Minion', 'Skeleton_Mage', 'Skeleton_Rogue'];
const LIB = {};
export const TARGET_H = 1.9; // karakter boyu (dünya birimi)

export async function loadModels(progress) {
  const loader = new GLTFLoader(); let n = 0;
  await Promise.all(NAMES.map(async (k) => {
    const g = await loader.loadAsync(`models/${k}.glb`);
    g.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g.scene);
    g.userData = { k: TARGET_H / Math.max(0.1, box.max.y - box.min.y), minY: box.min.y };
    LIB[k] = g; progress && progress(++n, NAMES.length);
  }));
}

/* ---------- özel (Meshy vb.) modeller: models/custom/manifest.json ---------- */
const CUSTOM = {};
export async function loadCustom(manifest) {
  const loader = new GLTFLoader(), jobs = [];
  for (const grp of ['operators', 'enemies', 'hostage']) for (const [k, v] of Object.entries((manifest && manifest[grp]) || {})) {
    const spec = typeof v === 'string' ? { file: v } : v;
    jobs.push(loader.loadAsync(spec.file).then((g) => {
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene);
      g.userData = { k: (spec.height || TARGET_H) / Math.max(0.1, box.max.y - box.min.y), minY: box.min.y, rotY: spec.rotY || 0 };
      CUSTOM[grp + ':' + k] = g;
    }).catch((e) => console.warn('Özel model yüklenemedi:', spec.file, e)));
  }
  await Promise.all(jobs);
  return Object.keys(CUSTOM).length;
}
function makeCustomModel(o) {
  const gltf = CUSTOM[o.customKey], u = gltf.userData, root = new THREE.Group(), body = clone(gltf.scene);
  body.scale.setScalar(u.k); body.position.y = -u.minY * u.k; body.rotation.y = u.rotY; root.add(body);
  body.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; if (o.enemy && m.material && m.material.emissive) { m.material = m.material.clone(); m.material.emissive.set(0x300800); m.material.emissiveIntensity = 0.5; } } });
  const mixer = new THREE.AnimationMixer(body), A = gltf.animations;
  const pick = (re) => A.find((c) => re.test(c.name));
  const idleC = pick(/idle|stand|breath/i) || A[0], walkC = pick(/walk/i) || idleC, runC = pick(/run|sprint|jog/i) || walkC, deathC = pick(/death|die|dead|fall/i);
  const act = {};
  if (idleC) { act.Idle = mixer.clipAction(idleC); act.Walking_A = mixer.clipAction(walkC); act.Running_A = mixer.clipAction(runC); for (const k of ['Idle', 'Walking_A', 'Running_A']) { act[k].play(); act[k].setEffectiveWeight(k === 'Idle' ? 1 : 0); } }
  const death = deathC ? mixer.clipAction(deathC) : null; if (death) { death.setLoop(THREE.LoopOnce, 1); death.clampWhenFinished = true; }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.15, TARGET_H * 0.62, 0.7); muzzle.rotation.y = Math.PI; body.parent.add(muzzle);
  const w = { Idle: 1, Walking_A: 0, Running_A: 0 }; let dead = false;
  root.userData = {
    gun: null, muzzle, height: TARGET_H, body, shoot() {}, hit() {}, cheer() {},
    anim(dt, move, aim, isDead) {
      if (isDead) { if (!dead) { dead = true; mixer.stopAllAction(); if (death) death.reset().play(); else root.rotation.z = 1.4; } mixer.update(dt); return; }
      const want = { Idle: move < 0.05 ? 1 : 0, Walking_A: move >= 0.05 && move < 0.6 ? 1 : 0, Running_A: move >= 0.6 ? 1 : 0 };
      for (const k in want) { w[k] += (want[k] - w[k]) * Math.min(1, dt * 10); if (act[k]) act[k].setEffectiveWeight(w[k]); }
      mixer.update(dt);
    }
  };
  root.scale.setScalar(o.scale || 1);
  return root;
}

/* ---------- malzeme yardımcıları ---------- */
const mats = new Map();
function tinted(src, color, emissive = 0, k = 0) {
  const key = [src.uuid, color, emissive, k].join();
  if (!mats.has(key)) {
    const m = src.clone(); m.color.set(color); if (!emissive) m.color.multiplyScalar(1.5); m.emissive.set(emissive); m.emissiveIntensity = k;
    m.roughness = 0.82; m.metalness = 0.05; mats.set(key, m);
  }
  return mats.get(key);
}
const flatM = new Map();
const flat = (c, e = 0, k = 0.5, metal = 0.25) => {
  const key = c + ':' + e + ':' + k + ':' + metal;
  if (!flatM.has(key)) flatM.set(key, new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: e ? k : 0, roughness: 0.6, metalness: metal }));
  return flatM.get(key);
};
const BOX = new THREE.BoxGeometry(1, 1, 1);
function box(parent, mat, sx, sy, sz, x, y, z) {
  const m = new THREE.Mesh(BOX, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}

/* ---------- silah modeli: namlu -Z yönünde, kabza orijinde ---------- */
export const FLAME = (lvl) => lvl >= 10 ? { c: 0xd9a6ff, e: 0x8a3cff, k: 1.0 } : lvl >= 9 ? { c: 0x6aa8ff, e: 0x1060ff, k: 0.9 } : lvl >= 8 ? { c: 0xff4a30, e: 0xd01808, k: 0.8 } : lvl >= 7 ? { c: 0xffa040, e: 0xd06000, k: 0.65 } : lvl >= 4 ? { c: 0xffe9a0, e: 0x8a7a30, k: 0.3 } : null;

export function makeGun(type, lvl = 0, enemy = false) {
  const g = new THREE.Group();
  const F = FLAME(lvl);
  const body = flat(enemy ? 0x2a1a18 : 0x1b1f17, F ? F.e : 0, F ? F.k * 0.6 : 0);
  const accent = flat(enemy ? 0x4a2a24 : 0x3a4030, F ? F.e : 0, F ? F.k : 0, 0.1);
  const glow = flat(F ? F.c : 0x0c0e0a, F ? F.e : 0, F ? 1.4 : 0, 0.4);
  const L = { ar: 1.0, lmg: 1.15, smg: 0.62, sniper: 1.45, shotgun: 0.95, pistol: 0.32, rpg: 1.1 }[type] || 1;
  // alıcı + kabza + şarjör
  box(g, body, 0.09, 0.13, 0.5 * L, 0, 0, -0.1 * L);
  box(g, accent, 0.1, 0.07, 0.3 * L, 0, 0.0, 0.2 * L);              // dipçik
  box(g, accent, 0.07, 0.18, 0.08, 0, -0.14, 0.05);                  // kabza
  box(g, body, 0.075, type === 'lmg' ? 0.3 : 0.22, 0.1, 0, -0.17, -0.12 * L); // şarjör
  box(g, body, 0.05, 0.05, 0.55 * L, 0, 0.02, -0.55 * L);           // namlu
  box(g, glow, 0.055, 0.055, 0.06, 0, 0.02, -0.85 * L);              // namlu ucu/alev
  box(g, body, 0.03, 0.05, 0.14, 0, 0.1, -0.2 * L);                  // nişangâh
  if (type === 'sniper') { box(g, accent, 0.07, 0.07, 0.3, 0, 0.12, -0.15); box(g, body, 0.04, 0.04, 0.4, 0, 0.0, -1.0); }
  if (type === 'shotgun') box(g, accent, 0.09, 0.07, 0.34, 0, -0.06, -0.55 * L);
  if (type === 'lmg') { box(g, accent, 0.05, 0.12, 0.05, 0.03, -0.1, -0.7); box(g, accent, 0.05, 0.12, 0.05, -0.03, -0.1, -0.7); }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, -0.95 * L); g.add(muzzle);
  g.userData.muzzle = muzzle;
  return g;
}

/* ---------- animasyon katmanları ---------- */
const LOWER = /^(root|hips|upperleg|lowerleg|foot|toes|kneeIK|heelIK|IK-|control-)/;
const splitClip = (clip, wantLower, name) => {
  const tracks = clip.tracks.filter((t) => {
    const node = t.name.slice(0, t.name.lastIndexOf('.'));
    return LOWER.test(node) === wantLower;
  }).map((t) => t.clone());
  return new THREE.AnimationClip(name, clip.duration, tracks);
};
export const AIM_T = 0.16; // 2H_Ranged_Shoot klibinde silahın kaldırılmış olduğu an (sn) — görsel testle ayarlı

/* ---------- birim modeli ---------- */
// o: {model, tint, trim, scale, gun, lvl, enemy, eyes, backpack, noCape}
export function makeUnitModel(o) {
  if (o.customKey && CUSTOM[o.customKey]) return makeCustomModel(o);
  const gltf = LIB[o.model], k = gltf.userData.k;
  const root = new THREE.Group(), body = clone(gltf.scene);
  const remove = [];
  body.traverse((m) => {
    if (m.name && /^(1H_|2H_|Badge_|Rectangle_|Round_|Spike_|Barbarian_Round|Knife|Throwable|Mug|Spellbook|Cape)/.test(m.name) && !m.isBone) { remove.push(m); return; }
    if (!m.isMesh) return;
    m.castShadow = true; m.frustumCulled = false;
    const nm = m.name || '';
    if (/Cape|Cloak/.test(nm) || /_Hat$/.test(nm)) { remove.push(m); return; }
    if (/Eyes/.test(nm)) { if (o.eyes) m.material = tinted(m.material, o.eyes, o.eyes, 1.2); return; }
    if (/Helmet|Hood/.test(nm)) { m.material = tinted(m.material, o.helm ?? o.tint, 0, 0); return; }
    if (/Head/.test(nm)) { if (o.skin !== undefined) m.material = tinted(m.material, o.skin, 0, 0); return; }
    m.material = tinted(m.material, o.tint, 0, 0);
  });
  remove.forEach((m) => m.removeFromParent());
  body.scale.setScalar(k);
  body.position.y = -gltf.userData.minY * k;
  root.add(body);

  // taktik teçhizat
  const head = body.getObjectByName('head'), chest = body.getObjectByName('chest'), hand = body.getObjectByName('handslotr');
  const trim = flat(o.trim ?? 0x2b3322, 0, 0, 0.1);
  const hasHelm = /Knight|Barbarian|Rogue_Hooded/.test(o.model) && !o.enemy;
  if (head && !hasHelm && !o.noHelmet) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), trim);
    h.position.set(0, 0.22, 0); h.castShadow = true; head.add(h);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.08, 14), trim); rim.position.set(0, 0.22, 0); head.add(rim);
  }
  if (chest && o.backpack !== false) {
    const vest = new THREE.Group(); chest.add(vest);
    box(vest, trim, 0.5, 0.34, 0.14, 0, 0.1, 0.36);                    // plaka yelek
    box(vest, flat(o.trim ?? 0x2b3322, 0, 0, 0.1), 0.42, 0.44, 0.26, 0, 0.05, -0.42); // sırt çantası
    box(vest, flat(0xb8a14a, 0, 0, 0.1), 0.1, 0.1, 0.04, 0.16, 0.2, 0.45); // rozet
    vest.scale.setScalar(1);
  }
  let gun = null;
  if (hand && o.gun) {
    gun = makeGun(o.gun, o.lvl || 0, o.enemy);
    const holder = new THREE.Group(); holder.add(gun);
    holder.quaternion.copy(GUN_Q); holder.position.copy(GUN_POS);
    holder.scale.setScalar(GUN_SCALE);
    hand.add(holder);
  }

  // katmanlı animasyon
  const mixer = new THREE.AnimationMixer(body);
  const A = {}; const by = (n) => gltf.animations.find((c) => c.name === n);
  for (const n of ['Idle', 'Walking_A', 'Running_A']) {
    A[n + '_L'] = mixer.clipAction(splitClip(by(n), true, n + '_L'));
    A[n + '_U'] = mixer.clipAction(splitClip(by(n), false, n + '_U'));
  }
  const aimClip = by('2H_Ranged_Shoot');
  A.aim = mixer.clipAction(splitClip(aimClip, false, 'aim')); A.aim.play(); A.aim.paused = true; A.aim.time = AIM_T;
  A.shoot = mixer.clipAction(splitClip(aimClip, false, 'shoot')); A.shoot.setLoop(THREE.LoopOnce, 1); A.shoot.clampWhenFinished = false;
  A.death = mixer.clipAction(by('Death_A')); A.death.setLoop(THREE.LoopOnce, 1); A.death.clampWhenFinished = true;
  A.hit = mixer.clipAction(splitClip(by('Hit_A'), false, 'hitU')); A.hit.setLoop(THREE.LoopOnce, 1);
  A.cheer = mixer.clipAction(by('Cheer')); A.cheer.setLoop(THREE.LoopRepeat);
  for (const n of ['Idle', 'Walking_A', 'Running_A']) for (const s of ['_L', '_U']) { A[n + s].play(); A[n + s].setEffectiveWeight(n === 'Idle' ? 1 : 0); }
  A.shoot.setEffectiveWeight(0); A.shoot.play();

  const w = { Idle: 1, Walking_A: 0, Running_A: 0, aim: 0, shoot: 0 };
  let dead = false, shootT = -1, hitT = -1, cheering = false;
  const lerpTo = (a, b, t) => a + (b - a) * Math.min(1, t);
  root.userData = {
    gun, muzzle: gun ? gun.userData.muzzle : null, height: TARGET_H, body,
    shoot() { shootT = 0; A.shoot.reset(); A.shoot.setEffectiveWeight(1); A.shoot.timeScale = 2.4; A.shoot.play(); },
    hit() { if (dead) return; hitT = 0; A.hit.reset().setEffectiveWeight(1).play(); },
    cheer() { cheering = true; },
    anim(dt, move, aim, isDead) {
      if (isDead) {
        if (!dead) { dead = true; mixer.stopAllAction(); A.death.reset(); A.death.play(); }
        mixer.update(dt); return;
      }
      const want = { Idle: move < 0.05 ? 1 : 0, Walking_A: move >= 0.05 && move < 0.6 ? 1 : 0, Running_A: move >= 0.6 ? 1 : 0 };
      for (const n of ['Idle', 'Walking_A', 'Running_A']) {
        w[n] = lerpTo(w[n], want[n], dt * 10);
        A[n + '_L'].setEffectiveWeight(w[n]);
        A[n + '_U'].setEffectiveWeight(w[n] * (1 - w.aim));
      }
      w.aim = lerpTo(w.aim, aim ? 1 : 0, dt * 12);
      A.aim.setEffectiveWeight(w.aim);
      A.aim.time = AIM_T;
      if (shootT >= 0) { shootT += dt; if (shootT > 0.18) { shootT = -1; A.shoot.setEffectiveWeight(0); A.shoot.stop(); } }
      if (hitT >= 0) { hitT += dt; if (hitT > 0.45) { hitT = -1; A.hit.setEffectiveWeight(0); A.hit.stop(); } }
      mixer.update(dt);
      A.aim.time = AIM_T; // dondurulmuş poz
    }
  };
  root.scale.setScalar(o.scale || 1);
  return root;
}

// silah tutuşu: el yuvasına göre yön/konum (görsel testle ayarlandı)
export const GUN_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));
export const GUN_POS = new THREE.Vector3(0, 0, 0);
export const GUN_SCALE = 1.15;
export function setGunTuning(q, p, s) { GUN_Q.copy(q); GUN_POS.copy(p); }
export function disposeUnit(root) { root.traverse((m) => { if (m.isSkinnedMesh && m.skeleton) m.skeleton.dispose(); }); }
