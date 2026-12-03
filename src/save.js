/* =========================================================
 * save.js — localStorage 战绩 / 命运碎片 / 局外解锁（15.7）
 * 所有读写包 try/catch：隐私模式下 localStorage 会抛错
 * ========================================================= */
window.RG = window.RG || {};

RG.Save = (function () {
  const KEY = 'rg_roguelite_v1';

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

  return {
    load: load, record: record, clear: clear, KEY: KEY,
    shardsFor: shardsFor, unlock: unlock, selectSigil: selectSigil,
    unlockItem: unlockItem, isUnlocked: isUnlocked, getBans: getBans,
    isBanned: isBanned, toggleBan: toggleBan,
    loadAudio: loadAudio, saveAudio: saveAudio, AUDIO_KEY: AKEY
  };
})();
