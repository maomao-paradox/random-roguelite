/* =========================================================
 * save.js — localStorage 战绩 / 命运碎片 / 局外解锁（15.7）
 * 所有读写包 try/catch：隐私模式下 localStorage 会抛错
 * ========================================================= */
window.RG = window.RG || {};

RG.Save = (function () {
  const KEY = 'rg_roguelite_v1';
  const RUN_KEY = 'rg_roguelite_run_v1';

  const empty = {
    bestWave: 0, bestLevel: 0, totalKills: 0, runs: 0, lastBuild: null,
    shards: 0, unlocked: {}, sigil: null,
    codex: { collectibles: {}, curses: {} },
    banned: { collectibles: [], curses: [] }
  };

  function freshData() {
    return {
      bestWave: 0, bestLevel: 0, totalKills: 0, runs: 0, lastBuild: null,
      shards: 0, unlocked: {}, sigil: null,
      codex: { collectibles: {}, curses: {} },
      banned: { collectibles: [], curses: [] }
    };
  }

  function obj(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  }

  function boolMap(v) {
    const src = obj(v);
    const out = {};
    Object.keys(src).forEach(function (k) {
      if (src[k]) out[k] = true;
    });
    return out;
  }

  function uniqueIds(v, max) {
    const out = [];
    if (!Array.isArray(v)) return out;
    v.forEach(function (id) {
      if (typeof id === 'string' && id && out.indexOf(id) < 0 && out.length < max) out.push(id);
    });
    return out;
  }

  function kindKey(kind) {
    return kind === 'curse' ? 'curses' : 'collectibles';
  }

  function knownItem(kind, id) {
    const list = kind === 'curse' ? (RG.CURSES || []) : (RG.COLLECTIBLES || []);
    return !!id && list.some(function (item) { return item.id === id; });
  }

  function normalize(raw) {
    const data = freshData();
    const src = raw && typeof raw === 'object' ? raw : {};
    Object.keys(data).forEach(function (k) {
      if (src[k] !== undefined && src[k] !== null) data[k] = src[k];
    });
    data.shards = Math.max(0, Math.floor(Number(data.shards) || 0));
    data.unlocked = Object.assign({}, src.unlocked && typeof src.unlocked === 'object' ? src.unlocked : {});

    /* 图鉴：每个条目首次获得后永久解锁。旧档没有图鉴时，从 lastBuild 的藏品快照回填。 */
    const srcCodex = obj(src.codex);
    data.codex = {
      collectibles: boolMap(srcCodex.collectibles),
      curses: boolMap(srcCodex.curses)
    };
    const lastBuild = src.lastBuild && typeof src.lastBuild === 'object' ? src.lastBuild : null;
    if (lastBuild && Array.isArray(lastBuild.collectibles)) {
      lastBuild.collectibles.forEach(function (item) {
        if (item && item.id) data.codex.collectibles[item.id] = true;
      });
    }

    /* 禁用列表各最多 3 个；旧档 / 损坏数据只保留已解锁的合法条目。 */
    const srcBanned = obj(src.banned);
    data.banned = {
      collectibles: uniqueIds(srcBanned.collectibles, 3).filter(function (id) {
        return data.codex.collectibles[id] && knownItem('collectible', id);
      }),
      curses: uniqueIds(srcBanned.curses, 3).filter(function (id) {
        return data.codex.curses[id] && knownItem('curse', id);
      })
    };

    /* 旧档没有 sigil；若存档里的印记已经不存在 / 未解锁，就当作未装备 */
    if (!data.sigil || !data.unlocked[data.sigil]) data.sigil = null;
    return data;
  }

  function load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (!raw) return freshData();
      return normalize(JSON.parse(raw));
    } catch (e) {
      return freshData();
    }
  }

  function write(data) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* 命运碎片：用本局波次 / 等级 / 精英击杀折算，保底 4 片，保证坏局也有积累 */
  function shardsFor(run) {
    const wave = Math.max(1, Number(run && run.wave) || 1);
    const level = Math.max(1, Number(run && run.level) || 1);
    const elite = Math.max(0, Number(run && run.eliteKills) || 0);
    return Math.max(4, Math.floor(wave * 2.5 + level * 1.5 + elite * 3));
  }

  /* 结算时落盘：更新最佳记录、累计击杀、构筑快照与命运碎片 */
  function record(run) {
    const data = load();
    let fresh = false;
    if (run.wave > data.bestWave) { data.bestWave = run.wave; fresh = true; }
    if (run.level > data.bestLevel) { data.bestLevel = run.level; fresh = true; }
    data.totalKills = (data.totalKills || 0) + (run.kills || 0);
    data.runs = (data.runs || 0) + 1;
    data.lastBuild = {
      classId: run.classId,
      level: run.level,
      wave: run.wave,
      collectibles: run.collectibles,
      curses: run.curseStacks
    };
    const earned = typeof run.shards === 'number' ? Math.max(0, Math.floor(run.shards)) : shardsFor(run);
    data.shards = (data.shards || 0) + earned;
    write(data);
    return { data: data, fresh: fresh, shardsEarned: earned, totalShards: data.shards };
  }

  /* 解锁开局印记：碎片不足返回 fail，已拥有不重复扣费 */
  function unlock(id, cost) {
    const data = load();
    if (!id) return { ok: false, reason: 'missing' };
    if (data.unlocked[id]) {
      data.sigil = id;
      write(data);
      return { ok: true, alreadyOwned: true, data: data };
    }
    const price = Math.max(0, Math.floor(Number(cost) || 0));
    if ((data.shards || 0) < price) {
      return { ok: false, reason: 'shards', data: data };
    }
    data.shards -= price;
    data.unlocked[id] = true;
    data.sigil = id;
    write(data);
    return { ok: true, data: data, spent: price };
  }

  function selectSigil(id) {
    const data = load();
    if (!id || !data.unlocked[id]) return { ok: false, reason: 'locked', data: data };
    data.sigil = id;
    write(data);
    return { ok: true, data: data };
  }

  /* ---------- 图鉴与开局禁用 ----------
   * 解锁口径：任意一局中获得过该藏品 / 诅咒，即永久写入图鉴。
   * 禁用口径：只允许禁用已解锁条目，藏品与诅咒各自最多 3 个。 */
  function unlockItem(kind, id) {
    if (!knownItem(kind, id)) return false;
    const data = load();
    const key = kindKey(kind);
    if (data.codex[key][id]) return false;
    data.codex[key][id] = true;
    write(data);
    return true;
  }

  function isUnlocked(kind, id) {
    if (!knownItem(kind, id)) return false;
    return !!load().codex[kindKey(kind)][id];
  }

  function getBans(kind) {
    return load().banned[kindKey(kind)].slice();
  }

  function isBanned(kind, id) {
    return load().banned[kindKey(kind)].indexOf(id) >= 0;
  }

  function toggleBan(kind, id) {
    if (!knownItem(kind, id)) return { ok: false, reason: 'unknown' };
    const data = load();
    const key = kindKey(kind);
    if (!data.codex[key][id]) return { ok: false, reason: 'locked' };
    const list = data.banned[key];
    const idx = list.indexOf(id);
    if (idx >= 0) {
      list.splice(idx, 1);
      write(data);
      return { ok: true, banned: false, bans: list.slice() };
    }
    if (list.length >= 3) return { ok: false, reason: 'limit', bans: list.slice() };
    list.push(id);
    write(data);
    return { ok: true, banned: true, bans: list.slice() };
  }

  /* 清空战绩但保留局外进度：碎片、印记、图鉴与禁用列表都属于长期投入，不随“清空战绩”丢失 */
  function clear() {
    const data = load();
    const out = freshData();
    out.shards = data.shards;
    out.unlocked = data.unlocked;
    out.sigil = data.sigil;
    out.codex = data.codex;
    out.banned = data.banned;
    write(out);
    clearRun();
  }

  /* ---------- 音效设置（独立 key，避免影响战绩记录） ---------- */
  const AKEY = 'rg_roguelite_audio_v1';
  const aEmpty = { muted: false, volume: 0.6 };

  function loadAudio() {
    try {
      const raw = window.localStorage.getItem(AKEY);
      if (!raw) return Object.assign({}, aEmpty);
      const data = JSON.parse(raw);
      return Object.assign({}, aEmpty, data || {});
    } catch (e) {
      return Object.assign({}, aEmpty);
    }
  }

  function saveAudio(settings) {
    try {
      window.localStorage.setItem(AKEY, JSON.stringify({
        muted: !!settings.muted,
        volume: typeof settings.volume === 'number' ? settings.volume : aEmpty.volume
      }));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- 单局存档 ----------
   * 手动存档与开始新波次时刷新。读档只恢复玩家构筑、状态和记录波次，
   * 不恢复战斗中的敌人、弹体或临时交互界面，随后从该波次正常开战。
   */
  function serializeSkillSlot(slot) {
    if (!slot || !slot.def) return null;
    const def = slot.def;
    const assemblyData = def.assembled && RG.Assembly && RG.Assembly.serialize
      ? RG.Assembly.serialize({ def: def })
      : null;
    return {
      defId: def.id,
      assembly: assemblyData,
      timer: Number(slot.timer) || 0,
      lv: Number(slot.lv) || 1,
      cdMax: Number(slot.cdMax) || 0,
      growth: Object.assign({ count: 0, range: 0, duration: 0, hits: 0 }, slot.growth || {})
    };
  }

  function serializeRun(game) {
    if (!game || !game.player) return null;
    const p = game.player;
    return {
      version: 1,
      savedAt: Date.now(),
      wave: Math.max(1, Math.floor(Number(game.wave) || 1)),
      level: Math.max(1, Math.floor(Number(p.level) || 1)),
      classId: p.classId,
      modeId: game.modeId,
      difficultyId: game.difficultyId,
      kills: Math.max(0, Math.floor(Number(game.kills) || 0)),
      eliteKills: Math.max(0, Math.floor(Number(game.eliteKills) || 0)),
      curseEvents: Math.max(0, Math.floor(Number(game.curseEvents) || 0)),
      bossCycle: Math.max(1, Math.floor(Number(game.bossCycle) || 1)),
      bossOrder: Array.isArray(game.bossOrder) ? game.bossOrder.slice() : [],
      routeElite: !!game.routeElite,
      lastEventId: game.lastEventId || null,
      bloodRites: Math.max(0, Math.floor(Number(game.bloodRites) || 0)),
      bloodAltarBroken: !!game.bloodAltarBroken,
      firstBossDefeated: !!game.firstBossDefeated,
      player: {
        sigilId: p.sigil && p.sigil.id ? p.sigil.id : null,
        base: Object.assign({}, p.base || {}),
        add: Object.assign({}, p.add || {}),
        mults: Object.assign({}, p.mults || {}),
        flags: Object.assign({}, p.flags || {}),
        stats: {
          hp: Math.max(0, Number(p.stats && p.stats.hp) || 0),
          maxHp: Number(p.stats && p.stats.maxHp) || 0,
          atk: Number(p.stats && p.stats.atk) || 0,
          defense: Number(p.stats && p.stats.defense) || 0,
          moveSpeed: Number(p.stats && p.stats.moveSpeed) || 0
        },
        levelHp: Number(p.levelHp) || 0,
        eventMaxHp: Number(p.eventMaxHp) || 0,
        shopMult: Object.assign({ atk: 1, maxHp: 1, moveSpeed: 1, atkSpeed: 1 }, p.shopMult || {}),
        exp: Math.max(0, Number(p.exp) || 0),
        gold: Math.max(0, Number(p.gold) || 0),
        ceil: Math.max(0, Number(p.ceil) || 0),
        resource: p.resource ? Object.assign({}, p.resource) : null,
        rerolls: Math.max(0, Number(p.rerolls) || 0),
        pos: p.pos ? { x: Number(p.pos.x) || 0, y: Number(p.pos.y) || 0 } : { x: 0, y: 0 },
        facing: typeof p.facing === 'number' ? p.facing : -Math.PI / 2,
        elementAffinity: p.elementAffinity && p.elementAffinity.id
          ? { id: p.elementAffinity.id, source: p.elementAffinity.source || 'saved', acquiredWave: p.elementAffinity.acquiredWave }
          : null,
        elementWind: p.elementWind ? Object.assign({}, p.elementWind) : { timer: 0 },
        curseStacks: Math.max(0, Number(p.curseStacks) || 0),
        collectibles: (p.collectibles || []).map(function (item) { return item.id; }),
        curses: (p.curses || []).map(function (item) { return item.id; }),
        skills: (p.skills || []).map(serializeSkillSlot).filter(function (slot) { return !!slot; }),
        passives: (p.passives || []).map(function (def) {
          if (!def) return null;
          return def.assembled && RG.Assembly && RG.Assembly.serialize
            ? RG.Assembly.serialize({ def: def })
            : { defId: def.id };
        }).filter(function (def) { return !!def; }),
        passiveLv: Object.assign({}, p.passiveLv || {}),
        passiveCd: Object.assign({}, p.passiveCd || {}),
        passiveTimer: Object.assign({}, p.passiveTimer || {}),
        buff: p.buff ? Object.assign({}, p.buff) : { atkMult: 1, timer: 0 },
        guardTimer: Number(p.guardTimer) || 0,
        guardPct: Number(p.guardPct) || 0,
        slowTimer: Number(p.slowTimer) || 0,
        slowPct: Number(p.slowPct) || 0,
        suppress: p.suppress ? Object.assign({}, p.suppress) : null,
        killSpeedStacks: Number(p.killSpeedStacks) || 0,
        killSpeedTimer: Number(p.killSpeedTimer) || 0,
        killGrowth: Object.assign({}, p.killGrowth || {}),
        adrenalineTimer: Number(p.adrenalineTimer) || 0,
        comboTimer: Number(p.comboTimer) || 0,
        iframe: Number(p.iframe) || 0,
        hpFlash: Number(p.hpFlash) || 0,
        sigilGuard: Number(p.sigilGuard) || 0,
        revivesUsed: Number(p.revivesUsed) || 0,
        nextAttackCrit: !!p.nextAttackCrit,
        attackTimer: Number(p.attackTimer) || 0
      }
    };
  }

  function saveRun(game) {
    const snapshot = serializeRun(game);
    if (!snapshot) return false;
    try {
      window.localStorage.setItem(RUN_KEY, JSON.stringify(snapshot));
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadRun() {
    try {
      const raw = window.localStorage.getItem(RUN_KEY);
      if (!raw) return null;
      const snapshot = JSON.parse(raw);
      if (!snapshot || snapshot.version !== 1 || !snapshot.player || !snapshot.classId) return null;
      snapshot.wave = Math.max(1, Math.floor(Number(snapshot.wave) || 1));
      return snapshot;
    } catch (e) {
      return null;
    }
  }

  function hasRun() {
    return !!loadRun();
  }

  function clearRun() {
    try {
      window.localStorage.removeItem(RUN_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  return {
    load: load, record: record, clear: clear, KEY: KEY,
    shardsFor: shardsFor, unlock: unlock, selectSigil: selectSigil,
    unlockItem: unlockItem, isUnlocked: isUnlocked, getBans: getBans,
    isBanned: isBanned, toggleBan: toggleBan,
    loadAudio: loadAudio, saveAudio: saveAudio, AUDIO_KEY: AKEY,
    saveRun: saveRun, loadRun: loadRun, hasRun: hasRun, clearRun: clearRun, RUN_KEY: RUN_KEY
  };
})();
