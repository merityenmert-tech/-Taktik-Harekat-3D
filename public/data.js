// Taktik Harekât 3D — oyun verisi: operatörler, silahlar, düşmanlar, görevler, kayıt
export const SAVE_KEY = 'taktik-v2';      // DEĞİŞTİRME: oyuncu kaydı bu anahtarda durur
export const SAVE_VERSION = 2;            // yeni alan eklenince migrate() içinde işle

/* ---------- silahlar ---------- */
// ai: yapay zekâ kullanırken hasar/atış aralığı (oyuncu kullanınca dmg/cd geçerli)
export const WEAPONS = {
  ar:      { name: 'G3 Piyade Tüfeği',   dmg: 22, cd: 0.105, mag: 30, reload: 2.1, range: 60, spread: 1.0, ai: { dmg: 12, cd: 0.42 } },
  lmg:     { name: 'MG3 Hafif Makineli', dmg: 15, cd: 0.075, mag: 70, reload: 3.4, range: 55, spread: 1.5, ai: { dmg: 9, cd: 0.22 } },
  smg:     { name: 'MP5 Hafif Otomatik', dmg: 10, cd: 0.065, mag: 35, reload: 1.7, range: 28, spread: 1.2, ai: { dmg: 7, cd: 0.2 } },
  sniper:  { name: 'Barrett Keskin Nişancı', dmg: 95, cd: 1.15, mag: 6, reload: 2.8, range: 95, spread: 0.3, ai: { dmg: 70, cd: 2.4 } },
  shotgun: { name: 'Pompalı Tüfek',      dmg: 10, cd: 0.8, mag: 7, reload: 2.4, range: 20, spread: 4.5, pellets: 8, ai: { dmg: 7, cd: 1.3 } },
  pistol:  { name: 'Sihhiye Tabancası',  dmg: 14, cd: 0.25, mag: 15, reload: 1.4, range: 30, spread: 1.1, ai: { dmg: 8, cd: 0.45 } }
};
export const WEAPON_MAXLVL = 10;
export const upgradeCost = (lvl) => Math.round(120 * Math.pow(lvl + 1, 1.55) / 10) * 10; // +1: 120 … +10: ~4250
export const lvlDmgMul = (lvl) => 1 + lvl * 0.09;

/* ---------- operatörler (Efsane Diyarları'ndaki sınıf mantığı) ---------- */
export const OPERATORS = {
  demir: { id: 'demir', name: 'Yzb. Demir', short: 'DEMİR', role: 'Komutan', model: 'Knight', tint: 0x66794a, helm: 0x4a5a38, skin: undefined, weapon: 'ar',
    hp: 130, speed: 4.9, cost: 0, perk: 'KOMUTA: tüm ekibin hasarı +%10', perks: { teamDmg: 1.1 } },
  kaya: { id: 'kaya', name: 'Onb. Kaya', short: 'KAYA', role: 'Ağır Silah', model: 'Barbarian', tint: 0x5d6b44, helm: 0x3f4a30, weapon: 'lmg',
    hp: 175, speed: 4.2, cost: 0, perk: 'AĞIR ZIRH: gelen hasar -%20', perks: { armor: 0.8 } },
  sezer: { id: 'sezer', name: 'Er Sezer', short: 'SEZER', role: 'Keşif', model: 'Rogue_Hooded', tint: 0x4a5640, helm: 0x2f3a2a, weapon: 'smg',
    hp: 115, speed: 5.6, cost: 0, perk: 'HAFİF: hareket hızı +%15, sessiz adım', perks: { speedMul: 1.15 } },
  aydin: { id: 'aydin', name: 'Niş. Aydın', short: 'AYDIN', role: 'Nişancı', model: 'Rogue', tint: 0x6e6c48, helm: 0x504f35, weapon: 'sniper',
    hp: 105, speed: 4.4, cost: 0, perk: 'KESKİN GÖZ: kafa vuruşu x3.5', perks: { headMul: 3.5 } },
  elif: { id: 'elif', name: 'Dr. Elif', short: 'ELİF', role: 'Sıhhiye', model: 'Mage', tint: 0x5f7567, helm: 0xb8c4b0, weapon: 'pistol',
    hp: 110, speed: 4.8, cost: 500, perk: 'SAHRA SIHHİYESİ: yakındaki dostlar saniyede 6 can kazanır', perks: { heal: 6 } },
  bora: { id: 'bora', name: 'Çvş. Bora', short: 'BORA', role: 'Hücum', model: 'Barbarian', tint: 0x7a6a44, helm: 0x4a3f28, weapon: 'shotgun',
    hp: 160, speed: 4.6, cost: 700, perk: 'YIKICI: yakın mesafe hasarı +%25, +2 bomba', perks: { closeMul: 1.25, nades: 2 } }
};
export const OP_ORDER = ['demir', 'kaya', 'sezer', 'aydin', 'elif', 'bora'];

/* ---------- düşmanlar: Kızıl Lejyon ---------- */
export const ENEMIES = {
  rifle:     { name: 'Er',        model: 'Skeleton_Warrior', hp: 62,  speed: 3.2, dmg: 6,  cd: 1.15, range: 24, spread: 0.055, scale: 1,    gun: 'ar',      cash: 6 },
  rusher:    { name: 'Akıncı',    model: 'Skeleton_Minion',  hp: 48,  speed: 5.3, dmg: 15, cd: 0.7,  range: 2.4, spread: 0,     scale: 0.92, gun: null,      cash: 8, melee: true },
  heavy:     { name: 'Zırhlı',    model: 'Skeleton_Warrior', hp: 170, speed: 2.2, dmg: 13, cd: 1.4,  range: 16, spread: 0.07,  scale: 1.18, gun: 'lmg',     cash: 14, armor: 0.8 },
  marksman:  { name: 'Keskin',    model: 'Skeleton_Rogue',   hp: 50,  speed: 2.7, dmg: 20, cd: 2.3,  range: 40, spread: 0.018, scale: 1,    gun: 'sniper',  cash: 12 },
  grenadier: { name: 'Bombacı',   model: 'Skeleton_Mage',    hp: 70,  speed: 2.8, dmg: 0,  cd: 5.0,  range: 32, spread: 0.0,   scale: 1,    gun: 'shotgun', cash: 14, thrower: true },
  boss:      { name: 'KOMUTAN',   model: 'Skeleton_Warrior', hp: 1100, speed: 2.5, dmg: 15, cd: 0.45, range: 30, spread: 0.045, scale: 1.55, gun: 'lmg',    cash: 150, boss: true }
};

/* ---------- görevler ---------- */
// type: defend | destroy | rescue | capture | boss
// camps: sabit nöbetçi gruplar [x, z, [tipler]]  (oyuncu yaklaşınca / ateş açılınca uyanır)
export const MISSIONS = [
  { id: 'karakol', name: 'KARAKOL SAVUNMASI', place: 'Sınır Karakolu · Çöl', type: 'defend', biome: 'desert', bound: [90, 66], start: [0, 10],
    brief: 'Karakolu beş dalga boyunca koru. Siper al, ekibine emir ver ve Çakal\'ı etkisiz hale getir.',
    reward: 400, waves: [[['rifle', 5]], [['rifle', 6], ['rusher', 3], ['heavy', 1]], [['rifle', 7], ['heavy', 2], ['marksman', 1], ['rusher', 3]], [['rifle', 9], ['heavy', 3], ['marksman', 2], ['grenadier', 1]], [['rifle', 8], ['heavy', 2], ['marksman', 2], ['rusher', 4], ['boss', 1]]],
    bossName: 'KOMUTAN · ÇAKAL' },
  { id: 'vadi', name: 'VADİ BASKINI', place: 'Karaçam Vadisi · Orman', type: 'destroy', biome: 'forest', bound: [105, 82], extraCamps: 7, start: [0, 46],
    brief: 'Vadideki üç silah deposunu yok et. Her depo bir kampla korunuyor; sessiz ilerle, kampları tek tek temizle. Depoyu ateşle ya da bombayla yık.',
    reward: 650, depots: [[-40, -14], [38, -26], [-6, -44]],
    camps: [[-38, -8, ['rifle', 'rifle', 'heavy', 'rusher']], [-30, -22, ['rifle', 'marksman']], [36, -20, ['rifle', 'rifle', 'rifle', 'grenadier']], [30, -34, ['rifle', 'heavy']], [-8, -38, ['rifle', 'rifle', 'marksman', 'heavy']], [8, -30, ['rusher', 'rusher', 'rifle']], [-18, 6, ['rifle', 'rifle']], [20, 4, ['rifle', 'marksman']]],
    reinforce: { every: 28, group: [['rusher', 2], ['rifle', 2]] } },
  { id: 'rehine', name: 'REHİNE KURTARMA', place: 'Buzlu Köy · Kar', type: 'rescue', biome: 'snow', bound: [92, 74], extraCamps: 6, start: [0, 40],
    brief: 'Köy meydanındaki evde tutulan haritacı Dr. Murat\'ı bul, 3 saniye yanında kal ve onu çıkış noktasına kadar sağ götür. Alarm verilirse takviye gelir.',
    reward: 800, hostage: [0, -30], extract: [0, 42],
    camps: [[-22, 8, ['rifle', 'rifle', 'marksman']], [24, 0, ['rifle', 'heavy', 'rusher']], [-16, -18, ['rifle', 'rifle', 'rifle']], [16, -20, ['rifle', 'marksman', 'heavy']], [0, -22, ['rifle', 'rifle', 'grenadier']]],
    alarm: [['rusher', 4], ['rifle', 6], ['heavy', 2], ['marksman', 2]] },
  { id: 'sehir', name: 'ŞEHİR OPERASYONU', place: 'Kuzey Şehri · Gece', type: 'capture', biome: 'city', bound: [80, 80], extraCamps: 5, start: [0, 46],
    brief: 'Şehir merkezindeki haberleşme kulesini ele geçir. Alanda ekibinle kal; bölge %100 olunca kule bizim. Düşman dalgalar halinde saldıracak.',
    reward: 1000, zone: [0, -6, 9], capTime: 55,
    camps: [[-20, 18, ['rifle', 'rifle', 'marksman']], [22, 14, ['rifle', 'heavy', 'rusher']], [-24, -20, ['rifle', 'rifle', 'grenadier']], [24, -24, ['rifle', 'marksman', 'heavy']]],
    waves: [[['rifle', 6], ['rusher', 3]], [['rifle', 6], ['heavy', 2], ['marksman', 2]], [['rusher', 6], ['grenadier', 2], ['rifle', 4]], [['heavy', 3], ['marksman', 3], ['rifle', 6], ['grenadier', 2]]], waveEvery: 15 },
  { id: 'kale', name: 'KALE KUŞATMASI', place: 'Kara Kale · Şafak', type: 'boss', biome: 'castle', bound: [80, 80], extraCamps: 5, start: [0, 48],
    brief: 'Son hedef: General Ejder. Surları aş, bahçedeki nöbetçileri temizle ve kalenin tepesindeki komutanı etkisiz hale getir. Geri dönüş yok.',
    reward: 1600, bossPos: [0, -40], bossName: 'GENERAL · EJDER',
    camps: [[-18, 20, ['rifle', 'rifle', 'heavy']], [18, 20, ['rifle', 'rifle', 'heavy']], [-20, -4, ['rifle', 'marksman', 'grenadier']], [20, -4, ['rifle', 'marksman', 'grenadier']], [-10, -30, ['heavy', 'heavy', 'marksman']], [10, -30, ['heavy', 'heavy', 'marksman']]],
    reinforce: { every: 22, group: [['rusher', 3], ['rifle', 3]] } }
];

/* ---------- biyomlar ---------- */
export const BIOMES = {
  desert: { sky: 0x9fa68d, fog: [40, 115], hemi: [0xdfe6d0, 0x6a6648, 1.5], sun: [0xffe7c4, 1.9, [26, 44, 18]], ground: ['#5c5a3c', '#464430', '#7a7248'] },
  forest: { sky: 0x7e9a82, fog: [26, 90], hemi: [0xc7e0c4, 0x28361f, 1.05], sun: [0xfff0c8, 1.7, [24, 40, 14]], ground: ['#2d4a26', '#213a1c', '#3f6034'] },
  snow:   { sky: 0xb9c6d4, fog: [24, 85], hemi: [0xe8f0ff, 0x7a8696, 1.3], sun: [0xf4f8ff, 1.5, [20, 40, 22]], ground: ['#dfe7ee', '#c4d0db', '#f2f7fb'] },
  city:   { sky: 0x0e1424, fog: [18, 80], hemi: [0x5b6e9a, 0x1a1c26, 0.9], sun: [0x8aa4e0, 0.9, [-20, 40, -10]], ground: ['#2a2c32', '#1f2126', '#363840'], night: true },
  castle: { sky: 0x6d4a52, fog: [24, 88], hemi: [0xffc7a0, 0x2c2230, 1.0], sun: [0xff9a62, 1.8, [-30, 28, -18]], ground: ['#4a4038', '#372f29', '#5d5046'] }
};

/* ---------- kayıt ---------- */
export function defaultSave() {
  return { v: SAVE_VERSION, credits: 150, cleared: {}, stars: {}, owned: { demir: true, kaya: true, sezer: true, aydin: true }, lvl: {}, squad: ['demir', 'kaya', 'sezer', 'aydin'], leader: 'demir', stats: { kills: 0, missions: 0 }, mute: false };
}
function migrate(s) {
  const d = defaultSave();
  const out = Object.assign({}, d, s || {});
  out.owned = Object.assign({}, d.owned, out.owned || {});
  out.lvl = out.lvl || {}; out.cleared = out.cleared || {}; out.stars = out.stars || {};
  out.stats = Object.assign({}, d.stats, out.stats || {});
  if (!Array.isArray(out.squad) || !out.squad.length) out.squad = d.squad;
  out.squad = out.squad.filter((id) => OPERATORS[id] && out.owned[id]).slice(0, 4);
  if (!out.squad.length) out.squad = d.squad;
  if (!OPERATORS[out.leader] || !out.squad.includes(out.leader)) out.leader = out.squad[0];
  out.v = SAVE_VERSION;
  return out;
}
export function loadSave() {
  try { const raw = localStorage.getItem(SAVE_KEY); return migrate(raw ? JSON.parse(raw) : null); } catch (e) { return defaultSave(); }
}
export function writeSave(s) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* depolama kapalı */ } }
