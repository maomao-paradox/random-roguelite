/* =========================================================
 * config.js — 全部数值常量与数据表（第 3–12 节）
 * 所有可调数值集中于此，逻辑层不得硬编码。
 * 加载方式：index.html 内以普通 <script> 顺序引入，挂载至 window.RG
 * ========================================================= */
window.RG = window.RG || {};

/* ---------- 1. 平衡常数（附录 A） ---------- */
RG.CFG = {
  levelBase: 20,          // 升级经验底数
  levelGrowth: 1.28,      // 升级经验增长率
  enemyHpGrowth: 1.12,    // 每波 HP 增长
  enemyAtkGrowth: 1.08,   // 每波 攻击 增长
  waveBaseCount: 5,       // 每波敌人数 = 5 + floor(N*1.5)
  waveCountPer: 1.5,
  defenseK: 50,           // 减伤系数 K
  rarityWeights: { common: 60, rare: 28, epic: 10, legend: 2 },
  boostDry: 0.5,          // boost = 1 + 0.5*dryStreak
  boostCurse: 0.08,       //            + 0.08*curseStacks
  curseCardChance: 0.35,  // 追加诅咒卡概率
  curseThresholds: [3, 5, 7],
  rerolls: 3,
  skipGold: 30,
  shopInterval: 3,
  bossEvery: 5,
  spawnInterval: 0.8,
  eliteFromWave: 4,
  targetAcquireRange: 400,
  levelHpGain: 5,
  levelHealPct: 0.20,
  expPerWaveBonus: 0.15,
  curseEliteMult: 1.8,
  bossHpMult: 8,
  bossAtkMult: 2,
  goldPerKill: [2, 5],
  orbAttract: 180,
  hitStop: 0.04,
  caps: { atkSpeed: 3, crit: 1, dodge: 0.6, moveSpeed: 400, lifesteal: 1 },
  playerRadius: 14,
  comboDecay: 2,
  critComboFull: 20,
  rageSplashAt: 50,
  rageSplashPct: 0.20,
  rageSplashRadius: 70,
  lowHpPulse: 0.3,
  enemyAttackInterval: 0.9,
  inviteGap: 1.4
};

/* ---------- 2. 语义色板（13.1） ---------- */
RG.PAL = {
  hp: '#E5484D', mana: '#3B82F6', rage: '#F97316', combo: '#FACC15',
  exp: '#22C55E', gold: '#FBBF24',
  common: '#E5E7EB', rare: '#3B82F6', epic: '#A855F7', legend: '#F59E0B',
  curse: '#7F1D1D', curseEdge: '#450A0A',
  pos: '#22C55E', neg: '#E5484D',
  bg: '#0F1115', panel: '#1A1D24', text: '#F3F4F6', sub: '#9CA3AF'
};

/* ---------- 3. 稀有度 ---------- */
RG.RARITY = {
  common: { key: 'common', label: '普通', color: RG.PAL.common, weight: 60, rank: 0, glow: 0 },
  rare:   { key: 'rare',   label: '稀有', color: RG.PAL.rare,   weight: 28, rank: 1, glow: 1 },
  epic:   { key: 'epic',   label: '史诗', color: RG.PAL.epic,   weight: 10, rank: 2, glow: 2 },
  legend: { key: 'legend', label: '传说', color: RG.PAL.legend, weight: 2,  rank: 3, glow: 3 }
};
RG.RARITY_ORDER = ['common', 'rare', 'epic', 'legend'];

/* ---------- 4. 职业模版（第 4 节） ---------- */
RG.CLASSES = {
  melee: {
    id: 'melee', name: '近战', role: '战士', color: RG.PAL.rage,
    hp: [90, 130], atk: [12, 18], defense: [6, 10],
    atkSpeed: 1.0, range: 90, moveSpeed: 170, crit: 0.05, critDmg: 1.5,
    resource: { type: 'rage', name: '怒气', max: 100, color: RG.PAL.rage },
    desc: '扇形 90° 挥砍，命中积攒怒气；怒气过半时攻击附带范围溅射。',
    tag: '前排 · 爆发 · 溅射'
  },
  archer: {
    id: 'archer', name: '弓箭', role: '游侠', color: RG.PAL.combo,
    hp: [70, 95], atk: [9, 14], defense: [3, 6],
    atkSpeed: 1.6, range: 520, moveSpeed: 200, crit: 0.10, critDmg: 1.5,
    resource: { type: 'combo', name: '连击', max: 20, color: RG.PAL.combo },
    desc: '高速直线箭矢，连击层数提升暴击；满层触发必暴击并清空。',
    tag: '远程 · 高频 · 暴击'
  },
  mage: {
    id: 'mage', name: '法师', role: '术士', color: RG.PAL.mana,
    hp: [55, 80], atk: [14, 20], defense: [2, 5],
    atkSpeed: 0.7, range: 440, moveSpeed: 175, crit: 0.05, critDmg: 1.5,
    resource: { type: 'mana', name: '法力', max: 100, color: RG.PAL.mana },
    desc: '弹体命中后小范围爆炸；法力低于 20 时技能伤害下降 30%。',
    tag: '远程 · 技能 · 控场'
  }
};

/* ---------- 5. 奖励池：属性强化 ---------- */
/* 每个稀有度 × 6 种属性，保证各稀有度池非空 */
RG.ATTR_UPGRADES = (function () {
  const rows = [
    { key: 'maxHp_add',     name: '强健体魄', icon: '体', unit: 'flat', tag: '生存' },
    { key: 'atk_add',       name: '锐利之刃', icon: '刃', unit: 'flat', tag: '输出' },
    { key: 'defense_add',   name: '铁壁',     icon: '盾', unit: 'flat', tag: '抗压' },
    { key: 'crit_add',      name: '锐眼',     icon: '准', unit: 'pct',  tag: '暴击' },
    { key: 'atkSpeed_add',  name: '迅捷',     icon: '速', unit: 'flat', tag: '攻速' },
    { key: 'lifesteal_add', name: '嗜血',     icon: '血', unit: 'pct',  tag: '续航' },
    { key: 'regen_add',     name: '再生',     icon: '愈', unit: 'flat', tag: '续航' }
  ];
  const values = {
    common: { maxHp_add: 9,  atk_add: 2,  defense_add: 1, crit_add: 0.03, atkSpeed_add: 0.08, lifesteal_add: 0.02, regen_add: 0.5 },
    rare:   { maxHp_add: 15, atk_add: 4,  defense_add: 2, crit_add: 0.06, atkSpeed_add: 0.15, lifesteal_add: 0.04, regen_add: 1.0 },
    epic:   { maxHp_add: 24, atk_add: 7,  defense_add: 4, crit_add: 0.10, atkSpeed_add: 0.24, lifesteal_add: 0.06, regen_add: 1.6 },
    legend: { maxHp_add: 36, atk_add: 11, defense_add: 7, crit_add: 0.15, atkSpeed_add: 0.34, lifesteal_add: 0.09, regen_add: 2.4 }
  };
  const out = [];
  Object.keys(values).forEach(function (rar) {
    rows.forEach(function (r) {
      out.push({
        id: 'attr_' + r.key + '_' + rar, type: 'attr', name: r.name, icon: r.icon,
        rarity: rar, effects: (function () { const o = {}; o[r.key] = values[rar][r.key]; return o; })(),
        tag: r.tag, unit: r.unit
      });
    });
  });
  return out;
})();

/* ---------- 6. 技能表（第 10 节） ---------- */
RG.SKILLS = [
  { id: 'whirlwind', name: '旋风斩', icon: '旋', cls: 'melee', type: 'active', rarity: 'rare', cost: 30, cd: 6, mult: 1.8, desc: '对周围 120px 内所有敌人造成 180% 攻击伤害', tag: '近战 · 清场' },
  { id: 'shield_bash', name: '盾击', icon: '盾', cls: 'melee', type: 'active', rarity: 'common', cost: 20, cd: 4, mult: 1.5, desc: '前方扇形 120° 造成 150% 伤害并击退', tag: '近战 · 控制' },
  { id: 'war_cry', name: '战吼', icon: '吼', cls: 'melee', type: 'active', rarity: 'epic', cost: 40, cd: 10, mult: 0, buff: { atk_mult: 1.4, dur: 5 }, desc: '5 秒内攻击力 +40%', tag: '近战 · 增伤' },
  { id: 'thorns', name: '荆棘护甲', icon: '荆', cls: 'melee', type: 'passive', rarity: 'common', effects: { reflect_add: 0.3 }, desc: '反弹 30% 受击伤害', tag: '坦克 · 反伤' },

  { id: 'multi_shot', name: '多重射击', icon: '多', cls: 'archer', type: 'active', rarity: 'rare', cost: 5, cd: 5, mult: 0.7, count: 5, desc: '一次射出 5 支扇形箭，每支 70% 伤害', tag: '弓箭 · 清场' },
  { id: 'pierce_arrow', name: '穿透箭', icon: '贯', cls: 'archer', type: 'active', rarity: 'common', cost: 3, cd: 3, mult: 1.5, pierce: true, desc: '射出穿透所有敌人的箭，150% 伤害', tag: '弓箭 · 直线' },
  { id: 'roll', name: '翻滚', icon: '滚', cls: 'archer', type: 'active', rarity: 'epic', cost: 4, cd: 5, dash: 200, iframe: 0.5, desc: '向移动方向冲刺 200px，0.5 秒无敌', tag: '弓箭 · 位移' },
  { id: 'eagle_eye', name: '鹰眼', icon: '鹰', cls: 'archer', type: 'passive', rarity: 'common', effects: { crit_add: 0.1, range_mult: 1.2 }, desc: '暴击率 +10%，射程 ×1.2', tag: '弓箭 · 精准' },

  { id: 'fireball', name: '火球术', icon: '火', cls: 'mage', type: 'active', rarity: 'rare', cost: 30, cd: 5, mult: 2.0, splash: 60, desc: '发射火球，命中爆炸，200% 伤害', tag: '法师 · 范围' },
  { id: 'frost_nova', name: '冰霜新星', icon: '冰', cls: 'mage', type: 'active', rarity: 'common', cost: 25, cd: 6, mult: 1.2, slow: 0.5, slowDur: 2, radius: 150, desc: '周围 150px 内敌人 120% 伤害并减速 50% 持续 2 秒', tag: '法师 · 控场' },
  { id: 'blink', name: '闪现', icon: '闪', cls: 'mage', type: 'active', rarity: 'epic', cost: 20, cd: 4, dash: 180, iframe: 1.0, desc: '瞬移 180px，并获得 1 秒无敌', tag: '法师 · 位移' },
  { id: 'arcane_mastery', name: '奥术精通', icon: '奥', cls: 'mage', type: 'passive', rarity: 'common', effects: { skillDmg_mult: 1.25, maxMana_add: 20 }, desc: '技能伤害 ×1.25，最大法力 +20', tag: '法师 · 增伤' }
];

/* ---------- 7. 收藏品表（第 8 节，20 件） ---------- */
RG.COLLECTIBLES = [
  { id: 'vamp_fang',     name: '吸血鬼之牙', icon: '牙', rarity: 'epic',   effects: { lifesteal_add: 0.08, maxHp_mult: 0.85 }, tag: '高攻速 / 近战' },
  { id: 'glass_cannon',  name: '玻璃大炮',   icon: '炮', rarity: 'rare',   effects: { atk_mult: 1.35, maxHp_mult: 0.80 }, tag: '爆发流' },
  { id: 'thorn_mail',    name: '荆棘护甲',   icon: '甲', rarity: 'rare',   effects: { reflect: 0.5, defense_add: -3 }, tag: '坦克 / 反伤' },
  { id: 'greed_eye',     name: '贪婪之瞳',   icon: '瞳', rarity: 'common', effects: { gold_mult: 1.4, defense_add: -2 }, tag: '经济流' },
  { id: 'swift_boots',   name: '疾风之靴',   icon: '靴', rarity: 'common', effects: { moveSpeed_mult: 1.25, defense_add: -1 }, tag: '走位流' },
  { id: 'berserk_heart', name: '狂战之心',   icon: '心', rarity: 'epic',   effects: { atk_mult: 1.5, crit_add: -0.05 }, tag: '高攻流' },
  { id: 'arcane_orb',    name: '奥术宝珠',   icon: '珠', rarity: 'rare',   effects: { skillDmg_mult: 1.3, maxMana_add: -20 }, tag: '法师' },
  { id: 'longbow_string',name: '长弓弦',     icon: '弦', rarity: 'rare',   effects: { range_mult: 1.3, atkSpeed_mult: 0.9 }, tag: '弓箭' },
  { id: 'blood_pact',    name: '血契石',     icon: '契', rarity: 'legend', effects: { atk_mult: 1.8, regen_add: -1 }, tag: '极限输出' },
  { id: 'phoenix_feather',name:'凤凰羽',     icon: '羽', rarity: 'legend', effects: { revive_once: 1, atk_mult: 0.8 }, tag: '保命' },
  { id: 'iron_will',     name: '钢铁意志',   icon: '毅', rarity: 'common', effects: { defense_add: 6, moveSpeed_mult: 0.9 }, tag: '坦克' },
  { id: 'critical_lens', name: '暴击透镜',   icon: '镜', rarity: 'epic',   effects: { crit_add: 0.2, critDmg_add: -0.3 }, tag: '暴击流' },
  { id: 'vamp_ring',     name: '吸血指环',   icon: '戒', rarity: 'common', effects: { lifesteal_add: 0.03, maxHp_add: -10 }, tag: '续航' },
  { id: 'storm_charm',   name: '风暴护符',   icon: '符', rarity: 'rare',   effects: { atkSpeed_mult: 1.2, range_mult: 0.85 }, tag: '攻速流' },
  { id: 'stone_skin',    name: '石肤',       icon: '石', rarity: 'epic',   effects: { defense_add: 10, atkSpeed_mult: 0.85 }, tag: '坦克' },
  { id: 'mana_crystal',  name: '法力水晶',   icon: '晶', rarity: 'common', effects: { maxMana_add: 30, atk_mult: 0.95 }, tag: '法师' },
  { id: 'executioner',   name: '处刑者',     icon: '刑', rarity: 'legend', effects: { executeThreshold: 0.15, atk_mult: 0.9 }, tag: '收割' },
  { id: 'lucky_coin',    name: '幸运币',     icon: '币', rarity: 'common', effects: { reroll_add: 1, maxHp_add: -15 }, tag: '运营' },
  { id: 'shadow_cloak',  name: '影披风',     icon: '影', rarity: 'rare',   effects: { dodge_add: 0.15, maxHp_mult: 0.9 }, tag: '闪避流' },
  { id: 'frost_heart',   name: '冰霜之心',   icon: '霜', rarity: 'epic',   effects: { onHitSlow: 0.3, atkSpeed_mult: 0.9 }, tag: '控场' }
];

/* ---------- 8. 诅咒表（第 9 节） ---------- */
RG.CURSES = [
  { id: 'blood_oath',   name: '血之誓约',   icon: '咒', rarity: 'curse', neg: '最大生命 -20%',  pos: '攻击力 +35%',   effects: { maxHp_mult: 0.8, atk_mult: 1.35 } },
  { id: 'glass_body',   name: '玻璃之躯',   icon: '咒', rarity: 'curse', neg: '受到伤害 +25%',  pos: '暴击率 +20%',   effects: { damageTaken_mult: 1.25, crit_add: 0.2 } },
  { id: 'greedy_gaze',  name: '贪婪凝视',   icon: '咒', rarity: 'curse', neg: '防御 -5',         pos: '金币与经验 +40%', effects: { defense_add: -5, gold_mult: 1.4, exp_mult: 1.4 } },
  { id: 'broken_charm', name: '破碎护符',   icon: '咒', rarity: 'curse', neg: '每秒流失 1 生命', pos: '反弹 50% 受击伤害', effects: { regen_add: -1, reflect_add: 0.5 } },
  { id: 'slow_curse',   name: '迟滞诅咒',   icon: '咒', rarity: 'curse', neg: '攻速 -25%',       pos: '攻击力 +40%',   effects: { atkSpeed_mult: 0.75, atk_mult: 1.4 } },
  { id: 'blind_rage',   name: '盲目狂怒',   icon: '咒', rarity: 'curse', neg: '射程 -30%',       pos: '暴击伤害 +80%', effects: { range_mult: 0.7, critDmg_add: 0.8 } },
  { id: 'hollow_bones', name: '空心之骨',   icon: '咒', rarity: 'curse', neg: '最大生命 -15%',  pos: '闪避 +15%',     effects: { maxHp_mult: 0.85, dodge_add: 0.15 } },
  { id: 'mana_burn',    name: '法力灼烧',   icon: '咒', rarity: 'curse', neg: '每秒法力 -5',    pos: '技能伤害 +50%', effects: { manaRegen_add: -5, skillDmg_mult: 1.5 } }
];

/* ---------- 9. 敌人与词缀（第 11 节） ---------- */
RG.ENEMIES = {
  slime:    { type: 'slime',    name: '史莱姆', hp: 30, atk: 5,  speed: 70,  exp: 4,  radius: 16, color: '#7DD3FC', shape: 'slime',  ai: 'chase' },
  bat:      { type: 'bat',      name: '蝙蝠',   hp: 18, atk: 4,  speed: 130, exp: 3,  radius: 12, color: '#C4B5FD', shape: 'bat',    ai: 'weave' },
  skeleton: { type: 'skeleton', name: '骷髅兵', hp: 45, atk: 8,  speed: 90,  exp: 6,  radius: 15, color: '#E5E7EB', shape: 'bone',   ai: 'chase' },
  archer:   { type: 'archer',   name: '弓箭手', hp: 28, atk: 7,  speed: 80,  exp: 7,  radius: 14, color: '#FACC15', shape: 'archer', ai: 'kite', keep: 250 },
  mage:     { type: 'mage',     name: '法师怪', hp: 25, atk: 10, speed: 65,  exp: 8,  radius: 14, color: '#A855F7', shape: 'cast',   ai: 'kite', keep: 300, castCd: 2 },
  heavy:    { type: 'heavy',    name: '重装兵', hp: 90, atk: 12, speed: 55,  exp: 12, radius: 24, color: '#F97316', shape: 'heavy',  ai: 'chase', defense: 15 }
};
/* 波次解锁顺序 */
RG.ENEMY_UNLOCK = [
  null,
  ['slime'], ['slime', 'bat'], ['slime', 'bat', 'skeleton'],
  ['slime', 'bat', 'skeleton', 'archer'],
  ['slime', 'bat', 'skeleton', 'archer', 'mage'],
  ['slime', 'bat', 'skeleton', 'archer', 'mage', 'heavy']
];

RG.ELITES = [
  { id: 'frenzy', name: '狂暴', desc: '攻速 +50%', color: '#EF4444', ring: '#EF4444' },
  { id: 'tough',  name: '坚硬', desc: 'HP ×2.5',   color: '#3B82F6', ring: '#3B82F6' },
  { id: 'swift',  name: '迅捷', desc: '移速 +60%', color: '#22C55E', ring: '#22C55E' },
  { id: 'split',  name: '分裂', desc: '死亡分裂 2 只', color: '#A855F7', ring: '#A855F7' }
];

/* ---------- 10. 商店（第 12 节） ---------- */
RG.SHOP = [
  { id: 'potion',  name: '治疗药水', icon: '药', price: 20, desc: '回复 40% 最大生命', tag: '生存' },
  { id: 'statup',  name: '属性强化', icon: '强', price: 40, desc: '随机 +10% 某项属性', tag: '成长' },
  { id: 'reroll',  name: '重掷券',   icon: '券', price: 35, desc: '重掷次数 +1', tag: '运营' },
  { id: 'curseoff',name: '移除诅咒', icon: '净', price: 80, desc: '诅咒层数 -1（最低 0）', tag: '净化' }
];

/* ---------- 11. 效果文案（tooltip / 卡片共用） ---------- */
RG.EFFECT_LABEL = {
  maxHp_add: '最大生命', maxHp_mult: '最大生命', atk_add: '攻击力', atk_mult: '攻击力',
  defense_add: '防御力', crit_add: '暴击率', critDmg_add: '暴击伤害',
  atkSpeed_add: '攻击速度', atkSpeed_mult: '攻击速度', range_mult: '射程',
  moveSpeed_mult: '移动速度', lifesteal_add: '吸血', regen_add: '每秒生命',
  reflect: '反伤', reflect_add: '反伤', skillDmg_mult: '技能伤害', maxMana_add: '最大法力',
  gold_mult: '金币获取', exp_mult: '经验获取', dodge_add: '闪避', damageTaken_mult: '受到伤害',
  revive_once: '复活', executeThreshold: '斩杀线', onHitSlow: '命中减速', manaRegen_add: '每秒法力',
  reroll_add: '重掷次数'
};
RG.EFFECT_UNIT = {
  maxHp_add: 'flat', atk_add: 'flat', defense_add: 'flat', atkSpeed_add: 'flat',
  regen_add: 'rate', lieflesteal_add: 'pct', lifesteal_add: 'pct', crit_add: 'pct',
  critDmg_add: 'flat', dodge_add: 'pct', reflect: 'pct', reflect_add: 'pct',
  maxMana_add: 'flat', reroll_add: 'flat', executeThreshold: 'pct', onHitSlow: 'pct',
  revive_once: 'count', manaRegen_add: 'flat'
};

/* 把 effects 转成卡片/悬浮提示用的行：{ text(不含正负号, 由 UI 决定颜色与符号), positive, sign }
   返回的 text 只描述幅度，符号交给调用方渲染；sign=false 的行自带完整句式不参与前缀 */
RG.describeEffect = function (key, value) {
  const label = RG.EFFECT_LABEL[key] || key;
  if (key === 'revive_once') {
    return { text: '死亡时以 30% 生命复活一次', positive: true, sign: false };
  }
  if (key === 'executeThreshold') {
    return { text: '敌人生命低于 ' + Math.round(value * 100) + '% 直接斩杀', positive: true, sign: false };
  }
  if (key === 'onHitSlow') {
    return { text: '命中使敌人移速降低 ' + Math.round(value * 100) + '%，持续 1 秒', positive: true, sign: false };
  }
  if (key.indexOf('_mult') >= 0) {
    return { text: label + ' ' + Math.round(Math.abs(value - 1) * 100) + '%', positive: value >= 1, sign: true };
  }
  if (key === 'regen_add') {
    return { text: (value >= 0 ? '每秒回复 ' : '每秒流失 ') + Math.abs(value) + ' 生命', positive: value >= 0, sign: false };
  }
  if (RG.EFFECT_UNIT[key] === 'pct') {
    return { text: label + ' ' + Math.round(Math.abs(value) * 100) + '%', positive: value >= 0, sign: true };
  }
  return { text: label + ' ' + Math.abs(value), positive: value >= 0, sign: true };
};

/* 3 条奖励类型权重（7.1） */
RG.REWARD_TYPE_WEIGHT = { attr: 55, skill: 30, collectible: 15 };

/* ---------- 12. 音效（可选里程碑 M5） ---------- */
/* 全部音效由 Web Audio 程序化合成，不加载任何音频文件 */
RG.CFG.audio = {
  volume: 0.6,        // 主音量 0–1（首次启动默认值）
  muted: false,
  maxVoices: 16,      // 120ms 窗口内最多叠加的发声数
  lowHpBeat: 0.95     // 低血心跳间隔（秒）
};
