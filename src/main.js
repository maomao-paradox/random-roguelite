/* =========================================================
 * main.js — 状态机、主循环、输入、相机、特效与渲染（15.4 / 14.2）
 * ========================================================= */
window.RG = window.RG || {};
(function () {
  const U = RG.U;
  const C = RG.CFG;

  /* =====================================================
   * 特效层
   * ===================================================== */
  RG.fx = (function () {
    const texts = [];
    const parts = [];
    const rings = [];
    const slashes = [];

    function text(x, y, str, color, size, big) {
      texts.push({ x: x, y: y, text: str, color: color || RG.PAL.text, size: size || 18, life: 0.85, max: 0.85, big: !!big, vy: -26 });
    }
    function burst(x, y, color, n, r) {
      for (let i = 0; i < (n || 8); i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = U.randFloat(60, 220);
        parts.push({
          x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: U.randFloat(0.3, 0.7), max: 0.7, color: color, s: U.randFloat(2, 4) + (r ? r * 0.06 : 0)
        });
      }
    }
    function ring(x, y, r, color) {
      rings.push({ x: x, y: y, r: r, color: color || RG.PAL.text, life: 0.4, max: 0.4 });
    }
    function slash(x, y, dir, half, r, color, splash) {
      slashes.push({ x: x, y: y, dir: dir, half: half, r: r, color: color, life: 0.22, max: 0.22, splash: !!splash });
    }
    function shakeHit(v) {
      if (!RG.game) return;
      RG.game.shake = Math.max(RG.game.shake || 0, v || 3);
    }
    function curseFlash() {
      if (!RG.game) return;
      RG.game.curseFlash = 0.9;
    }
    function update(dt) {
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        t.life -= dt;
        t.y += t.vy * dt;
        t.vy *= 0.94;
        if (t.life <= 0) texts.splice(i, 1);
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 0.92; p.vy *= 0.92;
        if (p.life <= 0) parts.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life -= dt;
        if (r.life <= 0) rings.splice(i, 1);
      }
      for (let i = slashes.length - 1; i >= 0; i--) {
        const s = slashes[i];
        s.life -= dt;
        if (s.life <= 0) slashes.splice(i, 1);
      }
    }
    function reset() { texts.length = 0; parts.length = 0; rings.length = 0; slashes.length = 0; }

    return {
      text: text, burst: burst, ring: ring, slash: slash, shakeHit: shakeHit,
      curseFlash: curseFlash, update: update, reset: reset,
      lists: { texts: texts, parts: parts, rings: rings, slashes: slashes }
    };
  })();

  /* =====================================================
   * 游戏状态
   * ===================================================== */
  const game = {
    state: 'MENU',       // MENU | CLASS_SELECT | BATTLE | LEVEL_UP | REPLACE | SHOP | DEATH | RESULT | PAUSE
    wave: 1, enemies: [], projectiles: [], orbs: [],
    time: 0, elapsed: 0, kills: 0, eliteKills: 0, curseEvents: 0,
    paused: true, dryStreak: 0, hitstop: 0, shake: 0, hurt: 0, curseFlash: 0, levelFlash: 0,
    camera: { x: 0, y: 0 }, view: { w: 1280, h: 720 },
    player: null, offers: null, pendingPicks: 0, pendingReplace: null,
    pendingOffers: 0, pendingLegend: 0, pendingCorrupt: false,
    spawnQueue: [], waveClock: 0, waveTotal: 0, waveSpawned: 0, nextWaveTimer: -1,
    shopOffers: [], timeline: [], recordInfo: null,
    classRolls: null, classRerolls: 1, classSelected: 'melee'
  };
  RG.game = game;

  /* =====================================================
   * 输入
   * ===================================================== */
  RG.Input = (function () {
    const keys = {};
    const touch = { active: false, x: 0, y: 0, originX: 0, originY: 0 };

    function axis() {
      let x = 0, y = 0;
      if (keys['a'] || keys['arrowleft']) x -= 1;
      if (keys['d'] || keys['arrowright']) x += 1;
      if (keys['w'] || keys['arrowup']) y -= 1;
      if (keys['s'] || keys['arrowdown']) y += 1;
      if (x !== 0 || y !== 0) {
        const n = U.norm(x, y);
        return { x: n.x, y: n.y, active: true };
      }
      if (touch.active) {
        const n = U.norm(touch.x, touch.y);
        return { x: n.x, y: n.y, active: true };
      }
      return { x: 0, y: 0, active: false };
    }

    function init(canvas) {
      window.addEventListener('keydown', function (ev) {
        const k = ev.key.toLowerCase();
        if (k === 'escape') { ev.preventDefault(); RG.api.togglePause(); return; }
        if (['j', 'k', 'l', ' '].indexOf(k) >= 0) {
          ev.preventDefault();
          if (game.state === 'BATTLE') {
            const slot = k === 'j' || k === ' ' ? 0 : (k === 'k' ? 1 : 2);
            RG.api.castSkill(slot);
          }
          return;
        }
        keys[k] = true;
      });
      window.addEventListener('keyup', function (ev) { keys[ev.key.toLowerCase()] = false; });
      window.addEventListener('blur', function () {
        Object.keys(keys).forEach(function (k) { keys[k] = false; });
        touch.active = false;
      });

      /* 触屏拖动：任意位置按下并拖动即视为方向输入 */
      canvas.addEventListener('pointerdown', function (ev) {
        if (ev.pointerType === 'mouse') return;
        touch.active = true;
        touch.originX = ev.clientX; touch.originY = ev.clientY;
        touch.x = 0; touch.y = 0;
      });
      canvas.addEventListener('pointermove', function (ev) {
        if (ev.pointerType === 'mouse' || !touch.active) return;
        const dx = ev.clientX - touch.originX;
        const dy = ev.clientY - touch.originY;
        touch.x = dx; touch.y = dy;
      });
      function end() { touch.active = false; touch.x = 0; touch.y = 0; }
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      canvas.addEventListener('pointerleave', end);
    }

    return { init: init, axis: axis, keys: keys };
  })();

  /* =====================================================
   * 波次 / 商店 / 升级
   * ===================================================== */
  function startWave(n) {
    game.wave = n;
    const prep = RG.enemy.prepareWave(game, n);
    game.spawnQueue = prep.queue;
    game.waveClock = 0;
    game.waveTotal = prep.count;
    game.waveSpawned = 0;
    game.nextWaveTimer = -1;

    const sub = [];
    if (RG.enemy.isBossWave(n)) sub.push('BOSS');
    if (n >= C.eliteFromWave) sub.push('精英');
    if (game.pendingCorrupt) sub.push('堕落精英将至');
    RG.ui.banner('第 ' + n + ' 波', sub.join(' · '));
    RG.ui.toast('第 ' + n + ' 波开始 · 敌人 ' + prep.count + ' 只');
    RG.audio.play(RG.enemy.isBossWave(n) ? 'boss' : 'wave');
  }

  function updateWave(dt) {
    /* 逐个出场 */
    game.waveClock += dt;
    while (game.spawnQueue.length && game.spawnQueue[0].delay <= game.waveClock) {
      const item = game.spawnQueue.shift();
      RG.enemy.spawn(game, item.spec);
      game.waveSpawned++;
    }

    /* 本波清空 → 商店 / 下一波 */
    if (game.spawnQueue.length === 0 && game.state === 'BATTLE') {
      const alive = game.enemies.some(function (e) { return !e.dead; });
      if (!alive) {
        if (game.nextWaveTimer < 0) {
          game.nextWaveTimer = C.inviteGap;
          const toShop = game.wave % C.shopInterval === 0;
          RG.ui.banner(toShop ? '第 ' + game.wave + ' 波清除' : '第 ' + game.wave + ' 波清除',
            toShop ? '补给站开启' : '准备迎击下一波');
        } else {
          game.nextWaveTimer -= dt;
          if (game.nextWaveTimer <= 0) {
            game.nextWaveTimer = -1;
            if (game.wave % C.shopInterval === 0) openShop();
            else startWave(game.wave + 1);
          }
        }
      }
    }
  }

  function openShop() {
    game.state = 'SHOP';
    stopLoop();
    const stock = U.shuffle(RG.SHOP).slice(0, 3).map(function (s) {
      return Object.assign({}, s, { sold: false });
    });
    game.shopOffers = stock;
    RG.ui.renderShop(game);
    RG.ui.showScreen('shop');
    RG.audio.play('shop');
    render();
  }

  function closeShop() {
    if (game.state !== 'SHOP') return;
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    RG.audio.play('confirm');
    startWave(game.wave + 1);
    startLoop();
  }

  function buyShopItem(idx) {
    const p = game.player;
    const item = game.shopOffers[idx];
    if (!item || item.sold || p.gold < item.price) {
      RG.audio.play('deny');
      return;
    }
    p.gold -= item.price;
    item.sold = true;
    RG.audio.play('buy');

    if (item.id === 'potion') {
      const healed = RG.player.heal(p, p.stats.maxHp * 0.4);
      RG.ui.toast('回复 ' + Math.round(healed) + ' 生命');
    } else if (item.id === 'statup') {
      const keys = ['atk', 'maxHp', 'moveSpeed', 'atkSpeed'];
      const key = U.pick(keys);
      p.shopMult = p.shopMult || { atk: 1, maxHp: 1, moveSpeed: 1, atkSpeed: 1 };
      p.shopMult[key] = (p.shopMult[key] || 1) * 1.1;
      RG.player.recalc(p);
      const names = { atk: '攻击力', maxHp: '生命上限', moveSpeed: '移动速度', atkSpeed: '攻击速度' };
      RG.ui.toast(names[key] + ' +10%');
    } else if (item.id === 'reroll') {
      p.rerolls += 1;
      RG.ui.toast('重掷次数 +1');
    } else if (item.id === 'curseoff') {
      if (p.curseStacks > 0) {
        p.curseStacks -= 1;
        p.curses.pop();
        RG.player.recalc(p);
        RG.ui.toast('诅咒层数 -1');
      } else {
        RG.ui.toast('当前没有诅咒');
      }
    }
    RG.ui.renderShop(game);
  }

  function checkLevelUp() {
    const p = game.player;
    let guard = 0;
    const before = game.pendingPicks;
    while (p.exp >= U.expNeed(p.level) && guard < 20) {
      guard++;
      p.exp -= U.expNeed(p.level);
      p.level += 1;
      p.levelHp += C.levelHpGain;
      RG.player.recalc(p);
      RG.player.heal(p, p.stats.maxHp * C.levelHealPct);
      game.pendingPicks += 1;
      game.levelFlash = 0.3;
      RG.fx.text(p.pos.x, p.pos.y - 40, 'LEVEL ' + p.level, RG.PAL.gold, 20, true);
      RG.fx.ring(p.pos.x, p.pos.y, 60, RG.PAL.gold);
    }
    if (game.pendingPicks > before) RG.audio.play('levelup');
    if (game.pendingPicks > 0 && game.state === 'BATTLE') openLevelUp();
  }

  function openLevelUp() {
    if (game.pendingPicks <= 0) return;
    game.pendingPicks -= 1;
    game.state = 'LEVEL_UP';
    stopLoop();
    RG.reward.makeOffers(game);
    RG.ui.renderOffers(game);
    RG.ui.showScreen('levelup');
    render();
  }

  function afterPick() {
    if (game.pendingReplace) {
      game.state = 'REPLACE';
      RG.ui.renderReplace(game);
      RG.ui.showScreen('replace');
      render();
      return;
    }
    if (game.pendingPicks > 0) {
      openLevelUp();
      return;
    }
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    startLoop();
  }

  function chooseCard(uid) {
    if (game.state !== 'LEVEL_UP') return;
    const card = (game.offers || []).filter(function (c) { return c.uid === uid; })[0];
    if (!card) return;

    const res = RG.reward.apply(game, card);
    if (res.ok) {
      recordDecision(card);
      if (card.kind === 'curse') RG.audio.play('cursePick');
      else if (card.rarity === 'legend') RG.audio.play('legendPick');
      else if (card.rarity === 'epic') RG.audio.play('epicPick');
      else if (card.rarity === 'rare') RG.audio.play('rarePick');
      else RG.audio.play('pick');
    } else {
      RG.audio.play('deny');
    }
    if (res.needReplace) {
      afterPick();
      return;
    }
    game.offers = null;
    afterPick();
  }

  function recordDecision(card) {
    const p = game.player;
    const label = card.kind === 'curse' ? '（诅咒）' : '';
    game.timeline.push({ level: p.level, text: label + '选择「' + card.name + '」· ' + (card.meta || '') });
    if (game.timeline.length > 60) game.timeline.shift();
  }

  function rerollOffers() {
    if (game.state !== 'LEVEL_UP') return;
    if (RG.reward.reroll(game)) {
      RG.ui.renderOffers(game);
      RG.audio.play('reroll');
    } else {
      RG.ui.toast('重掷次数已用尽');
      RG.audio.play('deny');
    }
  }

  function skipOffer() {
    if (game.state !== 'LEVEL_UP') return;
    const gain = RG.reward.skip(game);
    game.timeline.push({ level: game.player.level, text: '跳过奖励，换取 ' + gain + ' 金' });
    game.offers = null;
    RG.audio.play('skip');
    afterPick();
  }

  function lockCard(uid) {
    if (game.state !== 'LEVEL_UP') return;
    if (RG.reward.toggleLock(game, uid)) {
      RG.ui.renderOffers(game);
      RG.audio.play('lock');
    } else {
      RG.ui.toast('无法锁定：重掷次数不足或该卡不可锁');
      RG.audio.play('deny');
    }
  }

  function replaceWith(slot) {
    if (game.state !== 'REPLACE') return;
    RG.reward.confirmReplace(game, slot);
    RG.audio.play('confirm');
    game.state = 'LEVEL_UP';
    afterPick();
  }

  /* =====================================================
   * 死亡与结算
   * ===================================================== */
  function checkDeath() {
    const p = game.player;
    if (!p || !p.dead) return;
    if (p.flags.revive > p.revivesUsed) {
      p.revivesUsed += 1;
      p.dead = false;
      p.stats.hp = Math.round(p.stats.maxHp * 0.3);
      p.iframe = 1.5;
      RG.fx.ring(p.pos.x, p.pos.y, 90, RG.PAL.legend);
      RG.fx.text(p.pos.x, p.pos.y - 50, '凤凰羽：复活', RG.PAL.legend, 18, true);
      RG.ui.toast('凤凰羽触发：以 30% 生命复活');
      RG.audio.play('revive');
      return;
    }
    finish();
  }

  function finish() {
    game.state = 'DEATH';
    stopLoop();
    const p = game.player;
    const run = {
      classId: p.classId, level: p.level, wave: game.wave,
      kills: game.kills,
      collectibles: p.collectibles.map(function (c) { return c.id; }),
      curseStacks: p.curseStacks
    };
    game.recordInfo = RG.Save.record(run);
    game.state = 'RESULT';
    RG.ui.renderResult(game);
    RG.ui.showScreen('result');
    RG.audio.play('death');
    RG.fx.burst(p.pos.x, p.pos.y, p.cls.color, 26, 30);
    render();
  }

  /* =====================================================
   * 单帧模拟
   * ===================================================== */
  function simulate(realDt) {
    let dt = realDt;
    if (game.hitstop > 0) {
      game.hitstop -= realDt;
      dt = realDt * 0.25;
    }
    game.time += dt;
    game.elapsed += realDt;

    const p = game.player;
    RG.player.update(p, dt, game);
    RG.skill.update(p, dt);

    if (!p.dead) {
      RG.enemy.updateAll(game, dt);
      RG.proj.update(game, dt);
      updateOrbs(dt);
      updateWave(dt);
    }
    RG.fx.update(dt);

    /* 清理死亡敌人 */
    if (game.enemies.length && game.enemies.filter(function (e) { return !e.dead; }).length !== game.enemies.length) {
      game.enemies = game.enemies.filter(function (e) { return !e.dead; });
    }

    /* 相机跟随 */
    const cam = game.camera;
    const k = 1 - Math.pow(0.001, dt);
    cam.x += (p.pos.x - cam.x) * k;
    cam.y += (p.pos.y - cam.y) * k;

    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 18);
    if (game.hurt > 0) game.hurt = Math.max(0, game.hurt - dt);
    if (game.curseFlash > 0) game.curseFlash = Math.max(0, game.curseFlash - dt);
    if (game.levelFlash > 0) game.levelFlash = Math.max(0, game.levelFlash - dt);

    checkLevelUp();
    checkDeath();
  }

  function updateOrbs(dt) {
    const p = game.player;
    for (let i = game.orbs.length - 1; i >= 0; i--) {
      const o = game.orbs[i];
      o.life -= dt;
      const d = U.dist(o.x, o.y, p.pos.x, p.pos.y);
      if (d < C.orbAttract) {
        const n = U.norm(p.pos.x - o.x, p.pos.y - o.y);
        const speed = 120 + (C.orbAttract - d) * 2.2;
        o.x += n.x * speed * dt;
        o.y += n.y * speed * dt;
      } else {
        o.x += o.vx * dt; o.y += o.vy * dt;
        o.vx *= 0.95; o.vy *= 0.95;
      }
      if (d < 22 || o.life <= 0) {
        p.exp += o.value;
        game.ceil += o.value;
        RG.audio.play('orb');
        RG.fx.text(p.pos.x, p.pos.y - 18, '+' + o.value + ' EXP', RG.PAL.exp, 12);
        game.orbs.splice(i, 1);
      }
    }
  }

  /* =====================================================
   * 渲染
   * ===================================================== */
  let canvas = null;
  let ctx = null;
  let dpr = 1;

  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    game.view.w = w;
    game.view.h = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function worldToScreen(x, y, shakeX, shakeY) {
    return {
      x: x - game.camera.x + game.view.w / 2 + shakeX,
      y: y - game.camera.y + game.view.h / 2 + shakeY
    };
  }

  function render() {
    if (!ctx) return;
    const w = game.view.w, h = game.view.h;
    const shake = game.shake > 0 ? game.shake : 0;
    const sx = (Math.random() - 0.5) * shake * 2;
    const sy = (Math.random() - 0.5) * shake * 2;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    /* 背景 */
    ctx.fillStyle = RG.PAL.bg;
    ctx.fillRect(0, 0, w, h);

    const cam = game.camera;
    const left = cam.x - w / 2 - sx, top = cam.y - h / 2 - sy;

    /* 网格 */
    ctx.strokeStyle = 'rgba(156,163,175,0.07)';
    ctx.lineWidth = 1;
    const grid = 96;
    let gx = Math.floor(left / grid) * grid;
    for (; gx < left + w + grid; gx += grid) {
      const px = gx - left;
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
    }
    let gy = Math.floor(top / grid) * grid;
    for (; gy < top + h + grid; gy += grid) {
      const py = gy - top;
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
    }

    /* 地面装饰：玩家脚下圈 */
    if (game.player) {
      const p0 = worldToScreen(game.player.pos.x, game.player.pos.y, sx, sy);
      ctx.strokeStyle = 'rgba(243,244,246,0.12)';
      ctx.beginPath(); ctx.arc(p0.x, p0.y, 26, 0, Math.PI * 2); ctx.stroke();
    }

    drawOrbs(sx, sy, left, top);
    drawRings(sx, sy, left, top);
    drawEnemies(sx, sy, left, top);
    drawPlayer(sx, sy, left, top);
    drawProjectiles(sx, sy, left, top);
    drawSlashes(sx, sy, left, top);
    drawParticles(sx, sy, left, top);
    drawTexts(sx, sy, left, top);

    /* 全屏效果 */
    if (game.hurt > 0) {
      const a = Math.min(0.5, game.hurt * 1.6);
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(229,72,77,0)');
      g.addColorStop(1, 'rgba(229,72,77,' + a + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.player && game.player.stats.hp / game.player.stats.maxHp < C.lowHpPulse) {
      const pulse = 0.10 + Math.sin(game.time * 5) * 0.06;
      const g2 = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
      g2.addColorStop(0, 'rgba(229,72,77,0)');
      g2.addColorStop(1, 'rgba(229,72,77,' + pulse + ')');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.curseFlash > 0) {
      const a2 = game.curseFlash * 0.35;
      const g3 = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.68);
      g3.addColorStop(0, 'rgba(127,29,29,0)');
      g3.addColorStop(1, 'rgba(127,29,29,' + a2 + ')');
      ctx.fillStyle = g3;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.levelFlash > 0) {
      const a3 = Math.min(0.28, game.levelFlash);
      ctx.fillStyle = 'rgba(245,158,11,' + a3 + ')';
      ctx.fillRect(0, 0, w, h);
    }
  }

  function vis(x, y, left, top, pad) {
    pad = pad || 80;
    return x > left - pad && x < left + game.view.w + pad && y > top - pad && y < top + game.view.h + pad;
  }

  function drawOrbs(sx, sy, left, top) {
    const p = game.player;
    game.orbs.forEach(function (o) {
      if (!vis(o.x, o.y, left, top)) return;
      const s = worldToScreen(o.x, o.y, sx, sy);
      ctx.fillStyle = RG.PAL.exp;
      ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(34,197,94,0.35)';
      ctx.beginPath(); ctx.arc(s.x, s.y, 9, 0, Math.PI * 2); ctx.stroke();
    });
  }

  function drawRings(sx, sy, left, top) {
    RG.fx.lists.rings.forEach(function (r) {
      if (!vis(r.x, r.y, left, top)) return;
      const s = worldToScreen(r.x, r.y, sx, sy);
      const t = 1 - r.life / r.max;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, 1 - t) * 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, r.r * (0.35 + t * 0.75), 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function drawEnemies(sx, sy, left, top) {
    game.enemies.forEach(function (e) {
      if (!vis(e.pos.x, e.pos.y, left, top)) return;
      const s = worldToScreen(e.pos.x, e.pos.y, sx, sy);
      const r = e.r;
      const color = e.flash > 0 ? '#FFFFFF' : e.color;

      ctx.save();
      if (e.spawnT > 0) {
        ctx.globalAlpha = 0.35 + (1 - e.spawnT / 0.35) * 0.65;
      }

      /* 精英 / 堕落 / Boss 光环 */
      if (e.elite || e.corrupt || e.boss) {
        let ringColor = e.boss ? RG.PAL.legend : (e.corrupt ? RG.PAL.curseEdge : RG.RARITY.rare.color);
        if (e.elite) {
          const af = RG.ELITES.filter(function (a) { return a.id === e.elite; })[0];
          if (af) ringColor = af.color;
        }
        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, r + 7 + Math.sin(game.time * 4) * 2, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }

      drawEnemyShape(ctx, e, s.x, s.y, r, color);
      ctx.restore();

      /* 血条 */
      const hpPct = U.clamp(e.hp / e.maxHp, 0, 1);
      const bw = Math.max(26, r * 2.2);
      ctx.fillStyle = 'rgba(15,17,21,0.85)';
      ctx.fillRect(s.x - bw / 2, s.y - r - 12, bw, 4);
      ctx.fillStyle = e.boss ? RG.PAL.legend : (e.elite || e.corrupt ? RG.RARITY.epic.color : RG.PAL.hp);
      ctx.fillRect(s.x - bw / 2, s.y - r - 12, bw * hpPct, 4);
      if (e.boss) {
        ctx.fillStyle = RG.PAL.legend;
        ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('BOSS', s.x, s.y - r - 18);
      }
    });
  }

  function drawEnemyShape(c, e, x, y, r, color) {
    c.lineWidth = 2;
    c.strokeStyle = color;
    c.fillStyle = 'rgba(26,29,36,0.92)';

    if (e.shape === 'slime') {
      c.beginPath();
      c.ellipse(x, y + r * 0.15, r, r * 0.86, 0, 0, Math.PI * 2);
      c.fill(); c.stroke();
      c.fillStyle = color;
      c.globalAlpha = 0.22;
      c.beginPath(); c.arc(x - r * 0.3, y - r * 0.25, r * 0.32, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
    } else if (e.shape === 'bat') {
      c.beginPath(); c.arc(x, y, r * 0.72, 0, Math.PI * 2); c.fill(); c.stroke();
      const flap = Math.sin(game.time * 14 + e.phase) * r * 0.5;
      c.beginPath();
      c.moveTo(x, y); c.lineTo(x - r * 1.9, y - flap); c.lineTo(x - r * 0.9, y + r * 0.4); c.closePath();
      c.moveTo(x, y); c.lineTo(x + r * 1.9, y - flap); c.lineTo(x + r * 0.9, y + r * 0.4); c.closePath();
      c.stroke();
    } else if (e.shape === 'bone') {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.strokeStyle = color;
      c.globalAlpha = 0.5;
      for (let i = -1; i <= 1; i++) {
        c.beginPath(); c.moveTo(x - r * 0.55, y + i * r * 0.34); c.lineTo(x + r * 0.55, y + i * r * 0.34); c.stroke();
      }
      c.globalAlpha = 1;
    } else if (e.shape === 'archer') {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.arc(x + r * 0.2, y, r * 0.95, -Math.PI * 0.45, Math.PI * 0.45); c.stroke();
    } else if (e.shape === 'cast') {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.arc(x, y, r * 0.45, 0, Math.PI * 2); c.stroke();
      const t = game.time * 2 + e.phase;
      for (let i = 0; i < 3; i++) {
        const a = t + i * Math.PI * 2 / 3;
        c.beginPath(); c.arc(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75, 2.4, 0, Math.PI * 2); c.fillStyle = color; c.fill();
      }
    } else if (e.shape === 'heavy') {
      c.beginPath(); c.rect(x - r, y - r, r * 2, r * 2); c.fill(); c.stroke();
      c.globalAlpha = 0.35;
      c.beginPath(); c.moveTo(x - r * 0.6, y - r); c.lineTo(x - r * 0.6, y + r); c.stroke();
      c.globalAlpha = 1;
    } else {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
    }

    if (e.slowPct > 0) {
      c.strokeStyle = 'rgba(59,130,246,0.75)';
      c.beginPath(); c.arc(x, y, r + 4, 0, Math.PI * 2); c.stroke();
    }
    if (e.boss) {
      c.strokeStyle = 'rgba(245,158,11,0.5)';
      c.beginPath(); c.arc(x, y, r + 12, 0, Math.PI * 2); c.stroke();
    }
  }

  function drawPlayer(sx, sy, left, top) {
    const p = game.player;
    if (!p) return;
    const s = worldToScreen(p.pos.x, p.pos.y, sx, sy);

    /* 残影 */
    p.trail.forEach(function (t) {
      const ts = worldToScreen(t.x, t.y, sx, sy);
      ctx.globalAlpha = t.life * 1.4;
      ctx.fillStyle = p.cls.color;
      ctx.beginPath(); ctx.arc(ts.x, ts.y, RG.CFG.playerRadius * 0.8, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    /* 无敌闪烁 */
    if (p.iframe > 0 && Math.floor(game.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;

    ctx.fillStyle = '#1A1D24';
    ctx.strokeStyle = p.cls.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, RG.CFG.playerRadius, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    /* 朝向 / 武器指示 */
    const axis = RG.Input.axis();
    let face = -Math.PI / 2;
    if (axis.active) face = Math.atan2(axis.y, axis.x);
    else {
      const near = RG.player.nearestEnemy(p, game, Math.max(400, p.stats.range));
      if (near) face = Math.atan2(near.pos.y - p.pos.y, near.pos.x - p.pos.x);
    }
    ctx.strokeStyle = p.cls.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.x + Math.cos(face) * (RG.CFG.playerRadius - 2), s.y + Math.sin(face) * (RG.CFG.playerRadius - 2));
    ctx.lineTo(s.x + Math.cos(face) * (RG.CFG.playerRadius + 9), s.y + Math.sin(face) * (RG.CFG.playerRadius + 9));
    ctx.stroke();

    /* 头顶血量 */
    const hpPct = U.clamp(p.stats.hp / p.stats.maxHp, 0, 1);
    const bw = 44;
    ctx.fillStyle = 'rgba(15,17,21,0.85)';
    ctx.fillRect(s.x - bw / 2, s.y - RG.CFG.playerRadius - 14, bw, 4);
    ctx.fillStyle = hpPct < C.lowHpPulse ? RG.PAL.hp : RG.PAL.exp;
    ctx.fillRect(s.x - bw / 2, s.y - RG.CFG.playerRadius - 14, bw * hpPct, 4);

    ctx.globalAlpha = 1;
  }

  function drawProjectiles(sx, sy, left, top) {
    game.projectiles.forEach(function (pr) {
      if (!vis(pr.x, pr.y, left, top, 40)) return;
      const s = worldToScreen(pr.x, pr.y, sx, sy);

      pr.trail.forEach(function (t) {
        const ts = worldToScreen(t.x, t.y, sx, sy);
        ctx.globalAlpha = t.life * 2.2;
        ctx.fillStyle = pr.color || RG.PAL.text;
        ctx.beginPath(); ctx.arc(ts.x, ts.y, 2, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;

      if (pr.kind === 'arrow') {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(pr.dir);
        ctx.fillStyle = pr.color || RG.PAL.text;
        ctx.fillRect(-(pr.len || 20) / 2, -1.4, pr.len || 20, 2.8);
        ctx.restore();
      } else if (pr.kind === 'fire') {
        ctx.fillStyle = RG.PAL.rage;
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(250,204,21,0.9)';
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r * 0.5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = pr.color || RG.PAL.mana;
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(243,244,246,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r + 2, 0, Math.PI * 2); ctx.stroke();
      }
    });
  }

  function drawSlashes(sx, sy, left, top) {
    RG.fx.lists.slashes.forEach(function (sl) {
      if (!vis(sl.x, sl.y, left, top)) return;
      const s = worldToScreen(sl.x, sl.y, sx, sy);
      const t = 1 - sl.life / sl.max;
      ctx.globalAlpha = (1 - t) * 0.55;
      ctx.fillStyle = sl.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, sl.r, sl.dir - sl.half, sl.dir + sl.half);
      ctx.arc(s.x, s.y, sl.r * 0.25, sl.dir + sl.half, sl.dir - sl.half, true);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  function drawParticles(sx, sy, left, top) {
    RG.fx.lists.parts.forEach(function (pt) {
      if (!vis(pt.x, pt.y, left, top)) return;
      const s = worldToScreen(pt.x, pt.y, sx, sy);
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.color;
      ctx.fillRect(s.x - pt.s / 2, s.y - pt.s / 2, pt.s, pt.s);
      ctx.globalAlpha = 1;
    });
  }

  function drawTexts(sx, sy, left, top) {
    RG.fx.lists.texts.forEach(function (t) {
      if (!vis(t.x, t.y, left, top)) return;
      const s = worldToScreen(t.x, t.y, sx, sy);
      const alpha = Math.min(1, t.life / (t.max * 0.6));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = t.color;
      ctx.font = (t.big ? '700 ' : '600 ') + Math.round(t.size) + 'px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(t.text, s.x, s.y);
      ctx.globalAlpha = 1;
    });
  }

  /* =====================================================
   * 主循环（暂停时真正 cancelAnimationFrame）
   * ===================================================== */
  let rafId = null;
  let lastTs = 0;

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    let realDt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (realDt > 0.05) realDt = 0.05;
    if (realDt < 0) realDt = 0;

    if (game.state === 'BATTLE') simulate(realDt);

    /* 低血心跳：仅在真实战斗帧里按间隔播放，给一个可听的血量预警 */
    if (game.state === 'BATTLE' && game.player && !game.player.dead) {
      const p = game.player;
      const low = p.stats.hp / p.stats.maxHp < C.lowHpPulse;
      game.heartTimer = (game.heartTimer || 0) - realDt;
      if (low && game.heartTimer <= 0) {
        game.heartTimer = RG.CFG.audio.lowHpBeat;
        RG.audio.play('heartbeat');
      } else if (!low) {
        game.heartTimer = 0.4;
      }
    }

    RG.ui.syncHUD(game);
    render();

    /* 只有战斗与菜单保持循环；任何弹窗态在打开时已 stopLoop，这里不再续帧 */
    if (game.state === 'BATTLE' || game.state === 'MENU') {
      rafId = requestAnimationFrame(loop);
    } else {
      rafId = null;
    }
  }

  function startLoop() {
    if (rafId) return;
    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  /* =====================================================
   * 对外 API
   * ===================================================== */
  function resetRun() {
    RG.fx.reset();
    game.enemies = [];
    game.projectiles = [];
    game.orbs = [];
    game.offers = null;
    game.shopOffers = [];
    game.pendingPicks = 0;
    game.pendingReplace = null;
    game.pendingLegend = 0;
    game.pendingCorrupt = false;
    game.timeline = [];
    game.kills = 0;
    game.eliteKills = 0;
    game.curseEvents = 0;
    game.dryStreak = 0;
    game.spawnQueue = [];
    game.nextWaveTimer = -1;
    game.wave = 1;
    game.time = 0;
    game.elapsed = 0;
    game.hitstop = 0;
    game.shake = 0;
    game.hurt = 0;
    game.curseFlash = 0;
    game.levelFlash = 0;
    game.recordInfo = null;
    game.heartTimer = 0;
    game.paused = false;
  }

  function startRun() {
    resetRun();
    const roll = game.classRolls[game.classSelected];
    const p = RG.player.create(game.classSelected, roll);
    game.player = p;
    p.pos.x = 0; p.pos.y = 0;
    game.camera.x = 0; game.camera.y = 0;
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    /* 职业初始技能：给 1 个本职业起始主动技能，保证开局能放技能 */
    const starter = RG.SKILLS.filter(function (s) { return s.cls === p.classId && s.type === 'active'; })[0];
    if (starter) RG.skill.addSkill(p, starter, game);
    startWave(1);
    RG.ui.syncHUD(game);
    RG.audio.play('confirm');
    startLoop();
    RG.ui.toast(p.cls.name + ' · ' + p.stats.maxHp + ' 生命 / ' + p.stats.atk + ' 攻击');
  }

  function gotoClassSelect(fromResult) {
    stopLoop();
    game.state = 'CLASS_SELECT';
    game.player = null;
    game.classRerolls = 1;
    game.classSelected = 'melee';
    game.classRolls = {
      melee: RG.player.roll('melee'),
      archer: RG.player.roll('archer'),
      mage: RG.player.roll('mage')
    };
    RG.ui.renderClassSelect(game.classRolls, game.classSelected, game.classRerolls);
    RG.ui.showScreen('klass');
    RG.audio.play(fromResult ? 'confirm' : 'tap');
    render();
  }

  function selectClass(id) {
    game.classSelected = id;
    RG.audio.play('tap');
    RG.ui.renderClassSelect(game.classRolls, game.classSelected, game.classRerolls);
  }

  function rerollClass() {
    if (game.classRerolls <= 0) {
      RG.audio.play('deny');
      return;
    }
    game.classRerolls -= 1;
    game.classRolls = {
      melee: RG.player.roll('melee'),
      archer: RG.player.roll('archer'),
      mage: RG.player.roll('mage')
    };
    RG.audio.play('reroll');
    RG.ui.renderClassSelect(game.classRolls, game.classSelected, game.classRerolls);
  }

  function gotoMenu() {
    stopLoop();
    game.state = 'MENU';
    game.player = null;
    game.enemies = [];
    RG.ui.renderMenu();
    RG.ui.showScreen('menu');
    RG.audio.play('back');
    render();
  }

  function togglePause() {
    if (game.state === 'BATTLE') {
      game.state = 'PAUSE';
      stopLoop();
      RG.ui.showScreen('pause');
      RG.audio.play('pause');
      render();
    } else if (game.state === 'PAUSE') {
      resume();
    }
  }

  function resume() {
    if (game.state !== 'PAUSE') return;
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    RG.audio.play('resume');
    startLoop();
  }

  function castSkill(slot) {
    if (game.state !== 'BATTLE' || !game.player) return;
    RG.skill.cast(game.player, slot, game);
  }

  RG.api = {
    gotoClassSelect: gotoClassSelect, gotoMenu: gotoMenu,
    selectClass: selectClass, rerollClass: rerollClass,
    confirmClass: startRun, startRun: startRun,
    chooseCard: chooseCard, rerollOffers: rerollOffers, skipOffer: skipOffer,
    lockCard: lockCard, replaceWith: replaceWith,
    buyShopItem: buyShopItem, closeShop: closeShop,
    togglePause: togglePause, resume: resume, castSkill: castSkill
  };

  /* 供测试使用的最小接口 */
  RG.sim = {
    game: game, simulate: simulate, startRun: startRun, startWave: startWave,
    openLevelUp: openLevelUp, checkLevelUp: checkLevelUp, finish: finish, render: render
  };

  /* =====================================================
   * 启动
   * ===================================================== */
  function boot() {
    canvas = document.getElementById('stage');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    RG.ui.init();
    RG.Input.init(canvas);
    RG.ui.showScreen('menu');
    RG.ui.renderMenu();

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && game.state === 'BATTLE') togglePause();
    });

    /* 菜单态也跑渲染，让背景有呼吸感 */
    startLoop();
  }

  if (!RG.headless) {
    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})();
