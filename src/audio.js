/* =========================================================
 * audio.js — 程序化音效引擎（Web Audio，零素材 / 零网络）
 * 设计原则：
 *   1. 不引入任何外部音频文件，所有声音由振荡器 + 噪声音源实时合成；
 *   2. 首次用户手势后才创建 AudioContext（浏览器自动播放策略）；
 *   3. 每个音效有冷却与并发预算，密集战斗不会叠成一团噪音；
 *   4. 音效表与触发点分离：本文件只负责"怎么发声"，何时发声由业务层调用。
 * ========================================================= */
window.RG = window.RG || {};

RG.audio = (function () {
  const ACFG = (RG.CFG && RG.CFG.audio) || {};
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let ready = false;

  let muted = !!ACFG.muted;
  let volume = typeof ACFG.volume === 'number' ? ACFG.volume : 0.6;

  /* 冷却（秒）：同名音效在窗口内只响一次 */
  const CD = {
    tap: 0.05, hit: 0.05, crit: 0.08, kill: 0.07, orb: 0.1, hurt: 0.1,
    bow: 0.045, bolt: 0.14, enemyShot: 0.18, swing: 0.1, dodge: 0.16,
    explode: 0.12, deny: 0.14, elite: 0.3
  };
  const last = {};
  const voices = [];

  let button = null;
  let onToggled = null;

  /* ---------- 设置持久化 ---------- */
  try {
    if (RG.Save && RG.Save.loadAudio) {
      const s = RG.Save.loadAudio();
      if (s) {
        muted = !!s.muted;
        if (typeof s.volume === 'number') volume = Math.max(0, Math.min(1, s.volume));
      }
    }
  } catch (e) { /* 忽略：拿不到存档就用默认值 */ }

  function persist() {
    try {
      if (RG.Save && RG.Save.saveAudio) RG.Save.saveAudio({ muted: muted, volume: volume });
    } catch (e) { /* 忽略 */ }
  }

  /* ---------- 初始化（必须由用户手势触发） ---------- */
  function buildNoise() {
    const len = Math.floor(ctx.sampleRate * 1.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function ensure() {
    if (ready) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume;
      /* 压缩器兜底：大量音效同时触发时避免削波 */
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      master.connect(comp);
      comp.connect(ctx.destination);
      noiseBuf = buildNoise();
      ready = true;
      return true;
    } catch (e) {
      ctx = null; master = null; ready = false;
      return false;
    }
  }

  function unlock() {
    if (!ctx) return;
    if (ctx.state === 'suspended' && ctx.resume) {
      ctx.resume().catch(function () {});
    }
  }

  /* ---------- 合成原语 ---------- */
  function tone(t, o) {
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    const f0 = Math.max(20, o.freq);
    osc.frequency.setValueAtTime(f0, t);
    if (o.to) {
      const f1 = Math.max(20, o.to);
      if (o.lin) osc.frequency.linearRampToValueAtTime(f1, t + (o.glide || o.dur));
      else osc.frequency.exponentialRampToValueAtTime(f1, t + (o.glide || o.dur));
    }
    if (o.detune) osc.detune.setValueAtTime(o.detune, t);

    const g = ctx.createGain();
    const peak = o.gain === undefined ? 0.05 : o.gain;
    const atk = o.attack === undefined ? 0.006 : o.attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(atk, o.dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);

    let out = g;
    if (o.lp) {
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(o.lp, t);
      if (o.lpTo) flt.frequency.exponentialRampToValueAtTime(o.lpTo, t + o.dur);
      flt.Q.value = o.q === undefined ? 0.8 : o.q;
      g.connect(flt);
      out = flt;
    }
    osc.connect(g);
    out.connect(master);
    osc.start(t);
    osc.stop(t + o.dur + 0.03);
    return osc;
  }

  function noise(t, o) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    if (o.rate) src.playbackRate.value = o.rate;

    const flt = ctx.createBiquadFilter();
    flt.type = o.type || 'bandpass';
    flt.frequency.setValueAtTime(Math.max(20, o.freq), t);
    if (o.to) flt.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + o.dur);
    flt.Q.value = o.q === undefined ? 1.1 : o.q;

    const g = ctx.createGain();
    const peak = o.gain === undefined ? 0.06 : o.gain;
    const atk = o.attack === undefined ? 0.004 : o.attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(atk, o.dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + o.dur + 0.03);
    return src;
  }

  function arp(t, freqs, gap, base) {
    freqs.forEach(function (f, i) {
      tone(t + i * gap, Object.assign({ freq: f }, base));
    });
  }

  /* ---------- 音效表 ---------- */
  const SPECS = {
    /* UI */
    tap: function (t) {
      tone(t, { freq: 720, to: 880, dur: 0.06, gain: 0.03, type: 'triangle' });
    },
    confirm: function (t) {
      tone(t, { freq: 523.25, dur: 0.14, gain: 0.045, type: 'triangle' });
      tone(t + 0.07, { freq: 783.99, dur: 0.16, gain: 0.04, type: 'triangle' });
    },
    back: function (t) {
      tone(t, { freq: 392, to: 261.6, dur: 0.16, gain: 0.035, type: 'sine' });
    },
    deny: function (t) {
      tone(t, { freq: 196, dur: 0.09, gain: 0.03, type: 'square', lp: 1200 });
      tone(t + 0.08, { freq: 165, dur: 0.12, gain: 0.026, type: 'square', lp: 1000 });
    },
    open: function (t) {
      tone(t, { freq: 440, to: 587, dur: 0.22, gain: 0.035, attack: 0.05, type: 'triangle' });
    },
    pause: function (t) {
      tone(t, { freq: 523, to: 392, dur: 0.12, gain: 0.03, type: 'sine' });
    },
    resume: function (t) {
      tone(t, { freq: 392, to: 523, dur: 0.12, gain: 0.03, type: 'sine' });
    },

    /* 卡牌 */
    pick: function (t) {
      tone(t, { freq: 880, to: 587, dur: 0.16, gain: 0.06, type: 'triangle' });
      tone(t + 0.02, { freq: 1760, dur: 0.06, gain: 0.02, type: 'sine' });
      noise(t, { freq: 2400, to: 1200, dur: 0.05, gain: 0.016, q: 2 });
    },
    rarePick: function (t) {
      SPECS.pick(t);
      tone(t + 0.1, { freq: 1174.7, dur: 0.2, gain: 0.024, type: 'sine' });
    },
    epicPick: function (t) {
      SPECS.pick(t);
      arp(t + 0.12, [1046.5, 1318.5], 0.06, { dur: 0.22, gain: 0.024, type: 'triangle' });
    },
    legendPick: function (t) {
      SPECS.pick(t);
      arp(t + 0.1, [1046.5, 1318.5, 1568, 2093], 0.055, { dur: 0.3, gain: 0.026, type: 'triangle' });
      noise(t + 0.15, { freq: 2400, to: 4200, dur: 0.4, gain: 0.02, q: 1.6 });
    },
    cursePick: function (t) {
      tone(t, { freq: 330, to: 165, dur: 0.3, gain: 0.045, type: 'triangle', lp: 900 });
      tone(t, { freq: 92, to: 70, dur: 0.62, gain: 0.045, type: 'sawtooth', lp: 300, attack: 0.06 });
      noise(t, { freq: 260, to: 90, dur: 0.5, gain: 0.04, type: 'lowpass' });
    },
    reroll: function (t) {
      noise(t, { freq: 380, to: 2200, dur: 0.2, gain: 0.045, q: 0.9 });
      tone(t + 0.04, { freq: 300, to: 900, dur: 0.16, gain: 0.022, type: 'sine' });
    },
    skip: function (t) {
      tone(t, { freq: 880, dur: 0.05, gain: 0.03, type: 'square', lp: 3000 });
      tone(t + 0.06, { freq: 1108.7, dur: 0.09, gain: 0.028, type: 'square', lp: 3000 });
    },
    lock: function (t) {
      tone(t, { freq: 520, dur: 0.06, gain: 0.026, type: 'square', lp: 2200 });
      noise(t, { freq: 1800, to: 900, dur: 0.05, gain: 0.02, q: 2 });
    },

    /* 商店 / 波次 */
    shop: function (t) {
      arp(t, [392, 493.8, 587.3], 0.09, { dur: 0.25, gain: 0.04, type: 'triangle' });
    },
    buy: function (t) {
      tone(t, { freq: 1046.5, dur: 0.06, gain: 0.032, type: 'square', lp: 3200 });
      tone(t + 0.06, { freq: 1318.5, dur: 0.1, gain: 0.03, type: 'square', lp: 3200 });
    },
    wave: function (t) {
      tone(t, { freq: 98, to: 110, dur: 0.7, gain: 0.06, type: 'sawtooth', lp: 600, attack: 0.16 });
      tone(t, { freq: 147, to: 165, dur: 0.6, gain: 0.034, type: 'sine', attack: 0.16 });
      noise(t, { freq: 200, to: 120, dur: 0.6, gain: 0.026, type: 'lowpass', attack: 0.16 });
    },
    boss: function (t) {
      tone(t, { freq: 65, to: 55, dur: 1.1, gain: 0.075, type: 'sawtooth', lp: 280, attack: 0.2 });
      tone(t + 0.05, { freq: 98, dur: 0.9, gain: 0.04, type: 'sine', attack: 0.25 });
      noise(t, { freq: 160, to: 70, dur: 1.0, gain: 0.045, type: 'lowpass', attack: 0.2 });
    },
    elite: function (t) {
      tone(t, { freq: 120, to: 72, dur: 0.4, gain: 0.045, type: 'sawtooth', lp: 500, attack: 0.05 });
      noise(t, { freq: 500, to: 150, dur: 0.35, gain: 0.03, q: 1 });
    },

    /* 成长 */
    levelup: function (t) {
      arp(t, [523.25, 659.25, 783.99, 1046.5], 0.065, { dur: 0.3, gain: 0.05, type: 'triangle' });
      noise(t + 0.2, { freq: 1800, to: 3200, dur: 0.4, gain: 0.016, q: 1.5 });
    },
    revive: function (t) {
      arp(t, [523.25, 659.25, 783.99, 1046.5, 1318.5], 0.055, { dur: 0.28, gain: 0.036, type: 'triangle' });
      noise(t + 0.1, { freq: 2000, to: 4000, dur: 0.5, gain: 0.022, q: 2 });
    },
    death: function (t) {
      tone(t, { freq: 440, to: 90, dur: 0.9, gain: 0.06, type: 'sawtooth', lp: 1200, attack: 0.04 });
      noise(t, { freq: 800, to: 120, dur: 0.8, gain: 0.04, type: 'lowpass' });
    },

    /* 战斗 */
    hit: function (t) {
      noise(t, { freq: 1100, to: 600, dur: 0.06, gain: 0.08, q: 1.6 });
      tone(t, { freq: 160, to: 90, dur: 0.08, gain: 0.04, type: 'sine' });
    },
    crit: function (t) {
      noise(t, { freq: 1400, to: 700, dur: 0.07, gain: 0.09, q: 1.8 });
      tone(t, { freq: 1760, dur: 0.1, gain: 0.028, type: 'sine' });
      tone(t, { freq: 180, to: 90, dur: 0.09, gain: 0.04, type: 'sine' });
    },
    kill: function (t) {
      noise(t, { freq: 700, to: 200, dur: 0.12, gain: 0.05, type: 'lowpass' });
      tone(t, { freq: 220, to: 80, dur: 0.16, gain: 0.04, type: 'sine' });
    },
    bossDown: function (t) {
      tone(t, { freq: 110, to: 55, dur: 0.9, gain: 0.07, type: 'sawtooth', lp: 400, attack: 0.05 });
      noise(t, { freq: 400, to: 80, dur: 0.7, gain: 0.05, type: 'lowpass' });
      arp(t + 0.2, [523.25, 659.25, 783.99], 0.08, { dur: 0.4, gain: 0.034, type: 'triangle' });
    },
    hurt: function (t) {
      noise(t, { freq: 900, to: 300, dur: 0.18, gain: 0.08, type: 'lowpass' });
      tone(t, { freq: 165, to: 80, dur: 0.22, gain: 0.06, type: 'sawtooth', lp: 1200 });
    },
    dodge: function (t) {
      noise(t, { freq: 2200, to: 900, dur: 0.14, gain: 0.04, q: 2 });
    },
    swing: function (t) {
      noise(t, { freq: 1600, to: 420, dur: 0.16, gain: 0.05, q: 0.8 });
    },
    bash: function (t) {
      noise(t, { freq: 1400, to: 380, dur: 0.18, gain: 0.055, q: 0.8 });
      tone(t, { freq: 110, to: 70, dur: 0.16, gain: 0.04, type: 'sine' });
    },
    bow: function (t) {
      tone(t, { freq: 980, to: 420, dur: 0.09, gain: 0.045, type: 'triangle' });
      noise(t, { freq: 2600, to: 900, dur: 0.04, gain: 0.016, q: 2 });
    },
    bowMulti: function (t) {
      SPECS.bow(t);
      SPECS.bow(t + 0.03);
      noise(t + 0.06, { freq: 1800, to: 700, dur: 0.12, gain: 0.02, q: 1.4 });
    },
    bolt: function (t) {
      tone(t, { freq: 380, to: 780, dur: 0.16, gain: 0.035, type: 'sine' });
    },
    fireLaunch: function (t) {
      noise(t, { freq: 300, to: 900, dur: 0.28, gain: 0.05, q: 0.7 });
      tone(t, { freq: 200, to: 420, dur: 0.25, gain: 0.038, type: 'sawtooth', lp: 900 });
    },
    explode: function (t) {
      noise(t, { freq: 1200, to: 180, dur: 0.42, gain: 0.12, type: 'lowpass', q: 0.8 });
      tone(t, { freq: 100, to: 60, dur: 0.35, gain: 0.06, type: 'sine' });
    },
    nova: function (t) {
      tone(t, { freq: 1400, to: 420, dur: 0.36, gain: 0.045, type: 'sine', attack: 0.02 });
      noise(t, { freq: 3000, to: 1200, dur: 0.3, gain: 0.026, q: 1.4 });
    },
    blink: function (t) {
      tone(t, { freq: 1200, to: 1900, dur: 0.12, gain: 0.03, type: 'sine' });
      noise(t, { freq: 2600, to: 600, dur: 0.16, gain: 0.026, q: 1.2 });
    },
    dash: function (t) {
      noise(t, { freq: 1800, to: 400, dur: 0.18, gain: 0.045, q: 0.9 });
    },
    cry: function (t) {
      tone(t, { freq: 220, dur: 0.55, gain: 0.05, type: 'sawtooth', lp: 900, attack: 0.05 });
      tone(t, { freq: 330, dur: 0.5, gain: 0.03, type: 'sawtooth', lp: 900, attack: 0.05 });
      noise(t, { freq: 600, to: 300, dur: 0.45, gain: 0.026, q: 1 });
    },
    enemyShot: function (t) {
      tone(t, { freq: 520, to: 300, dur: 0.12, gain: 0.026, type: 'sine' });
    },
    orb: function (t) {
      tone(t, { freq: 1320, to: 1600, dur: 0.05, gain: 0.02, type: 'sine' });
    },
    heartbeat: function (t) {
      tone(t, { freq: 64, dur: 0.12, gain: 0.028, type: 'sine' });
      tone(t + 0.2, { freq: 52, dur: 0.18, gain: 0.02, type: 'sine' });
    }
  };

  /* ---------- 播放 ---------- */
  function prune(now) {
    for (let i = voices.length - 1; i >= 0; i--) {
      if (now - voices[i] > 0.12) voices.splice(i, 1);
    }
  }

  function play(name, opts) {
    if (!ready || muted || volume <= 0) return false;
    if (!SPECS[name]) return false;
    /* 小窗开着时主标签页通常是 hidden，但声音仍应留在小窗里 */
    const pipOn = !!(RG.pip && RG.pip.isActive && RG.pip.isActive());
    if (document.hidden && !pipOn) return false;

    unlock();
    const now = ctx.currentTime;
    const cd = CD[name] || 0;
    if (last[name] !== undefined && now - last[name] < cd) return false;

    prune(now);
    if (voices.length >= (ACFG.maxVoices || 16)) return false;

    try {
      SPECS[name](now, opts || {});
    } catch (e) {
      return false;
    }
    last[name] = now;
    voices.push(now);
    return true;
  }

  /* ---------- 静音 / 音量 ---------- */
  function syncButton() {
    if (!button) return;
    button.classList.toggle('is-muted', muted);
    button.setAttribute('aria-pressed', muted ? 'true' : 'false');
    button.setAttribute('title', muted ? '音效已关闭 · 点击开启' : '音效已开启 · 点击关闭');
  }

  function applyGain(smooth) {
    if (!master) return;
    const target = muted ? 0 : volume;
    try {
      if (smooth) master.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      else master.gain.value = target;
    } catch (e) {
      master.gain.value = target;
    }
  }

  function setMuted(v) {
    muted = !!v;
    applyGain(true);
    persist();
    syncButton();
    if (!muted) play('tap');
    return muted;
  }

  function toggleMute() { return setMuted(!muted); }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    applyGain(false);
    persist();
    return volume;
  }

  function mount(btn, cb) {
    button = btn;
    onToggled = cb || null;
    if (!btn) return;
    btn.addEventListener('click', function () {
      const m = toggleMute();
      if (onToggled) onToggled(m);
    });
    syncButton();
  }

  /* ---------- 手势解锁 ---------- */
  function bindGesture() {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const kick = function () { ensure(); unlock(); };
    window.addEventListener('pointerdown', kick, true);
    window.addEventListener('keydown', kick, true);
    window.addEventListener('touchstart', kick, true);
  }
  bindGesture();

  return {
    play: play, ensure: ensure, unlock: unlock,
    toggleMute: toggleMute, setMuted: setMuted, setVolume: setVolume,
    getVolume: function () { return volume; }, isMuted: function () { return muted; },
    isReady: function () { return ready; }, mount: mount,
    names: Object.keys(SPECS),
    getContext: function () { return ctx; }
  };
})();
