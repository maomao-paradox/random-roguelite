/* =========================================================
 * save.js — localStorage 战绩 / 命运碎片 / 局外解锁（15.7）
 * 所有读写包 try/catch：隐私模式下 localStorage 会抛错
 * ========================================================= */
window.RG = window.RG || {};

RG.Save = (function () {
  const KEY = 'rg_roguelite_v1';

  const empty = {
    bestWave: 0, bestLevel: 0, totalKills: 0, runs: 0, lastBuild: null,
    shards: 0, unlocked: {}, sigil: null
  };

  function freshData() {
    return {
      bestWave: 0, bestLevel: 0, totalKills: 0, runs: 0, lastBuild: null,
      shards: 0, unlocked: {}, sigil: null
    };
  }

  function normalize(raw) {
    const data = freshData();
    const src = raw && typeof raw === 'object' ? raw : {};
    Object.keys(data).forEach(function (k) {
      if (src[k] !== undefined && src[k] !== null) data[k] = src[k];
    });
    data.shards = Math.max(0, Math.floor(Number(data.shards) || 0));
    data.unlocked = Object.assign({}, src.unlocked && typeof src.unlocked === 'object' ? src.unlocked : {});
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

  /* 清空战绩但保留局外进度：碎片与已解锁印记属于长期投入，不随“清空战绩”丢失 */
  function clear() {
    const data = load();
    const out = freshData();
    out.shards = data.shards;
    out.unlocked = data.unlocked;
    out.sigil = data.sigil;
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
    loadAudio: loadAudio, saveAudio: saveAudio, AUDIO_KEY: AKEY
  };
})();
