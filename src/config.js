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
  skillMaxLv: 15,         // 单个技能 / 被动等级上限
  skillGrowthEvery: 5,    // 每 5 级获得 1 项额外成长
  /* 波次成长：前 10 波温和，10 波后追加线性高压，避免深波被满构筑站撸 */
  enemyHpGrowth: 1.16,    // 每波 HP 增长
  enemyAtkGrowth: 1.11,   // 每波 攻击 增长
  enemyLateFromWave: 10,  // 从第 11 波开始追加后期系数
  enemyLateHpPerWave: 0.02,
  enemyLateAtkPerWave: 0.035,
  waveBaseCount: 10,      // 普通难度第 1 波基础数量（难度表会覆盖）
  waveCountPer: 1.9,      // 从第 2 波起每波追加数量
  waveCountCap: 48,       // 普通难度数量上限；各难度另有 countCap
  defenseK: 50,           // 减伤系数 K
  rarityWeights: { common: 60, rare: 28, epic: 10, legend: 2 },
  legendUnlockWave: 15,    // 所有传说藏品在第 15 波前权重为 0；第 15 波起进入池子
  boostDry: 0.5,          // boost = 1 + 0.5*dryStreak
  boostCurse: 0.08,       //            + 0.08*curseStacks
  curseThresholds: [3, 5, 7],
  /* 对局特性「诅咒侵蚀」：每层诅咒使受到伤害 +2%、生命回复效果 -2% */
  curseBurden: { damageTakenPerStack: 0.02, healingPerStack: 0.02 },
  rerolls: 3,
  skipGold: 30,
  shopInterval: 3,
  bossEvery: 5,
  bossExtraEvery: 25,     // 每 25 波，Boss 波额外 +1 只 Boss（兵种不重复）
  huntCountMult: 1.5,     // 精英狩猎：怪物总数 = 当前波普通怪数量 ×1.5
  huntStatMult: 1.5,      // 精英狩猎：所有怪物属性 ×1.5
  huntBossCount: 2,       // 精英狩猎至少 2 个 Boss
  huntEliteCount: 3,      // 精英狩猎 3 个精英
  /* Boss 击杀战利品：在额外三选一之外，再强制给一份随机藏品或诅咒 */
  bossDrop: { collectible: 60, curse: 40 },
  spawnInterval: 0.8,
  eliteFromWave: 4,
  eliteChanceBase: 0.008,   // 第 4 波起的普通怪精英概率
  eliteChancePerWave: 0.008, // 每多一波增加的概率
  eliteChanceMax: 0.15,     // 普通怪精英概率上限
  targetAcquireRange: 400,
  levelHpGain: 5,
  levelHealPct: 0.20,
  expPerWaveBonus: 0.15,
  curseEliteMult: 1.8,
  bossHpMult: 8,
  bossAtkMult: 2,
  /* Boss 技能：预警 → 生效 → 冷却，按距离在「冲撞 / 震地」之间轮换；血量阈值召唤援军并狂暴 */
  bossSkills: {
    firstDelay: 2.0,             // 出场后第一次放技能的延迟，留出接近时间
    charge: { telegraph: 0.7, cd: 7, speed: 720, dash: 420, mult: 1.3, knock: 26, width: 100 },
    slam: { telegraph: 0.9, cd: 8, radius: 220, mult: 1.5, knock: 34 },
    summon: { hpTriggers: [0.6, 0.3], count: 3, types: ['slime', 'bat', 'skeleton'] },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.7 }
  },
  goldPerKill: [2, 5],
  orbAttract: 180,
  hitStop: 0.04,
  lifestealFactor: 0.5, // 吸血只按“实际伤害 × 0.5 × 吸血属性”回复
  caps: { atkSpeed: 3, crit: 1, dodge: 0.6, moveSpeed: 400, moveSpeedMult: 1.30, atkPct: 1.0, maxHpPct: 0.8, lifesteal: 1, cdr: 0.6, regenPct: 0.02, drainPct: 0.01 },
  /* 属性池的波次缩放：只放大固定值，不放大百分比；移速固定值始终不放大。 */
  attrScaling: {
    atkHpPerWave: 0.06, atkHpCap: 2.2,
    slowPerWave: 0.03, slowCap: 1.6,
    lateFromWave: 10, lateWeightPerWave: 0.04, lateWeightCap: 1.6
  },
  playerRadius: 14,
  comboDecay: 2,
  critComboFull: 20,
  rageSplashAt: 50,
  rageSplashPct: 0.20,
  rageSplashRadius: 12,
  lowHpPulse: 0.3,
  enemyAttackInterval: 0.9,
  inviteGap: 1.4,

  /* 局外 / 波间事件：诅咒概率全部集中在这里，便于调参 */
  events: {
    bloodBase: 0.15,      // 血色祭坛第一次献祭的诅咒概率
    bloodStep: 0.15,      // 每次献祭后的增量
    bloodMax: 0.75,       // 概率上限
    stoneCurse: 0.30,     // 无名石碑升级技能时的诅咒概率
    caravanGoods: 3,      // 搁浅商队「杀死夺取」获得的藏品件数
    caravanPrice: {       // 货单原价：越稀有越贵，最低 500
      common: 500, rare: 800, epic: 1200, legend: 1800
    },
    caravanSellRate: 0.7  // 出售藏品时按原购买价的 70% 回收
  },

  /* 场景补给箱：静止不动，玩家站在范围内持续 5 秒开启，离开即重置 */
  crate: {
    initial: 4,         // 每局开局固定生成的箱子数量
    chance: 0.35,       // 第 2 波起，每波开场出现概率
    maxAlive: 6,        // 同屏最多同时存在（不低于开局 4 箱）
    openRange: 58,      // 玩家中心到箱心的开启范围（再加箱体半径）
    openTime: 5,        // 连续驻留秒数
    radius: 22,
    spawnMin: 220,      // 落点相对玩家的距离范围
    spawnMax: 520,
    despawnDist: 1500,  // 玩家走远后，超出这个距离的箱子在新波次开始时清除
    drop: { collectible: 70, curse: 30 }
  },

  /* 随机围墙：单片可击破，阻挡玩家/敌人移动与弹体 */
  wall: {
    hp: 120,             // 每片基础血量，较高，需要多次单体攻击
    hpPerWave: 0.02,     // 后续区域随波次缓慢增加
    pieceLen: 34,        // 单片长度
    thickness: 22,       // 墙体厚度
    straightMin: 3,      // 直线型最少片数
    straightMax: 5,      // 直线型最多片数
    lLegMin: 2,          // L 型每条腿最少片数
    lLegMax: 4,          // L 型每条腿最多片数
    lChance: 0.4,        // 生成 L 型的概率
    runCount: 6,         // 每局开局围绕出生点的墙群数量
    exploreCount: 2,     // 玩家进入新区域时补充的墙群数量
    spawnMin: 250,       // 墙群离出生点的最近距离
    spawnMax: 880,       // 墙群离出生点的最远距离
    exploreStep: 1500,   // 玩家跨过新的探索格后补充墙群
    safeRadius: 200,     // 出生点 / 玩家周围留白
    maxPieces: 70,       // 同屏墙片上限，防止探索时无限堆积
    pruneDist: 2100      // 离开玩家太远的墙片回收
  },

  /* 屏幕边缘关键目标指示：Boss / 宝箱离开视野时贴边显示小圆标 */
  edgeMarkers: {
    enabled: true,
    radius: 12,          // 宝箱圆标半径
    bossRadius: 14,      // Boss 圆标略大
    insetX: 18,          // 左右安全边距
    insetTop: 92,        // 顶部让开波次 / Boss 血条
    insetBottom: 60,     // 底部让开生命 / 资源条
    gap: 6,              // 多个圆标的最小间距
    max: 8               // 同屏最多绘制数量
  }
};

/* ---------- 2. 语义色板（13.1） ---------- */
RG.PAL = {
  hp: '#E5484D', mana: '#3B82F6', rage: '#F97316', combo: '#FACC15',
  exp: '#22C55E', gold: '#FBBF24',
  wall: '#8A7965', wallEdge: '#4B3F33', wallFlash: '#FDE68A',
  common: '#E5E7EB', rare: '#3B82F6', epic: '#A855F7', legend: '#F59E0B',
  curse: '#7F1D1D', curseEdge: '#450A0A',
  pos: '#22C55E', neg: '#E5484D',
  bg: '#0F1115', panel: '#1A1D24', text: '#F3F4F6', sub: '#9CA3AF'
};

/* ---------- 3. 稀有度 ---------- */
RG.RARITY = {
  common: { key: 'common', label: '普通', color: RG.PAL.common, weight: 60, rank: 0, glow: 0 },
  rare: { key: 'rare', label: '稀有', color: RG.PAL.rare, weight: 28, rank: 1, glow: 1 },
  epic: { key: 'epic', label: '史诗', color: RG.PAL.epic, weight: 10, rank: 2, glow: 2 },
  legend: { key: 'legend', label: '传说', color: RG.PAL.legend, weight: 2, rank: 3, glow: 3 }
};
RG.RARITY_ORDER = ['common', 'rare', 'epic', 'legend'];

/* ---------- 4.5 元素体系 ----------
 * 物理是中性伤害；火 / 冰 / 雷 / 毒参与克制与异常。
 * 敌人只登记一个弱点与一个抗性，命中弱点 x1.25，命中抗性 x0.75，其余 x1。
 * 元素状态：灼烧（火持续伤害）/ 霜缓（冰减速）/ 感电（雷易伤）/ 中毒（毒持续伤害）。 */
RG.ELEMENTS = {
  physical: { id: 'physical', name: '物理', icon: '刃', color: '#E5E7EB', neutral: true },
  fire: { id: 'fire', name: '火', icon: '火', color: '#F97316', status: '灼烧' },
  frost: { id: 'frost', name: '冰', icon: '冰', color: '#7DD3FC', status: '霜缓' },
  lightning: { id: 'lightning', name: '雷', icon: '雷', color: '#FACC15', status: '感电' },
  poison: { id: 'poison', name: '毒', icon: '毒', color: '#22C55E', status: '中毒' }
};
RG.ELEMENT_ORDER = ['fire', 'frost', 'lightning', 'poison'];
RG.ELEMENT_RULES = {
  weakness: 1.25,
  resist: 0.75,
  status: {
    fire: { burnPct: 0.30, burnDur: 3 },
    frost: { slowPct: 0.30, slowDur: 2 },
    lightning: { shockPct: 0.15, shockDur: 3 },
    poison: { poisonPct: 0.08, poisonDur: 5 }
  }
};
RG.elementMultiplier = function (target, element) {
  if (!target || !element || element === 'physical') return 1;
  if (target.weak === element) return RG.ELEMENT_RULES.weakness;
  if (target.resist === element) return RG.ELEMENT_RULES.resist;
  return 1;
};

/* ---------- 4. 职业模版（第 4 节） ---------- */
RG.CLASSES = {
  melee: {
    id: 'melee', name: '近战', role: '战士', color: RG.PAL.rage,
    hp: [90, 130], atk: [10, 15], defense: [6, 10],
    atkSpeed: 1.0, range: 78, moveSpeed: 135, crit: 0.05, critDmg: 1.5,
    resource: { type: 'rage', name: '怒气', max: 100, color: RG.PAL.rage },
    desc: '扇形 90° 挥砍，命中积攒怒气；怒气过半时攻击附带范围溅射。',
    tag: '前排 · 爆发 · 溅射'
  },
  archer: {
    id: 'archer', name: '弓箭', role: '游侠', color: RG.PAL.combo,
    hp: [70, 95], atk: [9, 14], defense: [3, 6],
    atkSpeed: 1.6, range: 520, moveSpeed: 158, crit: 0.10, critDmg: 1.5,
    resource: { type: 'combo', name: '连击', max: 20, color: RG.PAL.combo },
    desc: '高速直线箭矢，连击层数提升暴击；满层触发必暴击并清空。',
    tag: '远程 · 高频 · 暴击'
  },
  mage: {
    id: 'mage', name: '法师', role: '术士', color: RG.PAL.mana,
    hp: [55, 80], atk: [14, 20], defense: [2, 5],
    atkSpeed: 0.7, range: 440, moveSpeed: 139, crit: 0.05, critDmg: 1.5,
    resource: { type: 'mana', name: '法力', max: 100, color: RG.PAL.mana },
    desc: '弹体命中后小范围爆炸；法力低于 20 时技能伤害下降 30%。',
    tag: '远程 · 技能 · 控场'
  }
};

/* ---------- 难度：怪物初始数量、数量上限与基础属性倍率 ---------- */
RG.DIFFICULTIES = [
  { id: 'normal', name: '普通', baseCount: 10, countCap: 48, statMult: 1.0, color: '#5BD18B', desc: '标准开局，适合熟悉战斗与构筑' },
  { id: 'hard', name: '困难', baseCount: 15, countCap: 60, statMult: 1.25, color: '#E8C15A', desc: '更多敌人与更硬的属性，容错开始收紧' },
  { id: 'nightmare', name: '噩梦', baseCount: 20, countCap: 72, statMult: 1.5, color: '#F08A4B', desc: '高压怪群，走位与技能节奏都要跟上' },
  { id: 'hell', name: '地狱', baseCount: 30, countCap: 96, statMult: 2.0, color: '#E5484D', desc: '开局即怪潮，属性翻倍，只给硬核构筑' }
];

/* ---------- 5. 奖励池：属性强化 ---------- */
/* 每个稀有度 × 9 种属性，保证各稀有度池非空 */
/* 普通属性不提供吸血：吸血只作为藏品 / 诅咒的稀有增益或减益出现，续航改由「再生」承担 */
RG.ATTR_UPGRADES = (function () {
  const rows = [
    { key: 'maxHp_add', name: '强健体魄', icon: '体', unit: 'flat', tag: '生存' },
    { key: 'atk_add', name: '锐利之刃', icon: '刃', unit: 'flat', tag: '输出' },
    { key: 'defense_add', name: '铁壁', icon: '盾', unit: 'flat', tag: '抗压' },
    { key: 'crit_add', name: '锐眼', icon: '准', unit: 'pct', tag: '暴击' },
    { key: 'atkSpeed_add', name: '迅捷', icon: '速', unit: 'flat', tag: '攻速' },
    { key: 'regen_add', name: '再生', icon: '愈', unit: 'flat', tag: '续航' },
    { key: 'moveSpeed_add', name: '疾行', icon: '走', unit: 'flat', tag: '机动' },
    { key: 'cdr_add', name: '冷却缩减', icon: '冷', unit: 'pct', tag: '技能' },
    { key: 'skillLv_add', name: '技能精研', icon: '研', unit: 'flat', tag: '技能成长' }
  ];
  const values = {
    common: { maxHp_add: 9, atk_add: 2, defense_add: 1, crit_add: 0.03, atkSpeed_add: 0.08, regen_add: 0.5, moveSpeed_add: 3, cdr_add: 0.04, skillLv_add: 1 },
    rare: { maxHp_add: 15, atk_add: 4, defense_add: 2, crit_add: 0.06, atkSpeed_add: 0.15, regen_add: 1.0, moveSpeed_add: 5, cdr_add: 0.07, skillLv_add: 2 },
    epic: { maxHp_add: 24, atk_add: 7, defense_add: 4, crit_add: 0.10, atkSpeed_add: 0.24, regen_add: 1.6, moveSpeed_add: 8, cdr_add: 0.11, skillLv_add: 3 },
    legend: { maxHp_add: 36, atk_add: 11, defense_add: 7, crit_add: 0.15, atkSpeed_add: 0.34, regen_add: 2.4, moveSpeed_add: 12, cdr_add: 0.16, skillLv_add: 4 }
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

/* 第 10 波后加入的百分比属性卡：只覆盖攻击与最大生命，
   百分比在 player.js 中进入加法桶并走软上限，避免与藏品 / 被动连乘失控。 */
RG.ATTR_LATE_UPGRADES = (function () {
  const rows = [
    { key: 'atkPct_add', name: '破军之势', icon: '势', unit: 'pct', tag: '输出成长' },
    { key: 'maxHpPct_add', name: '巨人之躯', icon: '躯', unit: 'pct', tag: '生存成长' }
  ];
  const values = {
    common: { atkPct_add: 0.05, maxHpPct_add: 0.04 },
    rare: { atkPct_add: 0.08, maxHpPct_add: 0.06 },
    epic: { atkPct_add: 0.12, maxHpPct_add: 0.09 },
    legend: { atkPct_add: 0.16, maxHpPct_add: 0.12 }
  };
  const out = [];
  Object.keys(values).forEach(function (rar) {
    rows.forEach(function (r) {
      out.push({
        id: 'attr_' + r.key + '_' + rar, type: 'attr', name: r.name, icon: r.icon,
        rarity: rar, effects: (function () { const o = {}; o[r.key] = values[rar][r.key]; return o; })(),
        tag: r.tag, unit: r.unit, late: true, minWave: RG.CFG.attrScaling.lateFromWave
      });
    });
  });
  return out;
})();
/* 每职业 9 个主动 + 2 个被动；开局不自带任何主动技能，只保留普通攻击 */
RG.SKILLS = [
  /* 近战：群伤 / 控制 / 投掷 / 自伤爆发 / 生存被动 */
  { id: 'whirlwind', name: '旋风斩', icon: '旋', cls: 'melee', type: 'active', rarity: 'rare', cost: 30, cd: 6, mult: 1.8, desc: '消耗 30 怒气，对周围 120px 内所有敌人造成 180% 攻击伤害', tag: '近战 · 清场' },
  { id: 'shield_bash', name: '盾击', icon: '盾', cls: 'melee', type: 'active', rarity: 'common', cost: 20, cd: 4, mult: 1.5, desc: '前方扇形 120° 造成 150% 伤害并击退', tag: '近战 · 控制' },
  { id: 'war_cry', name: '战吼', icon: '吼', cls: 'melee', type: 'active', rarity: 'epic', cost: 40, cd: 10, mult: 0, buff: { atk_mult: 1.4, dur: 5 }, desc: '5 秒内攻击力 +40%', tag: '近战 · 增伤' },
  { id: 'axe_throw', name: '投掷战斧', icon: '斧', cls: 'melee', type: 'active', rarity: 'rare', cost: 25, cd: 5, mult: 1.6, desc: '向前掷出战斧，命中造成 160% 伤害', tag: '近战 · 远程' },
  { id: 'ground_slam', name: '裂地猛击', icon: '裂', cls: 'melee', type: 'active', rarity: 'epic', cost: 45, cd: 9, mult: 2.2, knock: 40, range: 240, desc: '前方 100° 冲击波，220% 伤害并大幅击退', tag: '近战 · 控场' },
  { id: 'blood_frenzy', name: '血怒', icon: '怒', cls: 'melee', type: 'active', rarity: 'rare', cost: 15, cd: 12, mult: 0, hpCost: 0.12, buff: { atk_mult: 1.7, dur: 6 }, desc: '消耗 12% 最大生命，6 秒内攻击力 ×1.7', tag: '近战 · 爆发' },
  { id: 'bull_charge', name: '野蛮冲撞', icon: '撞', cls: 'melee', type: 'active', rarity: 'epic', cost: 35, cd: 8, mult: 1.8, windup: 0.5, dash: 260, width: 90, knock: 45, desc: '0.5 秒前摇后向前冲撞 260px，造成 180% 伤害并击退', tag: '近战 · 突进' },
  { id: 'thorns', name: '荆棘护甲', icon: '荆', cls: 'melee', type: 'passive', rarity: 'common', effects: { reflect_add: 0.3 }, desc: '反弹 30% 受击伤害', tag: '坦克 · 反伤' },
  { id: 'iron_body', name: '铁躯', icon: '铁', cls: 'melee', type: 'passive', rarity: 'rare', effects: { defense_add: 8, maxHp_mult: 1.15 }, desc: '防御 +8，最大生命 ×1.15', tag: '坦克 · 生存' },
  { id: 'shield_block', name: '盾牌格挡', icon: '格', cls: 'melee', type: 'passive', rarity: 'rare', effects: { shieldBlock: 0.4, shieldArc: Math.PI / 3 }, desc: '正面 120° 扇形内受到的伤害降低 40%；侧身与背身不减', tag: '坦克 · 格挡' },
  {
    id: 'armor_breaker', name: '破甲重击', icon: '破', cls: 'melee', type: 'active', rarity: 'rare',
    cost: 30, cd: 7, mult: 1.7, armorBreak: 0.3, armorBreakDur: 4,
    desc: '消耗 30 怒气，前方 120° 造成 170% 伤害，使命中敌人防御 -30%，持续 4 秒',
    tag: '近战 · 破甲'
  },

  {
    id: 'blood_offering', name: '鲜血献祭', icon: '献', cls: 'melee', type: 'active', rarity: 'epic',
    cost: 0, cd: 15, mult: 0, hpCost: 0.18, rageGain: 50, buff: { atk_mult: 1.25, dur: 8 },
    desc: '消耗 18% 最大生命，立即获得 50 怒气，并在 8 秒内攻击力 +25%',
    tag: '近战 · 生命换怒气'
  },

  {
    id: 'execution_dash', name: '处决突进', icon: '决', cls: 'melee', type: 'active', rarity: 'legend',
    cost: 45, cd: 12, mult: 2.4, dash: 220, executeThreshold: 0.2, knock: 30,
    desc: '消耗 45 怒气，向前突进 220px，对路径敌人造成 240% 伤害；对生命低于 20% 的敌人直接处决',
    tag: '近战 · 收割'
  },

  {
    id: 'battle_trance', name: '战斗恍惚', icon: '恍', cls: 'melee', type: 'passive', rarity: 'rare',
    effects: { lowHpAtk: 0.3, lowHpThreshold: 0.4 },
    desc: '生命低于 40% 时，攻击力 +30%',
    tag: '近战 · 逆境'
  },
  /* 弓箭：散射 / 穿透 / 位移 / 爆裂 / 箭雨 / 易伤 / 机动被动 */
  { id: 'multi_shot', name: '多重射击', icon: '多', cls: 'archer', type: 'active', rarity: 'rare', cost: 5, cd: 5, mult: 0.7, count: 5, desc: '消耗 5 层连击，一次射出 5 支扇形箭，每支 70% 伤害', tag: '弓箭 · 清场' },
  { id: 'pierce_arrow', name: '穿透箭', icon: '贯', cls: 'archer', type: 'active', rarity: 'common', cost: 3, cd: 3, mult: 1.5, pierce: true, desc: '射出穿透所有敌人的箭，150% 伤害', tag: '弓箭 · 直线' },
  { id: 'roll', name: '翻滚', icon: '滚', cls: 'archer', type: 'active', rarity: 'epic', cost: 3, cd: 5, dash: 200, iframe: 0.5, desc: '向移动方向冲刺 200px，0.5 秒无敌', tag: '弓箭 · 位移' },
  { id: 'explosive_arrow', name: '爆裂箭', icon: '爆', cls: 'archer', type: 'active', rarity: 'epic', cost: 6, cd: 6, mult: 1.5, splash: 85, desc: '命中后爆炸，150% 伤害并溅射 85px', tag: '弓箭 · 范围' },
  { id: 'arrow_rain', name: '箭雨', icon: '雨', cls: 'archer', type: 'active', rarity: 'rare', cost: 7, cd: 9, mult: 1.3, radius: 140, delay: 0.6, rainInterval: 0.2, desc: '在最近敌人头顶预警 0.6 秒后倾泻箭雨，140px 内 130% 伤害', tag: '弓箭 · 清场' },
  { id: 'hunter_mark', name: '猎手印记', icon: '印', cls: 'archer', type: 'active', rarity: 'rare', cost: 4, cd: 10, mult: 0, mark: 0.25, markDur: 6, desc: '标记最近敌人 6 秒，其受到伤害 +25%', tag: '弓箭 · 易伤' },
  { id: 'homing_arrow', name: '追猎箭', icon: '追', cls: 'archer', type: 'active', rarity: 'epic', cost: 6, cd: 9, mult: 0.9, hits: 5, desc: '射出一支高速追猎箭，首次从玩家攻击范围内选最近目标；命中后以命中目标为圆心、玩家攻击范围为半径继续选最近目标，连续命中至多 5 名不同敌人，每次 90% 伤害；升级可增加命中数与攻击范围', tag: '弓箭 · 自动追猎' },
  { id: 'eagle_eye', name: '鹰眼', icon: '鹰', cls: 'archer', type: 'passive', rarity: 'common', effects: { crit_add: 0.1, range_mult: 1.2 }, desc: '暴击率 +10%，射程 ×1.2', tag: '弓箭 · 精准' },
  { id: 'wind_step', name: '疾风步', icon: '风', cls: 'archer', type: 'passive', rarity: 'rare', effects: { moveSpeed_mult: 1.12, atkSpeed_add: 0.1 }, desc: '移速 ×1.12，攻速 +0.1', tag: '游侠 · 机动' },
  { id: 'double_shot', name: '双箭齐发', icon: '双', cls: 'archer', type: 'passive', rarity: 'rare', effects: { doubleShot: 0.25 }, desc: '普通攻击有 25% 概率额外射出一支同方向箭，第二支独立暴击', tag: '弓箭 · 连射' },
  {
    id: 'poison_arrow', name: '毒液箭', icon: '毒', cls: 'archer', type: 'active', rarity: 'rare',
    cost: 2, cd: 6, mult: 1.1, poison: 0.08, poisonDur: 5,
    desc: '消耗 2 层连击，射出毒箭造成 110% 伤害，并使目标每秒损失 8% 攻击力的生命，持续 5 秒',
    tag: '弓箭 · 持续伤害'
  },

  {
    id: 'trap_shot', name: '陷阱射击', icon: '陷', cls: 'archer', type: 'active', rarity: 'epic',
    cost: 3, cd: 8, mult: 0.8, trapRadius: 90, trapDur: 6, slow: 0.4,
    desc: '消耗 3 层连击，在目标位置布置陷阱，6 秒内敌人进入则受到 80% 伤害并减速 40%',
    tag: '弓箭 · 预判控场'
  },

  {
    id: 'storm_volley', name: '风暴齐射', icon: '暴', cls: 'archer', type: 'active', rarity: 'legend',
    cost: 5, cd: 14, mult: 0.9, count: 8, spread: Math.PI / 2, pierce: true,
    desc: '消耗 5 层连击，向扇形区域射出 8 支穿透箭，每支 90% 伤害',
    tag: '弓箭 · 清场'
  },

  {
    id: 'predator_instinct', name: '掠食本能', icon: '掠', cls: 'archer', type: 'passive', rarity: 'rare',
    effects: { killAtkSpeed: 0.05, killAtkDuration: 4, killStackMax: 5 },
    desc: '每次击杀后攻速 +5%，持续 4 秒，最多叠加 5 层',
    tag: '弓箭 · 连杀'
  },
  /* 法师：爆炸 / 新星 / 位移 / 连锁 / 陨石 / 护盾 / 增伤被动 */
  { id: 'fireball', name: '火球术', icon: '火', cls: 'mage', type: 'active', rarity: 'rare', cost: 30, cd: 5, mult: 2.0, splash: 60, desc: '发射火球，命中后爆炸，200% 伤害并溅射 60px', tag: '法师 · 范围' },
  { id: 'frost_nova', name: '冰霜新星', icon: '冰', cls: 'mage', type: 'active', rarity: 'common', cost: 25, cd: 6, mult: 1.2, slow: 0.5, slowDur: 2, radius: 150, desc: '周围 150px 内敌人 120% 伤害并减速 50% 持续 2 秒', tag: '法师 · 控场' },
  { id: 'blink', name: '闪现', icon: '闪', cls: 'mage', type: 'active', rarity: 'epic', cost: 20, cd: 4, dash: 180, iframe: 1.0, desc: '瞬移 180px，并获得 1 秒无敌', tag: '法师 · 位移' },
  { id: 'chain_lightning', name: '连锁闪电', icon: '雷', cls: 'mage', type: 'active', rarity: 'epic', cost: 40, cd: 8, mult: 1.6, chains: 4, range: 300, desc: '闪电在最多 4 个敌人间跳跃，每跳递减 20%', tag: '法师 · 连锁' },
  { id: 'meteor', name: '陨石术', icon: '陨', cls: 'mage', type: 'active', rarity: 'epic', cost: 55, cd: 12, mult: 2.4, radius: 150, delay: 0.75, desc: '在最近敌人头顶预警 0.75 秒后陨石砸落，150px 内 240% 伤害', tag: '法师 · 爆发' },
  { id: 'mana_shield', name: '法力护盾', icon: '护', cls: 'mage', type: 'active', rarity: 'rare', cost: 35, cd: 10, mult: 0, guard: { pct: 0.4, dur: 6 }, desc: '展开护盾，6 秒内受到的伤害 -40%', tag: '法师 · 生存' },
  { id: 'comet', name: '环绕彗星', icon: '彗', cls: 'mage', type: 'active', rarity: 'epic', cost: 45, cd: 14, mult: 0.8, dur: 10, tick: 0.8, radius: 260, desc: '召唤彗星环绕自身 10 秒，每 0.8 秒自动轰击 260px 内最近敌人（80% 伤害）', tag: '法师 · 召唤' },
  { id: 'wave_bolt', name: '波动魔弹', icon: '波', cls: 'mage', type: 'active', rarity: 'rare', cost: 25, cd: 6, mult: 1.6, count: 1, pierce: 2, desc: '射出一枚沿正弦曲线飞行的奥术弹，可穿透 2 个目标', tag: '法师 · 曲线弹道' },
  { id: 'arcane_boomerang', name: '回旋符文', icon: '回', cls: 'mage', type: 'active', rarity: 'epic', cost: 35, cd: 8, mult: 2.0, range: 340, desc: '符文飞出后沿贝塞尔弧线回到当前位置，去程与回程各结算一次伤害', tag: '法师 · 回旋弹道' },
  { id: 'arcane_mastery', name: '奥术精通', icon: '奥', cls: 'mage', type: 'passive', rarity: 'common', effects: { skillDmg_mult: 1.25, maxMana_add: 20 }, desc: '技能伤害 ×1.25，最大法力 +20', tag: '法师 · 增伤' },
  { id: 'element_flow', name: '元素涌动', icon: '素', cls: 'mage', type: 'passive', rarity: 'rare', effects: { manaRegen_add: 3, skillDmg_mult: 1.1 }, desc: '每秒回复法力 +3，技能伤害 ×1.1', tag: '法师 · 续航' },
  { id: 'arcane_echo', name: '奥术回响', icon: '响', cls: 'mage', type: 'passive', rarity: 'rare', effects: { arcaneEcho: 2 }, desc: '每拾取一颗经验球回复 2 点法力，不超过法力上限', tag: '法师 · 回蓝' }
  , {
    id: 'arcane_surge', name: '奥术涌流', icon: '涌', cls: 'mage', type: 'active', rarity: 'rare',
    cost: 30, cd: 7, mult: 1.8, manaBurn: 0.2,
    desc: '消耗 30 法力，对前方直线敌人造成 180% 技能伤害，并燃烧其 20% 当前法力（对无法力敌人转为额外伤害）',
    tag: '法师 · 削蓝'
  },

  {
    id: 'time_freeze', name: '时间凝滞', icon: '凝', cls: 'mage', type: 'active', rarity: 'epic',
    cost: 45, cd: 14, mult: 0, radius: 180, freezeDur: 1.5,
    desc: '消耗 45 法力，冻结周围 180px 内敌人 1.5 秒；冻结期间敌人受到伤害 +15%',
    tag: '法师 · 强控'
  },

  {
    id: 'arcane_singularity', name: '奥术奇点', icon: '奇', cls: 'mage', type: 'active', rarity: 'legend',
    cost: 60, cd: 18, mult: 2.2, radius: 140, pullRadius: 620, pull: true, pullDur: 1.0,
    desc: '消耗 60 法力，在目标位置生成奇点，1 秒内将 620px 内所有敌人吸向中心（数量不限），随后对 140px 内造成 220% 伤害',
    tag: '法师 · 聚怪爆发'
  },

  {
    id: 'mana_feedback', name: '法力回馈', icon: '馈', cls: 'mage', type: 'passive', rarity: 'rare',
    effects: { manaOnSkillHit: 2, skillDmg_mult: 1.05 },
    desc: '技能命中敌人时回复 2 点法力，技能伤害 ×1.05',
    tag: '法师 · 续航'
  }
];

/* 技能额外成长：每升 1 级随机选一个可用维度 +1，单项最多 5 级。
 * count=数量 / range=范围 / duration=时长 / hits=命中次数（连锁、追踪、脉冲） */
RG.SKILL_ELEMENTS = {
  fireball: 'fire', meteor: 'fire', comet: 'fire', explosive_arrow: 'fire',
  frost_nova: 'frost', time_freeze: 'frost',
  chain_lightning: 'lightning', storm_volley: 'lightning',
  poison_arrow: 'poison', trap_shot: 'poison'
};
RG.elementOfSkill = function (def) {
  if (!def) return 'physical';
  return (def.element || RG.SKILL_ELEMENTS[def.id] || 'physical');
};

RG.SKILL_GROWTH = {
  whirlwind: ['range'],
  shield_bash: ['range'],
  war_cry: ['duration'],
  axe_throw: ['count', 'range'],
  ground_slam: ['range'],
  blood_frenzy: ['duration'],
  bull_charge: ['range'],
  multi_shot: ['count', 'range'],
  pierce_arrow: ['count'],
  roll: ['range', 'duration'],
  explosive_arrow: ['count', 'range'],
  arrow_rain: ['range', 'hits'],
  hunter_mark: ['duration', 'range'],
  homing_arrow: ['hits', 'range'],
  fireball: ['range', 'count'],
  frost_nova: ['range'],
  blink: ['range', 'duration'],
  chain_lightning: ['hits', 'range'],
  meteor: ['range', 'count'],
  mana_shield: ['duration'],
  comet: ['duration', 'range'],
  wave_bolt: ['count', 'range', 'hits'],
  arcane_boomerang: ['count', 'range']
};
RG.GROWTH_LABEL = { count: '数量', range: '范围', duration: '时长', hits: '命中次数' };
RG.GROWTH_MAX = 5;
/* ---------- 7. 收藏品表（第 8 节，56 件；v50 起全部为纯增益，另含故事藏品与合成藏品） ---------- */
RG.COLLECTIBLES = [
  {
    id: 'vamp_fang', name: '吸血鬼之牙', icon: '牙', rarity: 'epic',
    effects: { lifesteal_add: 0.04, regenPct_add: 0.008, maxHp_mult: 0.85 }, tag: '高攻速 / 近战',
    desc: '据说取自一位不愿死去的伯爵。牙根仍带着温热，握久了会听见有人在耳边劝你“再咬一口”。'
  },

  {
    id: 'glass_cannon', name: '玻璃大炮', icon: '炮', rarity: 'rare',
    effects: { atk_mult: 1.35, maxHp_mult: 0.80 }, tag: '爆发流',
    desc: '矮人工匠的失败品：威力惊人，但炮身薄如酒瓶。他临终前说：“反正你们人类也不爱惜自己。”'
  },

  {
    id: 'thorn_mail', name: '荆棘护甲', icon: '甲', rarity: 'rare',
    effects: { reflect: 0.5, defense_add: -3 }, tag: '坦克 / 反伤',
    desc: '从一片被诅咒的荆棘林里剥下来的。穿上它的人总说：疼是疼了点，但对面更疼。'
  },

  {
    id: 'greed_eye', name: '贪婪之瞳', icon: '瞳', rarity: 'common',
    effects: { gold_mult: 1.4, defense_add: -2 }, tag: '经济流',
    desc: '商队首领死后留下的右眼。它总盯着钱袋看，连带着让你也忘了躲刀。'
  },

  {
    id: 'swift_boots', name: '疾风之靴', icon: '靴', rarity: 'common',
    effects: { moveSpeed_mult: 1.10, defense_add: -1 }, tag: '走位流',
    desc: '鞋底刻着一行小字：“跑得快的人，不需要盔甲。”落款已被磨平。'
  },

  {
    id: 'berserk_heart', name: '狂战之心', icon: '心', rarity: 'epic',
    effects: { atk_mult: 1.5, crit_add: -0.05 }, tag: '高攻流',
    desc: '北境狂战士的心脏，泡在烈酒里仍会跳动。靠近它的人会莫名想吼一嗓子。'
  },

  {
    id: 'arcane_orb', name: '奥术宝珠', icon: '珠', rarity: 'rare',
    effects: { skillDmg_mult: 1.3, maxMana_add: -20 }, tag: '法师',
    desc: '学院优等生的毕业礼物。它很聪明，聪明到会自己抽走你的法力去“优化”法术。'
  },

  {
    id: 'longbow_string', name: '长弓弦', icon: '弦', rarity: 'rare',
    effects: { range_mult: 1.3, atkSpeed_mult: 0.9 }, tag: '弓箭',
    desc: '精灵游侠用月光搓成的弦。射得极远，但拉满一次要喘半天。'
  },

  {
    id: 'blood_pact', name: '血契石', icon: '契', rarity: 'legend',
    effects: { atk_mult: 1.8, regenPct_add: -0.006 }, tag: '极限输出',
    desc: '石面上有一道没写完的签名。据说每个签下它的人都觉得自己能控制代价。'
  },

  {
    id: 'phoenix_feather', name: '凤凰羽', icon: '羽', rarity: 'legend',
    effects: { revive_once: 1, atk_mult: 0.8 }, tag: '保命',
    desc: '余温尚存。它救不了凤凰，但愿意再救你一次——只是你此后挥刀会轻一些。'
  },

  {
    id: 'iron_will', name: '钢铁意志', icon: '毅', rarity: 'common',
    effects: { defense_add: 6, moveSpeed_mult: 0.9 }, tag: '坦克',
    desc: '老兵退役时留下的护心镜。镜面坑坑洼洼，每一道凹痕都写着“我没退”。'
  },

  {
    id: 'critical_lens', name: '暴击透镜', icon: '镜', rarity: 'epic',
    effects: { crit_add: 0.2, critDmg_add: -0.3 }, tag: '暴击流',
    desc: '炼金术士用它找矿脉，后来发现看人喉咙更准。缺点是看得太清楚，反而下不了重手。'
  },

  {
    id: 'vamp_ring', name: '吸血指环', icon: '戒', rarity: 'common',
    effects: { lifesteal_add: 0.02, regenPct_add: 0.005, maxHp_add: -10 }, tag: '续航',
    desc: '当铺里最常见的赃物。戴着它，你会慢慢觉得别人的血比自己的暖。'
  },

  {
    id: 'storm_charm', name: '风暴护符', icon: '符', rarity: 'rare',
    effects: { atkSpeed_mult: 1.2, range_mult: 0.85 }, tag: '攻速流',
    desc: '水手求来的护身符。它让手快如闪电，也让眼睛只看得见眼前三尺。'
  },

  {
    id: 'stone_skin', name: '石肤', icon: '石', rarity: 'epic',
    effects: { defense_add: 10, atkSpeed_mult: 0.85 }, tag: '坦克',
    desc: '石化巨人的一片表皮。贴上去很安心，代价是你也开始像石头一样慢。'
  },

  {
    id: 'mana_crystal', name: '法力水晶', icon: '晶', rarity: 'common',
    effects: { maxMana_add: 30, atk_mult: 0.95 }, tag: '法师',
    desc: '矿洞里最常见的蓝色结晶。法师们拿它当电池，战士拿它当镇纸。'
  },

  {
    id: 'executioner', name: '处刑者', icon: '刑', rarity: 'legend',
    effects: { executeThreshold: 0.15, atk_mult: 0.9 }, tag: '收割',
    desc: '断头台上一片没擦干净的刃。它不挑主人，只挑残血的人。'
  },

  {
    id: 'lucky_coin', name: '幸运币', icon: '币', rarity: 'common',
    effects: { reroll_add: 1, maxHp_add: -15 }, tag: '运营',
    desc: '正面刻“再来一次”，背面刻“最后一次”。赌徒都说它灵，只是没人活到验证。'
  },

  {
    id: 'shadow_cloak', name: '影披风', icon: '影', rarity: 'rare',
    effects: { dodge_add: 0.15, maxHp_mult: 0.9 }, tag: '闪避流',
    desc: '盗贼公会的入门礼。披上它，你变轻了，也变薄了。'
  },

  {
    id: 'frost_heart', name: '冰霜之心', icon: '霜', rarity: 'epic',
    effects: { onHitSlow: 0.3, atkSpeed_mult: 0.9 }, tag: '控场',
    desc: '从永冻湖底捞上来的心脏，仍在缓慢结冰。靠近它的人动作会变慢，敌人也是。'
  },

  {
    id: 'curse_crown', name: '咒力王冠', icon: '冠', rarity: 'epic',
    effects: { atkPerCurseCurve: 0.10 }, tag: '诅咒流 · 攻击曲线',
    desc: '一顶镶满黑宝石的旧王冠。每颗宝石都对应一条诅咒，戴得越久，越舍不得摘。'
  },

  {
    id: 'purge_tear', name: '净化之泪', icon: '泪', rarity: 'rare',
    effects: { cleanseHealPct: 0.10 }, tag: '净化流 · 续航',
    desc: '圣女在净化瘟疫时落下的最后一滴泪。它洗不掉诅咒，但能让你缓一口气。'
  },

  {
    id: 'cursed_purse', name: '厄运钱袋', icon: '袋', rarity: 'rare',
    effects: { goldPerCurse: 40, maxHpPerCurse: 10 }, tag: '诅咒流 · 经济',
    desc: '袋口缝着九枚不同教派的封印。每解开一枚，钱袋就鼓一点，你的脸色就白一点。'
  },

  {
    id: 'curse_veil', name: '无咒面纱', icon: '纱', rarity: 'legend',
    effects: { curseVeil: 1 }, tag: '传说 · 无视所有诅咒负面',
    gate: { minWave: 15, source: 'boss' },
    desc: '织入面纱的是一段“未发生的诅咒”。戴上它，诅咒仍在，只是不再碰你。'
  },

  {
    id: 'broken_watch', name: '破碎的怀表', icon: '表', rarity: 'common',
    effects: {}, storyOnly: true, unique: true, tag: '故事藏品',
    desc: '表盖裂了一道细缝，指针停在 3:17，再也没有动过。把它贴在耳边，能听见两声滴答：一声来自表里，另一声像是从很远的地方应答。表壳内侧刻着半句话——“另一半在……”。'
  },
  {
    id: 'fate_rebirth', name: '崭新命运', icon: '新', rarity: 'legend',
    effects: { clearCollectibles: 1 }, tag: '传说 · 清空诅咒与其他藏品 / 回满生命 / 与怀表合成',
    gate: { minWave: 15, source: 'boss' },
    desc: '一张还没有写过任何命运的白纸。入手时，所有诅咒与其他藏品都会被抹去，生命回到满值；若你随身带着一块破碎的怀表，它会与白纸拼成另一种命运。'
  },
  {
    id: 'fate_reversal', name: '命运翻转', icon: '逆', rarity: 'legend',
    effects: { curseBless: 1 }, fusedOnly: true, tag: '传说 · 翻转所有诅咒负面',
    desc: '白纸与破碎的怀表拼合后的完整命运。表盘上不再是指针，而是一圈倒着走的刻度；自此以后，你身上每一条诅咒的负面都会被翻成收益。'
  },
  {
    id: 'butcher_cleaver', name: '屠夫砍刀', icon: '刀', rarity: 'common',
    effects: { atk_mult: 1.15, atkSpeed_mult: 0.92 }, tag: '近战 / 重击',
    desc: '肉铺老板的传家刀，刀背厚得能当砧板。他说：“切肉和切人，区别只是顾客会不会还价。”'
  },

  {
    id: 'hunter_trap', name: '猎手夹', icon: '夹', rarity: 'rare',
    effects: { onHitSlow: 0.2, damageTaken_mult: 1.08 }, tag: '控场 / 风险',
    desc: '老猎人的备用夹，锈得厉害。它夹住过狼、熊和三个偷猎者，最后一个至今没人找到。'
  },

  {
    id: 'scholar_notes', name: '学者手记', icon: '记', rarity: 'common',
    effects: { exp_mult: 1.2, maxMana_add: -10 }, tag: '成长 / 法师',
    desc: '页边写满批注，最后一页只有一句：“我算错了，但来不及改。”'
  },

  {
    id: 'merchant_seal', name: '商队印章', icon: '印', rarity: 'rare',
    effects: { gold_mult: 1.25, reroll_add: 1, defense_add: -2 }, tag: '经济 / 运营',
    desc: '盖过它的人都说生意兴隆，只有印章自己记得：每一笔利润后面都跟着一具尸体。'
  },

  {
    id: 'duelist_glove', name: '决斗手套', icon: '套', rarity: 'rare',
    effects: { crit_add: 0.08, atkSpeed_mult: 1.1, maxHp_add: -12 }, tag: '暴击 / 攻速',
    desc: '扔手套是决斗的开始。这只手套扔出去过十七次，捡回来的只有十六次。'
  },

  {
    id: 'bone_dice', name: '骨制骰子', icon: '骰', rarity: 'epic',
    effects: { crit_add: 0.12, dodge_add: 0.06, gold_mult: 0.9 }, tag: '赌徒 / 暴击',
    desc: '用不知名指骨磨成的骰子。掷出六点时它会笑，掷出一点时它笑得更大声。'
  },

  {
    id: 'thorn_rosary', name: '荆棘念珠', icon: '串', rarity: 'epic',
    effects: { reflect_add: 0.3, regenPct_add: -0.004, defense_add: 4 }, tag: '反伤 / 苦修',
    desc: '苦修士每念一遍就勒紧一颗。他们说疼痛让人清醒，清醒的人不容易死。'
  },

  {
    id: 'wind_bell', name: '风铃', icon: '铃', rarity: 'common',
    effects: { moveSpeed_mult: 1.06, dodge_add: 0.05, defense_add: -1 }, tag: '走位 / 闪避',
    desc: '挂在驿站檐角的小铃。风一响，赶路的人就忍不住加快脚步，哪怕前面是悬崖。'
  },

  {
    id: 'ember_flask', name: '余烬瓶', icon: '瓶', rarity: 'rare',
    effects: { skillDmg_mult: 1.2, maxMana_add: 15, regenPct_add: -0.002 }, tag: '法师 / 燃烧',
    desc: '瓶里封着一场没烧完的火。摇一摇，火苗会朝敌人方向歪头。'
  },

  {
    id: 'old_compass', name: '旧罗盘', icon: '盘', rarity: 'common',
    effects: { reroll_add: 1, moveSpeed_mult: 1.02, maxHp_add: -8 }, tag: '运营 / 探索',
    desc: '指针不指北，只指“有东西的地方”。前任主人说它从不出错，只是不保证那东西是宝箱。'
  },

  {
    id: 'cursed_lantern', name: '咒火提灯', icon: '灯', rarity: 'epic',
    effects: { atkPerCurse: 0.05, goldPerCurse: 15, maxMana_add: -10 }, tag: '诅咒流 · 混合',
    desc: '灯油是诅咒熬的。灯越亮，你身上的黑纹越明显，钱袋也越鼓。'
  },

  {
    id: 'purifier_flask', name: '净化瓶', icon: '净', rarity: 'rare',
    effects: { cleanseHealPct: 0.06, maxHp_add: 15, atk_mult: 0.95 }, tag: '净化流 · 生存',
    desc: '教堂圣水兑了半瓶井水。神父说心诚则灵，你尝了一口，觉得主要还是井水在起作用。'
  },

  {
    id: 'shadow_brand', name: '影烙印', icon: '烙', rarity: 'epic',
    effects: { dodge_add: 0.1, crit_add: 0.08, maxHp_mult: 0.92 }, tag: '闪避 / 暴击',
    desc: '烙在锁骨下的黑印，夜里会微微发烫。它提醒你：被影子盯上的人，跑得总比常人快。'
  },

  {
    id: 'war_drum', name: '战鼓皮', icon: '鼓', rarity: 'rare',
    effects: { atkSpeed_mult: 1.12, moveSpeed_mult: 1.04, defense_add: -3 }, tag: '攻速 / 机动',
    desc: '一小片绷紧的鼓皮，敲一下心跳就跟着加速。老兵说，鼓声一响，退路就没了。'
  },

  {
    id: 'soul_prism', name: '灵魂棱镜', icon: '棱', rarity: 'legend',
    effects: { skillDmg_mult: 1.4, executeThreshold: 0.08, maxHp_mult: 0.85 }, tag: '法师 / 收割',
    desc: '棱镜里封着七道没散干净的魂。它们轮流替你施法，也轮流提醒你：下一个可能就是你。'
  },
  {
    id: 'succubus_ring', name: '魅魔指环', icon: '魅', rarity: 'epic',
    effects: { lifesteal_add: 0.03, atk_mult: 1.12, maxHp_mult: 0.9 }, tag: '吸血 / 欲望',
    desc: '戒面是一张半闭的眼。戴上后，你会在敌人流血时感到一阵不合时宜的愉悦。'
  },

  {
    id: 'lust_choker', name: '欲望颈环', icon: '环', rarity: 'rare',
    effects: { atkSpeed_mult: 1.15, damageTaken_mult: 1.1 }, tag: '攻速 / 风险',
    desc: '皮革内侧刻着前任主人的名字，已被指甲划烂。它让你出手更快，也让伤口更疼。'
  },

  {
    id: 'bound_heart', name: '缚心锁', icon: '锁', rarity: 'epic',
    effects: { maxHp_add: 30, moveSpeed_mult: 0.9, crit_add: 0.06 }, tag: '生存 / 束缚',
    desc: '一把没有钥匙孔的心形锁，扣在胸口时能听见另一个人的心跳。你分不清那是谁的。'
  },

  {
    id: 'sinful_whip', name: '罪鞭', icon: '鞭', rarity: 'rare',
    effects: { atk_mult: 1.2, range_mult: 1.1, defense_add: -2 }, tag: '近战 / 距离',
    desc: '鞭梢嵌着细小的倒刺。挥动时它会自己找上最疼的地方，仿佛记得每一个旧主人。'
  },

  {
    id: 'virgin_veil', name: '初夜面纱', icon: '纱', rarity: 'legend',
    effects: { revive_once: 1, maxHp_mult: 0.88, dodge_add: 0.05 }, tag: '保命 / 禁忌',
    desc: '传说戴上它的人能骗过第一次死亡。面纱边缘有干涸的暗红，没人愿意细问来历。'
  },

  {
    id: 'incubus_horn', name: '梦魔之角', icon: '角', rarity: 'epic',
    effects: { skillDmg_mult: 1.25, maxMana_add: 20, regenPct_add: -0.004 }, tag: '法师 / 梦魇',
    desc: '角尖残留着别人梦里的温度。它让法术更锋利，也让你的睡眠越来越浅。'
  },

  {
    id: 'pleasure_chain', name: '极乐锁链', icon: '链', rarity: 'rare',
    effects: { atkSpeed_mult: 1.1, dodge_add: 0.08, maxHp_add: -12 }, tag: '攻速 / 闪避',
    desc: '链节上刻满看不懂的祷词。缠在手腕上时，疼痛和快感会同时变得迟钝。'
  },

  {
    id: 'blood_bride_dress', name: '血嫁衣', icon: '嫁', rarity: 'legend',
    effects: { atk_mult: 1.35, lifesteal_add: 0.03, maxHp_mult: 0.82 }, tag: '吸血 / 爆发',
    desc: '一件永远干不透的红色嫁衣。穿上它的人都说，婚礼进行到一半，新郎就不见了。'
  },
  {
    id: 'torn_letter', name: '残破家书', icon: '信', rarity: 'common',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '信纸边缘被火燎过，只剩半句“等打完这一仗，我就回来”。落款处的名字被水洇开了，看不清是谁。'
  },
  {
    id: 'empty_frame', name: '空白相框', icon: '框', rarity: 'common',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '相框里没有照片，只有一层反复擦拭留下的薄痕。背面刻着一行小字：别让她看见我现在的样子。'
  },
  {
    id: 'rusty_key', name: '无名钥匙', icon: '钥', rarity: 'rare',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '钥匙齿纹早就磨平了，挂在腰间会发出很轻的响。你总觉得它应该能打开某扇门，但一直没找到那扇门。'
  },
  {
    id: 'wax_doll', name: '蜡泪人偶', icon: '偶', rarity: 'rare',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '人偶的脸被烛泪盖住了一半，剩下的一半在笑。它的左手缺了一根小指，断口很旧，像是被人反复摩挲过。'
  },
  {
    id: 'unfinished_map', name: '未竟地图', icon: '图', rarity: 'epic',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '地图画到一半就停了，最后一笔停在海岸线外。角落里写着“此处之后，别信罗盘”。'
  },
  {
    id: 'forgotten_crown', name: '遗忘王冠', icon: '冠', rarity: 'legend',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '王冠内侧刻着十几个被凿掉的名字。戴着它的人不会变强，只会偶尔梦见一座没有门的宫殿。'
  }
];

/* ---------- 8. 诅咒表（第 9 节） ----------
 * v50：诅咒只保留负面效果，旧数据中的正向诱饵在 player.baseCurseEffects 中统一过滤。
 * Boss 专属诅咒带 bossOnly 标记，只由对应 Boss 击败后掉落，不进入随机诅咒池。 */
RG.CURSES = [
  {
    id: 'blood_oath', name: '诅咒·血誓', icon: '咒', rarity: 'curse',
    neg: '最大生命 -25%', pos: '攻击力 +20%',
    effects: { maxHp_mult: 0.75, atk_mult: 1.2 }
  },
  {
    id: 'glass_body', name: '诅咒·反噬', icon: '咒', rarity: 'curse',
    neg: '受到伤害 +30%', pos: '暴击率 +12%',
    effects: { damageTaken_mult: 1.3, crit_add: 0.12 }
  },
  {
    id: 'greedy_gaze', name: '诅咒·贪婪', icon: '咒', rarity: 'curse',
    neg: '防御 -6 · 最大生命 -8%', pos: '金币与经验 +15%',
    effects: { defense_add: -6, maxHp_mult: 0.92, gold_mult: 1.15, exp_mult: 1.15 }
  },
  {
    id: 'broken_charm', name: '诅咒·流血', icon: '咒', rarity: 'curse',
    neg: '每秒流失 0.8% 最大生命 · 最大生命 -10%', pos: '反弹 25% 受击伤害',
    effects: { regenPct_add: -0.008, maxHp_mult: 0.9, reflect_add: 0.25 }
  },
  {
    id: 'slow_curse', name: '诅咒·迟滞', icon: '咒', rarity: 'curse',
    neg: '攻速 -25% · 移速 -10%', pos: '防御力 +15%',
    effects: { atkSpeed_mult: 0.75, moveSpeed_mult: 0.9, defense_mult: 1.15 }
  },
  {
    id: 'blind_rage', name: '诅咒·残暴', icon: '咒', rarity: 'curse',
    neg: '射程 -30% · 暴击率 -5%', pos: '暴击伤害 +35%',
    effects: { range_mult: 0.7, crit_add: -0.05, critDmg_add: 0.35 }
  },
  {
    id: 'hollow_bones', name: '诅咒·虚无', icon: '咒', rarity: 'curse',
    neg: '最大生命 -15% · 每秒流失 0.3% 最大生命', pos: '闪避 +8%',
    effects: { maxHp_mult: 0.85, regenPct_add: -0.003, dodge_add: 0.08 }
  },
  {
    id: 'mana_burn', name: '诅咒·枯萎', icon: '咒', rarity: 'curse',
    neg: '冷却缩减 -8% · 攻击力 -10% · 每秒法力 -5', pos: '技能伤害 +20%',
    effects: { cdr_add: -0.08, atk_mult: 0.9, manaRegen_add: -5, skillDmg_mult: 1.2 }
  },
  {
    id: 'caravan_doom', name: '诅咒·饥荒', icon: '祸', rarity: 'curse',
    neg: '最大生命 -15% · 攻击力 -15% · 移速 -15% · 金币 -30%', pos: '',
    effects: { maxHp_mult: 0.85, atk_mult: 0.85, moveSpeed_mult: 0.85, gold_mult: 0.7 }
  },
  {
    id: 'iron_shackle', name: '诅咒·铁镣', icon: '镣', rarity: 'curse',
    neg: '移速 -20% · 闪避 -8%', pos: '防御力 +20%',
    effects: { moveSpeed_mult: 0.8, dodge_add: -0.08, defense_mult: 1.2 },
    desc: '一副没钥匙的旧镣铐。戴上它，你走不快也躲不开，但刀砍上来会先崩个口。'
  },

  {
    id: 'wither_touch', name: '诅咒·枯手', icon: '枯', rarity: 'curse',
    neg: '攻击力 -12% · 每秒流失 0.4% 最大生命', pos: '技能伤害 +25%',
    effects: { atk_mult: 0.88, regenPct_add: -0.004, skillDmg_mult: 1.25 },
    desc: '一只从墓里伸出来的手，搭上肩膀就不肯松。它教你更狠的法术，也慢慢抽走你的热气。'
  },

  {
    id: 'blind_eye', name: '诅咒·盲眼', icon: '盲', rarity: 'curse',
    neg: '射程 -25% · 暴击率 -8%', pos: '暴击伤害 +40%',
    effects: { range_mult: 0.75, crit_add: -0.08, critDmg_add: 0.4 },
    desc: '眼前蒙上一层灰膜。你看不清远处，但一旦砍中，就砍得比谁都深。'
  },

  {
    id: 'hollow_chest', name: '诅咒·空膛', icon: '膛', rarity: 'curse',
    neg: '最大生命 -20% · 防御 -4', pos: '攻击速度 +18%',
    effects: { maxHp_mult: 0.8, defense_add: -4, atkSpeed_mult: 1.18 },
    desc: '胸腔里像被掏空了一块。你轻了，快了，也更容易被一阵风撂倒。'
  },

  {
    id: 'mana_rot', name: '诅咒·法蚀', icon: '蚀', rarity: 'curse',
    neg: '最大法力 -25 · 冷却缩减 -6%', pos: '技能伤害 +18% · 金币 +10%',
    effects: { maxMana_add: -25, cdr_add: -0.06, skillDmg_mult: 1.18, gold_mult: 1.1 },
    desc: '法力在经脉里发酸发臭。你放不出几招，但每一招都带着腐蚀的甜味。'
  },

  {
    id: 'greedy_hand', name: '诅咒·贪手', icon: '贪', rarity: 'curse',
    neg: '受到伤害 +20% · 移速 -10%', pos: '金币 +35% · 经验 +10%',
    effects: { damageTaken_mult: 1.2, moveSpeed_mult: 0.9, gold_mult: 1.35, exp_mult: 1.1 },
    desc: '手总比脑子先伸出去。钱是多了，可你也总站在最不该站的地方。'
  },

  {
    id: 'frost_vein', name: '诅咒·霜脉', icon: '霜', rarity: 'curse',
    neg: '攻速 -18% · 移速 -8%', pos: '命中减速 +25% · 防御 +8%',
    effects: { atkSpeed_mult: 0.82, moveSpeed_mult: 0.92, onHitSlow: 0.25, defense_add: 8 },
    desc: '血里结了细冰。你动作慢，但碰到你的人也会跟着僵住。'
  },

  {
    id: 'doom_bell', name: '诅咒·丧钟', icon: '钟', rarity: 'curse',
    neg: '最大生命 -12% · 攻击力 -10% · 金币 -20%', pos: '暴击伤害 +30%',
    effects: { maxHp_mult: 0.88, atk_mult: 0.9, gold_mult: 0.8, critDmg_add: 0.3 },
    desc: '耳边总有一声没敲完的钟。它压着你的命和钱，却在每次暴击时替你多喊一嗓子。'
  },

  {
    id: 'lust_curse', name: '诅咒·欲念', icon: '欲', rarity: 'curse',
    neg: '受到伤害 +18% · 移速 -8%', pos: '攻速 +20% · 吸血 +4%',
    effects: { damageTaken_mult: 1.18, moveSpeed_mult: 0.92, atkSpeed_mult: 1.2, lifesteal_add: 0.04 },
    desc: '皮肤下像有蚂蚁在爬。你出手越来越快，也越来越难从战斗里停下来。'
  },

  {
    id: 'pain_binding', name: '诅咒·痛缚', icon: '缚', rarity: 'curse',
    neg: '防御 -5 · 每秒流失 0.5% 最大生命', pos: '暴击率 +10% · 暴击伤害 +20%',
    effects: { defense_add: -5, regenPct_add: -0.005, crit_add: 0.1, critDmg_add: 0.2 },
    desc: '每一道伤都像被什么东西舔过。疼得越清楚，你下手越准。'
  },

  {
    id: 'hollow_womb', name: '诅咒·空巢', icon: '巢', rarity: 'curse',
    neg: '最大生命 -18% · 每秒法力 -3', pos: '技能伤害 +22% · 冷却缩减 +5%',
    effects: { maxHp_mult: 0.82, manaRegen_add: -3, skillDmg_mult: 1.22, cdr_add: 0.05 },
    desc: '腹部总有一阵空落落的凉意。它催你不断施法，像在填一个填不满的洞。'
  },

  {
    id: 'shame_brand', name: '诅咒·烙印', icon: '羞', rarity: 'curse',
    neg: '金币 -25% · 移速 -10%', pos: '闪避 +10% · 暴击伤害 +25%',
    effects: { gold_mult: 0.75, moveSpeed_mult: 0.9, dodge_add: 0.1, critDmg_add: 0.25 },
    desc: '烙印在看不见的地方。你总想躲，可一旦躲开，反击就格外狠。'
  },

  {
    id: 'nightmare_bond', name: '诅咒·梦契', icon: '梦', rarity: 'curse',
    neg: '最大法力 -20 · 受到伤害 +15%', pos: '技能伤害 +25% · 经验 +12%',
    effects: { maxMana_add: -20, damageTaken_mult: 1.15, skillDmg_mult: 1.25, exp_mult: 1.12 },
    desc: '梦里有人和你签了字。醒来后法力少了，可你记住的咒文比昨天多。'
  },

  {
    id: 'bleeding_vow', name: '诅咒·血婚誓', icon: '婚', rarity: 'curse',
    neg: '最大生命 -22% · 攻速 -10%', pos: '攻击力 +25% · 吸血 +5%',
    effects: { maxHp_mult: 0.78, atkSpeed_mult: 0.9, atk_mult: 1.25, lifesteal_add: 0.05 },
    desc: '誓词只有一句：“直到死亡把我们分开。”可死亡看起来并不打算守约。'
  },
  {
    id: 'blood_contract', name: '诅咒·血契', icon: '契', rarity: 'curse',
    neg: '每秒流失 0.8% 最大生命', pos: '',
    effects: { regenPct_add: -0.008 },
    desc: '血契石上那道没写完的签名终于渗出血来。你每走一步，都在替某个看不见的人偿还利息。'
  },
  {
    id: 'boss_heavy', name: '诅咒·重压', icon: '压', rarity: 'curse', bossOnly: true,
    neg: '攻速 -12% · 攻击力 -8%', pos: '',
    effects: { atkSpeed_mult: 0.88, atk_mult: 0.92 },
    desc: '重装统领倒下后，它的铁靴仍踩在你肩上。每次挥刀都比上一次更沉。'
  },
  {
    id: 'boss_slime', name: '诅咒·酸蚀', icon: '酸', rarity: 'curse', bossOnly: true,
    neg: '防御力 -15% · 受到伤害 +12%', pos: '',
    effects: { defense_mult: 0.85, damageTaken_mult: 1.12 },
    desc: '腐化粘液的酸还留在伤口边缘。它不疼，只是让你的盔甲一层层变薄。'
  },
  {
    id: 'boss_skeleton', name: '诅咒·骨枯', icon: '枯', rarity: 'curse', bossOnly: true,
    neg: '最大生命 -8% · 防御 -2', pos: '',
    effects: { maxHp_mult: 0.92, defense_add: -2 },
    desc: '白骨将军的骨粉落进你的血里。你仍站着，但身体里有一小块已经开始风化。'
  },
  {
    id: 'boss_archer', name: '诅咒·猎印', icon: '猎', rarity: 'curse', bossOnly: true,
    neg: '暴击率 -5% · 暴击伤害 -15%', pos: '',
    effects: { crit_add: -0.05, critDmg_add: -0.15 },
    desc: '猎场守望的最后一箭没有射穿你，只在你眉心留下一个记号。从那以后，你总差一点才能命中要害。'
  },
  {
    id: 'boss_bat', name: '诅咒·夜缚', icon: '夜', rarity: 'curse', bossOnly: true,
    neg: '移速 -12%', pos: '',
    effects: { moveSpeed_mult: 0.88 },
    desc: '夜翼母皇的尖啸钻进脚踝。你跑得越急，越觉得有什么东西从背后轻轻拽住你。'
  },
  {
    id: 'boss_mage', name: '诅咒·奥蚀', icon: '蚀', rarity: 'curse', bossOnly: true,
    neg: '技能伤害 -15%', pos: '',
    effects: { skillDmg_mult: 0.85 },
    desc: '奥术畸体的相位残响缠上你的法术。咒文仍能念完，只是每一道术式都比原来暗一截。'
  }
];

/* Boss 专属诅咒：击败对应 Boss 后强制叠加一层，不进入随机诅咒池。
 * 重装 / 史莱姆 / 骷髅 / 弓箭 / 蝙蝠 / 奥术，每种 Boss 一条。 */
RG.BOSS_CURSES = {
  heavy: 'boss_heavy',
  slime: 'boss_slime',
  skeleton: 'boss_skeleton',
  archer: 'boss_archer',
  bat: 'boss_bat',
  mage: 'boss_mage'
};

/* 藏品附带诅咒：获得藏品时同步获得对应诅咒；诅咒本身仍走统一诅咒结算。 */
RG.COLLECTIBLE_BOUND_CURSES = {
  blood_pact: 'blood_contract',
  glass_cannon: 'glass_body',
  greed_eye: 'greedy_gaze',
  berserk_heart: 'blind_rage',
  arcane_orb: 'mana_burn',
  longbow_string: 'blind_eye',
  iron_will: 'iron_shackle',
  frost_heart: 'frost_vein',
  merchant_seal: 'caravan_doom',
  blood_bride_dress: 'bleeding_vow'
};
RG.COLLECTIBLES.forEach(function (c) {
  if (RG.COLLECTIBLE_BOUND_CURSES[c.id]) c.grantCurse = RG.COLLECTIBLE_BOUND_CURSES[c.id];
});

/* ---------- 9. 敌人与词缀（第 11 节） ---------- */
RG.ENEMIES = {
  slime: { type: 'slime', name: '史莱姆', hp: 30, atk: 5, speed: 70, exp: 4, radius: 16, color: '#7DD3FC', shape: 'slime', ai: 'chase', weak: 'fire', resist: 'poison' },
  bat: { type: 'bat', name: '蝙蝠', hp: 18, atk: 4, speed: 170, exp: 3, radius: 12, color: '#C4B5FD', shape: 'bat', ai: 'weave', weak: 'lightning', resist: 'poison' },
  skeleton: { type: 'skeleton', name: '骷髅兵', hp: 45, atk: 8, speed: 90, exp: 6, radius: 15, color: '#E5E7EB', shape: 'bone', ai: 'chase', weak: 'fire', resist: 'poison' },
  archer: { type: 'archer', name: '弓箭手', hp: 28, atk: 7, speed: 80, exp: 7, radius: 14, color: '#FACC15', shape: 'archer', ai: 'kite', keep: 250, weak: 'lightning', resist: 'poison' },
  mage: { type: 'mage', name: '法师怪', hp: 25, atk: 10, speed: 65, exp: 8, radius: 14, color: '#A855F7', shape: 'cast', ai: 'kite', keep: 300, castCd: 2, weak: 'poison', resist: 'fire' },
  heavy: { type: 'heavy', name: '重装兵', hp: 90, atk: 12, speed: 55, exp: 12, radius: 24, color: '#F97316', shape: 'heavy', ai: 'chase', defense: 15, weak: 'lightning', resist: 'fire' },
  /* 猎场守望专属猎犬：只作为 Boss 召唤物，不进入普通波次解锁池 */
  hound: { type: 'hound', name: '猎犬', hp: 38, atk: 8, speed: 155, exp: 5, radius: 15, color: '#D6A56A', shape: 'hound', ai: 'chase', weak: 'frost', resist: 'poison' },
  /* 重装统领专属召唤物：沿用 heavy 轮廓，不进入普通波次解锁池 */
  shieldman: { type: 'heavy', name: '盾兵', hp: 70, atk: 7, speed: 45, exp: 5, radius: 18, color: '#FDBA74', shape: 'heavy', ai: 'chase', defense: 20, weak: 'lightning', resist: 'fire' }
};
/* 商队守卫：事件专属精英，1 重装 / 2 弓箭 / 1 法师；
 * 每名守卫只带 1 个可预警技能，血量与攻击均高于普通同类。 */
RG.CARAVAN_GUARDS = {
  heavy: {
    name: '商队重装', color: '#FB923C', hpMult: 3.6, atkMult: 1.6, defense: 12,
    radius: 32, speed: 70, expMult: 1.8, firstDelay: 1.1,
    skillIds: ['ram'],
    skills: {
      ram: {
        kind: 'charge', warn: 'line', label: '战车冲撞', telegraph: 0.5, cd: 4.5,
        speed: 620, dash: 300, mult: 1.45, knock: 26, width: 86, rangePref: 'far'
      }
    },
    summon: { hpTriggers: [] },
    enrage: { hp: 0, cdScale: 1, attackScale: 1 }
  },
  archer: {
    name: '商队弓手', color: '#FBBF24', hpMult: 3.0, atkMult: 1.45, defense: 5,
    radius: 19, speed: 94, expMult: 1.6, keep: 260, firstDelay: 0.9,
    skillIds: ['snipe'],
    skills: {
      snipe: {
        kind: 'snipe', warn: 'line', label: '穿云箭', telegraph: 0.55, cd: 3.2,
        length: 640, width: 30, mult: 1.5, rangePref: 'far'
      }
    },
    summon: { hpTriggers: [] },
    enrage: { hp: 0, cdScale: 1, attackScale: 1 }
  },
  mage: {
    name: '商队法师', color: '#C084FC', hpMult: 2.8, atkMult: 1.45, defense: 4,
    radius: 19, speed: 78, expMult: 1.6, keep: 280, firstDelay: 1.0,
    skillIds: ['nova'],
    skills: {
      nova: {
        kind: 'blink', warn: 'targetCircle', label: '奥术新星', telegraph: 1.2, cd: 5.2,
        radius: 115, mult: 1.5, knock: 18, rangePref: 'near'
      }
    },
    summon: { hpTriggers: [] },
    enrage: { hp: 0, cdScale: 1, attackScale: 1 }
  }
};
/* 波次解锁顺序 */
RG.ENEMY_UNLOCK = [
  null,
  ['slime'], ['slime', 'bat'], ['slime', 'bat', 'skeleton'],
  ['slime', 'bat', 'skeleton', 'archer'],
  ['slime', 'bat', 'skeleton', 'archer', 'mage'],
  ['slime', 'bat', 'skeleton', 'archer', 'mage', 'heavy']
];

/* ---------- 9.5 Boss 原型：每种敌人都有自己的 Boss 形态与专属技能 ----------
 * 普通波次仍用 RG.ENEMIES；Boss 波按 RG.BOSS_ORDER 轮换，保留原敌人轮廓，
 * 但替换名字、放大体型，并叠加更高的生命 / 攻击 / 防御与独立技能组。
 * skills[*].kind 决定 enemy.js 的状态机分支；warn 决定 main.js 的预警画法。 */
RG.BOSS_ORDER = ['heavy', 'slime', 'bat', 'skeleton', 'archer', 'mage'];
RG.BOSSES = {
  heavy: {
    type: 'heavy', name: '重装统领', title: '钢铁碾压者', color: '#FB923C',
    hpMult: 8, atkMult: 2.0, defense: 18, radius: 48, speed: 60, expMult: 1.5,
    firstDelay: 2.0,
    skillIds: ['charge', 'slam', 'gravity_chain', 'iron_wall'],
    utility: 'iron_wall',
    skills: {
      charge: {
        kind: 'charge', warn: 'line', label: '重装冲撞', telegraph: 0.7, cd: 7,
        speed: 720, dash: 420, mult: 1.3, knock: 26, width: 100, rangePref: 'far',
        /* trail 生成连续裂痕：每 0.12 秒留下一个减速区，封住冲锋路线 */
        trail: { kind: 'zone', radius: 70, dur: 2, mult: 0.4, slow: 0.3, interval: 0.12 }
      },
      slam: {
        kind: 'slam', warn: 'circle', label: '三段震地', telegraph: 0.9, cd: 8,
        radius: 220, mult: 1.5, knock: 34, rangePref: 'near',
        /* 三段依次生效：中心圆 -> 内环 -> 外环，必须持续移动 */
        pulses: [
          { delay: 0.0, kind: 'circle', radius: 220, mult: 1.5, knock: 34, shake: 10 },
          { delay: 0.5, kind: 'ring', inner: 120, outer: 260, mult: 0.8, knock: 20, shake: 7 },
          { delay: 1.0, kind: 'ring', inner: 180, outer: 320, mult: 0.8, knock: 20, shake: 7 }
        ]
      },
      gravity_chain: {
        kind: 'gravity', warn: 'line', label: '重力锁链', telegraph: 0.85, cd: 9,
        length: 560, width: 78, mult: 1.15, pull: 150, lineLock: true, rangePref: 'mid',
        /* 命中后把玩家往 Boss 方向拽，并施加重力压制：
           攻速 / 移速各 -25%，暴击率 -10 个百分点，持续 5 秒。
           锁链是可躲的直线技能，逼玩家在拉扯时横移，而不是无脑绕圈。 */
        debuff: { duration: 5, attackSpeedPct: 0.25, moveSpeedPct: 0.25, critFlat: 0.10 }
      },
      iron_wall: {
        kind: 'guard', warn: 'circle', label: '铁壁架盾', telegraph: 0.4, cd: 12,
        dur: 3, frontArc: Math.PI, frontReduction: 0.8, radius: 160, rangePref: 'mid',
        /* 正面减伤；累计打掉 22% 最大生命即破盾，鼓励绕后或爆发 */
        breakDamagePct: 0.22
      }
    },
    summon: {
      hpTriggers: [0.6, 0.3], count: 3, types: ['shieldman'], summonRadius: 120,
      link: { bossDamageReduction: 0.25, onAllDead: { stagger: 2.0 } }
    },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.7 }
  },
  slime: {
    type: 'slime', name: '腐化粘液', title: '分裂与酸蚀', color: '#7DD3FC',
    hpMult: 8.5, atkMult: 1.9, defense: 7, radius: 48, speed: 52, expMult: 1.5,
    firstDelay: 2.0,
    skillIds: ['acid', 'leap', 'engulf'],
    utility: 'engulf',
    skills: {
      acid: {
        kind: 'acid', warn: 'multi', label: '酸液喷发', telegraph: 0.9, cd: 7.5,
        circles: 3, radius: 95, spread: 85, mult: 1.15, slow: 0.55, slowDur: 2.4,
        maxHits: 2, rangePref: 'any',
        /* 每处喷发留下 6 秒酸池，持续伤害并减速 */
        pool: { radius: 82, dur: 6, mult: 0.22, slow: 0.45, tick: 0.5 }
      },
      leap: {
        kind: 'leap', warn: 'targetCircle', label: '黏液跃击', telegraph: 0.8, cd: 7,
        radius: 155, mult: 1.6, knock: 32, rangePref: 'far',
        /* 落地分裂 2 只小型史莱姆，血量与伤害均低于本体 */
        spawnOnLand: { count: 2, types: ['slime'], hpPct: 0.35, damagePct: 0.45, radius: 110 }
      },
      engulf: {
        kind: 'engulf', warn: 'targetCircle', label: '酸液吸附', telegraph: 0.55, cd: 10,
        radius: 150, mult: 0.32, tick: 0.45, dur: 2.4, pullSpeed: 110,
        breakMove: 110, breakDamagePct: 0.12, slow: 0.5, rangePref: 'near'
      }
    },
    /* 50% 强制分裂一次；30% 召唤半血分身；其后再无强制分裂 */
    phaseSplit: { hp: 0.5, count: 2, hpPct: 0.45, damagePct: 0.7, radius: 120, once: true, shareCd: 1.2 },
    summon: {
      hpTriggers: [0.3], count: 2, types: ['slime'], summonRadius: 110,
      copy: { hpPct: 0.5, damagePct: 0.75, radiusScale: 0.85 }
    },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.7 }
  },
  bat: {
    type: 'bat', name: '夜翼母皇', title: '俯冲与尖啸', color: '#C4B5FD',
    hpMult: 7.5, atkMult: 2.0, defense: 5, radius: 46, speed: 88, expMult: 1.5,
    firstDelay: 1.8,
    skillIds: ['dive', 'screech', 'swarm'],
    utility: 'swarm',
    /* 常驻蝠群：围绕本体旋转的活体弹幕，接触才掉血 */
    swarm: { count: 6, radius: 92, rotateSpeed: 1.5, contactRadius: 14, contactMult: 0.25, tick: 0.5 },
    skills: {
      /* 原俯冲保留；升空后近战打不到，落地才恢复 */
      dive: {
        kind: 'charge', warn: 'line', label: '俯冲撕咬', telegraph: 0.55, cd: 6,
        speed: 860, dash: 380, mult: 1.35, knock: 22, width: 84,
        airTime: 0.45, rangePref: 'far'
      },
      /* 原尖啸改成环形音波：3 个缺口，站内圈或穿缺口免伤 */
      screech: {
        kind: 'ring', warn: 'ring', label: '环形音波', telegraph: 0.75, cd: 8,
        radius: 330, mult: 1.2, knock: 16, slow: 0.5, slowDur: 2,
        ring: { startRadius: 60, endRadius: 330, speed: 260, gapCount: 3, gapAngle: 0.5, mult: 1.2, knock: 16 },
        rangePref: 'near'
      },
      /* 原蝠群召唤改成音爆标记；旋转蝠群由 bossDef.swarm 常驻 */
      swarm: {
        kind: 'markburst', warn: 'targetCircle', label: '音爆标记', telegraph: 0.7, cd: 7,
        radius: 110, mult: 1.4, markDelay: 1.4, nodeHpPct: 0.05,
        rangePref: 'mid'
      }
    },
    summon: { hpTriggers: [0.6, 0.3], count: 4, types: ['bat'], summonRadius: 100 },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.7 }
  },
  skeleton: {
    type: 'skeleton', name: '白骨将军', title: '骨矢与死灵', color: '#E5E7EB',
    hpMult: 8.5, atkMult: 2.1, defense: 14, radius: 46, speed: 62, expMult: 1.6,
    firstDelay: 2.0,
    skillIds: ['bone_volley', 'bone_cage', 'raise'],
    utility: 'raise',
    /* 骨甲：3 层，每层先减伤再消耗独立护甲值；打空掉骨片 */
    boneArmor: { layers: 3, maxLayers: 4, drPerLayer: 0.10, plateHpPct: 0.14, shardDrop: 1 },
    skills: {
      /* 原骨矢齐射保留；新增地面骨刺，封走位 */
      bone_volley: {
        kind: 'volley', warn: 'cone', label: '骨矢齐射', telegraph: 0.65, cd: 7,
        count: 7, spread: 0.72, speed: 430, mult: 0.55, range: 460,
        path: 'sine', amp: 22, wavelength: 150,
        spike: { count: 3, spacing: 64, radius: 55, mult: 0.6, dur: 2.4, slow: 0.35, slowDur: 1.4 },
        rangePref: 'far'
      },
      /* 原牢笼保留；改成 3 根骨头，同时补 2 层骨甲 */
      bone_cage: {
        kind: 'cage', warn: 'targetCircle', label: '白骨牢笼', telegraph: 0.8, cd: 8,
        radius: 125, mult: 0.9, slow: 0.55, slowDur: 1.2, segments: 3, dur: 4.5,
        armor: { layers: 2, drPerLayer: 0.10, plateHpPct: 0.12, dur: 0, shardDrop: 1 },
        rangePref: 'near'
      },
      /* 原亡者起身保留；优先消耗尸体，无尸则自身强化；召唤物与骨甲联动 */
      raise: {
        kind: 'summon', warn: 'circle', label: '亡者起身', telegraph: 0.65, cd: 9,
        count: 3, types: ['skeleton'], summonRadius: 110,
        raiseFromCorpses: true, noCorpseBuff: { atkMult: 1.25, dur: 8 },
        armorLink: true, grantArmor: { layers: 1, drPerLayer: 0.10, plateHpPct: 0.12, dur: 0, shardDrop: 0 },
        link: { bossDamageReduction: 0.15, onAllDead: { stagger: 1.5 } },
        rangePref: 'any'
      }
    },
    summon: {
      hpTriggers: [0.6, 0.3], count: 3, types: ['skeleton'], summonRadius: 110,
      armorLink: true, link: { bossDamageReduction: 0.15, onAllDead: { stagger: 1.5 } }
    },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.7 }
  },
  archer: {
    type: 'archer', name: '猎场守望', title: '狙击与箭雨', color: '#FACC15',
    hpMult: 7.5, atkMult: 2.2, defense: 6, radius: 46, speed: 72, expMult: 1.6,
    firstDelay: 2.0,
    skillIds: ['snipe', 'arrow_rain', 'caltrops'],
    utility: 'caltrops',
    skills: {
      /* 原穿云狙击保留；红线锁定 + 可被伤害打断 + 箱子挡线；首次召唤猎犬 */
      snipe: {
        kind: 'snipe', warn: 'line', label: '穿云狙击', telegraph: 0.85, cd: 8,
        length: 900, width: 30, mult: 1.9, knock: 14,
        lineLock: true, interruptDamagePct: 0.12, blockedByCrate: true,
        houndLine: { count: 2, types: ['hound'], hpPct: 0.4, damagePct: 0.7, summonRadius: 90 },
        rangePref: 'far'
      },
      /* 原箭雨保留；落点从 30 扩到 150，逼玩家离开原位 */
      arrow_rain: {
        kind: 'rain', warn: 'multi', label: '猎场箭雨', telegraph: 1.1, cd: 9,
        circles: 5, radius: 75, spread: 150, mult: 0.45, maxHits: 2,
        expand: { startRadius: 30, endRadius: 150, growTime: 1.6 },
        rangePref: 'mid'
      },
      /* 原铁蒺藜保留；新增 3 个捕兽夹，踩中定身并让 Boss 加速追上来 */
      caltrops: {
        kind: 'caltrops', warn: 'targetCircle', label: '铁蒺藜', telegraph: 0.75, cd: 7,
        radius: 115, mult: 0.5, slow: 0.6, slowDur: 3,
        trapLine: { count: 3, armDelay: 0.5, rootDur: 1.2, hasteDur: 1.6, hasteMult: 1.4, spread: 0.8 },
        rangePref: 'near'
      }
    },
    summon: { hpTriggers: [0.6, 0.3], count: 2, types: ['hound'], summonRadius: 100, hpPct: 1, damagePct: 1 },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.7 }
  },
  mage: {
    type: 'mage', name: '奥术畸体', title: '弹幕与相位', color: '#A855F7',
    hpMult: 7.5, atkMult: 2.2, defense: 5, radius: 46, speed: 58, expMult: 1.6,
    firstDelay: 2.0,
    skillIds: ['barrage', 'arcane_nova', 'blink'],
    utility: 'blink',
    skills: {
      barrage: {
        kind: 'barrage', warn: 'cone', label: '奥术弹幕', telegraph: 0.9, cd: 6.5,
        count: 18, volleys: 3, volleyInterval: 0.16, ranks: 2, rankGap: 32,
        spread: 1.15, speed: 430, homing: false, mult: 0.07, path: 'sine',
        amp: 8, wavelength: 130, range: 560, rangePref: 'far',
        /* 每轮弹幕结束后，从侧翼再反射一轮 25% 数量的回响弹，逼迫换位 */
        reflect: { delay: 0.35, countPct: 0.25, angle: 0.85, speed: 480, mult: 0.07 }
      },
      arcane_nova: {
        kind: 'ring', warn: 'ring', label: '奥术新星', telegraph: 1.0, cd: 9,
        radius: 285, mult: 1.5, knock: 30, rangePref: 'near',
        ring: { startRadius: 120, endRadius: 300, speed: 240, gapCount: 3, gapAngle: 0.42, mult: 1.3, knock: 26 }
      },
      blink: {
        kind: 'blink', warn: 'targetCircle', label: '相位爆破', telegraph: 0.65, cd: 8,
        radius: 145, mult: 1.4, knock: 24, rangePref: 'mid',
        /* 闪现后在原地留下一个只复读一次弹幕的幻象 */
        phantom: { hpPct: 0.18, damagePct: 0.5, radiusScale: 0.82, skill: 'barrage', dur: 4 }
      }
    },
    /* 本体词条：命中玩家时额外烧掉当前资源 */
    resourceBurn: { pct: 0.18, min: 3 },
    summon: {
      hpTriggers: [0.6, 0.3], count: 2, types: ['mage'], summonRadius: 120,
      copy: { hpPct: 0.35, damagePct: 0.6, radiusScale: 0.8, skill: 'barrage' }
    },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.7 }
  }
};

RG.ELITES = [
  { id: 'frenzy', name: '狂暴', desc: '攻速 +50%', color: '#EF4444', ring: '#EF4444' },
  { id: 'tough', name: '坚硬', desc: 'HP ×2.5', color: '#3B82F6', ring: '#3B82F6' },
  { id: 'swift', name: '迅捷', desc: '移速 +60%', color: '#22C55E', ring: '#22C55E' },
  { id: 'split', name: '分裂', desc: '死亡分裂 2 只', color: '#A855F7', ring: '#A855F7' }
];

/* ---------- 9.5 局外：命运碎片 / 开局印记 ---------- */
RG.SIGILS = [
  { id: 'iron_heart', name: '铁心护符', icon: '心', cost: 12, desc: '每局首次致命伤保留 1 生命', effects: { lastStand: 1 } },
  { id: 'wind_boots', name: '疾行靴', icon: '靴', cost: 12, desc: '移动速度 +8%', effects: { moveSpeedPct: 0.08 } },
  { id: 'gold_pouch', name: '行囊', icon: '囊', cost: 14, desc: '开局金币 +35', effects: { startGold: 35 } },
  { id: 'fate_coin', name: '命运硬币', icon: '币', cost: 14, desc: '开局重掷 +1', effects: { rerolls: 1 } },
  { id: 'crit_eye', name: '鹰眼', icon: '眼', cost: 16, desc: '暴击率 +4%', effects: { crit: 0.04 } },
  { id: 'exp_lens', name: '求知镜', icon: '镜', cost: 18, desc: '经验获取 +8%', effects: { expPct: 0.08 } }
];

/* ---------- 9.6 波间随机事件：藏品 / 诅咒的主要来源 ----------
 * 事件不再依赖升级三选一，所有特殊奖励都在这里结算。 */
RG.EVENTS = [
  {
    id: 'blood_altar', title: '血色祭坛', icon: '坛',
    text: '石台上摆着未熄的烛火。供品还在，但拿走它的人似乎都没走远。',
    options: [
      {
        label: '以血换宝', desc: '失去 20% 当前生命，获得 1 件随机藏品；有概率被诅咒，每次献祭都会提高概率，中咒后祭坛失效',
        risk: '诅咒概率随献祭递增', costText: '-20% 当前生命', cost: { hpPct: 0.2 }, effect: { collectible: 1, altarRite: true }
      },
      { label: '取走供品', desc: '获得 45 金币，不触发任何代价', costText: '+45 金', effect: { gold: 45 } },
      { label: '合十离开', desc: '回复 10% 最大生命，继续赶路', costText: '+10% 最大生命', effect: { healPct: 0.1 } }
    ]
  },
  {
    id: 'lost_caravan', title: '搁浅商队', icon: '商',
    text: '车辕断在泥里，货箱却没被翻动。主人也许只是先走了一步。',
    options: [
      {
        label: '杀光商队，夺走货物', desc: '进入商队守卫战：击败 1 名重装、2 名弓箭、1 名法师（全员精英），胜利后获得 ' +
          RG.CFG.events.caravanGoods + ' 件藏品并背负「满载之祸」',
        risk: '4 名精英守卫 · 失败即死亡 · 建议 Lv.3 以上', costText: '进入战斗',
        effect: { caravanFight: true, collectibles: RG.CFG.events.caravanGoods, curse: 'caravan_doom' }
      },
      {
        label: '金币购买藏品', desc: '从商队货单里买藏品，最低 ' + RG.CFG.events.caravanPrice.common + ' 金起，越稀有越贵；货单里的藏品都能买下，不附带诅咒',
        costText: '-' + RG.CFG.events.caravanPrice.common + ' 金起', requiresGold: RG.CFG.events.caravanPrice.common, effect: { caravanBuy: true }
      },
      {
        label: '出售藏品', desc: '把已拥有的藏品按原购买价的 ' + Math.round(RG.CFG.events.caravanSellRate * 100) + '% 卖给商队，稀有度越高回收越多；可连续出售',
        costText: '+' + Math.round(RG.CFG.events.caravanPrice.common * RG.CFG.events.caravanSellRate) + ' 金起',
        requiresCollectible: true, effect: { caravanSell: true }
      }
    ]
  },
  {
    id: 'name_stone', title: '无名石碑', icon: '碑',
    text: '碑面没有名字，只有一圈深深刻痕。刻刀仍插在缝隙里。',
    options: [
      {
        label: '刻下名字', desc: '随机主动技能 +1 级并触发随机强化；有 30% 概率额外获得 1 个诅咒',
        risk: '30% 概率获得诅咒', requiresSkill: true, costText: '技能 +1 级', effect: { skillLv: 1, curseChance: 0.3 }
      },
      { label: '抄下碑文', desc: '获得 30 金币，碑文内容无人能懂', costText: '+30 金', effect: { gold: 30 } },
      { label: '抹去刻痕', desc: '回复 8% 最大生命，碑面恢复平整', costText: '+8% 最大生命', effect: { healPct: 0.08 } }
    ]
  }
];

/* ---------- 10. 商店（第 12 节） ---------- */
RG.SHOP = [
  { id: 'potion', name: '治疗药水', icon: '药', price: 20, desc: '回复 40% 最大生命', tag: '生存' },
  { id: 'statup', name: '属性强化', icon: '强', price: 40, desc: '随机 +10% 某项属性', tag: '成长' },
  { id: 'reroll', name: '重掷券', icon: '券', price: 35, desc: '重掷次数 +1', tag: '运营' },
  { id: 'curseoff', name: '移除诅咒', icon: '净', price: 80, desc: '诅咒层数 -1（最低 0）', tag: '净化' }
];

/* ---------- 11. 效果文案（tooltip / 卡片共用） ---------- */
RG.EFFECT_LABEL = {
  maxHp_add: '最大生命', maxHp_mult: '最大生命', atk_add: '攻击力', atk_mult: '攻击力',
  maxHpPct_add: '最大生命', atkPct_add: '攻击力',
  defense_add: '防御力', defense_mult: '防御力', crit_add: '暴击率', critDmg_add: '暴击伤害',
  shieldBlock: '格挡减伤', shieldArc: '格挡角度', doubleShot: '二连射',
  arcaneEcho: '经验球回蓝', lowHpAtk: '低血攻击', lowHpThreshold: '低血阈值',
  killAtkSpeed: '击杀攻速', killAtkDuration: '击杀攻速持续', killStackMax: '击杀攻速层数',
  manaOnSkillHit: '技能命中回蓝',
  atkSpeed_add: '攻击速度', atkSpeed_mult: '攻击速度', range_mult: '射程',
  moveSpeed_mult: '移动速度', moveSpeed_add: '移动速度', cdr_add: '冷却缩减',
  lifesteal_add: '吸血', regen_add: '每秒生命', regenPct_add: '每秒最大生命', skillLv_add: '当前主动技能等级',
  reflect: '反伤', reflect_add: '反伤', skillDmg_mult: '技能伤害', maxMana_add: '最大法力',
  gold_mult: '金币获取', exp_mult: '经验获取', dodge_add: '闪避', damageTaken_mult: '受到伤害',
  revive_once: '复活', executeThreshold: '斩杀线', onHitSlow: '命中减速', manaRegen_add: '每秒法力',
  reroll_add: '重掷次数', atkPerCurseCurve: '诅咒层数攻击曲线'
};
RG.EFFECT_UNIT = {
  maxHp_add: 'flat', atk_add: 'flat', defense_add: 'flat', atkSpeed_add: 'flat',
  maxHpPct_add: 'pct', atkPct_add: 'pct',
  moveSpeed_add: 'flat', cdr_add: 'pct', skillLv_add: 'count',
  regen_add: 'rate', regenPct_add: 'pct', lieflesteal_add: 'pct', lifesteal_add: 'pct', crit_add: 'pct',
  critDmg_add: 'flat', dodge_add: 'pct', reflect: 'pct', reflect_add: 'pct',
  maxMana_add: 'flat', reroll_add: 'flat', executeThreshold: 'pct', onHitSlow: 'pct',
  revive_once: 'count', manaRegen_add: 'flat'
};

/* 把 effects 转成卡片/悬浮提示用的行：{ text(不含正负号, 由 UI 决定颜色与符号), positive, sign }
   返回的 text 只描述幅度，符号交给调用方渲染；sign=false 的行自带完整句式不参与前缀 */
const describeEffectZh = function (key, value) {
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
  if (key === 'damageTaken_mult') {
    const pct = Math.round(Math.abs(value - 1) * 100);
    return { text: '受到伤害 ' + (value > 1 ? '+' : '-') + pct + '%', positive: value < 1, sign: false };
  }
  if (key === 'atkPerCurseCurve') {
    return { text: '攻击力 ×[1 + ' + Math.round(value * 100) + '% × n/√(1+n/300)]，n 为诅咒层数', positive: true, sign: false };
  }
  if (key === 'atkPerCurse') {
    return { text: '每层诅咒 攻击力 +' + Math.round(value * 100) + '%', positive: true, sign: false };
  }
  if (key === 'cleanseHealPct') {
    return { text: '每净化 1 个诅咒，恢复 ' + Math.round(value * 100) + '% 最大生命', positive: true, sign: false };
  }
  if (key === 'goldPerCurse') {
    return { text: '每获得 1 个诅咒，+' + value + ' 金币', positive: true, sign: false };
  }
  if (key === 'maxHpPerCurse') {
    return { text: '每获得 1 个诅咒，生命上限 +' + value, positive: true, sign: false };
  }
  if (key === 'curseVeil') {
    return { text: '无视诅咒的负面效果', positive: true, sign: false };
  }
  if (key === 'curseBless') {
    return { text: '所有诅咒的负面效果翻转为收益', positive: true, sign: false };
  }
  if (key === 'collectibleBless') {
    return { text: '非传说藏品属性反转；传说藏品与复活 / 斩杀 / 护盾等特性不变', positive: true, sign: false };
  }
  if (key === 'clearCollectibles') {
    return { text: '获得时清空所有诅咒与其他藏品（保留命运翻转），并回满生命；若带有破碎的怀表，则合成为命运翻转', positive: true, sign: false };
  }
  if (key === 'noNaturalRegen') {
    return { text: '自然生命恢复与流失归零', positive: false, sign: false };
  }
  if (key === 'lifesteal_add') {
    return { text: '吸血 ' + Math.round(Math.abs(value) * 100) + '%（回复量按实际伤害×' +
      (RG.CFG.lifestealFactor || 0.5) + '）', positive: value >= 0, sign: true };
  }
  if (key === 'shieldBlock') {
    return { text: '正面格挡减伤 ' + Math.round(value * 100) + '%', positive: true, sign: false };
  }
  if (key === 'shieldArc') {
    return { text: '格挡扇区角度固定，不随等级变化', positive: true, sign: false };
  }
  if (key === 'doubleShot') {
    return { text: '普攻有 ' + Math.round(value * 100) + '% 概率追加一箭', positive: true, sign: false };
  }
  if (key === 'arcaneEcho') {
    return { text: '每拾取 1 颗经验球，回复 ' + Math.round(value) + ' 点法力', positive: true, sign: false };
  }
  if (key === 'lowHpAtk') {
    return { text: '生命过低时攻击力 +' + Math.round(value * 100) + '%', positive: true, sign: false };
  }
  if (key === 'lowHpThreshold') {
    return { text: '生命低于 ' + Math.round(value * 100) + '% 时触发低血增益', positive: true, sign: false };
  }
  if (key === 'killAtkSpeed') {
    return { text: '击杀后攻速 +' + Math.round(value * 100) + '%', positive: true, sign: false };
  }
  if (key === 'killAtkDuration') {
    return { text: '击杀攻速持续 ' + Math.round(value * 10) / 10 + ' 秒', positive: true, sign: false };
  }
  if (key === 'killStackMax') {
    return { text: '击杀攻速最多叠 ' + Math.round(value) + ' 层', positive: true, sign: false };
  }
  if (key === 'manaOnSkillHit') {
    return { text: '技能命中敌人时回复 ' + Math.round(value) + ' 点法力', positive: true, sign: false };
  }
  if (key.indexOf('_mult') >= 0) {
    return { text: label + ' ' + Math.round(Math.abs(value - 1) * 100) + '%', positive: value >= 1, sign: true };
  }
  if (key === 'regen_add') {
    return { text: (value >= 0 ? '每秒回复 ' : '每秒流失 ') + Math.abs(value) + ' 生命（固定）', positive: value >= 0, sign: false };
  }
  if (key === 'regenPct_add') {
    const pctText = Math.round(Math.abs(value) * 1000) / 10;
    return { text: (value >= 0 ? '每秒恢复 ' : '每秒流失 ') + pctText + '% 最大生命', positive: value >= 0, sign: false };
  }
  if (RG.EFFECT_UNIT[key] === 'pct') {
    return { text: label + ' ' + Math.round(Math.abs(value) * 100) + '%', positive: value >= 0, sign: true };
  }
  return { text: label + ' ' + Math.abs(value), positive: value >= 0, sign: true };
};

/* 英文模式下把中文效果句交给 i18n；中文模式保持原实现，避免改坏既有结算文案 */
RG.describeEffect = function (key, value) {
  const out = describeEffectZh(key, value);
  if (RG.i18n && RG.i18n.lang === 'en') return RG.i18n.effect(key, value, out);
  return out;
};

/* 3 条奖励类型权重（7.1）：升级三选一只出属性与技能，藏品 / 诅咒全部走事件与特殊掉落 */
RG.REWARD_TYPE_WEIGHT = { attr: 88, skill: 12, collectible: 0 };

/* ---------- 12. 音效（可选里程碑 M5） ---------- */
/* 全部音效由 Web Audio 程序化合成，不加载任何音频文件 */
RG.CFG.audio = {
  volume: 0.6,        // 主音量 0–1（首次启动默认值）
  muted: false,
  maxVoices: 16,      // 120ms 窗口内最多叠加的发声数
  lowHpBeat: 0.95     // 低血心跳间隔（秒）
};
