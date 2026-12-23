/* =========================================================
 * effects.js — 特效绘制层
 * RG.fx 队列 / 技能预警 / Boss 预警 / 奥术法阵 / 陨石咒文
 * 由 main.js 在首帧 bind(ctx, game, worldToScreen, vis)
 * ========================================================= */
window.RG = window.RG || {};
(function () {
  const U = RG.U;
  const C = RG.CFG;
  let ctx = null;
  let game = null;
  let worldToScreen = null;
  let vis = null;
  let bound = false;

  function bindDeps(deps) {
    ctx = deps.ctx;
    game = deps.game;
    worldToScreen = deps.worldToScreen;
    vis = deps.vis;
    bound = true;
  }
  function isBound() { return bound; }
  RG.fx = (function () {
    const texts = [];
    const parts = [];
    const rings = [];
    const blasts = [];
    const slashes = [];
    const bolts = [];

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
    /* 范围爆炸标注：固定显示真实伤害半径，不随扩散动画改变大小 */
    function blast(x, y, r, color, label) {
      blasts.push({
        x: x, y: y, r: r, color: color || RG.PAL.rage,
        label: label || ('爆炸半径 ' + Math.round(r)),
        life: 0.65, max: 0.65
      });
    }
    function slash(x, y, dir, half, r, color, splash) {
      slashes.push({ x: x, y: y, dir: dir, half: half, r: r, color: color, life: 0.22, max: 0.22, splash: !!splash });
    }
    /* 折线闪电：连锁闪电用，两端点之间生成几段抖动 */
    function bolt(x1, y1, x2, y2, color, life) {
      const segs = [];
      const n = 4;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        segs.push({
          x: x1 + (x2 - x1) * t + (i === 0 || i === n ? 0 : U.randFloat(-9, 9)),
          y: y1 + (y2 - y1) * t + (i === 0 || i === n ? 0 : U.randFloat(-9, 9))
        });
      }
      bolts.push({ segs: segs, color: color || RG.PAL.mana, life: life || 0.18, max: life || 0.18 });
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
      for (let i = blasts.length - 1; i >= 0; i--) {
        const b = blasts[i];
        b.life -= dt;
        if (b.life <= 0) blasts.splice(i, 1);
      }
      for (let i = slashes.length - 1; i >= 0; i--) {
        const s = slashes[i];
        s.life -= dt;
        if (s.life <= 0) slashes.splice(i, 1);
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= dt;
        if (b.life <= 0) bolts.splice(i, 1);
      }
    }
    function reset() { texts.length = 0; parts.length = 0; rings.length = 0; blasts.length = 0; slashes.length = 0; bolts.length = 0; }

    return {
      text: text, burst: burst, ring: ring, blast: blast, slash: slash, bolt: bolt, shakeHit: shakeHit,
      curseFlash: curseFlash, update: update, reset: reset,
      lists: { texts: texts, parts: parts, rings: rings, blasts: blasts, slashes: slashes, bolts: bolts }
    };
  })();

  RG.effects = (function () {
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

  function drawBlasts(sx, sy, left, top) {
    RG.fx.lists.blasts.forEach(function (b) {
      if (!vis(b.x, b.y, left, top, b.r + 40)) return;
      const s = worldToScreen(b.x, b.y, sx, sy);
      const fade = U.clamp(b.life / b.max, 0, 1);
      ctx.save();
      /* 淡填充：明确告诉玩家这一圈都会吃到溅射 */
      ctx.globalAlpha = 0.035 + fade * 0.055;
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, b.r, 0, Math.PI * 2); ctx.fill();
      /* 实线外圈 = 真实命中边界 */
      ctx.globalAlpha = 0.35 + fade * 0.55;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, b.r, 0, Math.PI * 2); ctx.stroke();
      /* 内虚线示意爆心 */
      ctx.globalAlpha = 0.26 + fade * 0.34;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(6, b.r - 5), 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      /* 半径文字：只标数值，避免挡住战斗 */
      ctx.globalAlpha = 0.55 + fade * 0.35;
      ctx.fillStyle = RG.PAL.text;
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(b.label, s.x, s.y - b.r - 3);
      ctx.restore();
    });
  }

  /* =====================================================
   * 奥术 Boss 法阵：把参考稿缩放到游戏内半径，
   * 只保留可读的几何层，使用 game.time 驱动旋转。
   * ===================================================== */
  function strokeArcaneStar(r, color, width, blur) {
    const h = r * Math.sqrt(3) / 2;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.shadowBlur = blur;
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(h, r / 2); ctx.lineTo(-h, r / 2); ctx.closePath(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, r); ctx.lineTo(-h, -r / 2); ctx.lineTo(h, -r / 2); ctx.closePath(); ctx.stroke();
  }

  function drawArcaneMagicCircle(cx, cy, radius, progress) {
    /* 以当前画布短边为上限，避免窄窗口里法阵铺满全屏 */
    const R = Math.max(54, Math.min(radius, Math.min(game.view.w, game.view.h) * 0.35));
    const k = R / 260;
    const now = game.time;
    const pulse = Math.sin(now * 5) * 0.5 + 0.5;
    const baseAlpha = 0.34 + progress * 0.3;
    const lineW = Math.max(0.9, 2.5 * k);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = baseAlpha;

    /* 内层冷光，尺寸直接跟随目标半径，不做全屏铺满 */
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.15);
    glow.addColorStop(0, 'rgba(216,180,254,0.16)');
    glow.addColorStop(0.55, 'rgba(147,51,234,0.07)');
    glow.addColorStop(1, 'rgba(88,28,135,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, R * 1.15, 0, Math.PI * 2); ctx.fill();

    /* 外圈虚线环 + 点状环 + 四向光点 */
    ctx.save();
    ctx.rotate(now * 0.15);
    ctx.strokeStyle = '#B79AFF';
    ctx.lineWidth = lineW;
    ctx.shadowColor = '#9D7BFF';
    ctx.shadowBlur = 12 * k;
    ctx.setLineDash([8 * k, 12 * k]);
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#DCCDFF';
    ctx.lineWidth = Math.max(0.7, 1.2 * k);
    ctx.setLineDash([0, 20 * k]);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.954, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#F0E6FF';
    ctx.shadowBlur = 18 * k;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * R, Math.sin(a) * R, 4.5 * k, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    /* 第二层反向短弧 */
    ctx.save();
    ctx.rotate(-now * 0.25);
    ctx.strokeStyle = '#B69EFF';
    ctx.lineWidth = Math.max(0.8, 1.5 * k);
    ctx.shadowColor = '#A48AFF';
    ctx.shadowBlur = 10 * k;
    ctx.setLineDash([16 * k, 24 * k]);
    ctx.beginPath(); ctx.arc(0, 0, R * 0.808, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#E3D5FF';
    ctx.lineWidth = Math.max(1.1, 3 * k);
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.808, a - 0.5, a + 0.8); ctx.stroke();
    }
    ctx.restore();

    /* 外围 12 个符文：圆点 / 菱形交替 */
    ctx.save();
    ctx.rotate(now * 0.15);
    for (let i = 0; i < 12; i++) {
      const a = Math.PI * 2 / 12 * i;
      ctx.save();
      ctx.translate(Math.cos(a) * R * 0.904, Math.sin(a) * R * 0.904);
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? '#E6D7FF' : '#D0B8FF';
      ctx.shadowColor = '#C2ADFF';
      ctx.shadowBlur = 10 * k;
      if (i % 2 === 0) {
        ctx.beginPath(); ctx.arc(0, 0, 4.8 * k, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(0, -5.5 * k); ctx.lineTo(5.5 * k, 0);
        ctx.lineTo(0, 5.5 * k); ctx.lineTo(-5.5 * k, 0);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    /* 主六芒星固定，内层六芒星高速旋转 */
    ctx.shadowColor = '#7A5CFF';
    ctx.shadowBlur = 16 * k;
    strokeArcaneStar(R * 0.615, '#C7B0FF', Math.max(1.2, 3.2 * k), 16 * k);
    ctx.save();
    ctx.rotate(now * 0.8);
    ctx.shadowColor = '#B38AFF';
    ctx.shadowBlur = 12 * k;
    strokeArcaneStar(R * 0.423, '#D0B8FF', Math.max(1, 2.4 * k), 12 * k);
    ctx.fillStyle = '#FFF4E0';
    ctx.shadowBlur = 22 * k;
    ctx.beginPath(); ctx.arc(0, 0, 5.5 * k, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    /* 内部虚线圆与八条放射线 */
    ctx.strokeStyle = '#9D7BFF';
    ctx.lineWidth = Math.max(0.7, 1.2 * k);
    ctx.shadowColor = '#9D7BFF';
    ctx.shadowBlur = 8 * k;
    ctx.setLineDash([4 * k, 16 * k]);
    ctx.beginPath(); ctx.arc(0, 0, R * 0.577, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#B38AFF';
    ctx.lineWidth = Math.max(0.9, 2 * k);
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 4 * i - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R * 0.231, Math.sin(a) * R * 0.231);
      ctx.lineTo(Math.cos(a) * R * 0.731, Math.sin(a) * R * 0.731);
      ctx.stroke();
    }

    /* 中心同心圆 + 十字 + 白色核心 */
    ctx.strokeStyle = '#CBB6FF';
    ctx.lineWidth = Math.max(0.9, 2 * k);
    ctx.shadowColor = '#9D7BFF';
    ctx.shadowBlur = 14 * k;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.192, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#DCCDFF';
    ctx.lineWidth = Math.max(0.7, 1.5 * k);
    ctx.shadowBlur = 10 * k;
    ctx.setLineDash([4 * k, 8 * k]);
    ctx.beginPath(); ctx.arc(0, 0, R * 0.115, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#EADCFF';
    ctx.lineWidth = Math.max(1, 2.4 * k);
    ctx.shadowBlur = 13 * k;
    ctx.beginPath(); ctx.moveTo(0, -R * 0.154); ctx.lineTo(0, R * 0.154); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-R * 0.154, 0); ctx.lineTo(R * 0.154, 0); ctx.stroke();
    ctx.fillStyle = '#FFF4E0';
    ctx.shadowBlur = 26 * k;
    ctx.beginPath(); ctx.arc(0, 0, 6.5 * k, 0, Math.PI * 2); ctx.fill();

    /* 四向脉冲光点：只做点睛，不扩大占用面积 */
    ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + pulse * 0.55) + ')';
    ctx.shadowColor = '#FFFFFF';
    ctx.shadowBlur = 16 * k;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * R, Math.sin(a) * R, (2.5 + pulse * 3.2) * k, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  function drawGuardFace(x, y, dir, radius, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = Math.min(1, alpha + 0.6);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.restore();
  }
  function drawGuardArrows(x, y, dir, start, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const ax = start + i * 44;
      ctx.beginPath();
      ctx.moveTo(ax, -8);
      ctx.lineTo(ax + 10, 0);
      ctx.lineTo(ax, 8);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawGuardBadge(x, y, color, text) {
    const width = Math.max(120, text.length * 11 + 16);
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = 'rgba(15,17,21,0.9)';
    ctx.fillRect(x - width / 2, y - 9, width, 18);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - width / 2, y - 9, width, 18);
    ctx.fillStyle = '#F9FAFB';
    ctx.font = '700 10px "Noto Sans SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  function drawBossWarnings(sx, sy, left, top) {
    game.enemies.forEach(function (e) {
      const st = e.bossState;
      if (!st) return;
      const def = e.bossDef || RG.BOSSES.heavy;
      const guarding = st.phase === 'guard' && st.guardCfg;
      if (!guarding && (st.phase !== 'telegraph' || !st.cur)) return;
      const sk = guarding ? st.guardCfg : def.skills[st.cur];
      if (!sk) return;
      if (!vis(e.pos.x, e.pos.y, left, top, 620)) return;
      const s = worldToScreen(e.pos.x, e.pos.y, sx, sy);
      if (guarding) {
        drawGuardFace(s.x, s.y, st.dir || 0, e.r + 24, def.color || RG.PAL.hp, 0.2);
        drawGuardArrows(s.x, s.y, st.dir || 0, e.r + 40, def.color || RG.PAL.hp, 0.9);
        drawGuardBadge(s.x, s.y - e.r - 32, def.color || RG.PAL.hp, '盾墙生效：正面减伤 60% · 绕后');
        return;
      }
      const t = U.clamp(1 - st.timer / st.total, 0, 1);
      const color = def.color || RG.PAL.hp;

      function circleAt(wx, wy, radius) {
        const c = worldToScreen(wx, wy, sx, sy);
        ctx.save();
        ctx.globalAlpha = 0.10 + t * 0.22;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(c.x, c.y, radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.55 + t * 0.4;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(c.x, c.y, radius, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(250,204,21,0.85)';
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(c.x, c.y, radius * (0.14 + (1 - t) * 0.86), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      if (sk.warn === 'line') {
        const w = sk.width || 80;
        const len = sk.dash || sk.length || 420;
        ctx.save();
        if (sk.lineLock && st.origin) {
          const o = worldToScreen(st.origin.x, st.origin.y, sx, sy);
          ctx.translate(o.x, o.y);
        } else {
          ctx.translate(s.x, s.y);
        }
        ctx.rotate(st.dir);
        ctx.globalAlpha = 0.12 + t * 0.24;
        ctx.fillStyle = color;
        ctx.fillRect(e.r, -w / 2, len, w);
        ctx.globalAlpha = 0.6 + t * 0.35;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(e.r, -w / 2, len, w);
        /* 冲锋 / 狙击终点箭头 */
        ctx.beginPath();
        ctx.moveTo(e.r + len - 18, -w / 2);
        ctx.lineTo(e.r + len, 0);
        ctx.lineTo(e.r + len - 18, w / 2);
        ctx.stroke();
        ctx.restore();
      } else if (sk.warn === 'circle') {
        const advancingGuard = sk.kind === 'guard' && sk.advanceSpeed;
        if (advancingGuard) {
          drawGuardFace(s.x, s.y, st.dir || 0, e.r + 24, color, 0.12 + t * 0.12);
          drawGuardArrows(s.x, s.y, st.dir || 0, e.r + 40, color, 0.5 + t * 0.4);
          drawGuardBadge(s.x, s.y - e.r - 32, color, '盾墙预警：横向绕开');
        } else {
          circleAt(e.pos.x, e.pos.y, sk.radius || 150);
        }
        /* 盾墙推进：同时画出整条压进路线和末端盾击圈，避免终点伤害超出预警 */
        if (advancingGuard) {
          const len = sk.advanceSpeed * (sk.dur || 3);
          const endX = e.pos.x + Math.cos(st.dir) * len;
          const endY = e.pos.y + Math.sin(st.dir) * len;
          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.rotate(st.dir);
          ctx.globalAlpha = 0.08 + t * 0.12;
          ctx.fillStyle = color;
          ctx.fillRect(-(sk.radius || 160), -(sk.radius || 160), len + (sk.radius || 160) * 2, (sk.radius || 160) * 2);
          ctx.globalAlpha = 0.45 + t * 0.3;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 7]);
          ctx.strokeRect(-(sk.radius || 160), -(sk.radius || 160), len + (sk.radius || 160) * 2, (sk.radius || 160) * 2);
          ctx.restore();
          circleAt(endX, endY, (sk.bash && sk.bash.radius) || sk.radius || 160);
        }
        /* 多段震地在预警阶段画出全部环带，后续每一段都不会无提示生效 */
        if (sk.pulses && sk.pulses.length > 1) {
          const c = worldToScreen(e.pos.x, e.pos.y, sx, sy);
          sk.pulses.forEach(function (pulse, idx) {
            if (idx === 0 && pulse.kind !== 'ring') return;
            const outer = pulse.outer || pulse.radius || sk.radius || 150;
            const inner = pulse.inner || 0;
            ctx.save();
            ctx.globalAlpha = 0.08 + t * 0.12;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(c.x, c.y, outer, 0, Math.PI * 2);
            if (inner > 0) ctx.arc(c.x, c.y, inner, 0, Math.PI * 2, true);
            ctx.fill();
            ctx.globalAlpha = 0.45 + t * 0.35;
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.setLineDash([7, 7]);
            ctx.beginPath(); ctx.arc(c.x, c.y, outer, 0, Math.PI * 2); ctx.stroke();
            if (inner > 0) { ctx.beginPath(); ctx.arc(c.x, c.y, inner, 0, Math.PI * 2); ctx.stroke(); }
            ctx.restore();
          });
        }
      } else if (sk.warn === 'targetCircle') {
        const tg = (st.targets && st.targets[0]) || { x: e.pos.x, y: e.pos.y };
        circleAt(tg.x, tg.y, sk.radius || 120);
        /* Boss 到落点的提示线 */
        const c = worldToScreen(tg.x, tg.y, sx, sy);
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = color;
        ctx.setLineDash([6, 8]);
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(c.x, c.y); ctx.stroke();
        ctx.restore();
      } else if (sk.warn === 'multi') {
        (st.targets || []).forEach(function (tg) {
          circleAt(tg.x, tg.y, sk.radius || 90);
        });
      } else if (sk.warn === 'ring') {
        const ring = sk.ring || {};
        const outer = ring.endRadius || sk.radius || 300;
        const inner = ring.startRadius || 90;
        const gaps = ring.gapCount || 3;
        const gapA = ring.gapAngle || 0.42;
        const gapBase = st.dir + Math.PI;
        ctx.save();
        ctx.globalAlpha = 0.10 + t * 0.18;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, outer, 0, Math.PI * 2);
        ctx.arc(s.x, s.y, inner, 0, Math.PI * 2, true);
        ctx.fill();
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        for (let gi = 0; gi < gaps; gi++) {
          const a0 = gapBase + Math.PI * 2 * gi / gaps + gapA * 0.5;
          const a1 = gapBase + Math.PI * 2 * (gi + 1) / gaps - gapA * 0.5;
          ctx.beginPath(); ctx.arc(s.x, s.y, outer, a0, a1); ctx.stroke();
          ctx.beginPath(); ctx.arc(s.x, s.y, inner, a0, a1); ctx.stroke();
        }
        ctx.restore();
      } else if (sk.warn === 'cone') {
        const len = sk.range || 460;
        const half = (sk.spread || 0.7) / 2;
        ctx.save();
        ctx.globalAlpha = 0.10 + t * 0.20;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.arc(s.x, s.y, len, st.dir - half, st.dir + half);
        ctx.lineTo(s.x, s.y);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.60 + t * 0.35;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, len, st.dir - half, st.dir + half);
        ctx.stroke();
        ctx.restore();
      } else {
        circleAt(e.pos.x, e.pos.y, sk.radius || 140);
      }

      /* 奥术畸体的法阵只跟技能走：新星在 Boss 脚下，弹幕在施法核心，相位爆破在落点 */
      if (e.type === 'mage' && e.bossDef) {
        let mx = s.x, my = s.y, mr = 0;
        if (sk.warn === 'ring') {
          mr = Math.min(196, Math.max(150, ((sk.ring && sk.ring.startRadius) || 120) + 70));
        } else if (sk.warn === 'cone') {
          mr = Math.min(132, Math.max(100, e.r * 2.4));
        } else if (sk.warn === 'targetCircle' && st.targets && st.targets[0]) {
          mx = st.targets[0].x; my = st.targets[0].y;
          mr = Math.min(155, sk.radius || 120);
          const ms = worldToScreen(mx, my, sx, sy); mx = ms.x; my = ms.y;
        }
        if (mr > 0) drawArcaneMagicCircle(mx, my, mr, t);
      }

      ctx.fillStyle = color;
      ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(sk.label + (RG.i18n && RG.i18n.lang === 'en' ? ' warning' : '预警'), s.x, s.y - e.r - 44);
      ctx.textAlign = 'left';
    });
  }

  /* ===== 陨石引导：咒文圆环 =====
   * 参考施法点咒文预警：外圈旋转符文、金色范围环、橙色倒计时弧和中心准星。
   * 尺寸跟随技能真实半径，不额外起动画循环。 */
  const METEOR_GLYPHS = [
    [[0, -0.5, 0, 0.5], [-0.3, 0, 0.3, 0]],
    [[0, -0.5, 0.4, 0.3], [0.4, 0.3, -0.4, 0.3], [-0.4, 0.3, 0, -0.5]],
    [[-0.4, -0.4, 0.2, 0.2], [0.2, 0.2, -0.2, 0.4], [-0.2, 0.4, 0.4, -0.2]],
    [[-0.4, 0, 0.4, 0], [0, -0.5, 0, 0.5], [-0.3, -0.3, 0.3, 0.3]],
    [[-0.4, -0.2, -0.2, -0.4], [-0.2, -0.4, 0.2, -0.2], [0.2, -0.2, 0.3, 0.3], [0.3, 0.3, -0.3, 0.4]],
    [[0, -0.5, 0.3, 0], [0.3, 0, 0, 0.5], [0, 0.5, -0.3, 0], [-0.3, 0, 0, -0.5]],
    [[-0.4, -0.3, 0.4, -0.3], [-0.4, 0.3, 0.4, 0.3], [-0.2, -0.3, -0.2, 0.3]],
    [[-0.4, 0.4, 0, -0.4], [0, -0.4, 0.4, 0.4], [-0.3, 0.1, 0.3, 0.1]],
    [[-0.3, -0.4, 0.3, -0.4], [0.3, -0.4, 0.3, 0.4], [0.3, 0.4, -0.3, 0.4], [-0.3, 0.4, -0.3, -0.4]],
    [[0, -0.5, 0, 0.5], [0, -0.5, -0.3, 0], [0, -0.5, 0.3, 0]]
  ];

  function meteorHash(seed, i, salt) {
    const v = Math.sin(seed * 12.9898 + i * 78.233 + salt * 37.719) * 43758.5453;
    return v - Math.floor(v);
  }

  function drawMeteorGlyph(glyphIndex, x, y, size, angle, color, lineWidth, alpha) {
    const glyph = METEOR_GLYPHS[glyphIndex % METEOR_GLYPHS.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(6, lineWidth * 4);
    for (let i = 0; i < glyph.length; i++) {
      const line = glyph[i];
      ctx.beginPath();
      ctx.moveTo(line[0] * size, line[1] * size);
      ctx.lineTo(line[2] * size, line[3] * size);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMeteorRuneZone(cx, cy, z) {
    const R = Math.max(12, z.radius || 150);
    const k = U.clamp(R / 110, 0.8, 1.6);
    const warn = Math.max(0.001, z.delay || 0.75);
    const age = Math.max(0, z.age || 0);
    const impactDur = Math.max(0.1, z.impactDur || 0.4);
    const seed = z.seed || 1;
    const t = U.clamp(age / warn, 0, 1);
    const impactT = z.detonated ? U.clamp((age - warn) / impactDur, 0, 1) : 0;

    ctx.save();

    /* 施法点地面微光：只做局部冷光，不铺满屏幕 */
    const groundGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
    groundGlow.addColorStop(0, z.detonated ? 'rgba(255,140,60,0.14)' : 'rgba(160,80,255,0.15)');
    groundGlow.addColorStop(0.6, z.detonated ? 'rgba(200,80,40,0.06)' : 'rgba(120,50,200,0.06)');
    groundGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = groundGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.6, 0, Math.PI * 2);
    ctx.fill();

    if (!z.detonated) {
      const pulse = Math.sin(age * 22) * 0.5 + 0.5;

      /* 外圈咒文：28 个符文缓慢绕行，每三个夹一个金色符 */
      const runeRadius = R * 0.92;
      const runeCount = 28;
      const baseRot = age * 0.85;
      for (let i = 0; i < runeCount; i++) {
        const angle = baseRot + (Math.PI * 2 / runeCount) * i;
        const gx = cx + Math.cos(angle) * runeRadius;
        const gy = cy + Math.sin(angle) * runeRadius;
        const glyphIndex = Math.floor(meteorHash(seed, i, 1) * METEOR_GLYPHS.length);
        const glyphScale = 0.7 + meteorHash(seed, i, 2) * 0.4;
        const glyphRot = angle + Math.PI / 2 + (meteorHash(seed, i, 3) - 0.5) * 0.2;
        const glyphColor = i % 3 === 0 ? '#F0C674' : '#C2A0FF';
        drawMeteorGlyph(glyphIndex, gx, gy, 13 * glyphScale * k, glyphRot,
          glyphColor, 1.4 * k, 0.5 + pulse * 0.3);
      }

      /* 金色范围环与内侧紫色环 */
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = '#C9A14A';
      ctx.lineWidth = 2.5 * k;
      ctx.shadowColor = '#F0C674';
      ctx.shadowBlur = 16;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = '#9A6FD0';
      ctx.lineWidth = 1.2 * k;
      ctx.shadowColor = '#B69EFF';
      ctx.shadowBlur = 10;
      ctx.stroke();

      /* 倒计时底弧 + 橙色进度弧，从 12 点顺时针推进 */
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,154,90,0.20)';
      ctx.lineWidth = 4 * k;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.85, -Math.PI / 2, Math.PI * 1.5);
      ctx.stroke();
      if (t > 0.002) {
        ctx.strokeStyle = '#FF9A5A';
        ctx.lineWidth = 4 * k;
        ctx.lineCap = 'round';
        ctx.shadowColor = '#FF7A3A';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.85, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
        ctx.stroke();
      }

      /* 内圈脉冲与中心准星 */
      ctx.shadowBlur = 14;
      ctx.strokeStyle = 'rgba(255,160,90,' + (0.3 + pulse * 0.3) + ')';
      ctx.lineWidth = 1.5 * k;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.55 + pulse * 6 * k, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(age * 1.6);
      ctx.strokeStyle = 'rgba(255,200,140,0.6)';
      ctx.lineWidth = 1.5 * k;
      ctx.shadowBlur = 10;
      const crossLen = (18 + pulse * 4) * k;
      ctx.beginPath();
      ctx.moveTo(-crossLen, 0); ctx.lineTo(crossLen, 0);
      ctx.moveTo(0, -crossLen); ctx.lineTo(0, crossLen);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, 4 * k + pulse * 2 * k, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,220,180,' + (0.6 + pulse * 0.4) + ')';
      ctx.shadowColor = '#FFB070';
      ctx.shadowBlur = 20;
      ctx.fill();
    } else if (impactT < 1) {
      /* 命中后 0.4 秒余波：冲击波 + 余烬 + 快速淡出的残留符文 */
      const fade = 1 - impactT;
      const shockR = R * (0.5 + impactT * 1.2);
      ctx.strokeStyle = 'rgba(255,140,60,' + (fade * 0.8) + ')';
      ctx.lineWidth = Math.max(1.5, 6 * fade * k);
      ctx.shadowColor = '#FF7A3A';
      ctx.shadowBlur = 30;
      ctx.beginPath();
      ctx.arc(cx, cy, shockR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.9 * fade, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,100,40,' + (fade * 0.25) + ')';
      ctx.shadowBlur = 0;
      ctx.fill();

      const runeRadius = R * 0.92;
      const runeCount = 28;
      const baseRot = age * 0.85;
      for (let i = 0; i < runeCount; i++) {
        const angle = baseRot + (Math.PI * 2 / runeCount) * i;
        const gx = cx + Math.cos(angle) * runeRadius;
        const gy = cy + Math.sin(angle) * runeRadius;
        const glyphIndex = Math.floor(meteorHash(seed, i, 1) * METEOR_GLYPHS.length);
        const glyphScale = 0.7 + meteorHash(seed, i, 2) * 0.4;
        const glyphRot = angle + Math.PI / 2 + (meteorHash(seed, i, 3) - 0.5) * 0.2;
        drawMeteorGlyph(glyphIndex, gx, gy, 13 * glyphScale * k, glyphRot,
          '#FF9A5A', 1.4 * k, fade * 0.6);
      }

      ctx.fillStyle = 'rgba(255,220,180,' + (fade * 0.85) + ')';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2, 12 * fade * k), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawSkillZones(sx, sy, left, top) {
    const elementZones = game.elementZones || [];
    for (let i = 0; i < elementZones.length; i++) {
      const z = elementZones[i];
      if (z.dead || !vis(z.x, z.y, left, top, z.radius + 8)) continue;
      const s = worldToScreen(z.x, z.y, sx, sy);
      const alpha = U.clamp(z.timer / Math.max(0.01, RG.CFG.elements.fire.groundDur), 0.15, 0.55);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = RG.ELEMENTS.fire.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = Math.min(0.9, alpha + 0.25);
      ctx.strokeStyle = RG.ELEMENTS.fire.color;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    const zones = game.skillZones || [];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      /* 剔除半径要覆盖牵引外环，否则奇点靠近屏幕边缘时牵引场被裁掉 */
      const visR = Math.max(z.radius || 0, z.pullRadius || 0, 80) + 30;
      if (z.dead || !vis(z.x, z.y, left, top, visR)) continue;
      const s = worldToScreen(z.x, z.y, sx, sy);
      if (z.kind === 'trap') {
        ctx.strokeStyle = z.arm > 0 ? 'rgba(250,204,21,0.55)' : 'rgba(250,204,21,0.9)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(250,204,21,0.12)';
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.fill();
        for (let k = 0; k < 8; k++) {
          const a = Math.PI * 2 / 8 * k;
          ctx.strokeStyle = RG.PAL.combo;
          ctx.beginPath();
          ctx.moveTo(s.x + Math.cos(a) * (z.radius - 8), s.y + Math.sin(a) * (z.radius - 8));
          ctx.lineTo(s.x + Math.cos(a) * z.radius, s.y + Math.sin(a) * z.radius);
          ctx.stroke();
        }
      } else if (z.kind === 'singularity') {
        const grow = Math.min(1, (z.age || 0) / Math.max(0.01, z.pullDur || 1));
        const pulling = z.pull && (z.age || 0) < (z.pullDur || 1);
        /* 牵引判定外环：只在实际牵引期间显示，半径 = pullRadius（判定口径），
           爆炸后消失，避免玩家把爆炸圈误当成牵引范围 */
        if (pulling && z.pullRadius) {
          ctx.save();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = 'rgba(168,85,247,' + (0.20 + grow * 0.22) + ')';
          ctx.setLineDash([7, 6]);
          ctx.beginPath(); ctx.arc(s.x, s.y, z.pullRadius, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(88,28,135,' + (0.03 + grow * 0.05) + ')';
          ctx.beginPath(); ctx.arc(s.x, s.y, z.pullRadius, 0, Math.PI * 2); ctx.fill();
          /* 向心刻度，强调「吸入」方向 */
          for (let k = 0; k < 4; k++) {
            const a = (z.age || 0) * 1.6 + k * Math.PI / 2;
            ctx.beginPath();
            ctx.moveTo(s.x + Math.cos(a) * (z.pullRadius - 14), s.y + Math.sin(a) * (z.pullRadius - 14));
            ctx.lineTo(s.x + Math.cos(a) * z.pullRadius, s.y + Math.sin(a) * z.pullRadius);
            ctx.stroke();
          }
          ctx.restore();
        }
        /* 中心奇点：收缩到爆炸半径，爆炸后保留该圈 */
        ctx.fillStyle = 'rgba(88,28,135,' + (0.10 + grow * 0.18) + ')';
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius * (0.35 + grow * 0.65), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = RG.PAL.epic;
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius * (0.35 + grow * 0.65), 0, Math.PI * 2); ctx.stroke();
        for (let k = 0; k < 4; k++) {
          const a = (z.age || 0) * 2.2 + k * Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(s.x + Math.cos(a) * (z.radius * 0.2), s.y + Math.sin(a) * (z.radius * 0.2));
          ctx.lineTo(s.x + Math.cos(a + 1.2) * (z.radius * 0.6), s.y + Math.sin(a + 1.2) * (z.radius * 0.6));
          ctx.stroke();
        }
      } else if (z.kind === 'meteor') {
        /* 陨石引导：咒文圆环随预警进度推进，命中后短暂留焰 */
        drawMeteorRuneZone(s.x, s.y, z);
      } else if (z.kind === 'rain') {
        /* 箭雨：外圈是最终范围，内圈随时间收缩，收拢到中心时结算 */
        const color = RG.PAL.combo;
        const warn = Math.max(0.001, z.delay || 0.75);
        const t = U.clamp((z.age || 0) / warn, 0, 1);
        ctx.save();
        ctx.globalAlpha = 0.10 + (1 - t) * 0.10;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.55 + t * 0.35;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(8, z.radius * (1 - t * 0.86)), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(s.x - 10, s.y); ctx.lineTo(s.x + 10, s.y);
        ctx.moveTo(s.x, s.y - 10); ctx.lineTo(s.x, s.y + 10);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawHazards(sx, sy, left, top) {
    (game.hazards || []).forEach(function (h) {
      if (!vis(h.x, h.y, left, top, 420)) return;
      const s = worldToScreen(h.x, h.y, sx, sy);
      const color = h.color || RG.PAL.rage;
      ctx.save();
      if (h.kind === 'zone' || h.kind === 'pool') {
        const pct = U.clamp(1 - h.age / h.life, 0, 1);
        ctx.globalAlpha = 0.10 + pct * 0.12;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.35 + pct * 0.25;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
      } else if (h.kind === 'pulse') {
        const t = U.clamp(1 - Math.max(0, h.delay) / 1.2, 0, 1);
        ctx.globalAlpha = 0.10 + t * 0.18;
        ctx.fillStyle = color;
        if (h.shape === 'ring') {
          ctx.beginPath(); ctx.arc(s.x, s.y, h.outer, 0, Math.PI * 2); ctx.arc(s.x, s.y, h.inner, 0, Math.PI * 2, true); ctx.fill();
          ctx.globalAlpha = 0.6; ctx.strokeStyle = color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.outer, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(s.x, s.y, h.inner, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 0.6; ctx.strokeStyle = color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        }
      } else if (h.kind === 'ringwave') {
        const gaps = h.gapCount || 3;
        const gapA = h.gapAngle || 0.42;
        ctx.globalAlpha = 0.7;
        ctx.strokeStyle = color;
        ctx.lineWidth = 9;
        for (let gi = 0; gi < gaps; gi++) {
          const a0 = h.gapBase + Math.PI * 2 * gi / gaps + gapA * 0.5;
          const a1 = h.gapBase + Math.PI * 2 * (gi + 1) / gaps - gapA * 0.5;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, a0, a1); ctx.stroke();
        }
        ctx.globalAlpha = 0.18;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
      } else if (h.kind === 'rain') {
        const t = U.clamp(h.age / (h.growTime || 1.6), 0, 1);
        ctx.globalAlpha = 0.10 + t * 0.14;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = RG.PAL.combo;
        for (let i = 0; i < 5; i++) {
          const a = i * 1.3 + h.age * 4;
          const rr = h.radius * U.clamp((i + 1) / 6, 0.15, 1);
          ctx.fillRect(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr, 2, 5);
        }
      } else if (h.kind === 'cage') {
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = h.color || RG.PAL.text;
        ctx.lineWidth = 4;
        for (let i = 0; i < (h.segMax || 8); i++) {
          const a = Math.PI * 2 * i / (h.segMax || 8) + game.time * 0.15;
          if (i >= h.segments) continue;
          const bx = s.x + Math.cos(a) * h.radius;
          const by = s.y + Math.sin(a) * h.radius;
          ctx.beginPath(); ctx.moveTo(bx - Math.cos(a) * 9, by - Math.sin(a) * 9); ctx.lineTo(bx + Math.cos(a) * 9, by + Math.sin(a) * 9); ctx.stroke();
        }
        ctx.globalAlpha = 0.25;
        ctx.setLineDash([6, 7]);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = h.color || RG.PAL.text;
        ctx.font = '600 11px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText((RG.i18n && RG.i18n.lang === 'en' ? 'Cage ' : '牢笼 ') + h.segments + '/' + (h.segMax || 8), s.x, s.y - h.radius - 8);
      } else if (h.kind === 'caltrop') {
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const a = i * 0.785 + 0.4;
          const rr = h.radius * (0.25 + (i % 3) * 0.3);
          const bx = s.x + Math.cos(a) * rr;
          const by = s.y + Math.sin(a) * rr;
          ctx.beginPath(); ctx.moveTo(bx - 4, by - 4); ctx.lineTo(bx + 4, by + 4); ctx.moveTo(bx + 4, by - 4); ctx.lineTo(bx - 4, by + 4); ctx.stroke();
        }
      } else if (h.kind === 'trap') {
        const armed = h.delay <= 0;
        ctx.globalAlpha = armed ? 0.85 : 0.35;
        ctx.strokeStyle = armed ? RG.PAL.gold : color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x - 12, s.y + 10);
        ctx.lineTo(s.x - 5, s.y - 10);
        ctx.lineTo(s.x + 5, s.y + 2);
        ctx.lineTo(s.x + 12, s.y - 10);
        ctx.stroke();
        if (!armed) {
          ctx.globalAlpha = 0.5;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        }
      } else if (h.kind === 'mark') {
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = RG.PAL.hp;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = RG.PAL.hp;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = RG.PAL.gold;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 12); ctx.lineTo(s.x + 12, s.y); ctx.lineTo(s.x, s.y + 12); ctx.lineTo(s.x - 12, s.y); ctx.closePath(); ctx.fill();
        if (h.nodeHp > 0) {
          ctx.fillStyle = RG.PAL.text;
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText((RG.i18n && RG.i18n.lang === 'en' ? 'Node ' : '节点 ') + Math.max(0, Math.round(h.nodeHp)), s.x, s.y - 18);
        }
      } else if (h.kind === 'shard') {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = RG.PAL.text;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 8); ctx.lineTo(s.x + 5, s.y); ctx.lineTo(s.x, s.y + 8); ctx.lineTo(s.x - 5, s.y);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = RG.PAL.gold; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();
    });

    /* 蝠群场域：只属于蝙蝠 Boss，不生成真实敌人 */
    (game.enemies || []).forEach(function (e) {
      if (!e.boss || e.dead) return;
      const swarm = e.bossDef && e.bossDef.swarm;
      if (!swarm) return;
      const s = worldToScreen(e.pos.x, e.pos.y, sx, sy);
      const st = e.bossState || {};
      const count = swarm.count || 6;
      const radius = swarm.radius || 90;
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = RG.PAL.epic || '#C4B5FD';
      for (let i = 0; i < count; i++) {
        const a = (st.swarmAngle || 0) + Math.PI * 2 * i / count;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * radius, s.y + Math.sin(a) * radius, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = RG.PAL.epic;
      ctx.beginPath(); ctx.arc(s.x, s.y, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    });
  }

  function drawBolts(sx, sy, left, top) {
    RG.fx.lists.bolts.forEach(function (b) {
      const p0 = b.segs[0];
      if (!vis(p0.x, p0.y, left, top, 260)) return;
      const alpha = Math.max(0, b.life / b.max);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      b.segs.forEach(function (pt, i) {
        const s = worldToScreen(pt.x, pt.y, sx, sy);
        if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
      });
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function drawSlashes(sx, sy, left, top) {
    RG.fx.lists.slashes.forEach(function (sl) {
      if (!vis(sl.x, sl.y, left, top)) return;
      const s = worldToScreen(sl.x, sl.y, sx, sy);
      const t = 1 - sl.life / sl.max;
      /* 怒气溅射只画外沿细弧，不再铺满整个扇面；主挥砍才画实心扇形 */
      if (sl.splash) {
        ctx.globalAlpha = (1 - t) * 0.62;
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([9, 6]);
        ctx.beginPath();
        ctx.arc(s.x, s.y, sl.r, sl.dir - sl.half, sl.dir + sl.half);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = (1 - t) * 0.15;
        ctx.beginPath();
        ctx.arc(s.x, s.y, sl.r * 0.82, sl.dir - sl.half, sl.dir + sl.half);
        ctx.stroke();
        ctx.globalAlpha = 1;
        return;
      }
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
   * 全屏状态特效
   * ===================================================== */
  function drawScreenEffects() {
    const w = game.view.w, h = game.view.h;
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
    return {
      bind: bindDeps,
      isBound: isBound,
      drawRings: drawRings,
      drawBlasts: drawBlasts,
      drawBossWarnings: drawBossWarnings,
      drawSkillZones: drawSkillZones,
      drawHazards: drawHazards,
      drawBolts: drawBolts,
      drawSlashes: drawSlashes,
      drawParticles: drawParticles,
      drawTexts: drawTexts,
      drawScreenEffects: drawScreenEffects
    };
  })();
})();