// TAKTİK HAREKÂT 3D v2 — çok görevli taktik aksiyon. Karakterler: KayKit (CC0). Harici sunucu yok.
import * as THREE from './vendor/three.module.js';
import { loadModels, loadCustom, makeUnitModel, disposeUnit, FLAME } from './chars.js';
import { buildWorld, loadProps } from './world.js';
import { OPERATORS, OP_ORDER, WEAPONS, ENEMIES, MISSIONS, WEAPON_MAXLVL, upgradeCost, lvlDmgMul, loadSave, writeSave } from './data.js';
import { initAudio, sfx, setMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const VERSION = '2.0';
const isTouch = window.matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('touch');

let save = loadSave();
setMuted(!!save.mute);

/* =====================================================================
   SAHNE
   ===================================================================== */
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.08, 240);
camera.rotation.order = 'YXZ';
scene.add(camera);
const lights = {
  hemi: new THREE.HemisphereLight(0xffffff, 0x444444, 1),
  sun: new THREE.DirectionalLight(0xffffff, 1.8),
  amb: new THREE.AmbientLight(0x404434, 0.35),
  sunOffset: new THREE.Vector3(26, 44, 18)
};
lights.sun.castShadow = true;
lights.sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
Object.assign(lights.sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 140 });
lights.sun.shadow.bias = -0.0006; lights.sun.shadow.normalBias = 0.04;
scene.add(lights.hemi, lights.sun, lights.sun.target, lights.amb);

/* =====================================================================
   DURUM
   ===================================================================== */
const state = {
  mode: 'loading', // loading | menu | play | pause | upgrade | victory | defeat
  time: 0, missionIdx: 0, mission: null, world: null,
  units: [], enemies: [], player: null, hostage: null, corpses: [], effects: [], particles: [], grenades: [], pickups: [], timers: [],
  hq: { hp: 1000, maxHp: 1000, pos: new THREE.Vector3(0, 0, 0) },
  obstacles: [], bound: { x: 55, z: 40 },
  wave: 0, maxWave: 5, waveActive: false, spawnQueue: [], spawnTimer: 0, prepTimer: 0, boss: null, upgrades: [],
  kills: 0, shots: 0, hits: 0, heads: 0, cash: 0, squadLost: 0, grenadeCount: 3,
  streak: 0, uavs: 0, strikes: 0, uavT: 0,
  damageFlash: 0, shake: 0, aiming: false, yaw: 0, pitch: -0.06, recoilPitch: 0, recoilYaw: 0,
  startedAt: 0, playTime: 0, order: 'rally',
  stage: 0, holdT: 0, capture: 0, reinforceT: 0, waveT: 0, waveIdx: 0, alarmed: false, depotsLeft: 0, ended: false
};
let uid = 0;
let autoAim = true;
try { const v = localStorage.getItem('taktik-autoaim'); if (v !== null) autoAim = v === '1'; } catch (e) { /* yoksay */ }
const input = { x: 0, z: 0, firing: false, aiming: false, sprint: false, sprintToggle: false };
const keys = {};
const joy = { active: false };

/* =====================================================================
   MATEMATİK / ÇARPIŞMA
   ===================================================================== */
function rayAABB(ox, oy, oz, dx, dy, dz, o) {
  let tmin = 0, tmax = Infinity;
  const lo = [o.minX, 0, o.minZ], hi = [o.maxX, o.h, o.maxZ], org = [ox, oy, oz], dir = [dx, dy, dz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-8) { if (org[i] < lo[i] || org[i] > hi[i]) return Infinity; }
    else {
      let t1 = (lo[i] - org[i]) / dir[i], t2 = (hi[i] - org[i]) / dir[i];
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin > 0 ? tmin : Infinity;
}
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = ox - cx, ly = oy - cy, lz = oz - cz, b = lx * dx + ly * dy + lz * dz, c = lx * lx + ly * ly + lz * lz - r * r, disc = b * b - c;
  if (disc < 0) return Infinity;
  const sq = Math.sqrt(disc), t1 = -b - sq, t2 = -b + sq;
  return t1 >= 0 ? t1 : t2 >= 0 ? t2 : Infinity;
}
function resolveCircle(pos, radius) {
  for (const o of state.obstacles) {
    if (pos.x < o.minX - radius || pos.x > o.maxX + radius || pos.z < o.minZ - radius || pos.z > o.maxZ + radius) continue;
    const cx = clamp(pos.x, o.minX, o.maxX), cz = clamp(pos.z, o.minZ, o.maxZ);
    const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d < radius) {
      if (d < 1e-6) {
        const l = pos.x - o.minX, r = o.maxX - pos.x, t = pos.z - o.minZ, b = o.maxZ - pos.z, m = Math.min(l, r, t, b);
        if (m === l) pos.x = o.minX - radius; else if (m === r) pos.x = o.maxX + radius; else if (m === t) pos.z = o.minZ - radius; else pos.z = o.maxZ + radius;
      } else { const push = (radius - d) / d; pos.x += dx * push; pos.z += dz * push; }
    }
  }
  if (state.mission && state.mission.type === 'defend') {
    const hdx = pos.x - state.hq.pos.x, hdz = pos.z - state.hq.pos.z, hd = Math.hypot(hdx, hdz), minD = radius + 2.8;
    if (hd < minD) { if (hd < 1e-4) pos.z = minD; else { pos.x = state.hq.pos.x + hdx / hd * minD; pos.z = state.hq.pos.z + hdz / hd * minD; } }
  }
  pos.x = clamp(pos.x, -state.bound.x, state.bound.x);
  pos.z = clamp(pos.z, -state.bound.z, state.bound.z);
}
function losClear(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz);
  if (len < 0.001) return true;
  const nx = dx / len, ny = dy / len, nz = dz / len;
  for (const o of state.obstacles) {
    if (o.h < 1.4) continue;
    if ((from.x < o.minX - 0.1 && to.x < o.minX - 0.1) || (from.x > o.maxX + 0.1 && to.x > o.maxX + 0.1) || (from.z < o.minZ - 0.1 && to.z < o.minZ - 0.1) || (from.z > o.maxZ + 0.1 && to.z > o.maxZ + 0.1)) continue;
    if (rayAABB(from.x, from.y, from.z, nx, ny, nz, o) < len) return false;
  }
  return true;
}
const faceYaw = (dx, dz) => Math.atan2(-dx, -dz);
const fwdOf = (yaw) => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
const rightOf = (yaw) => new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/* =====================================================================
   EFEKTLER
   ===================================================================== */
const basicMats = new Map();
const bmat = (c) => { if (!basicMats.has(c)) basicMats.set(c, new THREE.MeshBasicMaterial({ color: c })); return basicMats.get(c); };
const SPH = new THREE.SphereGeometry(1, 8, 6);
function addTracer(from, to, color) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
  const line = new THREE.Line(geo, m); line.frustumCulled = false; scene.add(line);
  state.effects.push({ type: 'tracer', mesh: line, mat: m, life: 0, max: 0.09 });
}
function addImpact(pos, color, n = 4) {
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(SPH, bmat(color)); s.scale.setScalar(rand(0.025, 0.05)); s.position.copy(pos); scene.add(s);
    state.particles.push({ mesh: s, life: 0, max: rand(0.18, 0.4), vel: new THREE.Vector3(rand(-2.5, 2.5), rand(0.5, 3), rand(-2.5, 2.5)) });
  }
}
function addExplosion(pos, radius) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, depthWrite: false }));
  m.position.copy(pos); scene.add(m);
  state.effects.push({ type: 'explosion', mesh: m, life: 0, max: 0.55, radius });
  for (let i = 0; i < 28; i++) {
    const s = new THREE.Mesh(SPH, bmat(Math.random() < 0.5 ? 0xffb347 : 0x8c7a5a)); s.scale.setScalar(rand(0.04, 0.1)); s.position.copy(pos); scene.add(s);
    const a = rand(0, TAU), sp = rand(3, 12);
    state.particles.push({ mesh: s, life: 0, max: rand(0.3, 0.9), vel: new THREE.Vector3(Math.cos(a) * sp, rand(1, 8), Math.sin(a) * sp) });
  }
  addShake(clamp(1.6 - dist2(pos, camera.position) / 30, 0.15, 1.1));
  sfx.explosion();
}
const addShake = (v) => { state.shake = Math.min(1.4, state.shake + v); };
function floatRing(x, z, r, color, life) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.3, r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.12, z); scene.add(m);
  state.effects.push({ type: 'ring', mesh: m, life: 0, max: life, r });
  return m;
}

/* =====================================================================
   BİRİMLER
   ===================================================================== */
const ENEMY_LOOK = {
  rifle:     { tint: 0x7a2a26, helm: 0x3a1a18 },
  rusher:    { tint: 0x8a3a20, helm: 0x4a2010 },
  heavy:     { tint: 0x4a2a30, helm: 0x241014 },
  marksman:  { tint: 0x5a2a4a, helm: 0x2a1020 },
  grenadier: { tint: 0x7a4a1a, helm: 0x3a2008 },
  boss:      { tint: 0x2e1214, helm: 0x140608 }
};

function finishUnit(u) {
  u.group.position.set(u.pos.x, 0, u.pos.z);
  scene.add(u.group);
  u.pos = u.group.position;
  u.group.updateMatrixWorld(true);
  const mz = u.group.userData.muzzle;
  if (mz) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.38, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, depthWrite: false }));
    f.rotation.x = -Math.PI / 2; f.position.set(0, 0, -0.22); f.visible = false; mz.add(f); u.flash = f;
  }
}

function addTeamUnit(opId, x, z) {
  const op = OPERATORS[opId], w = WEAPONS[op.weapon], lvl = save.lvl[opId] || 0, mul = lvlDmgMul(lvl);
  const model = makeUnitModel({ model: op.model, tint: op.tint, helm: op.helm, gun: op.weapon, lvl, trim: 0x2b3322, customKey: 'operators:' + opId });
  const u = {
    id: ++uid, team: 'player', opId, name: op.name, short: op.short, roleLabel: op.role, group: model, pos: new THREE.Vector3(x, 0, z),
    radius: 0.42, scale: 1, hp: op.hp, maxHp: op.hp, speed: op.speed * (op.perks.speedMul || 1), lvl, wpnKey: op.weapon, wpn: w,
    dmg: w.dmg * mul, fireCd: w.cd, aiDmg: w.ai.dmg * mul, aiCd: w.ai.cd, magSize: w.mag, ammo: w.mag, reserve: w.mag * 8, reloadTime: w.reload,
    range: w.range, aiRange: Math.min(w.range, 38), spread: w.spread, pellets: w.pellets || 1,
    perks: op.perks, armor: op.perks.armor || 1, headMul: op.perks.headMul || 2.5, dmgMul: 1,
    dead: false, yaw: 0, flashT: 0, cooldown: rand(0, 0.4), order: 'rally', holdPos: null, aimT: 0, isPlayer: false,
    reloading: false, reloadT: 0, moving: false, sprinting: false, spreadMul: 1, moveSpd: 0
  };
  finishUnit(u);
  state.units.push(u);
  return u;
}

function addEnemy(type, x, z, opt = {}) {
  const c = ENEMIES[type], look = ENEMY_LOOK[type], m = state.mission;
  const diff = m.type === 'defend' ? 1 + Math.max(0, state.wave - 1) * 0.1 : 1 + state.missionIdx * 0.07;
  const model = makeUnitModel({ model: c.model, tint: look.tint, helm: look.helm, gun: c.gun, enemy: true, eyes: 0xff5a2a, trim: 0x3a1a18, scale: c.scale, backpack: !c.melee, customKey: 'enemies:' + type });
  const e = {
    id: ++uid, team: 'enemy', type, name: c.name, group: model, pos: new THREE.Vector3(x, 0, z), radius: 0.42 * c.scale, scale: c.scale,
    hp: c.hp * diff, maxHp: c.hp * diff, speed: c.speed * (opt.speedMul || 1), dmg: c.dmg * (0.9 + diff * 0.1), cd: c.cd, cooldown: rand(0.3, 1.2), range: c.range, spread: c.spread,
    armor: c.armor || 1, dead: false, yaw: rand(0, TAU), flashT: 0, aimT: 0, isBoss: !!c.boss, melee: !!c.melee, thrower: !!c.thrower, cash: c.cash,
    specialT: 8, slamT: 9, flankDir: Math.random() < 0.5 ? 1 : -1, stuckT: 0, awake: opt.awake !== false, camp: opt.camp ?? -1, wakeR: opt.wakeR || (type === 'marksman' ? 30 : 22), moveSpd: 0
  };
  finishUnit(e);
  resolveCircle(e.pos, e.radius);
  state.enemies.push(e);
  if (e.isBoss) {
    state.boss = e;
    $('bossBlock').classList.remove('hidden');
    $('bossName').textContent = state.mission.bossName || 'KOMUTAN';
  }
  return e;
}

function makeHostage(x, z) {
  const model = makeUnitModel({ model: 'Mage', tint: 0x6a7886, helm: 0x8a8f96, noHelmet: true, backpack: false, scale: 0.95, customKey: 'hostage:main' });
  const h = { id: ++uid, team: 'player', isHostage: true, name: 'Dr. Murat', group: model, pos: new THREE.Vector3(x, 0, z), radius: 0.42, scale: 0.95, hp: 90, maxHp: 90, dead: false, yaw: Math.PI, armor: 1, rescued: false, moveSpd: 0, aimT: 0 };
  finishUnit(h);
  return h;
}

const allUnits = () => state.units.concat(state.enemies);
const aliveSquad = () => state.units.filter((u) => !u.dead);
function nearestOf(list, from, maxD = Infinity, pred) {
  let best = null, bd = maxD;
  for (const u of list) { if (u.dead || (pred && !pred(u))) continue; const d = dist2(u.pos, from.pos || from); if (d < bd) { bd = d; best = u; } }
  return best;
}
function inCover(u) {
  for (const o of state.obstacles) {
    if (o.type !== 'sandbag' && o.type !== 'barrier' && o.type !== 'crate' && o.type !== 'car') continue;
    if (o.h > 1.8) continue;
    const cx = clamp(u.pos.x, o.minX, o.maxX), cz = clamp(u.pos.z, o.minZ, o.maxZ);
    if (Math.hypot(u.pos.x - cx, u.pos.z - cz) < u.radius + 1.0) return true;
  }
  return false;
}

function spawnPoint(minD = 30) {
  const defend = state.mission && state.mission.type === 'defend';
  const sq = aliveSquad(), bx = state.bound.x, bz = state.bound.z;
  for (let i = 0; i < 50; i++) {
    const edge = Math.random() < 0.5;
    const x = edge ? (Math.random() < 0.5 ? -1 : 1) * (bx - rand(3, 8)) : rand(-bx + 6, bx - 6);
    const z = edge ? rand(-bz + 6, bz - 6) : (Math.random() < 0.5 ? -1 : 1) * (bz - rand(3, 8));
    if (sq.some((u) => Math.hypot(u.pos.x - x, u.pos.z - z) < minD)) continue;
    if (defend && Math.hypot(x, z) > 66) continue;
    if (state.world.free(x, z, 1.5)) return { x, z };
  }
  return { x: rand(-bx + 6, bx - 6), z: -bz + 6 };
}

function wakeCamp(e) {
  if (!e || e.awake) return;
  const camp = e.camp;
  for (const o of state.enemies) if (!o.awake && !o.dead && ((camp >= 0 && o.camp === camp) || dist2(o.pos, e.pos) < 12)) { o.awake = true; }
  e.awake = true;
}
function wakeAll() { for (const e of state.enemies) e.awake = true; }

/* =====================================================================
   SAVAŞ
   ===================================================================== */
function muzzleWorld(u) {
  const mz = u.group.userData.muzzle;
  if (mz) { const v = new THREE.Vector3(); mz.getWorldPosition(v); if (v.lengthSq() > 0.01) return v; }
  return u.pos.clone().add(new THREE.Vector3(0, 1.2 * u.scale, 0)).addScaledVector(fwdOf(u.yaw), 0.7);
}

function castBullet(origin, dir, maxDist, targetTeam) {
  let best = { dist: maxDist, type: 'none' };
  for (const o of state.obstacles) {
    if (o.type === 'sandbag') continue;
    const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, o);
    if (t > 0.2 && t < best.dist) best = { dist: t, type: 'obstacle', obstacle: o };
  }
  if (targetTeam) {
    const list = targetTeam === 'player' ? (state.hostage && !state.hostage.dead ? state.units.concat([state.hostage]) : state.units) : state.enemies;
    for (const u of list) {
      if (u.dead) continue;
      const sc = u.scale;
      if (Math.hypot(u.pos.x - origin.x, u.pos.z - origin.z) > best.dist + 2) continue;
      let t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, u.pos.x, 1.52 * sc, u.pos.z, 0.3 * sc);
      if (t > 0.2 && t < best.dist) best = { dist: t, type: 'unit', unit: u, part: 'head' };
      t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, u.pos.x, 0.98 * sc, u.pos.z, 0.44 * sc);
      if (t > 0.2 && t < best.dist) best = { dist: t, type: 'unit', unit: u, part: 'body' };
      t = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, u.pos.x, 0.45 * sc, u.pos.z, 0.34 * sc);
      if (t > 0.2 && t < best.dist) best = { dist: t, type: 'unit', unit: u, part: 'body' };
    }
  }
  if (dir.y < -0.0001) { const t = -origin.y / dir.y; if (t > 0.2 && t < best.dist) best = { dist: t, type: 'ground' }; }
  return best;
}

function damageUnit(u, amount, source, part) {
  if (u.dead) return;
  if (u.team === 'player' && !u.isHostage && inCover(u)) amount *= 0.65;
  amount *= u.armor || 1;
  u.hp -= amount;
  if (u.group.userData.hit && amount > 6) u.group.userData.hit();
  if (u.team === 'enemy' && !u.awake) wakeCamp(u);
  if (u.isPlayer) { state.damageFlash = Math.min(1, state.damageFlash + amount / 70); addShake(Math.min(0.5, amount / 60)); sfx.hurt(); }
  if (u.hp <= 0) killUnit(u, source, part);
}

function feed(text, color) {
  const el = document.createElement('div'); el.textContent = text; if (color) el.style.borderRightColor = color;
  const k = $('killfeed'); k.appendChild(el); while (k.children.length > 4) k.removeChild(k.firstChild);
  setTimeout(() => el.remove(), 4000);
}

function killUnit(u, source, part) {
  if (u.dead) return;
  u.dead = true; u.hp = 0;
  state.corpses.push({ u, t: 0 });
  if (u.isHostage) { endGame(false, 'Rehine hayatını kaybetti. Görev başarısız.'); return; }
  if (u.team === 'enemy') {
    state.kills++; save.stats.kills++;
    if (source && source.team === 'player') {
      feed(`▸ ${u.name} etkisiz${part === 'head' ? ' · KAFA' : ''}`, part === 'head' ? '#ffd27a' : '#e8b27a');
      state.streak++;
      if (state.streak % 4 === 0 && state.uavs < 2) { state.uavs++; feed('📡 İHA hazır', '#7dd3fc'); hint('Seri ödülü: İHA hazır!'); }
      if (state.streak % 8 === 0 && state.strikes < 2) { state.strikes++; feed('✈ Hava saldırısı hazır', '#7dd3fc'); hint('Seri ödülü: Hava saldırısı hazır!'); }
    }
    if (u.isBoss) {
      state.boss = null; $('bossBlock').classList.add('hidden');
      addExplosion(u.pos.clone().setY(1.2), 5);
      hint('Komutan etkisiz!'); state.timers.push({ t: 0.1, fn: () => { /* görev mantığı update içinde */ } });
    }
    dropLoot(u);
    state.enemies = state.enemies.filter((e) => e !== u);
    if (u.marker) { scene.remove(u.marker); u.marker = null; }
  } else {
    state.squadLost++;
    feed(`✝ ${u.short} düştü`, '#c94c3c');
    if (u.isPlayer) {
      const next = nearestOf(state.units, u.pos, Infinity, (x) => !x.dead);
      if (!next) { endGame(false, 'Tüm operatörler etkisiz kaldı.'); return; }
      u.isPlayer = false; takeControl(next, true);
      hint(`${u.short} düştü! ${next.short} komutayı devraldı.`);
    } else hint(u.short + ' yaralandı!');
  }
}

function dropLoot(e) {
  state.cash += e.cash || 5;
  const r = Math.random();
  const type = r < 0.22 ? 'ammo' : r < 0.34 ? 'med' : r < 0.40 ? 'nade' : r < 0.60 ? 'cash' : null;
  if (e.isBoss) { for (const t of ['med', 'ammo', 'cash', 'cash']) spawnPickup(t, e.pos.x + rand(-2, 2), e.pos.z + rand(-2, 2)); }
  else if (type) spawnPickup(type, e.pos.x, e.pos.z);
}
const PICK = { ammo: [0x6fd36a, 'MÜHİMMAT'], med: [0xff5a5a, 'İLK YARDIM'], nade: [0xcfd38a, 'BOMBA'], cash: [0xffd84a, 'KREDİ'] };
function spawnPickup(type, x, z) {
  const g = new THREE.Group(); const col = PICK[type][0];
  const b = new THREE.Mesh(type === 'cash' ? new THREE.CylinderGeometry(0.25, 0.25, 0.08, 14) : new THREE.BoxGeometry(0.5, 0.36, 0.36), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.4 }));
  b.castShadow = true; g.add(b);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 20), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = -0.45; g.add(ring);
  g.position.set(x, 0.75, z); scene.add(g);
  state.pickups.push({ g, type, t: 0, x, z });
}
function collectPickup(p) {
  sfx.pickup();
  const pl = state.player;
  if (p.type === 'ammo') { for (const u of state.units) if (!u.dead) { u.reserve += u.magSize * 2; u.ammo = Math.max(u.ammo, Math.min(u.magSize, u.ammo + 10)); } feed('+ Mühimmat', '#6fd36a'); }
  else if (p.type === 'med') { for (const u of state.units) if (!u.dead) u.hp = Math.min(u.maxHp, u.hp + 35); feed('+ İlk yardım', '#ff5a5a'); }
  else if (p.type === 'nade') { state.grenadeCount = Math.min(6, state.grenadeCount + 1); feed('+ Bomba', '#cfd38a'); }
  else { const v = Math.round(rand(10, 25)); state.cash += v; feed(`+ ${v} kredi`, '#ffd84a'); }
}

/* ----- oyuncu ateşi ----- */
const wSfx = { ar: sfx.shot, lmg: sfx.heavy, smg: sfx.shot, sniper: sfx.sniper, shotgun: sfx.shotgun, pistol: sfx.shot };
function tracerColor(u) { const F = FLAME(u.lvl || 0); return F ? F.c : (u.team === 'player' ? 0xcfe6ff : 0xffb0a0); }
function spreadDir(dir, spread) {
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();
  const a = rand(0, TAU), r = Math.sqrt(Math.random()) * spread;
  return dir.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
}
function playerSpread() {
  const p = state.player;
  let s = (state.aiming ? 0.005 : 0.016) * p.spread * p.spreadMul;
  if (p.moving) s += 0.012; if (p.sprinting && !state.aiming) s += 0.02;
  if (p.wpnKey === 'sniper' && !state.aiming) s += 0.05;
  return s;
}
function playerShoot() {
  const p = state.player;
  if (!p || p.dead || p.reloading || p.ammo <= 0 || state.mode !== 'play') return;
  p.ammo--; state.shots++; p.cooldown = p.fireCd; p.flashT = 0.05; p.aimT = 2;
  (wSfx[p.wpnKey] || sfx.shot)();
  if (p.group.userData.shoot) p.group.userData.shoot();
  // gürültü: yakın uyuyan düşmanları uyandır
  for (const e of state.enemies) if (!e.awake && dist2(e.pos, p.pos) < (p.wpnKey === 'sniper' ? 24 : 32)) wakeCamp(e);

  const base = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(state.pitch + state.recoilPitch, state.yaw + state.recoilYaw, 0, 'YXZ'));
  const origin = camera.position.clone();
  const spread = playerSpread();
  const mz = muzzleWorld(p);
  const col = tracerColor(p);
  let anyHit = false, anyHead = false;
  for (let i = 0; i < p.pellets; i++) {
    let dir = p.pellets > 1 ? spreadDir(base, spread + 0.035) : spreadDir(base, spread);
    if (isTouch && p.pellets === 1) { // dokunmatik nişan yardımı
      let best = null, bd = Math.cos(0.045);
      for (const e of state.enemies) { if (e.dead) continue; const to = e.pos.clone().setY(1.0 * e.scale).sub(origin).normalize(); const dot = to.dot(dir); if (dot > bd) { bd = dot; best = to; } }
      if (best) dir.lerp(best, 0.35).normalize();
    }
    const hit = castBullet(origin, dir, p.range * 1.6, 'enemy');
    const end = origin.clone().addScaledVector(dir, hit.dist);
    addTracer(mz, end, col);
    if (hit.type === 'unit') {
      let dmg = p.dmg * p.dmgMul * (p.perks.teamDmg ? p.perks.teamDmg : 1);
      if (p.perks.closeMul && hit.dist < 14) dmg *= p.perks.closeMul;
      if (hit.part === 'head') { dmg *= p.headMul; anyHead = true; state.heads++; }
      anyHit = true; state.hits++;
      damageUnit(hit.unit, dmg, p, hit.part);
      addImpact(end, hit.part === 'head' ? 0xffd27a : 0xff6b5a);
    } else if (hit.type === 'obstacle') {
      if (hit.obstacle.depot) damageDepot(hit.obstacle.depot, p.dmg * p.dmgMul * 1.4);
      addImpact(end, 0xc9c0a0);
    } else if (hit.type === 'ground') addImpact(end, 0xc9c0a0);
  }
  if (anyHit) showHitmarker(anyHead);
  const rc = p.wpnKey === 'sniper' ? 0.06 : p.wpnKey === 'shotgun' ? 0.05 : p.wpnKey === 'lmg' ? 0.01 : 0.012;
  state.recoilPitch += rc; state.recoilYaw += rand(-0.005, 0.005);
  if (p.ammo <= 0) startReload();
}
function startReload() {
  const p = state.player;
  if (!p || p.dead || p.reloading || p.ammo >= p.magSize || p.reserve <= 0) return;
  p.reloading = true; p.reloadT = p.reloadTime; sfx.reload();
}
function finishReload() {
  const p = state.player, take = Math.min(p.magSize - p.ammo, p.reserve);
  p.ammo += take; p.reserve -= take; p.reloading = false;
}

/* ----- bombalar / patlamalar ----- */
function throwGrenade() {
  const p = state.player;
  if (!p || p.dead || state.grenadeCount <= 0 || state.mode !== 'play') return;
  state.grenadeCount--;
  const start = p.pos.clone().setY(1.4);
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
  let tx, tz;
  if (dir.y < -0.05) { const t = -start.y / dir.y; tx = start.x + dir.x * t; tz = start.z + dir.z * t; }
  else { tx = start.x - Math.sin(state.yaw) * 12; tz = start.z - Math.cos(state.yaw) * 12; }
  const dd = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  if (dd > 24) { tx = p.pos.x + (tx - p.pos.x) / dd * 24; tz = p.pos.z + (tz - p.pos.z) / dd * 24; }
  else if (dd < 4) { tx = p.pos.x + (tx - p.pos.x) / (dd || 1) * 4; tz = p.pos.z + (tz - p.pos.z) / (dd || 1) * 4; }
  launchGrenade(start, new THREE.Vector3(tx, 0.2, tz), 'player', 1.1);
  sfx.click();
}
function launchGrenade(start, target, team, T) {
  const vel = new THREE.Vector3((target.x - start.x) / T, (target.y - start.y + 0.5 * 9.8 * T * T) / T, (target.z - start.z) / T);
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshStandardMaterial({ color: team === 'player' ? 0x3f4a33 : 0x6a2a20, emissive: team === 'player' ? 0x000000 : 0x661100, emissiveIntensity: 0.8 }));
  m.position.copy(start); scene.add(m);
  const g = { mesh: m, vel, t: 0, T, team, ring: null };
  if (team === 'enemy') g.ring = floatRing(target.x, target.z, 5, 0xff3a2a, T + 0.5);
  state.grenades.push(g);
}
// konum, yarıçap, {e: düşmana, p: oyuncuya, d: depoya, h: rehineye} merkez hasarı
function blast(pos, radius, dmg) {
  addExplosion(pos, radius);
  for (const u of allUnits().concat(state.hostage && !state.hostage.dead ? [state.hostage] : [])) {
    if (u.dead) continue;
    const d = Math.hypot(u.pos.x - pos.x, u.pos.z - pos.z) + Math.abs(pos.y - 0.5) * 0.3;
    if (d >= radius) continue;
    const base = u.team === 'enemy' ? dmg.e : dmg.p;
    if (!base) continue;
    damageUnit(u, base * (1 - d / radius), dmg.src || null);
  }
  if (dmg.d) for (const dep of state.world.depots) if (!dep.dead) { const d = Math.hypot(dep.x - pos.x, dep.z - pos.z); if (d < radius + 1.5) damageDepot(dep, dmg.d * (1 - d / (radius + 1.5))); }
}
function damageDepot(dep, amount) {
  if (dep.dead) return;
  dep.hp -= amount; addImpact(new THREE.Vector3(dep.x, 2, dep.z), 0xff8a30, 3);
  if (dep.hp <= 0) {
    dep.dead = true; dep.group.visible = false;
    state.obstacles = state.obstacles.filter((o) => o !== dep.obstacle); state.world.obstacles = state.obstacles;
    state.depotsLeft--;
    addExplosion(new THREE.Vector3(dep.x, 1.5, dep.z), 9);
    addExplosion(new THREE.Vector3(dep.x + 2, 1, dep.z - 1), 6);
    for (const u of allUnits()) { const d = dist2(u.pos, { x: dep.x, z: dep.z }); if (!u.dead && d < 9) damageUnit(u, (u.team === 'enemy' ? 160 : 40) * (1 - d / 9), state.player); }
    showBanner('DEPO İMHA EDİLDİ', state.depotsLeft > 0 ? `${state.depotsLeft} depo kaldı` : 'Tüm depolar yok edildi', 2200);
    wakeAll();
  }
}

/* ----- destek: İHA ve hava saldırısı ----- */
function callUav() {
  if (state.mode !== 'play' || state.uavs <= 0 || state.uavT > 0) return;
  state.uavs--; state.uavT = 22; sfx.uav(); showBanner('İHA AKTİF', 'Düşman konumları radarda 22 sn', 1800);
}
function callStrike() {
  const p = state.player;
  if (state.mode !== 'play' || state.strikes <= 0 || !p) return;
  state.strikes--; sfx.click();
  const start = p.pos.clone().setY(1.4), dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
  let tx, tz;
  if (dir.y < -0.03) { const t = -start.y / dir.y; tx = start.x + dir.x * t; tz = start.z + dir.z * t; } else { tx = start.x - Math.sin(state.yaw) * 30; tz = start.z - Math.cos(state.yaw) * 30; }
  const dd = Math.hypot(tx - p.pos.x, tz - p.pos.z);
  if (dd > 70) { tx = p.pos.x + (tx - p.pos.x) / dd * 70; tz = p.pos.z + (tz - p.pos.z) / dd * 70; }
  else if (dd < 14) { tx = p.pos.x - Math.sin(state.yaw) * 14; tz = p.pos.z - Math.cos(state.yaw) * 14; }
  const f = fwdOf(state.yaw);
  floatRing(tx, tz, 7, 0x7dd3fc, 2.6);
  showBanner('HAVA SALDIRISI YOLDA', 'Hedef bölgeden uzaklaş', 1800);
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5, 4), new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.5, metalness: 0.5 }));
  const wing = new THREE.Mesh(new THREE.BoxGeometry(7, 0.12, 1.6), jet.material); jet.add(wing); wing.position.y = -1;
  jet.rotation.x = -Math.PI / 2; const jg = new THREE.Group(); jg.add(jet); jg.rotation.y = state.yaw; jg.position.set(tx - f.x * 140, 42, tz - f.z * 140); scene.add(jg);
  state.timers.push({ t: 1.2, fn: () => sfx.jet() });
  state.effects.push({ type: 'jet', mesh: jg, life: 0, max: 2.6, from: jg.position.clone(), dir: f.clone().multiplyScalar(1), speed: 140 / 1.6 });
  for (let i = 0; i < 6; i++) {
    const off = (i - 2.5) * 5.5, x = tx + f.x * off, z = tz + f.z * off;
    state.timers.push({ t: 2.0 + i * 0.22, fn: () => blast(new THREE.Vector3(x, 0.4, z), 7.5, { e: 230, p: 70, d: 260, src: state.player }) });
  }
}

/* ----- yapay zekâ ateşi ----- */
function aiShoot(u, target, targetTeam) {
  if (u.cooldown > 0) return;
  const isP = u.team === 'player';
  u.cooldown = (isP ? u.aiCd : u.cd) * rand(0.9, 1.2);
  u.flashT = 0.05; u.aimT = 2;
  if (u.group.userData.shoot) u.group.userData.shoot();
  const origin = muzzleWorld(u);
  const aim = target.pos ? target.pos.clone().setY(1.0 * (target.scale || 1)) : target.clone();
  const base = aim.sub(origin).normalize();
  const n = isP ? u.pellets : 1;
  for (let i = 0; i < n; i++) {
    const dir = spreadDir(base, (isP ? 0.04 * u.spread : u.spread) + (n > 1 ? 0.04 : 0));
    const hit = castBullet(origin, dir, 75, targetTeam);
    const end = origin.clone().addScaledVector(dir, hit.dist);
    addTracer(origin, end, tracerColor(u));
    if (hit.type === 'unit') {
      damageUnit(hit.unit, (isP ? u.aiDmg * (u.perks.teamDmg || 1) : u.dmg) * (u.dmgMul || 1) * (hit.part === 'head' ? 1.6 : 1), u, hit.part);
      addImpact(end, 0xff6b5a);
    } else if (hit.type === 'obstacle') { if (hit.obstacle.depot && isP) damageDepot(hit.obstacle.depot, u.aiDmg); addImpact(end, 0xc9c0a0); }
    else if (hit.type === 'ground') addImpact(end, 0xc9c0a0);
  }
  if (isP) (wSfx[u.wpnKey] || sfx.shot)(); else sfx.enemy();
}

/* =====================================================================
   ANİMASYON
   ===================================================================== */
function animateUnit(u, dt, moving, fast) {
  const ud = u.group.userData;
  if (!ud.anim) return;
  u.group.rotation.y = u.yaw + Math.PI;
  u.aimT = Math.max(0, u.aimT - dt);
  u.moveSpd = lerp(u.moveSpd, moving ? (fast ? 1 : 0.35) : 0, Math.min(1, dt * 8));
  const aim = u.isPlayer || u.aimT > 0 || (u.team === 'enemy' && u.awake && !u.melee);
  ud.anim(dt, u.moveSpd, aim, false);
  if (u.flashT > 0) { u.flashT -= dt; if (u.flash) { u.flash.visible = u.flashT > 0; u.flash.rotation.z = rand(0, TAU); } }
  else if (u.flash) u.flash.visible = false;
}

/* =====================================================================
   YAPAY ZEKÂ
   ===================================================================== */

// hedefe yürür; engele takılırsa kenar boyunca dolaşır (kademeli artan sapma)
function moveToward(u, tx, tz, spd, dt) {
  let dx = tx - u.pos.x, dz = tz - u.pos.z; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
  if (u.detour > 0) { u.detour -= dt; const a = (u.flankDir || 1) * 1.45, c = Math.cos(a), sn = Math.sin(a), nx = dx * c - dz * sn, nz = dx * sn + dz * c; dx = nx; dz = nz; }
  const ox = u.pos.x, oz = u.pos.z;
  u.pos.x += dx * spd * dt; u.pos.z += dz * spd * dt; resolveCircle(u.pos, u.radius);
  const moved = Math.hypot(u.pos.x - ox, u.pos.z - oz);
  if (moved < spd * dt * 0.4 && !(u.detour > 0)) u.stuckT = (u.stuckT || 0) + dt; else u.stuckT = Math.max(0, (u.stuckT || 0) - dt * 2);
  if (!(u.detour > 0)) u.stuckN = Math.max(0, (u.stuckN || 0) - dt * 0.15);
  if ((u.stuckT || 0) > 0.45 && !(u.detour > 0)) { u.stuckN = (u.stuckN || 0) + 1; u.detour = 1.6 + 1.7 * Math.min(u.stuckN, 6); u.stuckT = 0; if (u.stuckN <= 1.2) u.flankDir = Math.random() < 0.5 ? 1 : -1; }
  u.yaw = faceYaw(dx, dz);
  return moved;
}

function pickSquadTarget(u) {
  let best = null, bd = u.aiRange;
  for (const e of state.enemies) {
    if (e.dead) continue;
    const d = dist2(e.pos, u.pos);
    if (d > bd) continue;
    if (!e.awake && d > 12) continue; // uyuyan kampı sebepsiz uyandırma
    bd = d; best = e;
  }
  return best;
}
function nearestAwakeEnemy(u) { return nearestOf(state.enemies, u, 70, (e) => e.awake); }

function updateSquadAI(u, dt) {
  if (u.dead) return;
  u.cooldown -= dt;
  if (u.perks.heal) for (const a of state.units) if (!a.dead && a !== u && a.hp < a.maxHp && dist2(a.pos, u.pos) < 9) a.hp = Math.min(a.maxHp, a.hp + u.perks.heal * dt);
  if (u.perks.heal && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 1.5 * dt);
  const target = pickSquadTarget(u);
  const distT = target ? dist2(target.pos, u.pos) : Infinity;

  let mx = 0, mz = 0, moving = false;
  if (u.order === 'hold') {
    u.holdPos = u.holdPos || u.pos.clone();
    if (dist2(u.holdPos, u.pos) > 0.8) { mx = u.holdPos.x - u.pos.x; mz = u.holdPos.z - u.pos.z; moving = true; }
  } else if (u.order === 'assault') {
    const t = target || nearestAwakeEnemy(u);
    if (t && dist2(t.pos, u.pos) > u.aiRange * 0.6) { mx = t.pos.x - u.pos.x; mz = t.pos.z - u.pos.z; moving = true; }
    else if (!t && dist2(state.player.pos, u.pos) > 6) { mx = state.player.pos.x - u.pos.x; mz = state.player.pos.z - u.pos.z; moving = true; }
  } else {
    const idx = state.units.filter((x) => x !== state.player && !x.dead).indexOf(u);
    const offs = [[-4.2, 0.5], [4.2, 0.5], [0, 8.5]], off = offs[Math.max(0, idx) % 3];
    const f = fwdOf(state.yaw), r = rightOf(state.yaw), pp = state.player.pos;
    const tx = pp.x + r.x * off[0] - f.x * off[1], tz = pp.z + r.z * off[0] - f.z * off[1];
    if (Math.hypot(tx - u.pos.x, tz - u.pos.z) > 2.2) { mx = tx - u.pos.x; mz = tz - u.pos.z; moving = true; }
  }
  let fast = false;
  if (moving) {
    const len = Math.hypot(mx, mz);
    if (len > 0.01) {
      fast = len > 5;
      moveToward(u, u.pos.x + mx, u.pos.z + mz, u.speed * (fast ? 1.15 : 0.85), dt);
    }
  }
  if (target && distT <= u.aiRange && losClear(u.pos.clone().setY(1.3), target.pos.clone().setY(1.0))) {
    u.yaw = faceYaw(target.pos.x - u.pos.x, target.pos.z - u.pos.z);
    u.aimT = Math.max(u.aimT, 0.6);
    aiShoot(u, target, 'enemy');
  }
  animateUnit(u, dt, moving, fast);
}

function pickEnemyTarget(e) {
  let best = null, bd = Infinity;
  for (const u of state.units) { if (u.dead) continue; const d = dist2(u.pos, e.pos); if (d < bd) { bd = d; best = u; } }
  const h = state.hostage;
  if (h && !h.dead && h.rescued) { const d = dist2(h.pos, e.pos) * 0.9; if (d < bd) { bd = d; best = h; } }
  return best;
}

function updateEnemyAI(e, dt) {
  if (e.dead) return;
  e.cooldown -= dt;
  if (!e.awake) {
    const np = nearestOf(state.units, e, e.wakeR);
    if (np) wakeCamp(e);
    animateUnit(e, dt, false, false);
    return;
  }

  if (e.isBoss) {
    e.specialT -= dt; e.slamT -= dt;
    if (e.specialT <= 0) {
      e.specialT = 10;
      if (state.enemies.length < 18) { for (let i = 0; i < 3; i++) { const a = rand(0, TAU); addEnemy(i === 0 ? 'rusher' : 'rifle', clamp(e.pos.x + Math.cos(a) * 3.5, -state.bound.x + 3, state.bound.x - 3), clamp(e.pos.z + Math.sin(a) * 3.5, -state.bound.z + 3, state.bound.z - 3), { awake: true }); } hint('Komutan takviye çağırdı!'); }
    }
    if (e.slamT <= 0) {
      e.slamT = 9; const sp = e.pos.clone();
      floatRing(sp.x, sp.z, 7, 0xff3a2a, 1.3); if (e.group.userData.hit) e.group.userData.hit();
      state.timers.push({ t: 1.2, fn: () => { if (!e.dead) blast(new THREE.Vector3(sp.x, 0.3, sp.z), 7, { e: 0, p: 45 }); } });
    }
  }

  let target = pickEnemyTarget(e), targetIsHQ = false;
  if (state.mission.type === 'defend' && state.hq.hp > 0 && (!target || dist2(target.pos, e.pos) > 26)) { target = { pos: state.hq.pos, isHQ: true, scale: 1 }; targetIsHQ = true; }
  if (!target) { animateUnit(e, dt, false, false); return; }

  const distT = dist2(target.pos, e.pos);
  const eye = e.pos.clone().setY(1.3 * e.scale);
  const aim = targetIsHQ ? state.hq.pos.clone().setY(2) : target.pos.clone().setY(1.0 * (target.scale || 1));
  const los = e.melee ? distT < 2.8 : losClear(eye, aim);
  let moving = false, fast = false;
  const toward = (sx, sz, rate) => { moveToward(e, sx, sz, e.speed * rate, dt); moving = true; fast = e.speed * rate > 3.6; };
  if (e.melee) {
    if (distT > 1.6) toward(target.pos.x, target.pos.z, 1);
    else e.yaw = faceYaw(target.pos.x - e.pos.x, target.pos.z - e.pos.z);
    if (distT < e.range && e.cooldown <= 0) {
      e.cooldown = e.cd; if (e.group.userData.shoot) e.group.userData.shoot();
      if (targetIsHQ) state.hq.hp = Math.max(0, state.hq.hp - e.dmg); else damageUnit(target, e.dmg, e);
      addImpact(target.pos.clone().setY(1), 0xff6b5a, 5); sfx.hit();
      if (state.hq.hp <= 0 && state.mission.type === 'defend') endGame(false, 'Karakol düştü. Savunma hattı kırıldı.');
    }
  } else if (e.thrower) {
    if (distT < 9) toward(e.pos.x * 2 - target.pos.x, e.pos.z * 2 - target.pos.z, 0.9);
    else if (distT > e.range * 0.85 || !los) toward(target.pos.x, target.pos.z, 1);
    else e.yaw = faceYaw(target.pos.x - e.pos.x, target.pos.z - e.pos.z);
    if (e.cooldown <= 0 && distT < e.range && distT > 8) {
      e.cooldown = e.cd * rand(0.9, 1.3); e.aimT = 1;
      const tp = target.pos.clone(); tp.x += rand(-2, 2); tp.z += rand(-2, 2); tp.y = 0.2;
      launchGrenade(e.pos.clone().setY(1.6), tp, 'enemy', 1.3);
      if (e.group.userData.shoot) e.group.userData.shoot();
    }
  } else {
    if (!los || distT > e.range * 0.82) toward(target.pos.x, target.pos.z, 1);
    else if (distT < 5) toward(e.pos.x * 2 - target.pos.x, e.pos.z * 2 - target.pos.z, 0.6);
    else e.yaw = faceYaw(target.pos.x - e.pos.x, target.pos.z - e.pos.z);
    if (los && distT <= e.range) {
      if (targetIsHQ) {
        if (e.cooldown <= 0) {
          e.cooldown = e.cd * rand(0.9, 1.2); e.flashT = 0.05; e.aimT = 1;
          if (e.group.userData.shoot) e.group.userData.shoot();
          state.hq.hp = Math.max(0, state.hq.hp - e.dmg);
          addTracer(muzzleWorld(e), aim, 0xffb0a0); addImpact(aim, 0xffd27a); sfx.enemy();
          if (state.hq.hp <= 0) endGame(false, 'Karakol düştü. Savunma hattı kırıldı.');
        }
      } else aiShoot(e, target, 'player');
    }
  }
  animateUnit(e, dt, moving, fast);
}

function applySeparation() {
  const all = allUnits().filter((u) => !u.dead);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
    if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.6) continue;
    const d = Math.hypot(dx, dz), min = (a.radius + b.radius) * 0.9;
    if (d > 0.001 && d < min) { const push = (min - d) / d * 0.5; a.pos.x -= dx * push; a.pos.z -= dz * push; b.pos.x += dx * push; b.pos.z += dz * push; }
  }
}

/* =====================================================================
   OYUNCU
   ===================================================================== */
function takeControl(u, silent) {
  if (!u || u.dead || u === state.player && !silent) return;
  if (state.player && state.player !== u) { state.player.isPlayer = false; state.player.order = state.order; state.player.holdPos = null; }
  u.isPlayer = true; state.player = u; state.aiming = false; input.aiming = false;
  u.reloading = false;
  if (!silent) { hint(`${u.short} kontrolünde · ${u.perks.heal ? 'Sıhhiye' : WEAPONS[u.wpnKey].name}`); sfx.click(); }
  updateSquadUI(true);
}
function swapNext() {
  const alive = aliveSquad(); if (alive.length < 2) return;
  const i = alive.indexOf(state.player);
  takeControl(alive[(i + 1) % alive.length]);
}

function updatePlayer(dt) {
  const p = state.player;
  if (!p || p.dead) return;
  const sprinting = (input.sprint || input.sprintToggle) && input.z > 0.2 && !state.aiming;
  p.sprinting = sprinting;
  const speed = p.speed * (state.aiming ? 0.65 : 1) * (sprinting ? 1.45 : 1) * (p.reloading ? 0.9 : 1);
  const fwd = fwdOf(state.yaw), right = rightOf(state.yaw);
  const move = new THREE.Vector3().addScaledVector(fwd, input.z).addScaledVector(right, input.x);
  const len = move.length();
  p.moving = len > 0.08;
  if (p.moving) { move.normalize().multiplyScalar(Math.min(1, len)); p.pos.addScaledVector(move, speed * dt); resolveCircle(p.pos, p.radius); }
  p.yaw = state.yaw;
  animateUnit(p, dt, p.moving, sprinting || len > 0.8);
  p.cooldown -= dt;
  if (input.firing && p.cooldown <= 0) playerShoot();
  if (p.reloading) { p.reloadT -= dt; if (p.reloadT <= 0) finishReload(); }
}

/* =====================================================================
   GÖREV MANTIĞI
   ===================================================================== */
const WAVE_CAP = 22;
function queueGroup(comp) {
  for (const [type, count] of comp) for (let i = 0; i < count; i++) state.spawnQueue.push(type);
  state.spawnQueue.sort((a, b) => (a === 'boss' ? 1 : 0) - (b === 'boss' ? 1 : 0));
  for (let i = state.spawnQueue.length - 2; i > 0; i--) {
    if (state.spawnQueue[i] === 'boss') continue;
    const j = Math.floor(Math.random() * (i + 1));
    if (state.spawnQueue[j] === 'boss') continue;
    [state.spawnQueue[i], state.spawnQueue[j]] = [state.spawnQueue[j], state.spawnQueue[i]];
  }
}
function pumpSpawns(dt) {
  if (!state.spawnQueue.length) return;
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0 && state.enemies.length < WAVE_CAP) {
    const type = state.spawnQueue.shift(), sp = spawnPoint();
    addEnemy(type, sp.x, sp.z, { awake: true });
    state.spawnTimer = rand(0.45, 0.9);
  }
}
function startWave() {
  if (state.wave >= state.maxWave) return;
  state.wave++; state.waveActive = true; state.prepTimer = 0;
  queueGroup(state.mission.waves[Math.min(state.wave - 1, state.mission.waves.length - 1)]);
  state.spawnTimer = 1.0;
  showBanner(`DALGA ${state.wave}/${state.maxWave}`, state.wave === state.maxWave ? 'SON SAVUNMA HATTI · KOMUTAN GELDİ' : 'Düşman yaklaşıyor', 2200);
  sfx.wave();
}
function waveCleared() {
  state.waveActive = false;
  bankCash(0.5);
  for (const u of state.units) { if (u.dead) continue; u.hp = Math.min(u.maxHp, u.hp + 30); u.ammo = u.magSize; u.reserve = Math.max(u.reserve, u.magSize * 8); u.reloading = false; }
  state.hq.hp = Math.min(state.hq.maxHp, state.hq.hp + 120);
  state.grenadeCount = Math.min(6, state.grenadeCount + 1);
  if (state.wave >= state.maxWave) endGame(true, 'Tüm dalgalar püskürtüldü. Karakol ayakta.');
  else showUpgradePicker();
}

const UPGRADES = [
  { id: 'dmg', icon: '✚', name: 'DELİCİ MERMİ', desc: 'Silah hasarı +%18.' },
  { id: 'hp', icon: '▣', name: 'SERT YELEK', desc: 'Maks. can +25, anında +25.' },
  { id: 'acc', icon: '◎', name: 'NİŞANGÂH', desc: 'Mermi yayılması -%20.' },
  { id: 'rate', icon: '⚡', name: 'TETİK DİSİPLİNİ', desc: 'Atış hızı +%12.' },
  { id: 'reload', icon: '⟳', name: 'HIZLI ŞARJÖR', desc: 'Şarjör süresi -%20.' },
  { id: 'heal', icon: '✚', name: 'SAHRA SIHHİYESİ', desc: 'Tüm ekip +60 can.' },
  { id: 'squad', icon: '⌖', name: 'EKİP TAKVİYESİ', desc: 'Ekip hasarı +%25.' },
  { id: 'ammo', icon: '▤', name: 'CEPHANE İKMALİ', desc: 'Tüm ekibin mühimmatı dolar, +3 şarjör.' },
  { id: 'hq', icon: '⌂', name: 'KARAKOL ONARIMI', desc: 'Karakol canı +350.' },
  { id: 'speed', icon: '➤', name: 'HAFİF TEÇHİZAT', desc: 'Hareket hızı +%10.' }
];
function showUpgradePicker() {
  state.mode = 'upgrade'; releaseInputs();
  // ödüller isteğe göre değil, o anki İHTİYACA göre sunulur
  const sq = aliveSquad(), p = state.player;
  const hpNeed = 1 - sq.reduce((a, u) => a + u.hp / u.maxHp, 0) / Math.max(1, sq.length);
  const ammoNeed = 1 - Math.min(1, p.reserve / (p.magSize * 8));
  const hqNeed = state.mission.type === 'defend' ? 1 - state.hq.hp / state.hq.maxHp : 0;
  const lost = state.units.length - sq.length;
  const score = { heal: hpNeed * 3 + 0.1, ammo: ammoNeed * 2.6, hq: hqNeed * 3, dmg: 0.55 + lost * 0.25, squad: lost ? 0.7 : 0.3, hp: hpNeed * 1.2 + 0.2, acc: 0.3, rate: 0.35, reload: ammoNeed * 0.6 + 0.2, speed: 0.15 };
  const pool = UPGRADES.filter((u) => state.mission.type === 'defend' || u.id !== 'hq').sort((a, b) => (score[b.id] || 0) - (score[a.id] || 0));
  const cards = pool.slice(0, 3);
  const wrap = $('upgradeCards'); wrap.innerHTML = '';
  cards.forEach((up, i) => {
    const b = document.createElement('button'); b.className = 'upg-card';
    b.innerHTML = `<div class="upg-icon">${up.icon}</div><div class="upg-name">${up.name}${i === 0 ? ' · ÖNERİLEN' : ''}</div><div class="upg-desc">${up.desc}</div>`;
    b.addEventListener('click', () => chooseUpgrade(up.id)); wrap.appendChild(b);
  });
  $('upgrade').classList.remove('hidden');
}
function chooseUpgrade(id) {
  const p = state.player;
  if (id === 'dmg') { for (const u of state.units) u.dmgMul *= 1.18; }
  else if (id === 'hp') { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 25); }
  else if (id === 'acc') p.spreadMul *= 0.8;
  else if (id === 'rate') p.fireCd *= 0.88;
  else if (id === 'reload') p.reloadTime *= 0.8;
  else if (id === 'heal') for (const u of state.units) if (!u.dead) u.hp = Math.min(u.maxHp, u.hp + 60);
  else if (id === 'squad') for (const u of state.units) if (u !== p) u.aiDmg *= 1.25;
  else if (id === 'speed') p.speed *= 1.1;
  else if (id === 'ammo') { for (const u of state.units) if (!u.dead) { u.ammo = u.magSize; u.reserve += u.magSize * 3; u.reloading = false; } state.grenadeCount = Math.min(6, state.grenadeCount + 1); }
  else if (id === 'hq') state.hq.hp = Math.min(state.hq.maxHp, state.hq.hp + 350);
  state.upgrades.push(id);
  $('upgrade').classList.add('hidden'); state.mode = 'play'; state.prepTimer = 4; sfx.click();
  if (!isTouch) { try { canvas.requestPointerLock(); } catch (e) { /* yoksay */ } }
}

// kazanılan krediyi dalga sonunda kayda işle (oyun yarıda kalsa da kaybolmaz)
function bankCash(rate) {
  const add = Math.round((state.cash - state.bankedCash) * rate);
  state.bankedCash = state.cash; state.paid += add; save.credits += add; writeSave(save);
  if (add > 0) feed(`+ ${add} kredi kaydedildi`, '#ffd84a');
}
function objectiveTarget() {
  const m = state.mission, p = state.player.pos;
  if (m.type === 'defend') return state.hq.pos;
  if (m.type === 'destroy') { let b = null, bd = 1e9; for (const d of state.world.depots) if (!d.dead) { const k = Math.hypot(d.x - p.x, d.z - p.z); if (k < bd) { bd = k; b = d; } } return b ? { x: b.x, z: b.z } : null; }
  if (m.type === 'rescue') return state.stage === 0 ? { x: m.hostage[0], z: m.hostage[1] } : { x: m.extract[0], z: m.extract[1] };
  if (m.type === 'capture') return { x: m.zone[0], z: m.zone[1] };
  if (m.type === 'boss') return state.boss ? state.boss.pos : null;
  return null;
}

function updateMission(dt) {
  const m = state.mission, w = state.world;
  if (m.type === 'defend') {
    if (state.waveActive) { pumpSpawns(dt); if (!state.spawnQueue.length && state.enemies.length === 0) waveCleared(); }
    else if (state.prepTimer > 0) { state.prepTimer -= dt; if (state.prepTimer <= 0) startWave(); }
    return;
  }
  pumpSpawns(dt);
  if (m.type === 'destroy') {
    if (state.depotsLeft <= 0) { endGame(true, 'Tüm silah depoları yok edildi. Vadi güvende.'); return; }
    if (m.reinforce && state.enemies.some((e) => e.awake)) { state.reinforceT -= dt; if (state.reinforceT <= 0) { state.reinforceT = m.reinforce.every; queueGroup(m.reinforce.group); hint('Düşman takviyesi geliyor!'); } }
  } else if (m.type === 'rescue') {
    const h = state.hostage;
    if (state.stage === 0) {
      const near = state.units.some((u) => !u.dead && dist2(u.pos, h.pos) < 3.6);
      state.holdT = near ? state.holdT + dt : Math.max(0, state.holdT - dt * 2);
      if (state.holdT >= 3) {
        state.stage = 1; h.rescued = true; state.alarmed = true; sfx.win(); wakeAll();
        queueGroup(m.alarm); w.hostageRing.visible = false; w.extractMesh.visible = true;
        showBanner('REHİNE KURTARILDI', 'ALARM! Çıkış noktasına koş', 2800); hint('Dr. Murat seni takip ediyor. Çıkış noktasına git!');
      }
    } else {
      if (h.dead) return;
      const f = fwdOf(state.yaw); void f;
      // rehine oyuncuyu takip eder
      const pp = state.player.pos, d = dist2(h.pos, pp);
      let moving = false;
      if (d > 3.2) { moveToward(h, pp.x, pp.z, 4.8, dt); moving = true; }
      animateUnit(h, dt, moving, true);
      const ex = m.extract;
      const hin = Math.hypot(h.pos.x - ex[0], h.pos.z - ex[1]) < 6, pin = state.units.some((u) => !u.dead && Math.hypot(u.pos.x - ex[0], u.pos.z - ex[1]) < 6);
      if (hin && pin) endGame(true, 'Dr. Murat güvenli bölgeye ulaştı. Görev tamam.');
    }
    if (state.stage === 0 && h) animateUnit(h, dt, false, false);
  } else if (m.type === 'capture') {
    const z = m.zone, inZone = state.units.some((u) => !u.dead && Math.hypot(u.pos.x - z[0], u.pos.z - z[1]) < z[2]);
    const hostile = state.enemies.filter((e) => Math.hypot(e.pos.x - z[0], e.pos.z - z[1]) < z[2]).length;
    if (inZone) state.capture += dt / m.capTime * (hostile > 2 ? 0.4 : 1); else state.capture = Math.max(0, state.capture - dt * 0.012);
    state.capture = clamp(state.capture, 0, 1);
    state.waveT -= dt;
    if (state.waveT <= 0) {
      state.waveT = m.waveEvery;
      const comp = m.waves[Math.min(state.waveIdx, m.waves.length - 1)]; state.waveIdx++;
      queueGroup(comp); showBanner(`SALDIRI DALGASI ${state.waveIdx}`, 'Düşman şehre giriyor', 2000); sfx.wave();
    }
    if (state.capture >= 1) endGame(true, 'Haberleşme kulesi ele geçirildi. Şehir bizim.');
  } else if (m.type === 'boss') {
    if (state.boss && state.boss.awake && m.reinforce) { state.reinforceT -= dt; if (state.reinforceT <= 0) { state.reinforceT = m.reinforce.every; queueGroup(m.reinforce.group); hint('Kale takviye çağırıyor!'); } }
    if (!state.boss && state.bossSpawned) endGame(true, 'General Ejder etkisiz hale getirildi. Kale düştü.');
  }
}

/* =====================================================================
   GÖREVİ KUR
   ===================================================================== */
function clearAll() {
  for (const u of allUnits()) { scene.remove(u.group); disposeUnit(u.group); if (u.marker) scene.remove(u.marker); }
  if (state.hostage) { scene.remove(state.hostage.group); disposeUnit(state.hostage.group); }
  for (const c of state.corpses) { scene.remove(c.u.group); disposeUnit(c.u.group); }
  for (const e of state.effects) { scene.remove(e.mesh); if (e.mesh.geometry && e.type !== 'explosion') e.mesh.geometry.dispose(); }
  for (const p of state.particles) scene.remove(p.mesh);
  for (const g of state.grenades) { scene.remove(g.mesh); }
  for (const p of state.pickups) scene.remove(p.g);
  Object.assign(state, { units: [], enemies: [], corpses: [], effects: [], particles: [], grenades: [], pickups: [], timers: [], hostage: null, player: null, boss: null, spawnQueue: [] });
}

function resetRun() {
  Object.assign(state, {
    time: 0, wave: 0, maxWave: state.mission.waves ? state.mission.waves.length : 0, waveActive: false, spawnTimer: 0, prepTimer: 0, upgrades: [],
    kills: 0, shots: 0, hits: 0, heads: 0, cash: 0, bankedCash: 0, paid: 0, squadLost: 0, streak: 0, uavs: 0, strikes: 0, uavT: 0,
    damageFlash: 0, shake: 0, aiming: false, yaw: 0, pitch: -0.06, recoilPitch: 0, recoilYaw: 0, order: 'rally',
    stage: 0, holdT: 0, capture: 0, reinforceT: 0, waveT: 6, waveIdx: 0, alarmed: false, depotsLeft: 0, ended: false, bossSpawned: false, playTime: 0
  });
  state.hq.hp = state.hq.maxHp;
  input.x = input.z = 0; input.firing = false; input.aiming = false; input.sprintToggle = false;
  $('btnSprint').classList.remove('on'); $('btnAim').classList.remove('on');
}

function loadWorldFor(idx) {
  state.missionIdx = idx; state.mission = MISSIONS[idx];
  if (state.world) state.world.dispose();
  state.world = buildWorld(scene, lights, state.mission);
  state.obstacles = state.world.obstacles; state.bound = state.world.bound;
}

function spawnSquad() {
  const m = state.mission, [sx, sz] = m.start, ids = save.squad.length ? save.squad : ['demir'];
  const lead = ids.includes(save.leader) ? save.leader : ids[0];
  const order = [lead, ...ids.filter((i) => i !== lead)];
  const offs = [[0, 0], [-4.2, 0.5], [4.2, 0.5], [0, 8]];
  const dirZ = sz > 0 ? 1 : -1; // başlangıç sınırında ise ileri = merkeze doğru
  order.forEach((id, i) => { const u = addTeamUnit(id, sx + offs[i][0], sz + offs[i][1] * dirZ); u.yaw = sz > 0 ? 0 : Math.PI; resolveCircle(u.pos, u.radius); });
  takeControl(state.units[0], true);
  state.units[0].order = 'rally';
  const nades = state.units.reduce((a, u) => a + (u.perks.nades || 0), 3);
  state.grenadeCount = Math.min(6, nades);
  state.yaw = sz > 0 ? 0 : Math.PI;
}

function spawnCamps(camps, offset = 0) {
  camps.forEach((c, i0) => {
    const i = i0 + offset;
    const [x, z, types] = c;
    types.forEach((t, k) => { const a = (k / types.length) * TAU + rand(0, 0.5), r = 2.2 + rand(0, 1.2); addEnemy(t, x + Math.cos(a) * r, z + Math.sin(a) * r, { awake: false, camp: i }); });
  });
}


const EXTRA_TYPES = ['rifle', 'rifle', 'rifle', 'rifle', 'heavy', 'marksman', 'rusher', 'grenadier'];
function spawnExtraCamps(n) {
  const m = state.mission, bx = state.bound.x, bz = state.bound.z, taken = [];
  for (const c of m.camps || []) taken.push([c[0], c[1]]);
  for (const d of m.depots || []) taken.push([d[0], d[1]]);
  if (m.hostage) taken.push(m.hostage, m.extract);
  if (m.zone) taken.push([m.zone[0], m.zone[1]]);
  let made = 0, base = (m.camps || []).length;
  for (let i = 0; i < 400 && made < n; i++) {
    const x = rand(-bx + 10, bx - 10), z = rand(-bz + 10, bz - 10);
    if (Math.hypot(x - m.start[0], z - m.start[1]) < 36) continue;
    if (taken.some((t) => Math.hypot(x - t[0], z - t[1]) < 22)) continue;
    if (!state.world.free(x, z, 4)) continue;
    const size = 2 + Math.floor(rand(0, 3)), types = [];
    for (let k = 0; k < size; k++) types.push(EXTRA_TYPES[Math.floor(Math.random() * EXTRA_TYPES.length)]);
    spawnCamps([[x, z, types]].map((c) => c), base + made); taken.push([x, z]); made++;
  }
  // dağınık ikmal kutuları
  for (let i = 0, k = 0; i < 200 && k < 7; i++) {
    const x = rand(-bx + 8, bx - 8), z = rand(-bz + 8, bz - 8);
    if (!state.world.free(x, z, 1.5)) continue;
    spawnPickup(k % 3 === 2 ? 'med' : 'ammo', x, z); k++;
  }
}

function startMission(idx) {
  initAudio();
  clearAll();
  loadWorldFor(idx);
  const m = state.mission;
  resetRun();
  spawnSquad();
  if (m.camps) spawnCamps(m.camps);
  if (m.extraCamps) spawnExtraCamps(m.extraCamps);
  if (m.type === 'destroy') { state.depotsLeft = state.world.depots.length; state.reinforceT = m.reinforce.every; }
  if (m.type === 'rescue') state.hostage = makeHostage(m.hostage[0], m.hostage[1]);
  if (m.type === 'boss') { const b = addEnemy('boss', m.bossPos[0], m.bossPos[1], { awake: false, wakeR: 36, camp: 99 }); b.yaw = 0; state.bossSpawned = true; state.reinforceT = m.reinforce.every; }
  if (m.type === 'defend') state.prepTimer = 3;
  if (m.type === 'capture') state.waveT = 18;
  if (m.type !== 'defend') {
    const [sx, sz] = m.start, dz = sz > 0 ? -1 : 1;
    spawnPickup('ammo', sx - 3, sz + dz * 4); spawnPickup('ammo', sx + 3, sz + dz * 4); spawnPickup('med', sx, sz + dz * 7);
    for (const d of state.world.depots) { spawnPickup('ammo', d.x + 6, d.z + 7); spawnPickup('nade', d.x - 6, d.z + 7); }
    if (m.type === 'rescue') { spawnPickup('ammo', 0, 6); spawnPickup('med', -12, 20); }
    if (m.type === 'capture') { spawnPickup('ammo', m.zone[0] + 5, m.zone[1] + 8); spawnPickup('med', m.zone[0] - 5, m.zone[1] + 8); }
    if (m.type === 'boss') { spawnPickup('ammo', -4, 8); spawnPickup('med', 4, 8); spawnPickup('ammo', 0, -12); }
  }
  buildSquadUI(); updateHUD(true);
  document.querySelectorAll('.order[data-order]').forEach((b) => b.classList.toggle('active', b.dataset.order === 'rally'));
  $('menu').classList.add('hidden'); $('end').classList.add('hidden'); $('pause').classList.add('hidden'); $('upgrade').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('bossBlock').classList.toggle('hidden', m.type !== 'boss' ? true : true);
  $('missionTag').textContent = `GÖREV ${String(idx + 1).padStart(2, '0')}`; $('missionName').textContent = m.name;
  $('waveInfo').style.display = (m.type === 'defend' || m.type === 'capture') ? '' : 'none';
  state.mode = 'play'; state.startedAt = performance.now();
  showBanner(m.name, m.place, 2800);
  hint(m.type === 'defend' ? 'Karakolu koru! Dalgalar geliyor.' : m.type === 'destroy' ? 'Depoları bul ve yok et. Kampları sessizce temizle.' : m.type === 'rescue' ? 'Rehineyi bul: pusula yönünü takip et.' : m.type === 'capture' ? 'Sarı bölgeye git ve orada kal.' : 'Komutanı bul ve etkisiz hale getir.');
  if (!isTouch) { try { canvas.requestPointerLock(); } catch (e) { /* yoksay */ } }
  try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* yoksay */ }
}

/* ----- karargâh sahnesi ----- */
let menuMission = 0;
function enterMenu() {
  clearAll(); releaseInputs();
  const unlocked = highestUnlocked();
  menuMission = clamp(menuMission, 0, unlocked);
  loadWorldFor(menuMission);
  resetRun();
  state.mode = 'menu';
  const [sx, sz] = state.mission.start, ids = save.squad;
  ids.forEach((id, i) => { const u = addTeamUnit(id, sx + (i - (ids.length - 1) / 2) * 2.2, sz); u.yaw = sz > 0 ? 0 : Math.PI; });
  $('hud').classList.add('hidden'); $('end').classList.add('hidden'); $('pause').classList.add('hidden'); $('upgrade').classList.add('hidden');
  $('menu').classList.remove('hidden');
  renderMenu();
}
const highestUnlocked = () => { let i = 0; while (i < MISSIONS.length - 1 && save.cleared[MISSIONS[i].id]) i++; return i; };

/* =====================================================================
   BİTİŞ
   ===================================================================== */
function endGame(victory, text) {
  if (state.mode !== 'play' && state.mode !== 'upgrade') return;
  if (state.ended) return;
  state.ended = true;
  state.mode = victory ? 'victory' : 'defeat';
  releaseInputs();
  const m = state.mission, secs = Math.round(state.playTime);
  const acc = state.shots ? Math.round(state.hits / state.shots * 100) : 0;
  let stars = 0, earned = Math.round((state.cash - state.bankedCash) * (victory ? 1 : 0.4));
  if (victory) {
    stars = 1 + (state.squadLost === 0 ? 1 : 0) + (acc >= 30 ? 1 : 0);
    earned += m.reward + (stars - 1) * 100;
    if (!save.cleared[m.id]) { save.cleared[m.id] = true; } else earned = Math.round(earned * 0.6);
    save.stars[m.id] = Math.max(save.stars[m.id] || 0, stars); save.stats.missions++;
  }
  save.credits += earned; writeSave(save); earned += state.paid;
  victory ? sfx.win() : sfx.lose();
  $('endKicker').textContent = victory ? 'GÖREV BAŞARILI' : 'GÖREV BAŞARISIZ';
  $('endTitle').textContent = victory ? m.name + ' TAMAM' : m.name + ' BAŞARISIZ';
  $('endTitle').style.color = victory ? '#dbe8a4' : '#e8a89a';
  const last = victory && m.id === MISSIONS[MISSIONS.length - 1].id;
  $('endText').textContent = text + (last ? ' Kampanya tamamlandı — tebrikler komutan!' : '');
  $('endStats').innerHTML =
    `<div class="stat"><b>${state.kills}</b><span>ETKİSİZ</span></div><div class="stat"><b>${acc}%</b><span>İSABET</span></div><div class="stat"><b>${state.heads}</b><span>KAFA</span></div>` +
    `<div class="stat"><b>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</b><span>SÜRE</span></div><div class="stat"><b>+${earned}</b><span>KREDİ</span></div>` +
    (victory ? `<div class="stat"><b class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</b><span>DEĞERLENDİRME</span></div>` : '');
  $('restartBtn').textContent = 'TEKRAR DENE';
  $('end').classList.remove('hidden');
}

/* =====================================================================
   KAMERA
   ===================================================================== */
const camTarget = new THREE.Vector3(), camDesired = new THREE.Vector3(), camForward = new THREE.Vector3();
function updateCamera(dt) {
  if (state.mode === 'menu' || state.mode === 'loading') {
    const a = performance.now() * 0.00009, m = state.mission;
    const cx = m ? m.start[0] : 0, cz = m ? m.start[1] : 0;
    camera.fov = 52; camera.updateProjectionMatrix();
    camera.position.set(cx + Math.sin(a) * 8.5, 2.6, cz + Math.cos(a) * 8.5);
    camera.lookAt(cx, 1.2, cz);
    lights.sun.position.set(cx, 0, cz).add(lights.sunOffset); lights.sun.target.position.set(cx, 0, cz);
    return;
  }
  const p = state.player;
  if (!p) return;
  const pitch = state.pitch + state.recoilPitch, yaw = state.yaw + state.recoilYaw;
  camForward.set(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')).normalize();
  const sniper = p.wpnKey === 'sniper';
  camTarget.set(p.pos.x, 1.8 + Math.sin(state.time * 9) * 0.02 * (p.moving ? 1 : 0), p.pos.z);
  const right = rightOf(yaw);
  camTarget.addScaledVector(right, state.aiming ? 0.8 : 1.0); // omuz üstü: karakter nişangâhın solunda kalır
  const dist = state.aiming ? (sniper ? 2.2 : 2.9) : 5.0;
  camDesired.copy(camTarget).addScaledVector(camForward, -dist);
  const toCam = camDesired.clone().sub(camTarget), len = toCam.length(); toCam.normalize();
  let shorten = len;
  for (const o of state.obstacles) {
    if (o.camPass) continue;
    const t = rayAABB(camTarget.x, camTarget.y, camTarget.z, toCam.x, toCam.y, toCam.z, o);
    if (t < shorten) shorten = Math.max(0.6, t - 0.25);
  }
  camDesired.copy(camTarget).addScaledVector(toCam, shorten);
  camDesired.y = Math.max(0.45, camDesired.y);
  camera.position.lerp(camDesired, 1 - Math.exp(-dt * 18));
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  const targetFov = state.aiming ? (sniper ? 30 : 52) : 70;
  if (Math.abs(camera.fov - targetFov) > 0.02) { camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 12)); camera.updateProjectionMatrix(); }
  if (state.shake > 0.001) { camera.position.x += rand(-1, 1) * state.shake * 0.1; camera.position.y += rand(-1, 1) * state.shake * 0.07; camera.rotation.z = rand(-1, 1) * state.shake * 0.01; }
  else camera.rotation.z = 0;
  lights.sun.position.set(p.pos.x, 0, p.pos.z).add(lights.sunOffset); lights.sun.target.position.set(p.pos.x, 0, p.pos.z);
}

/* =====================================================================
   HUD
   ===================================================================== */
let hintTimer = null, bannerTimer = null;
function hint(text) {
  const el = $('hint'); el.textContent = text; el.style.opacity = '1';
  clearTimeout(hintTimer); hintTimer = setTimeout(() => { el.style.opacity = '0.25'; }, 3400);
}
function showBanner(title, sub, dur) {
  $('bannerTitle').textContent = title; $('bannerSub').textContent = sub || '';
  const el = $('banner'); el.classList.add('show'); clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), dur || 2200);
}
function showHitmarker(head) {
  const el = $('hitmarker'); el.style.setProperty('--c', head ? '#ff5a3a' : '#ffd27a');
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  head ? sfx.head() : sfx.hit();
}

function buildSquadUI() {
  const el = $('squad'); el.innerHTML = '';
  state.units.forEach((u) => {
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = `<div class="row1"><span class="nm">${u.short}</span><span class="role">${u.roleLabel}</span></div><div class="bar"><i></i></div>`;
    card.addEventListener('pointerdown', (e) => { e.preventDefault(); if (state.mode === 'play') takeControl(u); });
    el.appendChild(card); u.card = card;
  });
}
function updateSquadUI() {
  for (const u of state.units) {
    const c = u.card; if (!c) continue;
    const pct = Math.max(0, u.hp / u.maxHp);
    c.classList.toggle('me', u === state.player); c.classList.toggle('dead', u.dead);
    c.classList.toggle('low', pct <= 0.6 && pct > 0.3); c.classList.toggle('crit', pct <= 0.3);
    c.querySelector('.bar i').style.width = (pct * 100) + '%';
  }
}

function objectiveInfo() {
  const m = state.mission;
  if (m.type === 'defend') return { label: 'KARAKOL', pct: state.hq.hp / state.hq.maxHp, text: state.waveActive ? `Dalga ${state.wave}/${state.maxWave} · Kalan düşman: ${state.enemies.length + state.spawnQueue.length}` : 'Hazırlık: mevzilen' };
  if (m.type === 'destroy') { const tot = state.world.depots.length; return { label: 'DEPOLAR', pct: (tot - state.depotsLeft) / tot, text: `Silah deposu: ${state.depotsLeft} kaldı · Uyanık düşman: ${state.enemies.filter((e) => e.awake).length}` }; }
  if (m.type === 'rescue') {
    if (state.stage === 0) return { label: 'KURTARMA', pct: state.holdT / 3, text: 'Dr. Murat\'ı bul · evin avlusuna gir' };
    const h = state.hostage, d = dist2(h.pos, { x: m.extract[0], z: m.extract[1] });
    return { label: 'ÇIKIŞ', pct: clamp(1 - d / 80, 0, 1), text: 'Rehineyi çıkış noktasına götür · Takviye var!' };
  }
  if (m.type === 'capture') return { label: 'BÖLGE', pct: state.capture, text: 'Sarı bölgede kal · Saldırıları püskürt' };
  const b = state.boss; return { label: 'KOMUTAN', pct: b ? b.hp / b.maxHp : 0, text: b && !b.awake ? 'Komutanı bul · kale tepesine ilerle' : 'Komutan savaşıyor! Siper al, hedef al' };
}

const radar = $('radar'), rctx = radar.getContext('2d');
function drawRadar() {
  const W = radar.width, c = W / 2, R = c - 3, range = 38, k = R / range;
  rctx.clearRect(0, 0, W, W);
  rctx.save(); rctx.beginPath(); rctx.arc(c, c, R, 0, TAU); rctx.clip();
  rctx.fillStyle = 'rgba(8,16,8,.55)'; rctx.fillRect(0, 0, W, W);
  rctx.strokeStyle = 'rgba(140,190,120,.22)'; rctx.lineWidth = 1;
  for (const f of [0.33, 0.66]) { rctx.beginPath(); rctx.arc(c, c, R * f, 0, TAU); rctx.stroke(); }
  rctx.beginPath(); rctx.moveTo(c, 4); rctx.lineTo(c, W - 4); rctx.moveTo(4, c); rctx.lineTo(W - 4, c); rctx.stroke();
  const p = state.player; if (!p) { rctx.restore(); return; }
  const f = fwdOf(state.yaw), r = rightOf(state.yaw);
  const pt = (x, z) => { const dx = x - p.pos.x, dz = z - p.pos.z; return [c + (dx * r.x + dz * r.z) * k, c - (dx * f.x + dz * f.z) * k]; };
  // engeller (büyük)
  rctx.fillStyle = 'rgba(160,170,140,.28)';
  for (const o of state.obstacles) { if (o.h < 1.4 || o.type === 'tree') continue; const [x, y] = pt((o.minX + o.maxX) / 2, (o.minZ + o.maxZ) / 2); if (Math.hypot(x - c, y - c) > R + 8) continue; rctx.fillRect(x - 2, y - 2, 4, 4); }
  const uav = state.uavT > 0;
  for (const e of state.enemies) {
    if (e.dead) continue; const d = dist2(e.pos, p.pos);
    if (!uav && (!e.awake || d > range * 0.95)) continue;
    const [x, y] = pt(e.pos.x, e.pos.z); rctx.fillStyle = e.isBoss ? '#ff9a3a' : (e.awake ? '#ff4a3a' : '#a84a3a'); rctx.beginPath(); rctx.arc(x, y, e.isBoss ? 4.5 : 2.6, 0, TAU); rctx.fill();
  }
  for (const u of state.units) { if (u.dead || u === p) continue; const [x, y] = pt(u.pos.x, u.pos.z); rctx.fillStyle = '#6fd36a'; rctx.beginPath(); rctx.arc(x, y, 2.6, 0, TAU); rctx.fill(); }
  const h = state.hostage; if (h && !h.dead) { const [x, y] = pt(h.pos.x, h.pos.z); rctx.fillStyle = '#4ad8ff'; rctx.fillRect(x - 3, y - 1, 6, 2); rctx.fillRect(x - 1, y - 3, 2, 6); }
  const ot = objectiveTarget();
  if (ot) {
    let [x, y] = pt(ot.x, ot.z); const dx = x - c, dy = y - c, d = Math.hypot(dx, dy);
    if (d > R - 5) { x = c + dx / d * (R - 5); y = c + dy / d * (R - 5); }
    rctx.fillStyle = '#ffd84a'; rctx.beginPath(); rctx.moveTo(x, y - 5); rctx.lineTo(x + 4, y); rctx.lineTo(x, y + 5); rctx.lineTo(x - 4, y); rctx.closePath(); rctx.fill();
  }
  rctx.restore();
  rctx.fillStyle = '#7dd3fc'; rctx.beginPath(); rctx.moveTo(c, c - 6); rctx.lineTo(c + 4.5, c + 5); rctx.lineTo(c - 4.5, c + 5); rctx.closePath(); rctx.fill();
  if (uav) { rctx.strokeStyle = 'rgba(125,211,252,.8)'; rctx.lineWidth = 2; rctx.beginPath(); rctx.arc(c, c, R, 0, TAU); rctx.stroke(); }
}

function updateHUD(force) {
  const p = state.player; if (!p) return;
  const oi = objectiveInfo();
  $('objLabel').textContent = oi.label; $('objText').textContent = oi.text;
  const pct = Math.round(clamp(oi.pct, 0, 1) * 100);
  $('hqFill').style.width = pct + '%'; $('hqPct').textContent = pct + '%';
  const m = state.mission;
  if (m.type === 'defend') $('waveInfo').textContent = state.prepTimer > 0 && !state.waveActive ? `HAZIRLIK ${Math.ceil(state.prepTimer)}s` : `DALGA ${Math.max(1, state.wave)}/${state.maxWave}`;
  else if (m.type === 'capture') $('waveInfo').textContent = `SALDIRI ${state.waveIdx} · ${Math.max(0, Math.ceil(state.waveT))}s`;
  $('wpnName').textContent = WEAPONS[p.wpnKey].name.split(' ')[0].toUpperCase() + (p.lvl ? ` +${p.lvl}` : '');
  $('ammoMag').textContent = p.ammo; $('ammoReserve').textContent = p.reserve; $('grenadeCount').textContent = state.grenadeCount;
  if (p.reloading) { $('reloadBar').classList.remove('hidden'); $('reloadBar').querySelector('i').style.width = (100 * (1 - p.reloadT / p.reloadTime)) + '%'; } else $('reloadBar').classList.add('hidden');
  const b = state.boss;
  if (b && !b.dead && b.awake) { $('bossBlock').classList.remove('hidden'); $('bossFill').style.width = Math.max(0, b.hp / b.maxHp * 100) + '%'; } else $('bossBlock').classList.add('hidden');
  // seri ödülleri
  const bu = $('btnUav'), bs = $('btnStrike');
  bu.disabled = !(state.uavs > 0 && state.uavT <= 0); bu.classList.toggle('ready', !bu.disabled); $('uavN').textContent = state.uavT > 0 ? Math.ceil(state.uavT) + 's' : (state.uavs ? 'x' + state.uavs : '4 öl.');
  bs.disabled = !(state.strikes > 0); bs.classList.toggle('ready', !bs.disabled); $('strikeN').textContent = state.strikes ? 'x' + state.strikes : '8 öl.';
  $('streakFill').style.width = ((state.streak % 4) / 4 * 100) + '%'; $('streakText').textContent = 'SERİ ' + state.streak;
  updateSquadUI();
  // pusula
  const ot = objectiveTarget();
  if (ot) {
    const dx = ot.x - p.pos.x, dz = ot.z - p.pos.z, rel = faceYaw(dx, dz) - state.yaw;
    $('compassArrow').style.transform = `rotate(${-rel}rad)`; $('compassDist').textContent = Math.round(Math.hypot(dx, dz)) + 'm'; $('compass').style.display = '';
  } else $('compass').style.display = 'none';
  drawRadar();
}
function updateCrosshair() {
  if (!state.player) return;
  const gap = clamp(4 + playerSpread() * 420, 4, 22);
  $('crosshair').style.setProperty('--gap', gap.toFixed(1) + 'px');
  $('crosshair').style.opacity = state.aiming ? '1' : '0.85';
  $('crosshair').classList.toggle('lock', !!lockedEnemy);
}

/* =====================================================================
   GİRDİ
   ===================================================================== */
function releaseInputs() {
  input.firing = false; input.aiming = false; input.x = 0; input.z = 0; state.aiming = false;
  $('btnAim').classList.remove('on'); $('btnFire').classList.remove('on');
  if (document.pointerLockElement) document.exitPointerLock();
}
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (state.mode === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) { resumeGame(); return; }
  if (state.mode !== 'play') return;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyG') throwGrenade();
  if (e.code === 'KeyQ' || e.code === 'Tab') swapNext();
  if (e.code === 'Digit1') setSquadOrder('rally');
  if (e.code === 'Digit2') setSquadOrder('hold');
  if (e.code === 'Digit3') setSquadOrder('assault');
  if (e.code === 'Digit4') callUav();
  if (e.code === 'Digit5') callStrike();
  if (e.code === 'KeyP') pauseGame();
  if (e.code === 'KeyT') toggleAutoAim();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

/* ----- otomatik nişan: ateş/nişan sırasında en yakın görünür düşmana yumuşakça kilitlenir ----- */
let lockedEnemy = null;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }
function updateAutoAim(dt) {
  lockedEnemy = null;
  const p = state.player;
  if (!autoAim || !p || p.dead || !(input.firing || state.aiming)) return;
  const eye = camera.position, head = p.wpnKey === 'sniper';
  let best = null, bs = 1e9;
  for (const e of state.enemies) {
    if (e.dead) continue;
    const tx = e.pos.x, ty = (head ? 1.5 : 1.15) * e.scale, tz = e.pos.z;
    const dx = tx - eye.x, dy = ty - eye.y, dz = tz - eye.z, hd = Math.hypot(dx, dz), d3 = Math.hypot(hd, dy);
    if (d3 > p.range * 1.1 || (!e.awake && d3 > 30)) continue;
    const ang = Math.abs(angDiff(Math.atan2(-dx, -dz), state.yaw));
    if (ang > 0.75) continue;
    if (!losClear(eye, { x: tx, y: ty, z: tz })) continue;
    const score = ang * 10 + d3 * 0.05;
    if (score < bs) { bs = score; best = { e, dx, dy, dz, hd }; }
  }
  if (!best) return;
  lockedEnemy = best.e;
  const k = 1 - Math.exp(-dt * (input.firing ? 9 : 5));
  state.yaw += angDiff(Math.atan2(-best.dx, -best.dz), state.yaw) * k;
  state.pitch = clamp(state.pitch + (Math.atan2(best.dy, best.hd) - state.pitch) * k, -0.5, 0.55);
}
function readKeyboard() {
  if (document.body.classList.contains('touch')) return;
  const kx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), kz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  if (kx || kz || !joy.active) { input.x = kx; input.z = kz; }
  input.sprint = !!keys.ShiftLeft || !!keys.ShiftRight;
}
let lookId = null, lookX = 0, lookY = 0;
function setupTouch() {
  const stickZone = $('stickZone'), stick = $('stick'), knob = $('stickKnob'), lookZone = $('lookZone');
  let stickId = null;
  const center = () => { const r = stick.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width * 0.36 }; };
  function updateStick(e) {
    const c = center(); let dx = e.clientX - c.x, dy = e.clientY - c.y; const d = Math.hypot(dx, dy);
    if (d > c.r) { dx = dx / d * c.r; dy = dy / d * c.r; }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    input.x = dx / c.r; input.z = -dy / c.r;
    if (input.z > 0.92 && Math.hypot(input.x, input.z) > 0.96) input.sprint = true; else input.sprint = false;
  }
  stickZone.addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); stickId = e.pointerId; joy.active = true; stickZone.setPointerCapture(e.pointerId); updateStick(e); });
  stickZone.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) updateStick(e); });
  const endStick = (e) => { if (e.pointerId !== stickId) return; stickId = null; joy.active = false; input.x = input.z = 0; input.sprint = false; knob.style.transform = 'translate(-50%,-50%)'; };
  stickZone.addEventListener('pointerup', endStick); stickZone.addEventListener('pointercancel', endStick);
  lookZone.addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY; lookZone.setPointerCapture(e.pointerId); });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    const dx = e.clientX - lookX, dy = e.clientY - lookY; lookX = e.clientX; lookY = e.clientY;
    const k = state.aiming ? 0.6 : 1;
    state.yaw -= dx * 0.0045 * k; state.pitch = clamp(state.pitch - dy * 0.0035 * k, -0.5, 0.55);
  });
  const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
  lookZone.addEventListener('pointerup', endLook); lookZone.addEventListener('pointercancel', endLook);
  const fire = $('btnFire');
  const startFire = (e) => { e.preventDefault(); initAudio(); input.firing = true; fire.classList.add('on'); };
  const stopFire = (e) => { e.preventDefault(); input.firing = false; fire.classList.remove('on'); };
  fire.addEventListener('pointerdown', startFire); fire.addEventListener('pointerup', stopFire); fire.addEventListener('pointercancel', stopFire); fire.addEventListener('pointerleave', stopFire);
  const aimBtn = $('btnAim');
  aimBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.aiming = !input.aiming; state.aiming = input.aiming; aimBtn.classList.toggle('on', input.aiming); });
  $('btnReload').addEventListener('pointerdown', (e) => { e.preventDefault(); startReload(); });
  $('btnGrenade').addEventListener('pointerdown', (e) => { e.preventDefault(); throwGrenade(); });
  $('btnSwap').addEventListener('pointerdown', (e) => { e.preventDefault(); swapNext(); });
  $('btnSprint').addEventListener('pointerdown', (e) => { e.preventDefault(); input.sprintToggle = !input.sprintToggle; $('btnSprint').classList.toggle('on', input.sprintToggle); });
}
canvas.addEventListener('click', () => { if (!isTouch && state.mode === 'play' && !document.pointerLockElement) { try { canvas.requestPointerLock(); } catch (e) { /* yoksay */ } } });
let hadLock = false;
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) hadLock = true;
  else { input.firing = false; if (hadLock && state.mode === 'play' && !isTouch) pauseGame(); hadLock = false; }
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  const k = state.aiming ? 0.6 : 1;
  state.yaw -= e.movementX * 0.0021 * k; state.pitch = clamp(state.pitch - e.movementY * 0.0019 * k, -0.5, 0.55);
});
document.addEventListener('mousedown', (e) => {
  if (state.mode !== 'play' || (document.pointerLockElement !== canvas && !isTouch)) return;
  if (e.button === 0) input.firing = true;
  if (e.button === 2) { input.aiming = true; state.aiming = true; }
});
document.addEventListener('mouseup', (e) => { if (e.button === 0) input.firing = false; if (e.button === 2) { input.aiming = false; state.aiming = false; } });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.querySelectorAll('.order[data-order]').forEach((btn) => btn.addEventListener('click', () => setSquadOrder(btn.dataset.order)));
$('btnUav').addEventListener('click', callUav); $('btnStrike').addEventListener('click', callStrike);
function toggleAutoAim() {
  autoAim = !autoAim; try { localStorage.setItem('taktik-autoaim', autoAim ? '1' : '0'); } catch (e) { /* yoksay */ }
  $('btnAuto').classList.toggle('on', autoAim); hint(autoAim ? 'Otomatik nişan AÇIK' : 'Otomatik nişan KAPALI'); sfx.click();
}
$('btnAuto').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleAutoAim(); });
$('btnAuto').classList.toggle('on', autoAim);
function setSquadOrder(order) {
  state.order = order;
  for (const u of state.units) { if (u.isPlayer || u.dead) continue; u.order = order; if (order === 'hold') u.holdPos = u.pos.clone(); else u.holdPos = null; }
  document.querySelectorAll('.order[data-order]').forEach((b) => b.classList.toggle('active', b.dataset.order === order));
  hint(order === 'rally' ? 'Ekip sana katılıyor.' : order === 'hold' ? 'Ekip mevzide bekliyor.' : 'Ekip düşmana hücum ediyor.'); sfx.click();
}
function pauseGame() { if (state.mode !== 'play') return; state.mode = 'pause'; releaseInputs(); $('pause').classList.remove('hidden'); }
function resumeGame() { if (state.mode !== 'pause') return; $('pause').classList.add('hidden'); state.mode = 'play'; if (!isTouch) { try { canvas.requestPointerLock(); } catch (e) { /* yoksay */ } } }
$('pauseBtn').addEventListener('click', pauseGame);
$('resumeBtn').addEventListener('click', resumeGame);
$('quitBtn').addEventListener('click', () => { $('pause').classList.add('hidden'); enterMenu(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
$('muteBtn').addEventListener('click', () => { save.mute = !save.mute; setMuted(save.mute); $('muteBtn').textContent = save.mute ? '🔇' : '🔊'; writeSave(save); });
$('restartBtn').addEventListener('click', () => startMission(state.missionIdx));
$('nextBtn').addEventListener('click', () => { menuMission = Math.min(MISSIONS.length - 1, state.mode === 'victory' ? state.missionIdx + 1 : state.missionIdx); enterMenu(); });

/* =====================================================================
   KARARGÂH ARAYÜZÜ
   ===================================================================== */
let menuTab = 'missions', briefIdx = -1;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BIOME_COL = { desert: '#c9b26a', forest: '#4a8a4a', snow: '#cfe3f5', city: '#5a6ea8', castle: '#c8604a' };
const TYPE_TXT = { defend: 'SAVUNMA', destroy: 'İMHA', rescue: 'KURTARMA', capture: 'ELE GEÇİRME', boss: 'KOMUTAN AVI' };

function renderMenu() {
  $('creditsNum').textContent = save.credits;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === menuTab));
  const body = $('tabBody');
  if (menuTab === 'missions') renderMissions(body); else if (menuTab === 'squad') renderSquad(body); else renderArmory(body);
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { menuTab = t.dataset.tab; briefIdx = -1; sfx.click(); renderMenu(); }));

function renderMissions(body) {
  if (briefIdx >= 0) return renderBrief(body, briefIdx);
  const unl = highestUnlocked();
  body.innerHTML = '<div class="mgrid"></div>';
  const grid = body.firstChild;
  MISSIONS.forEach((m, i) => {
    const locked = i > unl, st = save.stars[m.id] || 0;
    const el = document.createElement('button'); el.className = 'mcard' + (locked ? ' locked' : '');
    el.innerHTML = `<div class="mt"><span>${String(i + 1).padStart(2, '0')} · ${m.name}</span><span class="stars">${st ? '★'.repeat(st) : locked ? '🔒' : ''}</span></div>` +
      `<div class="mp"><span class="biome-chip" style="background:${BIOME_COL[m.biome]}"></span>${m.place} · ${TYPE_TXT[m.type]}</div><div class="md">${m.brief}</div><div class="mr">Ödül: ${m.reward} kredi${save.cleared[m.id] ? ' · tamamlandı' : ''}</div>`;
    if (!locked) el.addEventListener('click', () => { sfx.click(); briefIdx = i; menuMission = i; loadMenuWorld(i); renderMenu(); });
    grid.appendChild(el);
  });
}
function loadMenuWorld(i) {
  clearAll(); loadWorldFor(i); resetRun();
  const [sx, sz] = state.mission.start, ids = save.squad;
  ids.forEach((id, k) => { const u = addTeamUnit(id, sx + (k - (ids.length - 1) / 2) * 2.2, sz); u.yaw = sz > 0 ? 0 : Math.PI; });
}
function renderBrief(body, i) {
  const m = MISSIONS[i];
  const squad = save.squad.map((id) => `${OPERATORS[id].short}${id === save.leader ? ' ★' : ''}`).join(' · ');
  body.innerHTML = `<div class="brief-pane"><div class="kicker">${m.place} · ${TYPE_TXT[m.type]}</div><h1 style="font-size:22px">${m.name}</h1><p class="lead">${m.brief}</p>` +
    `<div class="brief-grid"><div class="brief-box"><h3>EKİP</h3><ul><li>${squad}</li><li>Komutan: <b>${OPERATORS[save.leader].name}</b></li></ul></div><div class="brief-box"><h3>ÖDÜL</h3><ul><li><b>${m.reward}</b> kredi + düşen kutular</li><li>★ görev · ★ kayıpsız · ★ %30+ isabet</li></ul></div></div></div>` +
    `<button class="primary" id="goBtn">GÖREVE BAŞLA</button><button class="secondary" id="backBtn">GERİ</button>`;
  $('goBtn').addEventListener('click', () => { sfx.click(); briefIdx = -1; startMission(i); });
  $('backBtn').addEventListener('click', () => { briefIdx = -1; renderMenu(); });
}

function renderSquad(body) {
  body.innerHTML = '<div class="ogrid"></div><div class="footnote" style="margin-top:8px">En fazla 4 operatör. Kontrol ettiğin komutanı seç; oyunda kartlara dokunarak operatör değiştirebilirsin.</div>';
  const grid = body.firstChild;
  for (const id of OP_ORDER) {
    const op = OPERATORS[id], owned = !!save.owned[id], inSq = save.squad.includes(id), w = WEAPONS[op.weapon];
    const el = document.createElement('div'); el.className = 'ocard' + (inSq ? ' in' : '') + (save.leader === id ? ' lead' : '');
    el.innerHTML = `<div class="on"><span>${op.name}</span><span>${save.leader === id ? '★' : ''}</span></div><div class="or">${op.role.toUpperCase()} · ${w.name}</div><div class="op">${op.perk}</div><div class="os">Can ${op.hp} · Hız ${op.speed.toFixed(1)} · Silah +${save.lvl[id] || 0}</div><div class="row"></div>`;
    const row = el.querySelector('.row');
    const btn = (label, fn, cls = '', dis = false) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = label; b.disabled = dis; b.addEventListener('click', fn); row.appendChild(b); };
    if (!owned) btn(`SATIN AL · ${op.cost}`, () => { if (save.credits >= op.cost) { save.credits -= op.cost; save.owned[id] = true; if (save.squad.length < 4) save.squad.push(id); sfx.buy(); writeSave(save); refreshMenuWorld(); renderMenu(); } }, 'gold', save.credits < op.cost);
    else {
      btn(inSq ? 'EKİPTEN ÇIKAR' : 'EKİBE AL', () => {
        if (inSq) { if (save.squad.length > 1) { save.squad = save.squad.filter((x) => x !== id); if (save.leader === id) save.leader = save.squad[0]; } }
        else if (save.squad.length < 4) save.squad.push(id);
        writeSave(save); sfx.click(); refreshMenuWorld(); renderMenu();
      }, '', inSq ? save.squad.length <= 1 : save.squad.length >= 4);
      if (inSq && save.leader !== id) btn('KOMUTAN YAP', () => { save.leader = id; writeSave(save); sfx.click(); refreshMenuWorld(); renderMenu(); });
    }
    grid.appendChild(el);
  }
}
function refreshMenuWorld() { if (state.mode === 'menu') loadMenuWorld(menuMission); }

function renderArmory(body) {
  body.innerHTML = '<div class="ogrid"></div><div class="footnote" style="margin-top:8px">Silah seviyesi hasarı %9 artırır. +4 sarı, +7 turuncu, +8 kırmızı, +9 mavi, +10 mor alevli parlama kazandırır.</div>';
  const grid = body.firstChild;
  for (const id of OP_ORDER) {
    if (!save.owned[id]) continue;
    const op = OPERATORS[id], w = WEAPONS[op.weapon], lvl = save.lvl[id] || 0, cost = upgradeCost(lvl);
    const el = document.createElement('div'); el.className = 'ocard' + (save.squad.includes(id) ? ' in' : '');
    let bars = ''; for (let k = 1; k <= WEAPON_MAXLVL; k++) bars += `<i class="${k <= lvl ? 'on ' + (k >= 10 ? 'pur' : k === 9 ? 'blue' : k >= 7 ? 'hot' : '') : ''}"></i>`;
    el.innerHTML = `<div class="on"><span>${w.name}</span><span>+${lvl}</span></div><div class="or">${op.name.toUpperCase()}</div><div class="lvbar">${bars}</div>` +
      `<div class="os">Hasar ${Math.round(w.dmg * lvlDmgMul(lvl))} · Şarjör ${w.mag} · Menzil ${w.range}m</div><div class="row"></div>`;
    const b = document.createElement('button'); b.className = 'btn gold';
    if (lvl >= WEAPON_MAXLVL) { b.textContent = 'MAKSİMUM'; b.disabled = true; } else { b.textContent = `YÜKSELT · ${cost}`; b.disabled = save.credits < cost; }
    b.addEventListener('click', () => { if (save.credits >= cost && lvl < WEAPON_MAXLVL) { save.credits -= cost; save.lvl[id] = lvl + 1; writeSave(save); sfx.buy(); refreshMenuWorld(); renderMenu(); } });
    el.querySelector('.row').appendChild(b); grid.appendChild(el);
  }
}

/* =====================================================================
   GÜNCELLEME
   ===================================================================== */
const markerTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#ff3a2a'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(32, 58); g.lineTo(10, 14); g.lineTo(54, 14); g.closePath(); g.fill(); g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
let hudAcc = 0;
function update(dt) {
  state.time += dt; state.playTime += dt;
  state.damageFlash = Math.max(0, state.damageFlash - dt * 0.8);
  state.shake = Math.max(0, state.shake - dt * 3.2);
  state.recoilPitch = lerp(state.recoilPitch, 0, Math.min(1, dt * 9)); state.recoilYaw = lerp(state.recoilYaw, 0, Math.min(1, dt * 9));
  state.uavT = Math.max(0, state.uavT - dt);
  readKeyboard(); state.aiming = input.aiming;
  updateAutoAim(dt);
  updatePlayer(dt);
  for (const u of state.units) if (!u.isPlayer) updateSquadAI(u, dt);
  for (const e of [...state.enemies]) if (!e.dead) updateEnemyAI(e, dt);
  applySeparation();
  updateMission(dt);

  // İHA işaretleri
  for (const e of state.enemies) {
    if (state.uavT > 0) {
      if (!e.marker) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, depthTest: false, transparent: true, fog: false })); s.scale.setScalar(0.7); s.position.y = 2.5; s.renderOrder = 10; e.group.add(s); e.marker = s; }
      e.marker.visible = true;
    } else if (e.marker) e.marker.visible = false;
  }
  // toplanabilirler
  for (const p of [...state.pickups]) {
    p.t += dt; p.g.rotation.y += dt * 2; p.g.children[0].position.y = Math.sin(p.t * 3) * 0.12;
    let got = false;
    for (const u of state.units) if (!u.dead && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < 1.8) { got = true; break; }
    if (got) { collectPickup(p); scene.remove(p.g); state.pickups = state.pickups.filter((o) => o !== p); }
    else if (p.t > 40) { scene.remove(p.g); state.pickups = state.pickups.filter((o) => o !== p); }
  }
  // zamanlayıcılar
  for (const t of [...state.timers]) { t.t -= dt; if (t.t <= 0) { state.timers = state.timers.filter((o) => o !== t); t.fn(); } }
  // bombalar
  for (const g of [...state.grenades]) {
    g.t += dt; g.vel.y -= 9.8 * dt; g.mesh.position.addScaledVector(g.vel, dt);
    if (g.mesh.position.y <= 0.15 || g.t >= g.T + 0.4) {
      state.grenades = state.grenades.filter((o) => o !== g);
      const pos = g.mesh.position.clone(); pos.y = 0.2; scene.remove(g.mesh);
      if (g.team === 'player') blast(pos, 6, { e: 150, p: 50, d: 220, src: state.player }); else blast(pos, 5, { e: 0, p: 55 });
    }
  }
  // efektler
  for (const e of [...state.effects]) {
    e.life += dt; const t = e.life / e.max;
    if (e.type === 'tracer') e.mat.opacity = Math.max(0, 0.9 * (1 - t));
    else if (e.type === 'explosion') { e.mesh.scale.setScalar(lerp(0.4, e.radius, Math.min(1, t * 1.6))); e.mesh.material.opacity = Math.max(0, 0.9 * (1 - t)); }
    else if (e.type === 'ring') { e.mesh.material.opacity = 0.35 + 0.35 * Math.sin(e.life * 12); }
    else if (e.type === 'jet') { e.mesh.position.copy(e.from).addScaledVector(e.dir, e.speed * e.life); }
    if (e.life >= e.max) {
      scene.remove(e.mesh);
      if (e.mesh.geometry && e.type !== 'jet') e.mesh.geometry.dispose();
      if (e.mat) e.mat.dispose(); else if (e.mesh.material && e.type !== 'jet') e.mesh.material.dispose();
      state.effects = state.effects.filter((o) => o !== e);
    }
  }
  for (const p of [...state.particles]) {
    p.life += dt; p.vel.y -= 9.8 * dt * 0.6; p.mesh.position.addScaledVector(p.vel, dt);
    const t = p.life / p.max; p.mesh.scale.setScalar(Math.max(0.001, (1 - t) * 0.07));
    if (p.life >= p.max) { scene.remove(p.mesh); state.particles = state.particles.filter((o) => o !== p); }
  }
  for (const c of [...state.corpses]) {
    c.t += dt;
    if (c.t < 3.2) c.u.group.userData.anim(dt, 0, false, true);
    if (c.t > 9 && c.u.team === 'enemy') { scene.remove(c.u.group); disposeUnit(c.u.group); state.corpses = state.corpses.filter((o) => o !== c); }
  }
  if (state.world) for (const a of state.world.anim) a(dt, state.player ? state.player.pos.x : 0, state.player ? state.player.pos.z : 0, state.time);

  hudAcc += dt; if (hudAcc > 0.08) { hudAcc = 0; updateHUD(); }
  updateCrosshair();
  $('vignette').style.opacity = state.damageFlash.toFixed(2);
}

/* =====================================================================
   DÖNGÜ / BAŞLAT
   ===================================================================== */
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (state.mode === 'play' && !(isTouch && window.innerHeight > window.innerWidth)) update(dt);
  else if (state.mode === 'menu') { for (const u of state.units) animateUnit(u, dt, false, false); if (state.world) for (const a of state.world.anim) a(dt, state.mission.start[0], state.mission.start[1], performance.now() / 1000); }
  else if (state.mode === 'victory' || state.mode === 'defeat') { for (const c of state.corpses) if (c.t < 3.2) { c.t += dt; c.u.group.userData.anim(dt, 0, false, true); } }
  updateCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});
$('muteBtn').textContent = save.mute ? '🔇' : '🔊';
setupTouch();

async function boot() {
  try {
    await loadModels((n, total) => { $('loadFill').style.width = Math.round(n / total * 100) + '%'; });
  } catch (err) {
    $('loadText').textContent = 'Model yüklenemedi: ' + err.message; throw err;
  }
  try {
    const r = await fetch('models/custom/manifest.json');
    if (r.ok) { const man = await r.json(); const a = await loadCustom(man), b = await loadProps(man); console.info('Özel modeller:', a, 'karakter,', b, 'çevre'); }
  } catch (e) { /* özel model yok: KayKit karakterleri kullanılır */ }
  $('loading').classList.add('hidden');
  const lastUnlocked = highestUnlocked();
  menuMission = lastUnlocked;
  enterMenu();
  window.__game = { state, startMission, enterMenu, save, takeControl, endGame, callUav, callStrike, update, input, keys, MISSIONS, releaseInputs };
}
requestAnimationFrame(loop);
boot();
