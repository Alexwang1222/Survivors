'use strict';

/* ============ DOM & 画布 ============ */
const $ = (s) => document.querySelector(s);
const canvas = $('#game');
const ctx = canvas.getContext('2d');

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

/* ============ 工具 ============ */
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function pointSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const L2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / L2, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/* ============ 武器库 ============ */
const WEAPON_DEFS = {
  pistol: {
    name: '手枪', icon: '🔫', color: '#ffd166', tag: '单发',
    desc: '稳定的单发手枪，射速适中，适合补刀。',
    base: { dmg: 14, cd: 0.60, speed: 650, range: 440, count: 1, spread: 0.02, pierce: 0, size: 4 },
    grow: { dmg: 5, cd: -0.03 },
    fire(w, ang) {
      volley(w, ang, (a) => addBullet({
        x: state.player.x, y: state.player.y, ang: a,
        speed: wStat(w, 'speed'), range: wRange(w),
        dmg: wStat(w, 'dmg'), pierce: wStat(w, 'pierce'),
        size: wStat(w, 'size'), color: '#ffd166'
      }));
      flashChip('pistol');
    }
  },
  shotgun: {
    name: '霰弹枪', icon: '💥', color: '#ff9f43', tag: '散射',
    desc: '一次喷出多枚弹丸，近距离伤害惊人。',
    base: { dmg: 9, cd: 1.15, speed: 540, range: 300, count: 7, spread: 0.52, size: 3.5 },
    grow: { dmg: 3, cd: -0.06, count: 0.6 },
    fire(w, ang) {
      volley(w, ang, (a) => addBullet({
        x: state.player.x, y: state.player.y, ang: a,
        speed: wStat(w, 'speed'), range: wRange(w),
        dmg: wStat(w, 'dmg'), size: wStat(w, 'size'), color: '#ffb26b'
      }));
      flashChip('shotgun');
    }
  },
  smg: {
    name: '冲锋枪', icon: '🔩', color: '#ffe08a', tag: '速射',
    desc: '极高射速，用弹幕淹没尸群。',
    base: { dmg: 7, cd: 0.14, speed: 700, range: 400, count: 1, spread: 0.1, size: 3 },
    grow: { dmg: 2.5, cd: -0.008, count: 0.35 },
    fire(w, ang) {
      volley(w, ang, (a) => addBullet({
        x: state.player.x, y: state.player.y, ang: a,
        speed: wStat(w, 'speed'), range: wRange(w),
        dmg: wStat(w, 'dmg'), size: wStat(w, 'size'), color: '#ffe08a'
      }));
    }
  },
  sniper: {
    name: '狙击枪', icon: '🎯', color: '#62d9ff', tag: '穿透',
    desc: '超高伤害，穿透一整列僵尸。',
    base: { dmg: 95, cd: 2.0, speed: 1200, range: 950, count: 1, pierce: 5, size: 3, trail: 1 },
    grow: { dmg: 30, cd: -0.12, pierce: 1 },
    fire(w, ang) {
      volley(w, ang, (a) => addBullet({
        x: state.player.x, y: state.player.y, ang: a,
        speed: wStat(w, 'speed'), range: wRange(w),
        dmg: wStat(w, 'dmg'), pierce: wStat(w, 'pierce'),
        size: wStat(w, 'size'), color: '#62d9ff', trail: 1
      }));
      flashChip('sniper');
    }
  },
  laser: {
    name: '激光枪', icon: '⚡', color: '#7cf7ff', tag: '光束',
    desc: '瞬间光束，贯穿直线上的所有目标。',
    base: { dmg: 26, cd: 0.55, range: 520, width: 16 },
    grow: { dmg: 9, cd: -0.03, width: 2 },
    fire(w, ang) {
      const x1 = state.player.x, y1 = state.player.y;
      const len = wRange(w);
      const x2 = x1 + Math.cos(ang) * len, y2 = y1 + Math.sin(ang) * len;
      const width = wStat(w, 'width');
      const dmg = wStat(w, 'dmg') * state.player.damageMul;
      for (const e of state.enemies) {
        if (e.hp > 0 && pointSegDist(e.x, e.y, x1, y1, x2, y2) <= width / 2 + e.r) damageEnemy(e, dmg);
      }
      state.beams.push({ x1, y1, x2, y2, life: 0.16, max: 0.16, color: '#7cf7ff', width });
      addParticles(x2, y2, 5, '#7cf7ff', 120);
      flashChip('laser');
    }
  },
  rocket: {
    name: '火箭筒', icon: '🚀', color: '#ff6b4a', tag: '爆炸',
    desc: '发射爆裂火箭，造成大范围伤害。',
    base: { dmg: 46, cd: 1.7, speed: 380, range: 520, count: 1, spread: 0.1, blast: 105, size: 7 },
    grow: { dmg: 14, cd: -0.1, blast: 10, count: 0.35 },
    fire(w, ang) {
      volley(w, ang, (a) => addBullet({
        x: state.player.x, y: state.player.y, ang: a,
        speed: wStat(w, 'speed'), range: wRange(w),
        dmg: wStat(w, 'dmg'), size: wStat(w, 'size'), color: '#ff6b4a',
        explosive: { radius: wStat(w, 'blast') }, rocket: true, smoke: true
      }));
      flashChip('rocket');
    }
  },
  flame: {
    name: '火焰喷射器', icon: '🔥', color: '#ff8c42', tag: '灼烧',
    desc: '喷出扇形烈焰，持续灼烧僵尸。',
    base: { dmg: 7, cd: 0.13, speed: 320, range: 200, count: 4, spread: 0.8, size: 6 },
    grow: { dmg: 2.5, range: 16, count: 0.7 },
    fire(w, ang) {
      const n = Math.max(1, Math.round(wStat(w, 'count')));
      const sp = wStat(w, 'spread');
      const rng = wRange(w);
      for (let i = 0; i < n; i++) {
        const a = ang + rand(-sp / 2, sp / 2);
        const d = rand(rng * 0.45, rng);
        const px = state.player.x + Math.cos(a) * d;
        const py = state.player.y + Math.sin(a) * d;
        for (const e of state.enemies) {
          if (e.hp > 0 && dist2(px, py, e.x, e.y) < (e.r + 14) ** 2) {
            damageEnemy(e, wStat(w, 'dmg'));
            e.burn = { dps: 8 + state.player.level * 0.8, t: 2.2 };
          }
        }
        addParticles(px, py, 2, pick(['#ff8c42', '#ffd166', '#ff5a2a']), 90, 0.35);
      }
    }
  },
  gatling: {
    name: '加特林', icon: '🌀', color: '#d8e6a0', tag: '狂暴',
    desc: '旋转枪管倾泻弹雨，射速冠绝全场。',
    base: { dmg: 6, cd: 0.10, speed: 760, range: 430, count: 2, spread: 0.16, size: 3 },
    grow: { dmg: 2, cd: -0.004, count: 0.5 },
    fire(w, ang) {
      volley(w, ang, (a) => addBullet({
        x: state.player.x, y: state.player.y, ang: a,
        speed: wStat(w, 'speed'), range: wRange(w),
        dmg: wStat(w, 'dmg'), size: wStat(w, 'size'), color: '#d8e6a0'
      }));
      state.player.spin += 0.5;
    }
  },
  emp: {
    name: '电磁脉冲', icon: '🌩️', color: '#a98cff', tag: '连锁',
    desc: '释放闪电，在多个目标之间跳跃传导。',
    base: { dmg: 30, cd: 1.1, range: 330, chains: 3, width: 8 },
    grow: { dmg: 10, cd: -0.06, chains: 0.7 },
    fire(w, ang) {
      const p = state.player;
      const chain = Math.max(1, Math.floor(wStat(w, 'chains')));
      const hit = new Set();
      let cx = p.x, cy = p.y;
      for (let i = 0; i < chain; i++) {
        let best = null, bd = Infinity;
        for (const e of state.enemies) {
          if (e.hp <= 0 || hit.has(e)) continue;
          const d = dist2(cx, cy, e.x, e.y);
          const lim = (i === 0 ? wRange(w) : 170);
          if (d < bd && d <= lim * lim) { bd = d; best = e; }
        }
        if (!best) break;
        hit.add(best);
        state.beams.push({
          x1: cx, y1: cy, x2: best.x, y2: best.y,
          life: 0.2, max: 0.2, color: '#a98cff', width: 5, jagged: true
        });
        damageEnemy(best, wStat(w, 'dmg') * p.damageMul);
        cx = best.x; cy = best.y;
      }
      flashChip('emp');
    }
  },
  grenade: {
    name: '手雷', icon: '🧨', color: '#9fe870', tag: '范围',
    desc: '投掷延时手雷，把成堆的僵尸送上天。',
    base: { dmg: 55, cd: 2.2, speed: 330, range: 380, count: 1, spread: 0.15, blast: 120, size: 8 },
    grow: { dmg: 18, cd: -0.12, blast: 12, count: 0.35 },
    fire(w, ang) {
      volley(w, ang, (a) => addBullet({
        x: state.player.x, y: state.player.y, ang: a,
        speed: wStat(w, 'speed'), range: wRange(w),
        dmg: wStat(w, 'dmg'), size: wStat(w, 'size'), color: '#9fe870',
        explosive: { radius: wStat(w, 'blast') }, grenade: true
      }));
      flashChip('grenade');
    }
  }
};

/* ============ 被动强化 ============ */
const PASSIVE_DEFS = {
  hp:       { name: '防弹衣', icon: '🦺', max: 8, desc: '最大生命 +25，并立即回复' },
  speed:    { name: '疾行靴', icon: '👟', max: 8, desc: '移动速度 +12%' },
  damage:   { name: '弹药强化', icon: '💥', max: 8, desc: '所有武器伤害 +12%' },
  firerate: { name: '急速射击', icon: '⚡', max: 8, desc: '射击速度 +12%（缩短开火间隔）' },
  range:    { name: '战术瞄具', icon: '🔭', max: 6, desc: '武器射程 +15%' },
  pickup:   { name: '磁力手套', icon: '🧲', max: 6, desc: '经验拾取范围 +40%' },
  armor:    { name: '复合护甲', icon: '🛡️', max: 6, desc: '受到的伤害减少 8%' },
  crit:     { name: '精准射击', icon: '🎯', max: 6, desc: '暴击率 +8%（暴击造成双倍伤害）' },
  regen:    { name: '医疗包', icon: '➕', max: 6, desc: '每秒回复 0.8 点生命' },
  luck:     { name: '幸运币', icon: '🍀', max: 6, desc: '获得的经验 +20%' }
};

/* ============ 局外强化（本地存档） ============ */
const META_KEY = 'zs_meta_v1';
const META_DEFS = {
  vitality:  { name: '强化体质', icon: '❤️', max: 5, cost: l => 40 + l * 45,  desc: '每级初始生命 +20' },
  power:     { name: '军械专精', icon: '💥', max: 5, cost: l => 60 + l * 55,  desc: '每级初始伤害 +8%' },
  swiftness: { name: '轻装疾行', icon: '👟', max: 5, cost: l => 45 + l * 40,  desc: '每级初始移速 +6%' },
  magnet:    { name: '磁力改造', icon: '🧲', max: 5, cost: l => 45 + l * 40,  desc: '每级初始拾取范围 +15%' },
  luck:      { name: '战地搜刮', icon: '🍀', max: 5, cost: l => 50 + l * 45,  desc: '每局带回的残骸 +15%' },
  arsenal:   { name: '备用军械', icon: '🔫', max: 3, cost: l => 150 + l * 120, desc: '开局额外携带一把随机武器' }
};

function loadMeta() {
  try {
    const d = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    return {
      scrap: Math.max(0, Number(d.scrap) || 0),
      up: (d.up && typeof d.up === 'object') ? d.up : {}
    };
  } catch (e) { return { scrap: 0, up: {} }; }
}
let meta = loadMeta();
function saveMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* 隐私模式下忽略 */ }
}
function metaLv(k) { return clamp(Number(meta.up[k]) || 0, 0, META_DEFS[k].max); }

/* ============ 僵尸类型 ============ */
const ENEMY_DEFS = {
  walker:  { name: '行尸',   hp: 34,   speed: 58,  dmg: 7,  xp: 3,   r: 13, color: '#6f9457', dark: '#33492a' },
  runner:  { name: '疾行者', hp: 22,   speed: 112, dmg: 6,  xp: 4,   r: 10, color: '#b6c95e', dark: '#657533' },
  brute:   { name: '肥尸',   hp: 150,  speed: 40,  dmg: 16, xp: 14,  r: 22, color: '#9a6a4e', dark: '#513326' },
  spitter: { name: '喷吐者', hp: 52,   speed: 48,  dmg: 9,  xp: 7,   r: 14, color: '#5fae7a', dark: '#2c6142', ranged: true },
  boss:    { name: '变异巨尸', hp: 1600, speed: 44, dmg: 26, xp: 80,  r: 36, color: '#b0483f', dark: '#59211d', boss: true }
};

/* ============ 状态 ============ */
let state;
let shake = 0;
let lastFrame = 0;
let hudTimer = 0;
const keys = {};
const pointer = { active: false, x: 0, y: 0 };

/* ============ 弹匣配置 ============ */
const WEAPON_MAG = {
  pistol:  { mag: 12, grow: 2, reload: 1.2 },
  shotgun: { mag: 6,  grow: 1, reload: 1.9 },
  smg:     { mag: 36, grow: 5, reload: 1.6 },
  sniper:  { mag: 5,  grow: 1, reload: 2.2 },
  laser:   { mag: 20, grow: 3, reload: 1.8 },
  rocket:  { mag: 4,  grow: 1, reload: 2.6 },
  flame:   { mag: 40, grow: 6, reload: 2.0 },
  gatling: { mag: 90, grow: 10, reload: 3.5 },
  emp:     { mag: 12, grow: 2, reload: 2.4 },
  grenade: { mag: 5,  grow: 1, reload: 2.8 }
};
function wMag(w) { const m = WEAPON_MAG[w.id]; return m.mag + m.grow * (w.level - 1); }
function wReload(w) { return Math.max(0.8, WEAPON_MAG[w.id].reload - 0.06 * (w.level - 1)); }
function makeWeapon(id, level, cd) {
  const w = { id, level: level || 1, cd: cd || 0.2 };
  w.ammo = wMag(w);
  w.reloadT = 0;
  return w;
}

/* ============ 武器数值 ============ */
function wStat(w, key) {
  const d = WEAPON_DEFS[w.id];
  return (d.base[key] || 0) + (d.grow[key] || 0) * (w.level - 1);
}
function wCd(w) { return Math.max(0.045, wStat(w, 'cd') / state.player.fireMul); }
function wRange(w) { return wStat(w, 'range') * state.player.rangeMul; }
function volley(w, ang, make) {
  const n = Math.max(1, Math.round(wStat(w, 'count')));
  const sp = wStat(w, 'spread') || 0;
  for (let i = 0; i < n; i++) {
    const off = n === 1 ? rand(-sp / 2, sp / 2) : (i / (n - 1) - 0.5) * sp + rand(-sp * 0.06, sp * 0.06);
    make(ang + off);
  }
}

/* ============ 初始化 ============ */
function initGame() {
  state = {
    running: false, paused: false, leveling: false, over: false,
    time: 0, kills: 0, level: 1, xp: 0, xpNeed: 18,
    pendingLevels: 0,
    player: {
      x: 0, y: 0, r: 14,
      hp: 120 + 20 * metaLv('vitality'), maxHp: 120 + 20 * metaLv('vitality'),
      speed: 210, damageMul: 1, fireMul: 1, rangeMul: 1,
      pickupR: 72, armor: 0, crit: 0.05, regen: 0, xpMul: 1,
      invuln: 0, aim: 0, spin: 0
    },
    passives: {},
    weapons: [makeWeapon('pistol', 1, 0.2)],
    enemies: [], projectiles: [], enemyBullets: [], pickups: [], chests: [],
    particles: [], beams: [], explosions: [], floaters: [],
    cam: { x: 0, y: 0 },
    spawnTimer: 0.6, nextBoss: 75, nextChest: 32, nextSwarm: 70,
    bonusScrap: 0, choiceMode: null, currentOptions: [], swarmTimerId: null
  };
  recalcStats();
  const extras = shuffle(Object.keys(WEAPON_DEFS).filter(id => id !== 'pistol'));
  for (let i = 0; i < metaLv('arsenal'); i++) {
    state.weapons.push(makeWeapon(extras[i % extras.length], 1, 0.3));
  }
  state.player.hp = state.player.maxHp;
  shake = 0;
  lastFrame = performance.now();
  hudTimer = 0;
  pointer.active = false;
  keys.clear?.();
  for (const k in keys) delete keys[k];
  renderWeapons();
  updateHUD();
}

function recalcStats() {
  const p = state.player;
  const lv = (k) => state.passives[k] || 0;
  const oldMax = p.maxHp;
  p.maxHp = 120 + 25 * lv('hp') + 20 * metaLv('vitality');
  p.hp = clamp(p.hp + (p.maxHp - oldMax), 1, p.maxHp);
  p.speed = 210 * (1 + 0.12 * lv('speed')) * (1 + 0.06 * metaLv('swiftness'));
  p.damageMul = (1 + 0.12 * lv('damage')) * (1 + 0.08 * metaLv('power'));
  p.fireMul = 1 + 0.12 * lv('firerate');
  p.rangeMul = 1 + 0.15 * lv('range');
  p.pickupR = 72 * (1 + 0.4 * lv('pickup')) * (1 + 0.15 * metaLv('magnet'));
  p.armor = Math.min(0.7, 0.08 * lv('armor'));
  p.crit = 0.05 + 0.08 * lv('crit');
  p.regen = 0.8 * lv('regen');
  p.xpMul = 1 + 0.2 * lv('luck');
}

/* ============ 生成 ============ */
function pickEnemyType(t) {
  const r = Math.random();
  if (t > 90 && r < 0.10) return 'spitter';
  if (t > 60 && r < 0.22) return 'brute';
  if (t > 25 && r < 0.48) return 'runner';
  return 'walker';
}

function spawnEnemy(id, px, py) {
  if (state.enemies.length >= 300) return;
  const d = ENEMY_DEFS[id];
  const ang = rand(0, TAU);
  const off = Math.hypot(W, H) / 2 + 90;
  const scale = 1 + state.time / 150;
  state.enemies.push({
    id, name: d.name,
    x: px !== undefined ? px : state.player.x + Math.cos(ang) * off,
    y: py !== undefined ? py : state.player.y + Math.sin(ang) * off,
    hp: d.hp * scale, maxHp: d.hp * scale,
    speed: d.speed * (1 + Math.min(0.3, state.time / 600)),
    dmg: d.dmg, xp: d.xp, r: d.r, color: d.color, dark: d.dark,
    boss: !!d.boss, ranged: !!d.ranged,
    atkCd: 0, shootCd: rand(0.6, 2), flash: 0, burn: null,
    sx: 0, sy: 0, wobble: rand(0, TAU)
  });
}

function updateSpawns(dt) {
  const t = state.time;
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    state.spawnTimer = clamp(1.45 - t / 260, 0.22, 1.45) * rand(0.85, 1.2);
    const batch = 1 + Math.floor(t / 70) + (Math.random() < 0.25 ? 1 : 0);
    if (t > 20 && Math.random() < 0.22) {
      // 成群刷新：一小簇从同一方向涌来
      const type = pickEnemyType(t);
      const ang = rand(0, TAU);
      const off = Math.hypot(W, H) / 2 + 70;
      const cx = state.player.x + Math.cos(ang) * off;
      const cy = state.player.y + Math.sin(ang) * off;
      const n = Math.min(6, 3 + Math.floor(t / 90));
      for (let i = 0; i < n; i++) spawnEnemy(type, cx + rand(-90, 90), cy + rand(-90, 90));
    } else {
      for (let i = 0; i < batch; i++) spawnEnemy(pickEnemyType(t));
    }
  }
  if (t >= state.nextSwarm) {
    spawnSwarm();
    state.nextSwarm += 80;
  }
  if (t >= state.nextBoss) {
    spawnEnemy('boss');
    state.nextBoss += 75;
    shake = 10;
  }
}

function spawnSwarm() {
  const count = Math.min(38, 12 + Math.floor(state.time / 20));
  const radius = Math.hypot(W, H) / 2 * 0.66 + 110;
  const base = rand(0, TAU);
  for (let i = 0; i < count; i++) {
    const a = base + (i / count) * TAU + rand(-0.05, 0.05);
    const r = radius + rand(-45, 45);
    const roll = Math.random();
    let type = 'walker';
    if (state.time > 60 && roll < 0.16) type = 'brute';
    else if (state.time > 25 && roll < 0.42) type = 'runner';
    spawnEnemy(type, state.player.x + Math.cos(a) * r, state.player.y + Math.sin(a) * r);
  }
  const banner = $('#swarm-banner');
  banner.classList.remove('hidden');
  banner.style.animation = 'none';
  void banner.offsetWidth;
  banner.style.animation = '';
  clearTimeout(state.swarmTimerId);
  state.swarmTimerId = setTimeout(() => banner.classList.add('hidden'), 4200);
  shake = 9;
  addFloater(state.player.x, state.player.y - 40, '尸潮来袭！', '#ff5a4e', true);
}

/* ============ 战斗 ============ */
function nearestEnemy(maxRange) {
  const p = state.player;
  let best = null, bd = Infinity;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const d = dist2(p.x, p.y, e.x, e.y);
    if (d < bd && d <= maxRange * maxRange) { bd = d; best = e; }
  }
  return best;
}

function addBullet(o) {
  const speed = o.speed;
  state.projectiles.push({
    x: o.x, y: o.y,
    vx: Math.cos(o.ang) * speed, vy: Math.sin(o.ang) * speed,
    dmg: o.dmg, size: o.size, color: o.color,
    life: o.range / speed, pierce: o.pierce || 0,
    explosive: o.explosive || null, rocket: !!o.rocket,
    grenade: !!o.grenade, smoke: !!o.smoke, trail: !!o.trail,
    hit: new Set()
  });
}

function flashChip(id) {
  const el = document.querySelector(`.weapon-chip[data-id="${id}"]`);
  if (!el) return;
  el.classList.remove('cooldown');
  void el.offsetWidth;
  el.classList.add('cooldown');
}

function updateWeapons(dt) {
  for (const w of state.weapons) {
    if (w.reloadT > 0) {
      w.reloadT -= dt;
      if (w.reloadT <= 0) { w.reloadT = 0; w.ammo = wMag(w); flashChip(w.id); }
      continue;
    }
    if (w.ammo <= 0) { w.reloadT = wReload(w); continue; }
    w.cd -= dt;
    if (w.cd > 0) continue;
    const target = nearestEnemy(wRange(w));
    if (!target) { w.cd = 0.05; continue; }
    const ang = Math.atan2(target.y - state.player.y, target.x - state.player.x);
    if (state.weapons[0] === w) state.player.aim = ang;
    WEAPON_DEFS[w.id].fire(w, ang);
    w.cd = wCd(w);
    w.ammo--;
    if (w.ammo <= 0) w.reloadT = wReload(w);
  }
}

function addParticles(x, y, n, color, speed = 120, life = 0.5) {
  if (state.particles.length > 650) return;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(speed * 0.3, speed);
    state.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: rand(life * 0.5, life), max: life,
      color, size: rand(2, 5)
    });
  }
}

function addFloater(x, y, text, color, big) {
  if (state.floaters.length > 70) return;
  state.floaters.push({ x, y, text: String(text), color, life: 0.75, big: !!big });
}

function damageEnemy(e, dmg) {
  if (e.hp <= 0) return;
  const crit = Math.random() < state.player.crit;
  const d = Math.max(1, Math.round(dmg * (crit ? 2 : 1)));
  e.hp -= d;
  e.flash = 0.1;
  addFloater(e.x + rand(-6, 6), e.y - e.r - 4, d, crit ? '#ffd166' : '#e8f2e2', crit);
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  e.hp = 0;
  state.kills++;
  addParticles(e.x, e.y, e.boss ? 60 : 12, e.color, e.boss ? 260 : 150, 0.7);
  const gems = e.boss ? 20 : 1;
  for (let i = 0; i < gems; i++) {
    state.pickups.push({
      x: e.x + rand(-e.r, e.r), y: e.y + rand(-e.r, e.r),
      v: e.xp / gems, r: 5, bob: rand(0, TAU)
    });
  }
  if (e.boss) {
    explode(e.x, e.y, 170, 0, '#b0483f', false);
    shake = 14;
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 30);
  }
}

function explode(x, y, radius, dmg, color, damage = true) {
  state.explosions.push({ x, y, r: 8, maxR: radius, life: 0.36, color });
  addParticles(x, y, 24, color, 260, 0.6);
  shake = Math.max(shake, Math.min(10, radius / 18));
  if (!damage) return;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d <= radius + e.r) {
      const falloff = 1 - 0.5 * clamp(d / radius, 0, 1);
      damageEnemy(e, dmg * state.player.damageMul * falloff);
    }
  }
}

function damagePlayer(raw) {
  const p = state.player;
  if (p.invuln > 0 || state.over) return;
  const d = Math.max(1, Math.round(raw * (1 - p.armor)));
  p.hp -= d;
  p.invuln = 0.65;
  shake = Math.max(shake, 7);
  addFloater(p.x, p.y - 26, `-${d}`, '#ff5a4e', true);
  addParticles(p.x, p.y, 10, '#ff5a4e', 170, 0.4);
  if (p.hp <= 0) gameOver();
}

/* ============ 更新 ============ */
function update(dt) {
  const p = state.player;
  state.time += dt;

  // 移动
  let dx = 0, dy = 0;
  if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
  if (pointer.active) {
    const wx = pointer.x - W / 2 + state.cam.x;
    const wy = pointer.y - H / 2 + state.cam.y;
    const ddx = wx - p.x, ddy = wy - p.y;
    const len = Math.hypot(ddx, ddy);
    if (len > 6) {
      const s = Math.min(1, len / 60);
      dx = (ddx / len) * s; dy = (ddy / len) * s;
    }
  }
  const mag = Math.hypot(dx, dy);
  if (mag > 0.01) {
    dx /= mag; dy /= mag;
    p.x += dx * p.speed * dt;
    p.y += dy * p.speed * dt;
    p.aim = Math.atan2(dy, dx);
  }

  p.invuln = Math.max(0, p.invuln - dt);
  p.spin += dt * 2;
  if (p.regen > 0) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);

  state.cam.x += (p.x - state.cam.x) * Math.min(1, dt * 9);
  state.cam.y += (p.y - state.cam.y) * Math.min(1, dt * 9);

  updateSpawns(dt);
  updateWeapons(dt);
  updateEnemies(dt);
  updateProjectiles(dt);
  updatePickups(dt);
  updateChests(dt);
  updateEffects(dt);

  state.enemies = state.enemies.filter(e => e.hp > 0);

  hudTimer -= dt;
  if (hudTimer <= 0) { hudTimer = 0.1; updateHUD(); }
}

function updateEnemies(dt) {
  const p = state.player;
  // 分离：空间网格避免僵尸堆叠
  const cell = 56, grid = new Map();
  for (const e of state.enemies) {
    const k = Math.floor(e.x / cell) + ',' + Math.floor(e.y / cell);
    let arr = grid.get(k);
    if (!arr) { arr = []; grid.set(k, arr); }
    arr.push(e);
  }
  for (const e of state.enemies) {
    const cx = Math.floor(e.x / cell), cy = Math.floor(e.y / cell);
    let sx = 0, sy = 0;
    for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) {
      const arr = grid.get((cx + ix) + ',' + (cy + iy));
      if (!arr) continue;
      for (const o of arr) {
        if (o === e) continue;
        const ddx = e.x - o.x, ddy = e.y - o.y;
        const d2 = ddx * ddx + ddy * ddy;
        const min = (e.r + o.r) * 0.92;
        if (d2 > 0.01 && d2 < min * min) {
          const d = Math.sqrt(d2);
          sx += (ddx / d) * (min - d);
          sy += (ddy / d) * (min - d);
        }
      }
    }
    e.sx = sx; e.sy = sy;
  }

  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    e.wobble += dt * 6;
    const ang = Math.atan2(p.y - e.y, p.x - e.x);
    const wob = Math.sin(e.wobble) * 0.12;
    const vx = Math.cos(ang + wob) * e.speed + e.sx * 7;
    const vy = Math.sin(ang + wob) * e.speed + e.sy * 7;
    e.x += vx * dt;
    e.y += vy * dt;
    e.flash = Math.max(0, e.flash - dt);
    e.atkCd = Math.max(0, e.atkCd - dt);

    if (e.burn) {
      e.burn.t -= dt;
      e.hp -= e.burn.dps * dt;
      if (Math.random() < dt * 12) addParticles(e.x, e.y, 1, '#ff8c42', 50, 0.4);
      if (e.burn.t <= 0) e.burn = null;
      if (e.hp <= 0) { killEnemy(e); continue; }
    }

    if (dist2(e.x, e.y, p.x, p.y) < (e.r + p.r) ** 2 && e.atkCd <= 0) {
      damagePlayer(e.dmg);
      e.atkCd = 0.8;
    }

    if (e.ranged) {
      e.shootCd -= dt;
      if (e.shootCd <= 0 && dist2(e.x, e.y, p.x, p.y) < 520 * 520) {
        e.shootCd = rand(2.2, 3.6);
        const a = Math.atan2(p.y - e.y, p.x - e.x) + rand(-0.08, 0.08);
        state.enemyBullets.push({
          x: e.x, y: e.y, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240,
          life: 3, r: 6, color: '#7fe09a'
        });
      }
    }
  }
  state.enemies = state.enemies.filter(e => e.hp > 0);
}

function updateProjectiles(dt) {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const b = state.projectiles[i];
    if (b.grenade) {
      b.vx *= 1 - 1.6 * dt;
      b.vy *= 1 - 1.6 * dt;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.smoke && Math.random() < dt * 30) {
      addParticles(b.x - b.vx * 0.02, b.y - b.vy * 0.02, 1, '#8b8b8b', 40, 0.5);
    }

    let dead = false;
    if (b.explosive && b.grenade && b.life <= 0) {
      explode(b.x, b.y, b.explosive.radius, b.dmg, '#9fe870');
      dead = true;
    }
    if (!dead) {
      for (const e of state.enemies) {
        if (e.hp <= 0 || b.hit.has(e)) continue;
        if (dist2(b.x, b.y, e.x, e.y) < (b.size + e.r) ** 2) {
          b.hit.add(e);
          if (b.explosive) {
            explode(b.x, b.y, b.explosive.radius, b.dmg, b.color);
            dead = true;
            break;
          }
          damageEnemy(e, b.dmg);
          addParticles(b.x, b.y, 4, b.color, 100, 0.3);
          if (b.pierce > 0) b.pierce--;
          else { dead = true; break; }
        }
      }
    }
    if (b.life <= 0 && !(b.explosive && b.grenade)) dead = true;
    if (dead) state.projectiles.splice(i, 1);
  }

  for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
    const b = state.enemyBullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (dist2(b.x, b.y, state.player.x, state.player.y) < (b.r + state.player.r) ** 2) {
      damagePlayer(11);
      b.life = 0;
    }
    if (b.life <= 0) state.enemyBullets.splice(i, 1);
  }
}

function updatePickups(dt) {
  const p = state.player;
  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const g = state.pickups[i];
    g.bob += dt * 4;
    const d = Math.hypot(p.x - g.x, p.y - g.y);
    if (d < p.pickupR) {
      const s = 180 + (p.pickupR - d) * 5;
      g.x += (p.x - g.x) / (d || 1) * s * dt;
      g.y += (p.y - g.y) / (d || 1) * s * dt;
    }
    if (d < p.r + 8) {
      addXP(g.v);
      state.pickups.splice(i, 1);
    }
  }
  if (state.pickups.length > 400) {
    state.pickups.splice(0, state.pickups.length - 400);
  }
}

function updateEffects(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 1 - 2.4 * dt; p.vy *= 1 - 2.4 * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (const arr of [state.beams, state.explosions, state.floaters]) {
    for (let i = arr.length - 1; i >= 0; i--) {
      arr[i].life -= dt;
      if (arr[i].life <= 0) arr.splice(i, 1);
    }
  }
  for (const f of state.floaters) f.y -= 26 * dt;
  for (const ex of state.explosions) ex.r = ex.maxR * (1 - Math.pow(1 - ex.life / 0.36, 2));
}

/* ============ 补给宝箱 ============ */
function updateChests(dt) {
  state.nextChest -= dt;
  if (state.nextChest <= 0) {
    state.nextChest = rand(38, 55);
    const ang = rand(0, TAU);
    const d = rand(220, 400);
    state.chests.push({
      x: state.player.x + Math.cos(ang) * d,
      y: state.player.y + Math.sin(ang) * d,
      bob: rand(0, TAU)
    });
  }
  for (let i = state.chests.length - 1; i >= 0; i--) {
    const c = state.chests[i];
    c.bob += dt * 3;
    if (dist2(c.x, c.y, state.player.x, state.player.y) < (state.player.r + 28) ** 2) {
      state.chests.splice(i, 1);
      addParticles(c.x, c.y, 26, '#ffd166', 220, 0.7);
      openChest();
      break;
    }
  }
}

function buildChestOptions() {
  const pool = [];
  for (const id in WEAPON_DEFS) {
    const def = WEAPON_DEFS[id];
    if (!state.weapons.find(w => w.id === id) && state.weapons.length < 6) {
      pool.push({ kind: 'new', id, icon: def.icon, name: def.name,
        tag: '宝箱武器 · ' + def.tag, desc: def.desc, lv: '立即获得' });
    }
  }
  for (const w of state.weapons) {
    if (w.level < 8) {
      pool.push({ kind: 'up2', id: w.id, icon: WEAPON_DEFS[w.id].icon,
        name: WEAPON_DEFS[w.id].name + ' ×2', tag: '武器强化',
        desc: WEAPON_DEFS[w.id].desc, lv: `Lv.${w.level} → ${Math.min(8, w.level + 2)}` });
    }
  }
  pool.push({ kind: 'heal', icon: '❤️', name: '急救包', tag: '补给', desc: '立即回复 60 点生命', lv: '' });
  pool.push({ kind: 'xp', icon: '✨', name: '经验结晶', tag: '补给', desc: '立即获得 45 点经验', lv: '' });
  pool.push({ kind: 'scrap', icon: '🔩', name: '残骸袋', tag: '补给', desc: '本局结算额外 +60 残骸', lv: '' });
  pool.push({ kind: 'frenzy', icon: '⚡', name: '弹药狂欢', tag: '强化', desc: '本局攻速永久 +25%', lv: '' });
  return shuffle(pool).slice(0, 3);
}

function drawChests() {
  for (const c of state.chests) {
    const y = c.y + Math.sin(c.bob) * 3;
    ctx.save();
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#6b4418';
    ctx.fillRect(c.x - 17, y - 11, 34, 23);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(c.x - 17, y - 15, 34, 8);
    ctx.fillRect(c.x - 4, y - 2, 8, 11);
    ctx.restore();
  }
}

/* ============ 经验与升级 ============ */
function addXP(v) {
  if (state.leveling) return;
  state.xp += v * state.player.xpMul;
  while (state.xp >= state.xpNeed) {
    state.xp -= state.xpNeed;
    state.level++;
    state.xpNeed = Math.floor(16 + state.level * 10 + state.level * state.level * 0.8);
    state.pendingLevels++;
  }
  if (state.pendingLevels > 0) openLevelUp();
}

function buildOptions() {
  const opts = [];
  for (const id in WEAPON_DEFS) {
    const owned = state.weapons.find(w => w.id === id);
    if (!owned && state.weapons.length < 6) {
      opts.push({ kind: 'new', id, icon: WEAPON_DEFS[id].icon, name: WEAPON_DEFS[id].name,
        tag: '新武器 · ' + WEAPON_DEFS[id].tag, desc: WEAPON_DEFS[id].desc, lv: '' });
    } else if (owned && owned.level < 8) {
      opts.push({ kind: 'up', id, icon: WEAPON_DEFS[id].icon, name: WEAPON_DEFS[id].name + ' 强化',
        tag: '武器强化', desc: WEAPON_DEFS[id].desc, lv: `Lv.${owned.level} → ${owned.level + 1}` });
    }
  }
  for (const id in PASSIVE_DEFS) {
    const d = PASSIVE_DEFS[id];
    const lv = state.passives[id] || 0;
    if (lv < d.max) {
      opts.push({ kind: 'passive', id, icon: d.icon, name: d.name,
        tag: '被动强化', desc: d.desc, lv: `Lv.${lv} → ${lv + 1}` });
    }
  }
  return shuffle(opts).slice(0, 3);
}

function openChoice(options, mode) {
  state.leveling = true;
  state.choiceMode = mode;
  state.currentOptions = options;
  const chest = mode === 'chest';
  $('#choice-icon').textContent = chest ? '🎁' : '⬆';
  $('#choice-title').textContent = chest ? '补给宝箱！' : '等级提升！';
  $('#choice-subtitle').textContent = chest ? '选择一份战利品' : '选择一项强化继续战斗';
  $('#levelup-options').innerHTML = options.map((o, i) => `
    <div class="option-card ${(o.kind === 'new' || o.kind === 'up2') ? 'new-weapon' : ''}" data-i="${i}">
      <div class="option-icon">${o.icon}</div>
      <div class="option-name">${o.name}</div>
      <div class="option-tag">${o.tag}</div>
      <div class="option-desc">${o.desc}</div>
      ${o.lv ? `<div class="option-lv">${o.lv}</div>` : ''}
    </div>`).join('');
  $('#levelup-screen').classList.remove('hidden');
}

function openLevelUp() { openChoice(buildOptions(), 'level'); }
function openChest() { openChoice(buildChestOptions(), 'chest'); }

function chooseOption(o) {
  const wasChest = state.choiceMode === 'chest';
  state.choiceMode = null;
  state.leveling = false;
  $('#levelup-screen').classList.add('hidden');

  if (o.kind === 'new') {
    state.weapons.push(makeWeapon(o.id, 1, 0.25));
  } else if (o.kind === 'up' || o.kind === 'up2') {
    const w = state.weapons.find(x => x.id === o.id);
    if (w) {
      w.level = Math.min(8, w.level + (o.kind === 'up2' ? 2 : 1));
      if (w.reloadT <= 0) w.ammo = Math.min(wMag(w), w.ammo + 3);
    }
  } else if (o.kind === 'heal') {
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 60);
    addFloater(state.player.x, state.player.y - 30, '+60', '#9fe870', true);
  } else if (o.kind === 'xp') {
    addXP(45);
  } else if (o.kind === 'scrap') {
    state.bonusScrap += 60;
    addFloater(state.player.x, state.player.y - 30, '+60 残骸', '#ffd166', true);
  } else if (o.kind === 'frenzy') {
    state.player.fireMul += 0.25;
    addFloater(state.player.x, state.player.y - 30, '攻速 +25%', '#ffd166', true);
  } else {
    state.passives[o.id] = (state.passives[o.id] || 0) + 1;
    recalcStats();
  }
  if (!wasChest) state.pendingLevels--;

  renderWeapons();
  updateHUD();
  if (!state.leveling) {
    if (state.pendingLevels > 0) openLevelUp();
    else lastFrame = performance.now();
  }
}

/* ============ 渲染 HUD ============ */
function renderWeapons() {
  $('#weapon-icons').innerHTML = state.weapons.map(w =>
    `<div class="weapon-chip" data-id="${w.id}" title="${WEAPON_DEFS[w.id].name} Lv.${w.level}">
      ${WEAPON_DEFS[w.id].icon}
      <span class="ammo" data-ammo="${w.id}">${w.ammo}/${wMag(w)}</span>
      <span class="reload-mask" data-reload="${w.id}"></span>
      <span class="lv">${w.level}</span>
    </div>`
  ).join('');
}

function updateWeaponChips() {
  for (const w of state.weapons) {
    const ammo = document.querySelector(`[data-ammo="${w.id}"]`);
    const mask = document.querySelector(`[data-reload="${w.id}"]`);
    const chip = document.querySelector(`.weapon-chip[data-id="${w.id}"]`);
    if (!ammo || !mask || !chip) continue;
    if (w.reloadT > 0) {
      ammo.textContent = '换弹';
      chip.classList.add('reloading');
      mask.style.width = `${(1 - w.reloadT / wReload(w)) * 100}%`;
    } else {
      ammo.textContent = `${w.ammo}/${wMag(w)}`;
      chip.classList.remove('reloading');
      mask.style.width = '0%';
    }
  }
}

function updateHUD() {
  const p = state.player;
  $('#timer').textContent = fmtTime(state.time);
  $('#kills').textContent = state.kills;
  $('#level').textContent = state.level;
  $('#hp-fill').style.width = `${clamp(p.hp / p.maxHp * 100, 0, 100)}%`;
  $('#hp-text').textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`;
  $('#xp-fill').style.width = `${clamp(state.xp / state.xpNeed * 100, 0, 100)}%`;
  const wave = Math.floor(state.time / 30) + 1;
  $('#wave-label').textContent = `第 ${wave} 波`;
  const t = state.time;
  $('#difficulty-label').textContent = t < 60 ? '安全' : t < 150 ? '警戒' : t < 300 ? '危险' : '地狱';
  $('#difficulty-label').style.color = t < 60 ? '#9fe870' : t < 150 ? '#ffd166' : t < 300 ? '#ff9f43' : '#ff5a4e';
  updateWeaponChips();
}

/* ============ 绘制 ============ */
function drawGround() {
  const cam = state.cam;
  const left = cam.x - W / 2 - 100, right = cam.x + W / 2 + 100;
  const top = cam.y - H / 2 - 100, bottom = cam.y + H / 2 + 100;
  const step = 80;

  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(159,232,112,0.055)';
  ctx.beginPath();
  for (let x = Math.floor(left / step) * step; x < right; x += step) {
    ctx.moveTo(x, top); ctx.lineTo(x, bottom);
  }
  for (let y = Math.floor(top / step) * step; y < bottom; y += step) {
    ctx.moveTo(left, y); ctx.lineTo(right, y);
  }
  ctx.stroke();

  const cx = Math.floor(left / step), cy = Math.floor(top / step);
  const nx = Math.ceil((right - left) / step), ny = Math.ceil((bottom - top) / step);
  ctx.fillStyle = 'rgba(159,232,112,0.07)';
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const gx = cx + i, gy = cy + j;
    const h = (Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453) % 1;
    const h2 = Math.abs(h);
    if (h2 > 0.82) {
      ctx.fillRect(gx * step + h2 * 50, gy * step + h2 * 30, 2, 2);
    }
  }
}

function drawPickups() {
  for (const g of state.pickups) {
    const bob = Math.sin(g.bob) * 2;
    ctx.save();
    ctx.shadowColor = '#62d9ff';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#62d9ff';
    ctx.beginPath();
    ctx.moveTo(g.x, g.y - 7 + bob);
    ctx.lineTo(g.x + 5, g.y + bob);
    ctx.lineTo(g.x, g.y + 7 + bob);
    ctx.lineTo(g.x - 5, g.y + bob);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawEnemies() {
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const wob = Math.sin(e.wobble) * 1.6;
    ctx.save();
    ctx.translate(e.x, e.y + wob);

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(0, e.r * 0.7, e.r * 0.9, e.r * 0.35, 0, 0, TAU); ctx.fill();

    ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.color;
    ctx.strokeStyle = e.dark;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill(); ctx.stroke();

    const ang = Math.atan2(state.player.y - e.y, state.player.x - e.x);
    const ex = Math.cos(ang), ey = Math.sin(ang);
    ctx.fillStyle = e.boss ? '#ff3b30' : '#ffec8b';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
    const sp = e.r * 0.42, fw = e.r * 0.22;
    ctx.beginPath(); ctx.arc(ex * e.r * 0.45 - ey * sp, ey * e.r * 0.45 + ex * sp, fw, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(ex * e.r * 0.45 + ey * sp, ey * e.r * 0.45 - ex * sp, fw, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;

    if (e.burn) {
      ctx.strokeStyle = '#ff8c42'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.r + 3, 0, TAU); ctx.stroke();
    }
    if (e.boss || (e.hp < e.maxHp && !e.boss)) {
      const w = e.r * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(-w / 2, -e.r - 11, w, 4);
      ctx.fillStyle = e.boss ? '#ff5a4e' : '#9fe870';
      ctx.fillRect(-w / 2, -e.r - 11, w * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
    ctx.restore();
  }
}

function drawPlayer() {
  const p = state.player;
  ctx.save();
  ctx.translate(p.x, p.y);

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, p.r * 0.7, p.r, p.r * 0.4, 0, 0, TAU); ctx.fill();

  if (p.pickupR > 72) {
    ctx.strokeStyle = 'rgba(98,217,255,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, p.pickupR, 0, TAU); ctx.stroke();
  }

  ctx.rotate(p.aim);
  if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0) ctx.globalAlpha = 0.45;

  ctx.fillStyle = '#3d6b3a';
  ctx.strokeStyle = '#9fe870';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.fill(); ctx.stroke();

  ctx.fillStyle = '#d9e8cf';
  ctx.beginPath(); ctx.arc(2, 0, p.r * 0.55, 0, TAU); ctx.fill();

  ctx.save();
  ctx.rotate(p.spin * (state.weapons.some(w => w.id === 'gatling') ? 1 : 0));
  ctx.fillStyle = '#5a5f52';
  ctx.fillRect(p.r - 2, -3, 18, 6);
  ctx.restore();

  ctx.fillStyle = '#ffd166';
  ctx.fillRect(p.r + 12, -2.5, 9, 5);
  ctx.restore();
}

function drawProjectiles() {
  for (const b of state.projectiles) {
    ctx.save();
    if (b.trail) {
      const len = 26;
      const g = ctx.createLinearGradient(b.x, b.y, b.x - b.vx * 0.03 * len, b.y - b.vy * 0.03 * len);
      g.addColorStop(0, b.color); g.addColorStop(1, 'rgba(98,217,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = b.size;
      ctx.beginPath(); ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.03 * len, b.y - b.vy * 0.03 * len); ctx.stroke();
    }
    ctx.shadowColor = b.color; ctx.shadowBlur = b.rocket || b.grenade ? 16 : 8;
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.size, 0, TAU); ctx.fill();
    ctx.restore();
  }
  for (const b of state.enemyBullets) {
    ctx.save();
    ctx.shadowColor = b.color; ctx.shadowBlur = 12;
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

function drawBeams() {
  for (const b of state.beams) {
    const a = clamp(b.life / b.max, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = b.color;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 18;
    ctx.lineWidth = b.width * (0.4 + a * 0.6);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    if (b.jagged) {
      const seg = 5;
      for (let i = 1; i < seg; i++) {
        const t = i / seg;
        ctx.lineTo(b.x1 + (b.x2 - b.x1) * t + rand(-9, 9), b.y1 + (b.y2 - b.y1) * t + rand(-9, 9));
      }
    }
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawExplosions() {
  for (const e of state.explosions) {
    const a = clamp(e.life / 0.36, 0, 1);
    ctx.save();
    ctx.globalAlpha = a * 0.75;
    const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r);
    g.addColorStop(0, '#fff6d0');
    g.addColorStop(0.4, e.color);
    g.addColorStop(1, 'rgba(255,90,78,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

function drawFloaters() {
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.globalAlpha = clamp(f.life / 0.75, 0, 1);
    ctx.font = `${f.big ? 900 : 800} ${f.big ? 22 : 15}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = '#0a0e0b';
  ctx.fillRect(0, 0, W, H);

  let sx = 0, sy = 0;
  if (shake > 0.2) {
    sx = rand(-shake, shake); sy = rand(-shake, shake);
    shake *= 0.86;
  } else shake = 0;

  ctx.save();
  ctx.translate(W / 2 - state.cam.x + sx, H / 2 - state.cam.y + sy);
  drawGround();
  drawPickups();
  drawChests();
  drawParticles();
  drawEnemies();
  drawPlayer();
  drawProjectiles();
  drawBeams();
  drawExplosions();
  drawFloaters();
  ctx.restore();

  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

/* ============ 主循环 ============ */
function loop(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  if (state.running && !state.paused && !state.leveling && !state.over) update(dt);
  draw();
  requestAnimationFrame(loop);
}

/* ============ 局外强化界面 ============ */
function renderMeta() {
  $('#meta-currency').textContent = meta.scrap;
  $('#meta-currency-start').textContent = meta.scrap;
  $('#meta-grid').innerHTML = Object.keys(META_DEFS).map(id => {
    const d = META_DEFS[id];
    const lv = metaLv(id);
    const maxed = lv >= d.max;
    const cost = maxed ? 0 : d.cost(lv);
    const poor = !maxed && meta.scrap < cost;
    return `<div class="meta-card ${maxed ? 'maxed' : ''} ${poor ? 'poor' : ''}" data-id="${id}">
      <div class="meta-top"><span class="meta-card-icon">${d.icon}</span><span class="meta-card-name">${d.name}</span></div>
      <div class="meta-card-desc">${d.desc}</div>
      <div class="meta-card-foot">
        <span class="meta-lv">Lv.${lv} / ${d.max}</span>
        <span class="meta-cost">${maxed ? '已满级' : '🔩 ' + cost}</span>
      </div>
    </div>`;
  }).join('');
}

function buyMeta(id) {
  const d = META_DEFS[id];
  if (!d) return;
  const lv = metaLv(id);
  if (lv >= d.max) return;
  const cost = d.cost(lv);
  if (meta.scrap < cost) return;
  meta.scrap -= cost;
  meta.up[id] = lv + 1;
  saveMeta();
  renderMeta();
}

/* ============ 流程控制 ============ */
function startGame() {
  initGame();
  state.running = true;
  $('#start-screen').classList.add('hidden');
  $('#gameover-screen').classList.add('hidden');
  $('#pause-screen').classList.add('hidden');
  $('#levelup-screen').classList.add('hidden');
  $('#meta-screen').classList.add('hidden');
  $('#swarm-banner').classList.add('hidden');
  clearTimeout(state.swarmTimerId);
  $('#hud').classList.remove('hidden');
  lastFrame = performance.now();
}

function togglePause(force) {
  if (!state.running || state.over || state.leveling) return;
  state.paused = force !== undefined ? force : !state.paused;
  if (state.paused) {
    $('#pause-stats').textContent = `存活 ${fmtTime(state.time)} · 击杀 ${state.kills} · Lv.${state.level}`;
    $('#pause-screen').classList.remove('hidden');
  } else {
    $('#pause-screen').classList.add('hidden');
    lastFrame = performance.now();
  }
}

function gameOver() {
  if (state.over) return;
  state.over = true;
  state.running = false;
  clearTimeout(state.swarmTimerId);
  $('#swarm-banner').classList.add('hidden');
  const gain = Math.max(0, Math.floor(
    (state.kills * 1.2 + state.time * 0.4 + state.bonusScrap) * (1 + 0.15 * metaLv('luck'))
  ));
  meta.scrap += gain;
  saveMeta();
  $('#final-time').textContent = fmtTime(state.time);
  $('#final-level').textContent = state.level;
  $('#final-kills').textContent = state.kills;
  $('#final-scrap').textContent = '+' + gain;
  $('#gameover-screen').classList.remove('hidden');
  renderMeta();
}

/* ============ 事件绑定 ============ */
window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if ((e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Space') && !e.repeat) togglePause();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) delete keys[k]; });

canvas.addEventListener('pointerdown', e => {
  if (!state.running || state.paused || state.leveling) return;
  pointer.active = true;
  pointer.x = e.clientX; pointer.y = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!pointer.active) return;
  pointer.x = e.clientX; pointer.y = e.clientY;
});
canvas.addEventListener('pointerup', () => { pointer.active = false; });
canvas.addEventListener('pointercancel', () => { pointer.active = false; });

$('#start-btn').addEventListener('click', startGame);
$('#restart-btn').addEventListener('click', startGame);
$('#pause-btn').addEventListener('click', () => togglePause());
$('#resume-btn').addEventListener('click', () => togglePause(false));
$('#quit-btn').addEventListener('click', () => {
  state.paused = false;
  $('#pause-screen').classList.add('hidden');
  gameOver();
});
$('#levelup-options').addEventListener('click', e => {
  const card = e.target.closest('.option-card');
  if (!card) return;
  const picked = state.currentOptions?.[Number(card.dataset.i)];
  if (picked) chooseOption(picked);
});
$('#meta-btn').addEventListener('click', () => {
  renderMeta();
  $('#meta-screen').classList.remove('hidden');
});
$('#gameover-meta-btn').addEventListener('click', () => {
  renderMeta();
  $('#meta-screen').classList.remove('hidden');
});
$('#meta-close-btn').addEventListener('click', () => $('#meta-screen').classList.add('hidden'));
$('#meta-grid').addEventListener('click', e => {
  const card = e.target.closest('.meta-card');
  if (card) buyMeta(card.dataset.id);
});

/* ============ 启动 ============ */
initGame();
renderMeta();
requestAnimationFrame(loop);
