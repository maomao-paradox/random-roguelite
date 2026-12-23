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
  /* 拼装技能：高级词条数量同时提高伤害、冷却与消耗，冷却涨得最快。 */
  assemblyRarityScale: { kDmg: 0.15, kCd: 0.25, kCost: 0.20 },
  legendUnlockWave: 15,    // 所有传说藏品在第 15 波前权重为 0；第 15 波起进入池子
  boostDry: 0.5,          // boost = 1 + 0.5*dryStreak
  boostCurse: 0.08,       //            + 0.08*curseStacks
  curseThresholds: [3, 5, 7],
  /* 对局特性「诅咒侵蚀」：每层诅咒使受到伤害 +2%、生命回复效果 -2% */
  curseBurden: { damageTakenPerStack: 0.02, healingPerStack: 0.02 },
  rerolls: 3,
  skipGold: 30,
  shopInterval: 3, // DEPRECATED：路线补给站已移除，此值不再被读取；保留仅为历史配置兼容
  eventEvery: 3,          // 普通随机事件路线周期；其余波次没有其他路线时自动推进
  bossEvery: 6,           // 每完成 N 波出现一次 Boss 关；与 eventEvery 独立，6 的倍数波同时开放波间路线
  bossExtraEvery: 25,     // 每 25 波，Boss 波额外 +1 只 Boss（兵种不重复）
  huntRouteEvery: 10,     // 精英狩猎概率每完成 N 波独立检查一次
  huntRouteChance: 0.06, // 精英狩猎路线基础概率
  huntRouteChanceStep: 0.06, // 每次狩猎检查未命中后增加 6%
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
  /* 远程小怪普攻弹速（px/s）：弓箭类提速以收紧走位躲避窗口；术士保持慢弹，不改其可规避性。
   * 仅作用于普通 kite 小怪的 spawnEnemyShot；Boss / 商队技能弹体各自显式带 speed，不受影响。 */
  enemyArrowSpeed: 560,
  enemyCastSpeed: 300,
  inviteGap: 1.4,

  /* 局外 / 波间事件：诅咒概率全部集中在这里，便于调参 */
  events: {
    bloodBase: 0.15,      // 血色祭坛第一次献祭的诅咒概率
    bloodStep: 0.15,      // 每次献祭后的增量
    bloodMax: 0.75,       // 概率上限
    stoneCurse: 0.30,     // 无名石碑升级技能时的诅咒概率
    caravanGoods: 3,      // 搁浅商队「杀死夺取」获得的藏品件数
    caravanEyeChance: 0.25, // 击败全部商队守卫后获得「商队的印章」的概率
    caravanPrice: {       // 货单原价：越稀有越贵，最低 500
      common: 500, rare: 800, epic: 1200, legend: 1800
    },
    caravanSellRate: 0.7  // 出售藏品时按原购买价的 70% 回收
  },
  elements: {
    basicAttackDamagePct: 0.20, // 普攻元素附伤占普攻倍率的 20%
    frost: { slowPct: 0.30, slowDur: 2 },
    fire: { burnDpsPct: 0.18, burnDur: 3, splashRadius: 45, splashMult: 0.6, groundDpsPct: 0.18, groundDur: 2.5, groundInterval: 0.5 },
    poison: { dpsPct: 0.08, dur: 5 },
    lightning: { chainCount: 3, chainRange: 260, chainMult: 0.7, chainFalloff: 0.8 },
    wind: { moveSpeedPct: 0.15, dodgePct: 0.10, dur: 4, iframeBonus: 0.2, bonusSkills: { roll: 'iframe', blink: 'iframe' } },
    curse: { damagePerStackPct: 0.01, damageCapPct: 1, executeThreshold: 0.15 }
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
  physical: { id: 'physical', name: '物理', icon: '刃', color: RG.PAL.text, neutral: true },
  fire: { id: 'fire', name: '火', icon: '火', color: '#F97316', status: '灼烧' },
  frost: { id: 'frost', name: '冰', icon: '冰', color: '#7DD3FC', status: '霜缓' },
  lightning: { id: 'lightning', name: '雷', icon: '雷', color: '#FACC15', status: '感电' },
  poison: { id: 'poison', name: '毒', icon: '毒', color: '#22C55E', status: '中毒' },
  wind: { id: 'wind', name: '风', icon: '风', color: '#34D399', status: '灵敏' },
  curse: { id: 'curse', name: '咒', icon: '咒', color: '#C084FC', status: '斩杀' }
};
RG.ELEMENT_ORDER = ['fire', 'frost', 'lightning', 'poison'];
RG.ELEMENT_AFFINITY_ORDER = ['fire', 'frost', 'lightning', 'poison', 'wind', 'curse'];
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
/* 职业技能池；开局不自带主动技能，只保留普通攻击 */
RG.SKILLS = [
  /* 近战：群伤 / 控制 / 突进 / 生存被动 */
  { id: 'whirlwind', name: '旋风斩', icon: '旋', cls: 'melee', type: 'active', rarity: 'rare', cost: 30, cd: 6, mult: 1.8, desc: '消耗 30 怒气，对周围 120px 内所有敌人造成 180% 攻击伤害', tag: '近战 · 清场' },
  { id: 'shield_bash', name: '盾击', icon: '盾', cls: 'melee', type: 'active', rarity: 'common', cost: 20, cd: 4, mult: 1.5, desc: '前方扇形 120° 造成 150% 伤害并击退', tag: '近战 · 控制' },
  { id: 'ground_slam', name: '裂地猛击', icon: '裂', cls: 'melee', type: 'active', rarity: 'epic', cost: 45, cd: 9, mult: 2.2, knock: 40, range: 240, desc: '前方 100° 冲击波，220% 伤害并大幅击退', tag: '近战 · 控场' },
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
    effects: { lowHpAtk: 0.3, lowHpThreshold: 0.4, lowHpDmgRed: 0.2 },
    desc: '生命低于 40% 时，攻击力 +30%，并获得 20% 伤害减免',
    tag: '近战 · 逆境'
  },
  /* 弓箭：散射 / 穿透 / 位移 / 爆裂 / 箭雨 / 易伤 / 机动被动 */
  { id: 'multi_shot', name: '多重射击', icon: '多', cls: 'archer', type: 'active', rarity: 'rare', cost: 5, cd: 5, mult: 0.7, count: 5, desc: '消耗 5 层连击，一次射出 5 支扇形箭，每支 70% 伤害', tag: '弓箭 · 清场' },
  { id: 'pierce_arrow', name: '穿透箭', icon: '贯', cls: 'archer', type: 'active', rarity: 'common', cost: 3, cd: 3, mult: 1.5, pierce: true, desc: '射出穿透所有敌人的箭，150% 伤害', tag: '弓箭 · 直线' },
  { id: 'roll', name: '翻滚', icon: '滚', cls: 'archer', type: 'active', rarity: 'epic', cost: 3, cd: 5, dash: 200, iframe: 0.5, desc: '向移动方向冲刺 200px，0.5 秒无敌；站着不动时自动背向最近敌人；翻滚后的下一次普通攻击必定暴击', tag: '弓箭 · 位移' },
  { id: 'explosive_arrow', name: '爆裂箭', icon: '爆', cls: 'archer', type: 'active', rarity: 'epic', cost: 6, cd: 6, mult: 1.5, splash: 85, desc: '命中后爆炸，150% 伤害并溅射 85px', tag: '弓箭 · 范围' },
  { id: 'arrow_rain', name: '箭雨', icon: '雨', cls: 'archer', type: 'active', rarity: 'rare', cost: 7, cd: 9, mult: 1.3, radius: 140, delay: 0.6, rainInterval: 0.2, desc: '在最近敌人头顶预警 0.6 秒后倾泻箭雨，140px 内 130% 伤害', tag: '弓箭 · 清场' },
  { id: 'hunter_mark', name: '猎手印记', icon: '印', cls: 'archer', type: 'active', rarity: 'rare', cost: 4, cd: 10, mult: 0, mark: 0.25, markDur: 6, desc: '标记最近敌人 6 秒，其受到伤害 +25%', tag: '弓箭 · 易伤' },
  { id: 'homing_arrow', name: '追猎箭', icon: '追', cls: 'archer', type: 'active', rarity: 'epic', cost: 6, cd: 9, mult: 1.5, falloff: 0.9, hits: 5, desc: '射出一支高速追猎箭，首次从玩家攻击范围内选最近目标；基础伤害 150%，每穿透一名敌人后续伤害降低 10%；连续命中至多 5 名不同敌人，升级可增加命中数与攻击范围', tag: '弓箭 · 自动追猎' },
  { id: 'eagle_eye', name: '鹰眼', icon: '鹰', cls: 'archer', type: 'passive', rarity: 'common', effects: { crit_add: 0.1, range_mult: 1.2 }, desc: '暴击率 +10%，射程 ×1.2', tag: '弓箭 · 精准' },
  { id: 'wind_step', name: '疾风步', icon: '风', cls: 'archer', type: 'passive', rarity: 'rare', effects: { moveSpeed_mult: 1.12, atkSpeed_add: 0.1 }, desc: '移速 ×1.12，攻速 +0.1；所有主动技能连击消耗 -1', tag: '游侠 · 机动' },
  { id: 'double_shot', name: '双箭齐发', icon: '双', cls: 'archer', type: 'passive', rarity: 'rare', effects: { doubleShot: 0.25 }, desc: '普通攻击有 25% 概率额外射出一支同方向箭，第二支独立暴击', tag: '弓箭 · 连射' },
  {
    id: 'trap_shot', name: '陷阱射击', icon: '陷', cls: 'archer', type: 'active', rarity: 'epic',
    cost: 3, cd: 8, mult: 0.8, trapRadius: 90, trapDur: 6, slow: 0.4,
    desc: '消耗 3 层连击，在目标位置布置陷阱，6 秒内敌人进入则受到 80% 伤害并减速 40%',
    tag: '弓箭 · 预判控场'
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
  { id: 'blink', name: '闪现', icon: '闪', cls: 'mage', type: 'active', rarity: 'epic', cost: 20, cd: 4, dash: 180, iframe: 1.0, mult: 0.5, radius: 100, knock: 50, desc: '瞬移 180px，并获得 1 秒无敌；方向随移动输入，站着不动时背向最近敌人；落点半径 100px 内造成 50% 伤害并击退 50px', tag: '法师 · 位移' },
  { id: 'chain_lightning', name: '连锁闪电', icon: '雷', cls: 'mage', type: 'active', rarity: 'epic', cost: 40, cd: 8, mult: 1.6, chains: 4, range: 300, desc: '闪电在最多 4 个敌人间跳跃，每跳递减 20%', tag: '法师 · 连锁' },
  { id: 'meteor', name: '陨石术', icon: '陨', cls: 'mage', type: 'active', rarity: 'epic', cost: 55, cd: 12, mult: 2.4, radius: 150, delay: 0.75, desc: '在最近敌人头顶预警 0.75 秒后陨石砸落，150px 内 240% 伤害', tag: '法师 · 爆发' },
  { id: 'mana_shield', name: '法力护盾', icon: '护', cls: 'mage', type: 'active', rarity: 'rare', cost: 35, cd: 10, mult: 0, guard: { pct: 0.4, dur: 6 }, desc: '展开护盾，6 秒内受到的伤害 -40%', tag: '法师 · 生存' },
  { id: 'comet', name: '环绕彗星', icon: '彗', cls: 'mage', type: 'active', rarity: 'epic', cost: 45, cd: 14, mult: 0.8, dur: 10, tick: 0.8, radius: 260, desc: '召唤彗星环绕自身 10 秒，每 0.8 秒自动轰击 260px 内最近敌人（80% 伤害）', tag: '法师 · 召唤' },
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
    cost: 60, cd: 18, mult: 2.2, radius: 140, pullRadius: 300, pullSpeed: 260, pull: true, pullDur: 1.0,
    desc: '消耗 60 法力，在目标位置生成奇点，1 秒内将 300px 内所有敌人以 260px/s 吸向中心（数量不限），随后对 140px 内造成 220% 伤害',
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
  chain_lightning: 'lightning'
};
RG.elementOfSkill = function (def) {
  if (!def) return 'physical';
  if (def.cls && def.cls !== 'mage') return 'physical';
  return (def.element || RG.SKILL_ELEMENTS[def.baseId || def.id] || 'physical');
};

RG.SKILL_GROWTH = {
  whirlwind: ['range'],
  shield_bash: ['range'],
  ground_slam: ['range'],
  bull_charge: ['range'],
  multi_shot: ['count', 'range'],
  pierce_arrow: ['count'],
  roll: ['range', 'duration'],
  explosive_arrow: ['count', 'range'],
  arrow_rain: ['range', 'hits'],
  hunter_mark: ['duration', 'count'],
  homing_arrow: ['hits', 'range'],
  fireball: ['range', 'count'],
  frost_nova: ['range'],
  blink: ['range', 'duration'],
  chain_lightning: ['hits', 'range'],
  meteor: ['range', 'count'],
  mana_shield: ['duration'],
  comet: ['duration', 'range'],
  arcane_boomerang: ['count', 'range'],
  trap_shot: ['count', 'range'],
};
RG.GROWTH_LABEL = { count: '数量', range: '范围', duration: '时长', hits: '命中次数' };
RG.GROWTH_MAX = 5;
/* ---------- 7. 收藏品表（第 8 节，59 件；v50 起全部为纯增益，另含故事藏品与合成藏品） ---------- */
RG.COLLECTIBLES = [
  {
    id: 'vamp_fang', name: '未寒之牙', icon: '牙', rarity: 'epic',
    effects: { lifesteal_add: 0.04, regenPct_add: 0.008, maxHp_mult: 0.85 }, tag: '高攻速 / 近战',
    desc: '从一具拒绝躺下的尸体嘴里拔出来的。牙根还温着。替他拔牙的人，第二天没有来收钱。'
  },

  {
    id: 'glass_cannon', name: '薄壁炮', icon: '炮', rarity: 'rare',
    effects: { atk_mult: 1.35 }, tag: '爆发流',
    desc: '矮人造了三门炮，前两门炸了。这门没炸，只是炮壁薄得能看见里面的火。工匠没等到它开第二枪。'
  },

  {
    id: 'thorn_mail', name: '倒刺胸甲', icon: '甲', rarity: 'rare',
    effects: { reflect: 0.5, defense_add: -3 }, tag: '坦克 / 反伤',
    desc: '从荆棘林的活树上剥下来的，剥的时候树在动。甲片内侧全是朝外的刺。穿过它的人没脱下来过。'
  },

  {
    id: 'greed_eye', name: '商队的印章', icon: '商', rarity: 'common',
    effects: { caravanBuy_mult: 0.7, caravanSell_mult: 1.15 }, tag: '商队交易',
    gate: { source: 'caravan_battle' },
    desc: '商队首领死时还攥着账本。有人从他脸上取走了右眼。那眼睛至今只认得钱袋，不认得刀。'
  },

  {
    id: 'swift_boots', name: '磨底快靴', icon: '靴', rarity: 'common',
    effects: { moveSpeed_mult: 1.10, defense_add: -1 }, tag: '走位流',
    desc: '鞋底薄得能看清地面的纹路。原主人刻过一句话，只剩“跑得快”三个字还在。他后来没跑赢。'
  },

  {
    id: 'berserk_heart', name: '酒泡的心', icon: '心', rarity: 'epic',
    effects: { atk_mult: 1.5, crit_add: -0.05 }, tag: '高攻流',
    desc: '泡在烈酒里，还会跳。北境的人说这是他活着时最安静的样子。你把它贴近胸口，听见的全是喊声。'
  },

  {
    id: 'arcane_orb', name: '择费之珠', icon: '珠', rarity: 'rare',
    effects: { skillDmg_mult: 1.3, maxMana_add: -20 }, tag: '法师',
    desc: '学院发给优等生的毕业礼。珠子里有一套自己的算法，先扣费，再施法。毕业生投诉过，投诉信还在档案里。'
  },

  {
    id: 'longbow_string', name: '月光弦', icon: '弦', rarity: 'rare',
    effects: { range_mult: 1.3 }, tag: '弓箭',
    desc: '游侠在月下搓了七夜。弦很轻，拉满时手臂会抖。她说射得远就够了，喘气是自己的事。'
  },

  {
    id: 'blood_pact', name: '缺签石', icon: '契', rarity: 'legend',
    effects: { atk_mult: 1.8, regenPct_add: -0.006 }, tag: '极限输出',
    desc: '石面刻着签名，刻到一半停了。最后一笔是横，像是有人临时改了主意。石头不催你，它等得起。'
  },

  {
    id: 'phoenix_feather', name: '余温羽', icon: '羽', rarity: 'legend',
    effects: { revive_once: 1, atk_mult: 0.8 }, tag: '保命',
    desc: '从火里捡出来的时候还是热的。凤凰没有再来找它。羽毛记得怎么把人从死里拽回来，记不太清怎么让人挥得动刀。'
  },

  {
    id: 'iron_will', name: '凹痕护心镜', icon: '毅', rarity: 'common',
    effects: { defense_add: 6, moveSpeed_mult: 0.9 }, tag: '坦克',
    desc: '老兵退役那天把它留在营房。镜面上有七道凹痕，他只说过一次话：都挡住了。'
  },

  {
    id: 'critical_lens', name: '验喉镜', icon: '镜', rarity: 'epic',
    effects: { crit_add: 0.2, critDmg_add: -0.3 }, tag: '暴击流',
    desc: '炼金术士本来拿它找矿。后来他在人喉咙上看见了矿脉，就没再找过矿。镜片至今很干净。'
  },

  {
    id: 'vamp_ring', name: '当铺戒指', icon: '戒', rarity: 'common',
    effects: { lifesteal_add: 0.02, regenPct_add: 0.005, maxHp_add: -10 }, tag: '续航',
    desc: '当铺柜台下压着一盒这样的戒指，来路没人问。戴上后手会暖，暖得不像自己的手。'
  },

  {
    id: 'storm_charm', name: '水手符', icon: '符', rarity: 'rare',
    effects: { atkSpeed_mult: 1.2, range_mult: 0.85 }, tag: '攻速流',
    desc: '水手在沉船前刻的。他说闪电很快，快到看不见远处。后来的船都没有回来。'
  },

  {
    id: 'mana_crystal', name: '蓝结晶', icon: '晶', rarity: 'common',
    effects: { maxMana_add: 30, atk_mult: 0.95 }, tag: '法师',
    desc: '矿洞里一挖一箩筐。法师拿它续法力，战士拿它压纸。它不挑人，也没答应过谁。'
  },

  {
    id: 'executioner', name: '断头台刃', icon: '刑', rarity: 'legend',
    effects: { executeThreshold: 0.15, atk_mult: 0.9 }, tag: '收割',
    desc: '刃口还挂着上一场的东西，没人擦。它认不得主人，只认得谁已经站不稳。'
  },

  {
    id: 'lucky_coin', name: '两面字币', icon: '币', rarity: 'common',
    effects: { reroll_add: 1, maxHp_add: -15 }, tag: '运营',
    desc: '两面都刻了字，一面“再来”，一面“最后”。掷币的人通常先看清落面，再决定信哪一句。'
  },

  {
    id: 'shadow_cloak', name: '薄披风', icon: '影', rarity: 'rare',
    effects: { dodge_add: 0.15, maxHp_mult: 0.9 }, tag: '闪避流',
    desc: '公会发给新人的第一件东西。料子薄，穿上像没穿。有人穿着它走进守卫中间，再没走出来。'
  },
  {
    id: 'frost_heart', name: '湖底的心', icon: '霜', rarity: 'epic',
    effects: { onHitSlow: 0.3, atkSpeed_mult: 0.9 }, tag: '控场',
    desc: '永冻湖底捞上来的，还在一点点结冰。你靠近它，动作慢下来。敌人靠近，也一样。'
  },
  {
    id: 'curse_crown', name: '黑宝石冠', icon: '冠', rarity: 'epic',
    effects: { atkPerCurseCurve: 0.10 }, tag: '诅咒流 · 攻击曲线',
    desc: '冠上每颗黑宝石里都封着一条旧咒。戴上去就不想摘了——不是因为舍不得，是因为摘不下来。'
  },
  {
    id: 'purge_tear', name: '最后一滴泪', icon: '泪', rarity: 'rare',
    effects: { cleanseHealPct: 0.10 }, tag: '净化流 · 续航',
    desc: '圣女为瘟疫病人做完最后一次祷告后落下的。她哭完就走了。这滴水留了下来，还能让人喘口气。'
  },
  {
    id: 'cursed_purse', name: '九封钱袋', icon: '袋', rarity: 'rare',
    effects: { goldPerCurse: 40, maxHpPerCurse: 10 }, tag: '诅咒流 · 经济',
    desc: '袋口缝了九枚封印，来自九个不同教派。解开一枚，钱就多一截。前八枚是谁解的，不知道。'
  },
  {
    id: 'curse_veil', name: '未生之纱', icon: '纱', rarity: 'legend',
    effects: { curseVeil: 1 }, tag: '传说 · 无视所有诅咒负面',
    gate: { minWave: 15, source: 'boss' },
    desc: '纱里织着一条还没发生的诅咒。它不会发生，因为你已经戴着了。那边的账，暂时记不到你头上。'
  },
  {
    id: 'broken_watch', name: '停摆怀表', icon: '表', rarity: 'common',
    effects: {}, storyOnly: true, unique: true, tag: '故事藏品',
    desc: '表盖裂了，指针停在三点十七分。贴着耳朵能听见两声滴答，一声在表里，一声在很远的地方。表壳内侧刻着半句：“等它停下时，记得……”后面的字被磨掉了。'
  },
  {
    id: 'fate_rebirth', name: '空白命运纸', icon: '新', rarity: 'legend',
    effects: { clearCollectibles: 1 }, tag: '传说 · 清空诅咒与其他藏品 / 回满生命',
    gate: { minWave: 15, source: 'boss' },
    desc: '一张没写过字的纸。碰到它，你身上的咒和物件都会退回没有发生的时候，随后生命也会回满。'
  },
  {
    id: 'nameless_crown', name: '无名的王冠', icon: '冠', rarity: 'epic',
    effects: {}, storyOnly: true, unique: true, tag: '故事藏品',
    desc: '金冠内侧曾刻着一位君王的名字，如今只剩三道被反复刮除的痕迹。守墓人说，名字不是被遗忘，而是被死亡拿走了。'
  },
  {
    id: 'nameless_scepter', name: '无名的权杖', icon: '杖', rarity: 'epic',
    effects: {}, storyOnly: true, unique: true, tag: '故事藏品',
    desc: '权杖顶端的宝石早已黯淡，握柄却仍留着温度。每当有人念出某个失传的王号，杖身便传来一声轻响。'
  },
  {
    id: 'nameless_ring', name: '无名的戒指', icon: '戒', rarity: 'epic',
    effects: {}, storyOnly: true, unique: true, tag: '故事藏品',
    desc: '戒圈内壁没有誓词，只有一道细小的裂纹。传说它的主人曾拒绝天堂与地狱，只求再见一面未能等到的人。'
  },
  {
    id: 'beyond_life_death', name: '超越生死', icon: '生', rarity: 'legend',
    effects: { curseBless: 1, collectibleCap: 1 }, fusedOnly: true, unique: true,
    tag: '传说 · 只保留此藏品 / 翻转全部诅咒效果',
    desc: '王冠、权杖与戒指在同一只手中相合。那位无名君王终于越过生死，却也将世间珍宝尽数留在身后；从此诅咒所夺的一切，都以相反的方式归还。'
  },
  {
    id: 'butcher_cleaver', name: '厚背刀', icon: '刀', rarity: 'common',
    effects: { atk_mult: 1.15, atkSpeed_mult: 0.92 }, tag: '近战 / 重击',
    desc: '肉铺传了三代的刀，刀背厚，能当砧板用。老板说过一句：切什么不重要，重要的是对方付不付钱。他说这话时在笑。'
  },
  {
    id: 'hunter_trap', name: '生锈铁夹', icon: '夹', rarity: 'rare',
    effects: { onHitSlow: 0.2, damageTaken_mult: 1.08 }, tag: '控场 / 风险',
    desc: '夹子锈得合不严。夹过狼，夹过熊，也夹过人。老猎人记不清第三个人的名字了，只记得那天没下雪。'
  },
  {
    id: 'scholar_notes', name: '学者的末页', icon: '记', rarity: 'common',
    effects: { exp_mult: 1.2, maxMana_add: -10 }, tag: '成长 / 法师',
    desc: '页边密密麻麻。最后一页只有一行：“第九次验算与第七次不符。”后面空着大半页。'
  },
  {
    id: 'merchant_seal', name: '红印', icon: '印', rarity: 'rare',
    effects: { gold_mult: 1.25, reroll_add: 1, defense_add: -2 }, tag: '经济 / 运营',
    desc: '印泥是红的。盖下去的时候你会闻到一点铁锈味。商队说这是好运的味道。'
  },
  {
    id: 'duelist_glove', name: '第十七只手套', icon: '套', rarity: 'rare',
    effects: { crit_add: 0.08, atkSpeed_mult: 1.1, maxHp_add: -12 }, tag: '暴击 / 攻速',
    desc: '扔出去就是约架。这只扔过十七次，回来十六次。第十七次是谁捡的，没人知道。'
  },
  {
    id: 'bone_dice', name: '指骨骰', icon: '骰', rarity: 'epic',
    effects: { crit_add: 0.12, dodge_add: 0.06, gold_mult: 0.9 }, tag: '赌徒 / 暴击',
    desc: '用一节指骨磨的，磨的人没留名。掷出六点时里面会响，掷出一点时响得更厉害。'
  },
  {
    id: 'thorn_rosary', name: '勒痕念珠', icon: '串', rarity: 'epic',
    effects: { reflect_add: 0.3, regenPct_add: -0.004, defense_add: 4 }, tag: '反伤 / 苦修',
    desc: '每念一遍就勒紧一颗。念珠在锁骨下留了一圈印子。那人后来不念了，印子还在。'
  },
  {
    id: 'wind_bell', name: '檐铃', icon: '铃', rarity: 'common',
    effects: { moveSpeed_mult: 1.06, dodge_add: 0.05, defense_add: -1 }, tag: '走位 / 闪避',
    desc: '挂在驿站檐角。风一响，赶路的人就加快脚步。有个没听完铃响的人，现在还在驿站的墙上留着名字。'
  },
  {
    id: 'ember_flask', name: '半瓶余烬', icon: '瓶', rarity: 'rare',
    effects: { skillDmg_mult: 1.2, maxMana_add: 15, regenPct_add: -0.002 }, tag: '法师 / 燃烧',
    desc: '瓶里封着一场没烧完的火。摇一下，火苗会朝有人的方向偏过去。装瓶的人没能把火熄掉。'
  },
  {
    id: 'old_compass', name: '误指罗盘', icon: '盘', rarity: 'common',
    effects: { reroll_add: 1, moveSpeed_mult: 1.02, maxHp_add: -8 }, tag: '运营 / 探索',
    desc: '指针不指北，指着有东西的地方。前任主人说它没错，只是没说那东西一定是宝箱。他最后跟着它走进了一口井。'
  },
  {
    id: 'cursed_lantern', name: '熬油灯', icon: '灯', rarity: 'epic',
    effects: { atkPerCurse: 0.05, goldPerCurse: 15, maxMana_add: -10 }, tag: '诅咒流 · 混合',
    desc: '灯油拿咒熬的。灯越亮，手臂上的黑纹越深，钱袋越沉。提灯的人通常不肯熄灯。'
  },
  {
    id: 'purifier_flask', name: '兑水圣水', icon: '净', rarity: 'rare',
    effects: { cleanseHealPct: 0.06, maxHp_add: 15, atk_mult: 0.95 }, tag: '净化流 · 生存',
    desc: '半瓶圣水，半瓶井水。神父说心诚则灵。你喝过，觉得管用的是井水那半瓶。'
  },
  {
    id: 'shadow_brand', name: '锁骨黑印', icon: '烙', rarity: 'epic',
    effects: { dodge_add: 0.1, crit_add: 0.08 }, tag: '闪避 / 暴击',
    desc: '烙在锁骨下面，夜里发烫。烙印的人没说过为什么选这个位置。你跑起来比从前快，影子跟得也比从前紧。'
  },
  {
    id: 'war_drum', name: '兽皮鼓', icon: '鼓', rarity: 'rare',
    effects: { atkSpeed_mult: 1.12, moveSpeed_mult: 1.04 }, tag: '攻速 / 机动',
    desc: '一小片绷紧的皮。敲一下，心跳就跟上。老兵说鼓声一响就没得退了——他说这话的时候已经没有退路。'
  },
  {
    id: 'soul_prism', name: '七魂棱镜', icon: '棱', rarity: 'legend',
    effects: { skillDmg_mult: 1.4, executeThreshold: 0.08, maxHp_mult: 0.85 }, tag: '法师 / 收割',
    desc: '棱镜里封着七道没散尽的魂。它们轮流替你施法，每换一次，里面就空一格。'
  },
  {
    id: 'succubus_ring', name: '半阖眼戒', icon: '魅', rarity: 'epic',
    effects: { lifesteal_add: 0.03, atk_mult: 1.12, maxHp_mult: 0.9 }, tag: '吸血 / 欲望',
    desc: '戒面是一只半阖的眼。戴上以后，你会在敌人流血时觉得舒服。这种舒服不该在这个时候出现。'
  },
  {
    id: 'lust_choker', name: '抓痕颈环', icon: '环', rarity: 'rare',
    effects: { atkSpeed_mult: 1.15, damageTaken_mult: 1.1 }, tag: '攻速 / 风险',
    desc: '皮革内侧刻着名字，被指甲划得看不清了。你出手更快，挨打也更疼。前任主人大概也是这么想的。'
  },
  {
    id: 'bound_heart', name: '无孔心锁', icon: '锁', rarity: 'epic',
    effects: { maxHp_add: 30, moveSpeed_mult: 0.9, crit_add: 0.06 }, tag: '生存 / 束缚',
    desc: '心形的锁，没有钥匙孔。扣上以后胸口多了一声心跳。你数过，比自己的慢两拍。'
  },
  {
    id: 'sinful_whip', name: '倒刺鞭', icon: '鞭', rarity: 'rare',
    effects: { atk_mult: 1.2, range_mult: 1.1, defense_add: -2 }, tag: '近战 / 距离',
    desc: '鞭梢嵌着倒刺，会自己找最疼的地方。前几个人用过它，名字都磨掉了，手法留下来了。'
  },
  {
    id: 'incubus_horn', name: '温角', icon: '角', rarity: 'epic',
    effects: { skillDmg_mult: 1.25, maxMana_add: 20, regenPct_add: -0.004 }, tag: '法师 / 梦魇',
    desc: '角尖是温的，别人的梦留下的。法术变利了，觉变浅了。你开始记得自己梦里的内容。'
  },
  {
    id: 'pleasure_chain', name: '祷词锁链', icon: '链', rarity: 'rare',
    effects: { revive_once: 1, maxHp_mult: 0.88, dodge_add: 0.05 }, tag: '保命 / 禁忌',
    desc: '链节上刻着祷词，不是这个国家的文字。缠上手腕，疼和痒一起变远了。你还感觉得到自己在流血。'
  },
  {
    id: 'torn_letter', name: '半封信', icon: '信', rarity: 'common',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '边烧了，剩半句：“等打完这一仗，我就……”落款被水泡开。写信的人和收信的人，都没能确认这句话的后半截。'
  },
  {
    id: 'empty_frame', name: '擦薄的相框', icon: '框', rarity: 'common',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '里面没有照片，玻璃被擦得很薄。背面刻着一句：“别让她看见我现在的样子。”刻字的人没有签名。'
  },
  {
    id: 'rusty_key', name: '磨齿钥匙', icon: '钥', rarity: 'rare',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '齿磨平了，挂在腰间会轻轻响。它应该开过什么。门还在不在，没人知道。'
  },
  {
    id: 'wax_doll', name: '蜡脸人偶', icon: '偶', rarity: 'rare',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '半张脸被烛泪盖住，另外半张在笑。左手少了根小指，断口很旧，被摸了很多年。'
  },
  {
    id: 'unfinished_map', name: '半张地图', icon: '图', rarity: 'epic',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '画到海岸线外就停了，笔没收。角落写着：“此处之后，别信罗盘。”写字的人没有继续往南。'
  },
  {
    id: 'forgotten_crown', name: '玩具王冠', icon: '冠', rarity: 'legend',
    effects: {}, storyOnly: true, tag: '故事藏品',
    desc: '冠内侧有一排被凿平的名字，凿得很用力。戴着它不会变强，只是偶尔梦见一座没有门的宫殿。'
  },
  {
    id: 'old_callus', name: '老茧', icon: '茧', rarity: 'rare',
    effects: { killGrowth: { maxHp_mult: 1.01, defense_mult: 1.01 } }, tag: '成长 / 生存',
    desc: '不是甲，是磨出来的那层。每倒下一个，握刀的地方就再厚一点，后来连小臂也是。有人拿刀试过，划开一道，底下还是茧。'
  },
  {
    id: 'fed_blade', name: '喂刃', icon: '锋', rarity: 'rare',
    effects: { killGrowth: { atk_mult: 1.01 } }, tag: '成长 / 输出',
    desc: '刀不擦。见过血就比前一天快一点，快得连持刀的人都追不上。有人试着收手，刀先钝了。'
  },
  {
    /* 单次实际受伤 ≥ 最大生命 hpPct 时触发；3 秒内从满值线性衰减到 0，重复触发只刷新不叠层。
       增益走独立乘区，在使用点计算，不进 recalc：避免被移速软上限截断，也不污染面板基础值。 */
    id: 'adrenaline', name: '肾上腺素', icon: '激', rarity: 'epic',
    effects: { adrenaline: { hpPct: 0.10, moveSpeed: 0.30, atkSpeed: 0.20, duration: 3 } }, tag: '应激 / 机动',
    desc: '挨到那一下，腿先动了，手也快了。三秒之后，身体把账还回去。'
  }
];

/* ---------- 8. 诅咒表（第 9 节） ----------
 * v50：诅咒只保留负面效果，旧数据中的正向诱饵在 player.baseCurseEffects 中统一过滤。
 * Boss 专属诅咒带 bossOnly 标记，只由对应 Boss 击败后掉落，不进入随机诅咒池。 */
RG.CURSES = [
  {
    id: 'blood_oath', name: '血誓', icon: '咒', rarity: 'curse',
    neg: '最大生命 -25%',
    effects: { maxHp_mult: 0.75 },
    desc: '签过字的那块石头开始渗血。你走一步，就有人在别处记一笔账。'
  },
  {
    id: 'glass_body', name: '反噬', icon: '咒', rarity: 'curse',
    neg: '受到伤害 +30%',
    effects: { damageTaken_mult: 1.3 },
    desc: '骨头变成薄玻璃。你还能动，只是每挨一下都要担心碎。'
  },
  {
    id: 'greedy_gaze', name: '贪婪', icon: '咒', rarity: 'curse',
    neg: '防御 -6 · 最大生命 -8%',
    effects: { defense_add: -6, maxHp_mult: 0.92 },
    desc: '眼睛只认得钱。你看得见钱袋在哪里，看不见刀从哪里来。'
  },
  {
    id: 'slow_curse', name: '怠惰', icon: '咒', rarity: 'curse',
    neg: '攻速 -25% · 移速 -10%',
    effects: { atkSpeed_mult: 0.75, moveSpeed_mult: 0.9 },
    desc: '手脚像陷在泥里。打出去的每一拳都慢半拍，挨打时皮却变厚了。'
  },
  {
    id: 'blind_rage', name: '暴怒', icon: '咒', rarity: 'curse',
    neg: '射程 -30% · 防御力 -50%',
    effects: { range_mult: 0.7, defense_mult: 0.5 },
    desc: '看不远了，也不想看远。近处的伤口会裂得更深。'
  },
  {
    id: 'hollow_bones', name: '虚无', icon: '咒', rarity: 'curse',
    neg: '最大生命 -15% · 每秒流失 0.3% 最大生命',
    effects: { maxHp_mult: 0.85, regenPct_add: -0.003 },
    desc: '骨头中间空了。你轻得能跳起来，也轻得能被风吹倒。'
  },
  {
    id: 'mana_burn', name: '枯萎', icon: '咒', rarity: 'curse',
    neg: '冷却缩减 -8% · 攻击力 -10% · 每秒法力 -5',
    effects: { cdr_add: -0.08, atk_mult: 0.9, manaRegen_add: -5 },
    desc: '法力在身体里发酸。能念的咒少了，念出来的每一句都更狠。'
  },
  {
    id: 'caravan_doom', name: '饥荒', icon: '祸', rarity: 'curse',
    neg: '最大生命 -15% · 攻击力 -15% · 移速 -15% · 金币 -30%',
    effects: { maxHp_mult: 0.85, atk_mult: 0.85, moveSpeed_mult: 0.85, gold_mult: 0.7 },
    desc: '你抢走了商队的货物，也接下了他们的命运。'
  },
  {
    id: 'iron_shackle', name: '怯懦', icon: '镣', rarity: 'curse',
    neg: '移速 -20% · 闪避 -8%',
    effects: { moveSpeed_mult: 0.8, dodge_add: -0.08 },
    desc: '脚踝上一圈冷铁，没有钥匙孔。你迈不开大步。有人砍过它，刀崩了，它没坏。'
  },

  {
    id: 'wither_touch', name: '腐朽', icon: '枯', rarity: 'curse',
    neg: '攻击力 -12% · 每秒流失 0.4% 最大生命',
    effects: { atk_mult: 0.88, regenPct_add: -0.004 },
    desc: '墓里伸出来的一只手搭在肩上，没有松。它教会你更狠的咒，也把你身上的热一点点拿走。'
  },

  {
    id: 'blind_eye', name: '偏执', icon: '盲', rarity: 'curse',
    neg: '射程 -25% · 暴击率 -8%',
    effects: { range_mult: 0.75, crit_add: -0.08 },
    desc: '眼前一层灰。远处看不清了，近处的东西反而看得准——尤其是弱点。'
  },

  {
    id: 'hollow_chest', name: '空虚', icon: '膛', rarity: 'curse',
    neg: '最大生命 -20% · 防御 -4',
    effects: { maxHp_mult: 0.8, defense_add: -4 },
    desc: '胸口少了东西，说不上是什么。你跑得快了，站得也稳不住了。'
  },

  {
    id: 'mana_rot', name: '狂妄', icon: '蚀', rarity: 'curse',
    neg: '最大法力 -25 · 冷却缩减 -6%',
    effects: { maxMana_add: -25, cdr_add: -0.06 },
    desc: '经脉里的法力开始变味。招式变少了，剩下的每一招都带着酸。'
  },

  {
    id: 'greedy_hand', name: '攫取', icon: '贪', rarity: 'curse',
    neg: '受到伤害 +20% · 移速 -10%',
    effects: { damageTaken_mult: 1.2, moveSpeed_mult: 0.9 },
    desc: '手比脑子快。钱捡到了，人也站到了刀口下面。'
  },

  {
    id: 'frost_vein', name: '寒意', icon: '霜', rarity: 'curse',
    neg: '攻速 -18% · 移速 -8%',
    effects: { atkSpeed_mult: 0.82, moveSpeed_mult: 0.92 },
    desc: '血里结了细冰。你抬手慢了半拍，碰你的人也会慢半拍。'
  },

  {
    id: 'doom_bell', name: '丧钟', icon: '钟', rarity: 'curse',
    neg: '最大生命 -12% · 攻击力 -10% · 金币 -20%',
    effects: { maxHp_mult: 0.88, atk_mult: 0.9, gold_mult: 0.8 },
    desc: '耳边一声钟没敲完。它压着你的命和钱，偶尔替你喊一嗓子。'
  },

  {
    id: 'lust_curse', name: '欲念', icon: '欲', rarity: 'curse',
    neg: '受到伤害 +18% · 移速 -8%',
    effects: { damageTaken_mult: 1.18, moveSpeed_mult: 0.92 },
    desc: '皮肤底下有东西在爬。你出手越来越快，停不下来。'
  },

  {
    id: 'pain_binding', name: '灼烧', icon: '灼', rarity: 'curse',
    neg: '防御 -5 · 每秒流失 0.5% 最大生命',
    effects: { defense_add: -5, regenPct_add: -0.005 },
    desc: '伤口像是在燃烧。'
  },

  {
    id: 'hollow_womb', name: '孤寂', icon: '巢', rarity: 'curse',
    neg: '最大生命 -18% · 每秒法力 -3',
    effects: { maxHp_mult: 0.82, manaRegen_add: -3 },
    desc: '腹中是空的，凉。施法能填一会儿，填不满。'
  },

  {
    id: 'shame_brand', name: '羞耻', icon: '羞', rarity: 'curse',
    neg: '金币 -25% · 移速 -10%',
    effects: { gold_mult: 0.75, moveSpeed_mult: 0.9 },
    desc: '羞耻烙在看不见的地方。你想躲，躲开以后打回去更狠。'
  },

  {
    id: 'nightmare_bond', name: '梦魇', icon: '梦', rarity: 'curse',
    neg: '最大法力 -20 · 受到伤害 +15%',
    effects: { maxMana_add: -20, damageTaken_mult: 1.15 },
    desc: '梦里签了字。醒来法力少了，记住的咒文多了。'
  },
  {
    id: 'blood_contract', name: '血债', icon: '契', rarity: 'curse',
    neg: '每秒流失 0.8% 最大生命',
    effects: { regenPct_add: -0.008 },
    desc: '石头上那道签名渗血了。你每走一步，都在替签名的人还债。'
  },
  {
    id: 'fading_memory', name: '遗忘税', icon: '忘', rarity: 'curse',
    neg: '经验获取 -20%',
    effects: { exp_mult: 0.8 },
    desc: '你每记住一件事，就会忘掉另一件。经验球落进掌心时，已经轻了一截。'
  },
  {
    id: 'black_market_debt', name: '逆价契', icon: '契', rarity: 'curse',
    neg: '商队买价 +20% · 出售价 -20%',
    effects: { caravanBuy_mult: 1.2, caravanSell_mult: 0.8 },
    desc: '商队的账本只认你的名字。进货越贵，脱手越贱。'
  },
  {
    id: 'dull_battle', name: '熄火战意', icon: '熄', rarity: 'curse',
    neg: '怒气获取 -25% · 连击保留时间 -25%',
    effects: { rageGain_mult: 0.75, comboDuration_mult: 0.75 },
    desc: '战意像湿柴，点燃得慢也熄得快。怒气来得更少，连击也更难维持。'
  },
  {
    id: 'boss_heavy', name: '重压', icon: '压', rarity: 'curse', bossOnly: true,
    neg: '攻速 -12% · 攻击力 -8%',
    effects: { atkSpeed_mult: 0.88, atk_mult: 0.92 },
    desc: '统领倒了，铁靴还在你肩上。挥一次刀，沉一次。'
  },
  {
    id: 'boss_slime', name: '酸蚀', icon: '酸', rarity: 'curse', bossOnly: true,
    neg: '防御力 -15% · 受到伤害 +12%',
    effects: { defense_mult: 0.85, damageTaken_mult: 1.12 },
    desc: '酸留在伤口边上，不疼。盔甲一天薄一层。'
  },
  {
    id: 'boss_skeleton', name: '骨枯', icon: '枯', rarity: 'curse', bossOnly: true,
    neg: '最大生命 -8% · 防御 -4',
    effects: { maxHp_mult: 0.92, defense_add: -4 },
    desc: '将军的骨粉进了血。你还站着，里面有一小块开始风化。'
  },
  {
    id: 'boss_archer', name: '狩猎', icon: '狩', rarity: 'curse', bossOnly: true,
    neg: '暴击率 -10% · 暴击伤害 -20%',
    effects: { crit_add: -0.1, critDmg_add: -0.2 },
    desc: '守望的最后一箭没有射穿你。它擦过去，留了个记号。'
  },
  {
    id: 'boss_bat', name: '夜缚', icon: '夜', rarity: 'curse', bossOnly: true,
    neg: '移速 -12%',
    effects: { moveSpeed_mult: 0.88 },
    desc: '尖啸钻进脚踝。你跑得越快，背后那只手就拽得越紧。'
  },
  {
    id: 'boss_mage', name: '坍缩', icon: '坍', rarity: 'curse', bossOnly: true,
    neg: '技能伤害 -15% · 冷却缩减 -12%',
    effects: { skillDmg_mult: 0.85, cdr_add: -0.12 },
    desc: '畸体的残响缠住了术式。咒文还是念得完，只是暗了一截。'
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
  longbow_string: 'iron_shackle',
  frost_heart: 'frost_vein',
  merchant_seal: 'caravan_doom'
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
  heavy: { type: 'heavy', name: '重装兵', hp: 80, atk: 12, speed: 55, exp: 12, radius: 24, color: '#F97316', shape: 'heavy', ai: 'chase', defense: 12, weak: 'lightning', resist: 'fire' },
  /* 猎场守望专属猎犬：只作为 Boss 召唤物，不进入普通波次解锁池 */
  hound: { type: 'hound', name: '猎犬', hp: 38, atk: 8, speed: 155, exp: 5, radius: 15, color: '#D6A56A', shape: 'hound', ai: 'chase', weak: 'frost', resist: 'poison' },
  /* 重装统领专属召唤物：沿用 heavy 轮廓，不进入普通波次解锁池 */
  shieldman: { type: 'heavy', name: '盾兵', hp: 70, atk: 7, speed: 45, exp: 5, radius: 18, color: '#FDBA74', shape: 'heavy', ai: 'chase', defense: 16, weak: 'lightning', resist: 'fire' }
};
/* 商队守卫：事件专属精英，1 重装 / 2 弓箭 / 1 术士。
 * 重装负责截停，弓手借阵型掩护，术士只预判落点，不再突脸。 */
RG.CARAVAN_GUARDS = {
  heavy: {
    name: '商队重装', color: '#FB923C', hpMult: 3.6, atkMult: 1.6, defense: 12,
    radius: 32, speed: 70, expMult: 1.8, firstDelay: 1.1,
    guardAnchor: { leash: 300, radius: 170 },
    skillIds: ['shield_bash', 'quake'],
    skills: {
      shield_bash: {
        kind: 'slam', warn: 'circle', label: '盾击截停', telegraph: 0.5, cd: 4.5,
        radius: 145, mult: 1.25, knock: 22, slow: 0.25, slowDur: 1.2, rangePref: 'near'
      },
      quake: {
        kind: 'slam', warn: 'circle', label: '战锤震慑', telegraph: 0.7, cd: 5.5,
        radius: 160, mult: 1.0, knock: 18, rangePref: 'near',
        pulses: [
          { delay: 0.0, kind: 'circle', radius: 160, mult: 1.0, knock: 18, shake: 7 },
          { delay: 0.42, kind: 'ring', inner: 105, outer: 215, mult: 0.65, knock: 12, shake: 5 }
        ]
      }
    },
    summon: { hpTriggers: [] },
    enrage: { hp: 0, cdScale: 1, attackScale: 1 }
  },
  archer: {
    name: '商队弓手', color: '#FBBF24', hpMult: 3.0, atkMult: 1.45, defense: 5,
    radius: 19, speed: 94, expMult: 1.6, keep: 260, firstDelay: 0.9,
    formation: { radius: 125, side: 72, keep: 300 },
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
    name: '商队术士', color: '#C084FC', hpMult: 2.8, atkMult: 1.45, defense: 4,
    radius: 19, speed: 78, expMult: 1.6, keep: 280, firstDelay: 1.0,
    formation: { radius: 215, side: 80, keep: 360 },
    formationLink: { sourceType: 'heavy', damageReduction: 0.2 },
    skillIds: ['nova', 'retreat'],
    skills: {
      nova: {
        kind: 'markburst', warn: 'targetCircle', label: '奥术烙印', telegraph: 0.9, cd: 5.2,
        radius: 135, mult: 1.3, markDelay: 1.0,
        /* 落点印记不可被打碎：原 nodeHpPct 只给 3 点血，玩家自动攻击会顺手把它打碎、导致零伤害 */
        breakable: false, markLabel: '奥术烙印',
        slow: 0.3, slowDur: 1.5, rangePref: 'any'
      },
      retreat: {
        kind: 'retreat', warn: 'targetCircle', label: '相位退步', telegraph: 0.4, cd: 6.5,
        distance: 220, radius: 42, preferAlly: true, rangePref: 'near'
      }
    },
    summon: { hpTriggers: [] },
    enrage: { hp: 0, cdScale: 1, attackScale: 1 }
  }
};

/* 两名弓手共享基础模板，但事件战按实例选择不同技能，避免行为完全复制。 */
RG.CARAVAN_GUARD_VARIANTS = {
  sniper: { skillIds: ['snipe'] },
  suppressor: {
    skillIds: ['volley'],
    skills: {
      volley: {
        kind: 'volley', warn: 'cone', label: '压制连射', telegraph: 0.65, cd: 4.5,
        count: 5, spread: 0.5, speed: 430, mult: 0.48, range: 520, rangePref: 'any'
      }
    }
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
    hpMult: 6, atkMult: 2.0, defense: 12, radius: 48, speed: 60, expMult: 1.5,
    firstDelay: 1.4,
    skillIds: ['charge', 'slam', 'gravity_chain', 'iron_wall'],
    utility: 'iron_wall',
    skills: {
      charge: {
        kind: 'charge', warn: 'line', label: '重装冲撞', telegraph: 0.55, cd: 6,
        speed: 720, dash: 420, mult: 1.3, knock: 26, width: 100, rangePref: 'far',
        hitRecover: 0.55, whiffRecover: 1.1,
        /* 裂痕只封锁冲锋路线，不再长时间覆盖整个战场 */
        trail: { kind: 'zone', radius: 62, dur: 1.6, mult: 0.32, slow: 0.25, interval: 0.12 }
      },
      slam: {
        kind: 'slam', warn: 'circle', label: '三段震地', telegraph: 0.7, cd: 7,
        radius: 180, mult: 1.2, knock: 28, rangePref: 'near',
        /* 中心圆 -> 内环 -> 外环；预警同步显示全部三段范围 */
        pulses: [
          { delay: 0.0, kind: 'circle', radius: 180, mult: 1.2, knock: 28, shake: 10 },
          { delay: 0.34, kind: 'ring', inner: 105, outer: 230, mult: 0.65, knock: 18, shake: 7 },
          { delay: 0.72, kind: 'ring', inner: 165, outer: 290, mult: 0.65, knock: 18, shake: 7 }
        ]
      },
      gravity_chain: {
        kind: 'gravity', warn: 'line', label: '重力锁链', telegraph: 0.6, cd: 7.5,
        length: 430, width: 72, mult: 1.05, pull: 120, lineLock: true, rangePref: 'mid',
        debuff: { duration: 3.5, attackSpeedPct: 0.2, moveSpeedPct: 0.2, critFlat: 0.08 },
        /* 命中后接一段短冲撞，给玩家明确的“链中→横移”连续应对 */
        followup: {
          delay: 0.42, telegraph: 0.28, speed: 820, dash: 280, width: 92,
          mult: 1.0, knock: 22, hitRecover: 0.7, whiffRecover: 0.95
        }
      },
      iron_wall: {
        kind: 'guard', warn: 'circle', label: '盾墙推进', telegraph: 0.4, cd: 10,
        dur: 2.0, advanceSpeed: 85, frontArc: Math.PI, frontReduction: 0.6,
        radius: 160, rangePref: 'mid', breakDamagePct: 0.2,
        bash: { radius: 160, mult: 1.05, knock: 24 }
      }
    },
    summon: {
      hpTriggers: [0.6], count: 2, types: ['shieldman'], summonRadius: 120,
      link: { bossDamageReduction: 0.1, onAllDead: { stagger: 1.2 } }
    },
    enrage: { hp: 0.35, cdScale: 0.75, attackScale: 0.85 }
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
        label: '杀光商队，夺走货物', desc: '进入商队守卫战：击败 1 名重装、2 名弓箭、1 名术士（全员精英），胜利后获得 ' +
          RG.CFG.events.caravanGoods + ' 件藏品并背负「满载之祸」；击败全部守卫后另有 ' +
          Math.round(RG.CFG.events.caravanEyeChance * 100) + '% 概率获得「商队的印章」（不会重复获得）',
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
  },
  {
    id: 'bone_altar', title: '腐骨祭坛', icon: '骸',
    text: '白骨堆成的祭台中央摆着一只空碗。碗沿的暗色还没干，像是刚有人在这里许过愿。',
    options: [
      {
        label: '割腕填碗', desc: '失去 15% 当前生命，随机主动技能 +1 级；有 30% 概率招来诅咒',
        risk: '30% 概率获得诅咒', requiresSkill: true, costText: '-15% 当前生命',
        cost: { hpPct: 0.15 }, effect: { skillLv: 1, curseChance: 0.3 }
      },
      {
        label: '取走骨符', desc: '从白骨间摘下一枚骨符，获得 1 件随机藏品，但会背上「怯懦」',
        risk: '附带怯懦（移速 -20% · 闪避 -8%）', costText: '藏品 +1 · 诅咒 +1',
        effect: { collectible: 1, curse: 'iron_shackle' }
      },
      { label: '绕开祭坛', desc: '不去碰那只碗，回复 6% 最大生命，喘一口气继续赶路', costText: '+6% 最大生命', effect: { healPct: 0.06 } }
    ]
  },
  {
    id: 'gallow_grove', title: '绞架林', icon: '缢',
    text: '一排绞架立在无风的林子里，绳套还轻轻晃着。树下散落着几只没被收走的靴子。',
    options: [
      {
        label: '翻检靴子', desc: '搜走遗物，获得 55 金币；有 25% 概率惊动这里的怨念',
        risk: '25% 概率获得诅咒', costText: '+55 金', effect: { gold: 55, curseChance: 0.25 }
      },
      {
        label: '解下绳结', desc: '把绳套当作护符带走，获得 1 件随机藏品，但会背上「饥荒」',
        risk: '附带饥荒（生命/攻击/移速/金币全降）', costText: '藏品 +1 · 诅咒 +1',
        effect: { collectible: 1, curse: 'caravan_doom' }
      },
      { label: '低头走过', desc: '不惊动任何一具悬挂之物，回复 7% 最大生命', costText: '+7% 最大生命', effect: { healPct: 0.07 } }
    ]
  },
  {
    id: 'nameless_grave', title: '无名坟丘', icon: '冢',
    text: '一座没有碑文的土坟，新翻的泥上压着一块石板。石板下露出半截衣角。',
    options: [
      {
        label: '掘开坟丘', desc: '取走随葬品，获得 1 件随机藏品，但会背上「空虚」',
        risk: '附带空虚（生命 -20% · 防御 -4）', costText: '藏品 +1 · 诅咒 +1',
        effect: { collectible: 1, curse: 'hollow_chest' }
      },
      { label: '压好石板', desc: '把石板重新压严，低声致歉，回复 9% 最大生命', costText: '+9% 最大生命', effect: { healPct: 0.09 } },
      {
        label: '撬走石板', desc: '石板本身能换些钱，获得 60 金币；有 20% 概率被墓主记恨',
        risk: '20% 概率获得诅咒', costText: '+60 金', effect: { gold: 60, curseChance: 0.2 }
      }
    ]
  },
  {
    id: 'blood_moon_priest', title: '血月祭司', icon: '祭',
    text: '红月当头，一个披兜帽的人正对着空地低声念诵。他脚边的石圈里，蜡烛一支接一支地灭了。',
    options: [
      {
        label: '加入仪式', desc: '失去 12% 当前生命作为献祭，随机主动技能 +1 级；有 35% 概率被月色污染',
        risk: '35% 概率获得诅咒', requiresSkill: true, costText: '-12% 当前生命',
        cost: { hpPct: 0.12 }, effect: { skillLv: 1, curseChance: 0.35 }
      },
      { label: '打断仪式', desc: '掀翻石圈，祭司仓皇逃走，落下 70 金币', costText: '+70 金', effect: { gold: 70 } },
      {
        label: '偷走圣物', desc: '趁他念诵时取走祭器，获得 1 件随机藏品，但会招来「血誓」',
        risk: '附带血誓（生命 -25% · 攻击 +20%）', costText: '藏品 +1 · 诅咒 +1',
        effect: { collectible: 1, curse: 'blood_oath' }
      }
    ]
  },
  {
    id: 'plague_house', title: '瘟疫废屋', icon: '疫',
    text: '门窗钉死，缝里透出腐甜的气味。屋主大概没能等到有人来开这扇门。',
    options: [
      {
        label: '破门搜刮', desc: '闯进屋内翻找，获得 1 件随机藏品，但会染上「腐朽」',
        risk: '附带腐朽（攻击 -12% · 持续流失生命）', costText: '藏品 +1 · 诅咒 +1',
        effect: { collectible: 1, curse: 'wither_touch' }
      },
      { label: '门外祈祷', desc: '不进去，只在门外站了一会儿，回复 8% 最大生命', costText: '+8% 最大生命', effect: { healPct: 0.08 } },
      { label: '撬门板', desc: '从门上撬两块木板带走，能换 40 金币', costText: '+40 金', effect: { gold: 40 } }
    ]
  },
  {
    id: 'spectral_ferry', title: '幽冥渡口', icon: '渡',
    text: '河面没有船，只有一条系在雾里的缆绳。对岸有人影站在那里，等着谁来搭话。',
    options: [
      {
        label: '付钱渡河', desc: '花 40 金币请摆渡人载你一程，安全抵达对岸，回复 12% 最大生命',
        costText: '-40 金 · +12% 最大生命', cost: { gold: 40 }, effect: { healPct: 0.12 }
      },
      {
        label: '强行涉水', desc: '抓着缆绳自己趟过去，捡到 65 金币；有 30% 概率被河水缠上',
        risk: '30% 概率获得诅咒', costText: '+65 金', effect: { gold: 65, curseChance: 0.3 }
      },
      {
        label: '向摆渡人问路', desc: '和那道影子交谈，随机主动技能 +1 级；有 25% 概率听懂了不该听的东西',
        risk: '25% 概率获得诅咒', requiresSkill: true, costText: '技能 +1 级',
        effect: { skillLv: 1, curseChance: 0.25 }
      }
    ]
  },
  {
    id: 'still_chapel', title: '静默礼拜堂', icon: '堂',
    text: '一座没有神像的小教堂，长椅上落着薄灰。烛台里的火却像刚被点燃。',
    options: [
      {
        label: '痛悔告解', desc: '洗去 1 个诅咒（最近获得的先消去），并回复 6% 最大生命',
        requiresCurse: true, costText: '诅咒 -1 · +6% 最大生命', effect: { cleanse: 1, healPct: 0.06 }
      },
      {
        label: '点燃蜡烛', desc: '花 25 金安静祈祷，回复 14% 最大生命',
        costText: '-25 金 · +14% 最大生命', cost: { gold: 25 }, effect: { healPct: 0.14 }
      },
      { label: '整理长椅', desc: '打扫时捡到信徒遗落的 30 金币', costText: '+30 金', effect: { gold: 30 } }
    ]
  },
  {
    id: 'moon_well', title: '月亮井', icon: '月',
    text: '井水映着一轮并不属于此时的月亮。水面没有风，却有细小的涟漪在扩散。',
    options: [
      {
        label: '饮下井水', desc: '井水洗净 1 个诅咒；带着最后一滴泪时，还会一并化作治疗',
        requiresCurse: true, costText: '诅咒 -1', effect: { cleanse: 1 }
      },
      {
        label: '对月许愿', desc: '月光滑过剑尖，随机主动技能 +1 级',
        requiresSkill: true, costText: '技能 +1 级', effect: { skillLv: 1 }
      },
      { label: '打一桶水', desc: '把井水卖给路过的旅人，获得 35 金币', costText: '+35 金', effect: { gold: 35 } }
    ]
  },
  {
    id: 'dawn_shrine', title: '晨曦神龛', icon: '曦',
    text: '石龛朝向东方，第一缕光正落在空出的掌印上。那里像是在等人把手放上去。',
    options: [
      {
        label: '把手放上去', desc: '晨光洗去 1 个诅咒，并回复 5% 最大生命',
        requiresCurse: true, costText: '诅咒 -1 · +5% 最大生命', effect: { cleanse: 1, healPct: 0.05 }
      },
      {
        label: '献上金币', desc: '花 30 金点起一整排灯，回复 15% 最大生命',
        costText: '-30 金 · +15% 最大生命', cost: { gold: 30 }, effect: { healPct: 0.15 }
      },
      { label: '收起供钱', desc: '龛前压着几枚旧币，拿走后获得 40 金币', costText: '+40 金', effect: { gold: 40 } }
    ]
  },
  {
    id: 'quiet_spring', title: '低语清泉', icon: '泉',
    text: '泉水从石缝里渗出，水底铺着洗净的旧布条。每一条上都写着别人的愿望。',
    options: [
      {
        label: '洗去污秽', desc: '把身上的 1 个诅咒留在泉底',
        requiresCurse: true, costText: '诅咒 -1', effect: { cleanse: 1 }
      },
      { label: '系上布条', desc: '写下自己的愿望，回复 10% 最大生命', costText: '+10% 最大生命', effect: { healPct: 0.1 } },
      { label: '拾起旧币', desc: '布条间压着几枚旧币，获得 32 金币', costText: '+32 金', effect: { gold: 32 } }
    ]
  },
  {
    id: 'white_deer_grove', title: '白鹿林', icon: '鹿',
    text: '林间空地上站着一头白鹿，它不躲人，只是静静看着你。地上散落着干净的苔藓。',
    options: [
      {
        label: '跟随白鹿', desc: '它带你找到一株药草，获得 1 件随机藏品',
        costText: '藏品 +1', effect: { collectible: 1 }
      },
      { label: '铺苔藓休息', desc: '在软苔上睡一会儿，回复 12% 最大生命', costText: '+12% 最大生命', effect: { healPct: 0.12 } },
      { label: '拾起钱袋', desc: '林口捡到旅人遗失的钱袋，获得 25 金币', costText: '+25 金', effect: { gold: 25 } }
    ]
  },
  {
    id: 'hermit_hut', title: '隐者小屋', icon: '隐',
    text: '木屋里没有神像，只有一桌药草和摊开的旧书。主人不在，门也没有锁。',
    options: [
      {
        label: '研读旧书', desc: '书页上的批注让你若有所悟，随机主动技能 +1 级',
        requiresSkill: true, costText: '技能 +1 级', effect: { skillLv: 1 }
      },
      { label: '服下汤药', desc: '灶上还温着药，回复 11% 最大生命', costText: '+11% 最大生命', effect: { healPct: 0.11 } },
      { label: '整理药草', desc: '带走一捆能卖钱的药草，获得 38 金币', costText: '+38 金', effect: { gold: 38 } }
    ]
  },
  {
    id: 'forest_witch', title: '森林女巫', icon: '巫',
    text: '林间木屋前挂着两口小锅，一锅煮着绿色药水，一锅煮着红色。戴尖帽的老妇抬眼看你：「颜色是给你看的，效果给我定。」',
    options: [
      {
        label: '喝下绿色药水', desc: '瓶身冰凉。60% 概率某项属性 +10%，40% 概率某项属性 -10%；结果与颜色无关，可能变强，也可能变弱',
        risk: '结果随机：60% 增益 / 40% 减益', costText: '属性随机 ±10%',
        effect: { randomStat: { upChance: 0.6, up: 0.1, down: 0.1 } }
      },
      {
        label: '喝下红色药水', desc: '瓶身温热。概率与绿瓶完全相同：60% 概率某项属性 +10%，40% 概率某项属性 -10%；颜色不参与判定',
        risk: '结果随机：60% 增益 / 40% 减益', costText: '属性随机 ±10%',
        effect: { randomStat: { upChance: 0.6, up: 0.1, down: 0.1 } }
      },
      { label: '直接无视', desc: '把钱袋捂紧，绕开两口锅继续赶路。什么都不会发生', costText: '无变化', effect: {} }
    ]
  },
  {
    id: 'broken_statue', title: '破碎雕像', icon: '像',
    text: '一尊倒伏的神像，脸已被砸去半边。碎石间长出的野草说明它在这里躺了很久，底座却还温热。',
    options: [
      {
        label: '修补雕像', desc: '把碎石一块块拼回去。70% 概率获得 1 件随机藏品（藏品已满则折算 60 金）；30% 概率雕像是陷阱，招来 1 个随机诅咒',
        risk: '30% 概率触发陷阱并获得诅咒', costText: '藏品 +1 或 诅咒 +1',
        effect: { statueRepair: { goodChance: 0.7 } }
      },
      { label: '靠着雕像休息', desc: '在背风处坐一会儿，回复 14% 最大生命', costText: '+14% 最大生命', effect: { healPct: 0.14 } },
      { label: '直接离开', desc: '不碰那尊雕像，转身继续赶路。什么都不会发生', costText: '无变化', effect: {} }
    ]
  },
  {
    id: 'element_attunement', title: '元素共鸣', icon: '素', alignment: 'special', skippable: true,
    text: '六股元素力量在此交汇。选择一种派系，使你的攻击获得额外效果。',
    options: RG.ELEMENT_AFFINITY_ORDER.map(function (id) {
      return {
        element: id,
        label: RG.ELEMENTS[id].name + '派系',
        desc: '使普通攻击与技能命中附带' + RG.ELEMENTS[id].name + '派系效果。',
        costText: '获得派系',
        effect: { setElementAffinity: id }
      };
    })
  }
];

/* 事件阵营与可破坏目标由数据显式声明；不支持破坏的事件不生成破坏选项。 */
[
  { id: 'blood_altar', alignment: 'neutral', target: { label: '血色祭坛', action: 'destroy' } },
  { id: 'lost_caravan', alignment: 'neutral' },
  { id: 'name_stone', alignment: 'neutral', target: { label: '无名石碑', action: 'destroy' } },
  { id: 'bone_altar', alignment: 'neutral', target: { label: '腐骨祭坛', action: 'destroy' } },
  { id: 'gallow_grove', alignment: 'neutral', target: { label: '绞架与绳套', action: 'destroy' } },
  { id: 'nameless_grave', alignment: 'neutral', target: { label: '坟丘与石板', action: 'destroy' } },
  { id: 'blood_moon_priest', alignment: 'neutral', target: { label: '血月祭司', action: 'kill' } },
  { id: 'plague_house', alignment: 'neutral', target: { label: '瘟疫废屋', action: 'destroy' } },
  { id: 'spectral_ferry', alignment: 'neutral', target: { label: '摆渡人', action: 'kill' } },
  { id: 'still_chapel', alignment: 'friendly', target: { label: '礼拜堂烛台', action: 'destroy' } },
  { id: 'moon_well', alignment: 'friendly', target: { label: '月亮井', action: 'destroy' } },
  { id: 'dawn_shrine', alignment: 'friendly', target: { label: '晨曦神龛', action: 'destroy' } },
  { id: 'quiet_spring', alignment: 'friendly', target: { label: '低语清泉', action: 'destroy' } },
  { id: 'white_deer_grove', alignment: 'friendly', target: { label: '白鹿', action: 'kill' } },
  { id: 'hermit_hut', alignment: 'friendly', target: { label: '隐者的旧书', action: 'destroy' } },
  { id: 'forest_witch', alignment: 'neutral', target: { label: '森林女巫', action: 'kill' } },
  { id: 'broken_statue', alignment: 'neutral', target: { label: '破碎雕像', action: 'destroy' } }
].forEach(function (meta) {
  const event = RG.EVENTS.filter(function (item) { return item.id === meta.id; })[0];
  if (!event) throw new Error('事件缺少阵营配置：' + meta.id);
  event.alignment = meta.alignment;
  if (meta.target) event.destructiveTarget = meta.target;
});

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
  killGrowth: '击杀成长', adrenaline: '应激爆发',
  manaOnSkillHit: '技能命中回蓝',
  atkSpeed_add: '攻击速度', atkSpeed_mult: '攻击速度', range_mult: '射程',
  moveSpeed_mult: '移动速度', moveSpeed_add: '移动速度', cdr_add: '冷却缩减',
  lifesteal_add: '吸血', regen_add: '每秒生命', regenPct_add: '每秒最大生命', skillLv_add: '当前主动技能等级',
  reflect: '反伤', reflect_add: '反伤', skillDmg_mult: '技能伤害', maxMana_add: '最大法力',
  gold_mult: '金币获取', exp_mult: '经验获取', dodge_add: '闪避', damageTaken_mult: '受到伤害',
  caravanBuy_mult: '商队购买价格', caravanSell_mult: '商队出售价格',
  rageGain_mult: '怒气获取', comboDuration_mult: '连击保留时间',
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
  if (key === 'caravanBuy_mult') {
    const pct = Math.round(Math.abs(value - 1) * 100);
    return { text: '商队购买价格 ' + (value > 1 ? '+' : '-') + pct + '%', positive: value < 1, sign: false };
  }
  if (key === 'caravanSell_mult') {
    const pct = Math.round(Math.abs(value - 1) * 100);
    return { text: '商队出售价格 ' + (value > 1 ? '+' : '-') + pct + '%', positive: value > 1, sign: false };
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
  if (key === 'collectibleCap') {
    return { text: '藏品上限变为 1，只保留「超越生死」', positive: true, sign: false };
  }
  if (key === 'collectibleBless') {
    return { text: '非传说藏品属性反转；传说藏品与复活 / 斩杀 / 护盾等特性不变', positive: true, sign: false };
  }
  if (key === 'clearCollectibles') {
    return { text: '获得时清空所有诅咒与其他藏品，并回满生命', positive: true, sign: false };
  }
  if (key === 'noNaturalRegen') {
    return { text: '自然生命恢复与流失归零', positive: false, sign: false };
  }
  if (key === 'lifesteal_add') {
    return {
      text: '吸血 ' + Math.round(Math.abs(value) * 100) + '%（回复量按实际伤害×' +
        (RG.CFG.lifestealFactor || 0.5) + '）', positive: value >= 0, sign: true
    };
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
  if (key === 'killGrowth') {
    const seg = [];
    if (value.maxHp) seg.push('生命上限 +' + Number(value.maxHp));
    if (value.defense) seg.push('防御 +' + Number(value.defense));
    if (value.atk) seg.push('攻击 +' + Number(value.atk));
    return { text: '每击杀 1 名敌人：' + seg.join('、'), positive: true, sign: false };
  }
  if (key === 'adrenaline') {
    return {
      text: '单次受伤达到最大生命 ' + Math.round(value.hpPct * 100) + '% 时：移速 +' +
        Math.round(value.moveSpeed * 100) + '%、攻速 +' + Math.round(value.atkSpeed * 100) +
        '%，' + Number(value.duration) + ' 秒内线性衰减至 0',
      positive: true, sign: false
    };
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
