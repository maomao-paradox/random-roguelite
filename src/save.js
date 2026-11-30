/* =========================================================
 * save.js — localStorage 最高记录（15.7）
 * 所有读写包 try/catch：隐私模式下 localStorage 会抛错
 * ========================================================= */
window.RG = window.RG || {};

RG.Save = (function () {
  const KEY = 'rg_roguelite_v1';

  const empty = { bestWave: 0, bestLevel: 0, totalKills: 0, runs: 0, lastBuild: null };

  function load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (!raw) return Object.assign({}, empty);
      const data = JSON.parse(raw);
      return Object.assign({}, empty, data || {});
    } catch (e) {
      return Object.assign({}, empty);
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

  /* 结算时落盘：只保留更好的记录，并保存本局构筑快照 */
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
    write(data);
    return { data: data, fresh: fresh };
  }

  function clear() { write(Object.assign({}, empty)); }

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
    loadAudio: loadAudio, saveAudio: saveAudio, AUDIO_KEY: AKEY
  };
})();
