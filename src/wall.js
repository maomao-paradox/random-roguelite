/* =========================================================
 * wall.js — 随机围墙：由可独立击破的单片结构组成，阻挡移动与弹体
 * 只生成直线型与 L 型；不生成曲线。每局重置时重新随机。
 * ========================================================= */
window.RG = window.RG || {};
RG.wall = (function () {
  const U = RG.U;

  function cfg() { return RG.CFG.wall; }

  function hpFor(wave) {
    const C = cfg();
    return Math.max(1, U.round((C.hp || 150) * (1 + Math.max(0, (wave || 1) - 1) * (C.hpPerWave || 0.025))));
  }

  function makePiece(game, x, y, w, h, group, shape, wave) {
    const hp = hpFor(wave);
    return {
      id: U.uid('wallpiece'), wall: true, wallPiece: true, type: 'wall', name: '墙片',
      pos: { x: x, y: y }, x: x, y: y, w: w, h: h, r: Math.hypot(w, h) * 0.5,
      hp: hp, maxHp: hp, defense: 0, dead: false, flash: 0,
      group: group, shape: shape
    };
  }

  /* 单片与圆的最近点；返回 null 表示未碰撞 */
  function circleRect(cx, cy, radius, pc) {
    const hx = pc.w * 0.5, hy = pc.h * 0.5;
    const nx = U.clamp(cx, pc.x - hx, pc.x + hx);
    const ny = U.clamp(cy, pc.y - hy, pc.y + hy);
    const dx = cx - nx, dy = cy - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 > radius * radius) return null;
    return { nx: nx, ny: ny, dx: dx, dy: dy, d: Math.sqrt(d2) };
  }

  function canPlace(game, pieces, pad) {
    const p = game.player;
    const C = cfg();
    for (let i = 0; i < pieces.length; i++) {
      const pc = pieces[i];
      /* 出生点与玩家周围留白，避免开局被墙包住 */
      if (p && U.dist(pc.x, pc.y, p.pos.x, p.pos.y) < (C.safeRadius || 220) + pc.r) return false;
      /* 箱子周围留白，避免箱子刷在墙里 */
      const crates = game.crates || [];
      for (let j = 0; j < crates.length; j++) {
        const c = crates[j];
        if (!c.dead && U.dist(pc.x, pc.y, c.pos.x, c.pos.y) < c.r + pc.r + (pad || 26)) return false;
      }
      const walls = game.walls || [];
      for (let j = 0; j < walls.length; j++) {
        const o = walls[j];
        if (o.dead) continue;
        if (U.dist(pc.x, pc.y, o.x, o.y) < Math.max(pc.w, pc.h) * 0.5 + Math.max(o.w, o.h) * 0.5 + (pad || 26)) {
          return false;
        }
      }
    }
    return true;
  }

  function buildCluster(shape, cx, cy, wave, game) {
    const C = cfg();
    const len = C.pieceLen || 34;
    const th = C.thickness || 22;
    const pieces = [];
    const group = U.uid('wall');
    if (shape === 'L') {
      const legX = U.randInt(C.lLegMin || 3, C.lLegMax || 5);
      const legY = U.randInt(C.lLegMin || 3, C.lLegMax || 5);
      const sx = Math.random() < 0.5 ? 1 : -1;
      const sy = Math.random() < 0.5 ? 1 : -1;
      /* 拐角在 (cx,cy)，横向一条腿、纵向一条腿 */
      for (let i = 0; i < legX; i++) {
        pieces.push(makePiece(game, cx + sx * i * len, cy, len + 2, th, group, 'L', wave));
      }
      for (let j = 1; j < legY; j++) {
        pieces.push(makePiece(game, cx, cy + sy * j * len, th, len + 2, group, 'L', wave));
      }
    } else {
      const horizontal = Math.random() < 0.5;
      const n = U.randInt(C.straightMin || 4, C.straightMax || 6);
      /* 直线只沿横 / 纵轴，不做曲线或斜墙 */
      const dir = horizontal ? (Math.random() < 0.5 ? 0 : Math.PI) : (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
      for (let i = 0; i < n; i++) {
        const ox = Math.cos(dir) * i * len;
        const oy = Math.sin(dir) * i * len;
        pieces.push(horizontal
          ? makePiece(game, cx + ox, cy + oy, len + 2, th, group, 'straight', wave)
          : makePiece(game, cx + ox, cy + oy, th, len + 2, group, 'straight', wave));
      }
    }
    return pieces;
  }

  function addGroup(game, pieces) {
    const C = cfg();
    const max = C.maxPieces || 70;
    if ((game.walls || []).length + pieces.length > max) return false;
    pieces.forEach(function (pc) { game.walls.push(pc); });
    return true;
  }

  function tryPlace(game, shape, cx, cy, wave, pad) {
    for (let attempt = 0; attempt < 14; attempt++) {
      const pieces = buildCluster(shape, cx, cy, wave, game);
      if (canPlace(game, pieces, pad) && addGroup(game, pieces)) return pieces;
      cx += U.randFloat(-90, 90);
      cy += U.randFloat(-90, 90);
    }
    return null;
  }

  function generateAround(game, p, centerX, centerY, count, minD, maxD) {
    const C = cfg();
    const safe = C.safeRadius || 220;
    for (let i = 0; i < count; i++) {
      const a = U.randFloat(0, Math.PI * 2);
      const d = U.randFloat(Math.max(minD || 280, safe + 30), maxD || 820);
      const shape = Math.random() < (C.lChance || 0.4) ? 'L' : 'straight';
      tryPlace(game, shape, centerX + Math.cos(a) * d, centerY + Math.sin(a) * d, game.wave || 1, 30);
    }
    if (p) game.wallGenCenter = { x: p.pos.x, y: p.pos.y };
  }

  /* 每局开局：围绕出生点随机铺一批墙 */
  function generateRun(game) {
    const C = cfg();
    game.walls = [];
    game.wallSeed = U.uid('wallseed');
    game.wallGenCenter = game.player ? { x: game.player.pos.x, y: game.player.pos.y } : { x: 0, y: 0 };
    const p = game.player;
    generateAround(game, p, p ? p.pos.x : 0, p ? p.pos.y : 0,
      C.runCount || 7, C.spawnMin || 280, C.spawnMax || 820);
  }

  /* 玩家进入新的探索格时补墙；同一格只生成一次，避免来回走时无限堆墙 */
  function ensureAround(game, p) {
    if (!p || !game.wallGenCenter) return;
    const C = cfg();
    const step = C.exploreStep || 1500;
    const d = U.dist(p.pos.x, p.pos.y, game.wallGenCenter.x, game.wallGenCenter.y);
    if (d < step) return;
    if ((game.walls || []).length >= (C.maxPieces || 70)) return;
    const cx = Math.floor(p.pos.x / step), cy = Math.floor(p.pos.y / step);
    game.wallCells = game.wallCells || {};
    const key = cx + ',' + cy;
    if (game.wallCells[key]) return;
    game.wallCells[key] = true;
    const before = (game.walls || []).length;
    generateAround(game, p, p.pos.x, p.pos.y, C.exploreCount || 2, 360, 900);
    if ((game.walls || []).length === before) return;
  }

  function isClear(game, x, y, radius) {
    const walls = game.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.dead) continue;
      if (circleRect(x, y, radius || 1, pc)) return false;
    }
    return true;
  }

  function active(game) {
    return (game.walls || []).filter(function (pc) { return !pc.dead; });
  }

  function nearest(p, game, maxRange) {
    let best = null, bestD = maxRange * maxRange;
    const walls = game.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.dead) continue;
      const d = U.dist2(p.pos.x, p.pos.y, pc.x, pc.y);
      if (d < bestD) { bestD = d; best = pc; }
    }
    return best;
  }

  /* 把圆形实体推出墙体；玩家和敌人共用 */
  function resolveCircle(actor, radius, game) {
    if (!actor || !actor.pos) return false;
    const g = game || RG.game;
    const walls = g ? (g.walls || []) : [];
    let moved = false;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < walls.length; i++) {
        const pc = walls[i];
        if (pc.dead) continue;
        const hit = circleRect(actor.pos.x, actor.pos.y, radius, pc);
        if (!hit) continue;
        moved = true;
        if (hit.d < 0.0001) {
          /* 圆心正好在矩形内：沿最短轴推出 */
          const left = actor.pos.x - (pc.x - pc.w / 2);
          const right = (pc.x + pc.w / 2) - actor.pos.x;
          const top = actor.pos.y - (pc.y - pc.h / 2);
          const bottom = (pc.y + pc.h / 2) - actor.pos.y;
          const min = Math.min(left, right, top, bottom);
          if (min === left) actor.pos.x = pc.x - pc.w / 2 - radius;
          else if (min === right) actor.pos.x = pc.x + pc.w / 2 + radius;
          else if (min === top) actor.pos.y = pc.y - pc.h / 2 - radius;
          else actor.pos.y = pc.y + pc.h / 2 + radius;
        } else {
          const push = radius - hit.d + 0.6;
          actor.pos.x += (hit.dx / hit.d) * push;
          actor.pos.y += (hit.dy / hit.d) * push;
        }
      }
    }
    return moved;
  }

  function blockedAt(x, y, r, walls) {
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (!pc.dead && circleRect(x, y, r, pc)) return true;
    }
    return false;
  }

  /* 普通移动：撞墙时尝试沿墙滑动，避免敌人正面顶墙后永久卡住 */
  function moveCircle(actor, dx, dy, radius, game) {
    if (!actor || !actor.pos || (!dx && !dy)) return false;
    const g = game || RG.game;
    const walls = g ? (g.walls || []) : [];
    if (!walls.length) { actor.pos.x += dx; actor.pos.y += dy; return true; }
    const ox = actor.pos.x, oy = actor.pos.y;
    if (!blockedAt(ox + dx, oy + dy, radius, walls)) {
      actor.pos.x = ox + dx; actor.pos.y = oy + dy;
      return true;
    }
    /* 先尝试单轴滑动（斜向撞墙时保留另一轴） */
    if (dx && !blockedAt(ox + dx, oy, radius, walls)) {
      actor.pos.x = ox + dx;
      return true;
    }
    if (dy && !blockedAt(ox, oy + dy, radius, walls)) {
      actor.pos.y = oy + dy;
      return true;
    }
    /* 正面顶墙时，沿墙的切线方向滑动，直到绕过墙端 */
    const side = actor.wallSide || (actor.wallSide = Math.random() < 0.5 ? 1 : -1);
    const tx = -dy * side, ty = dx * side;
    if (!blockedAt(ox + tx, oy + ty, radius, walls)) {
      actor.pos.x = ox + tx; actor.pos.y = oy + ty;
      return true;
    }
    const tx2 = dy * side, ty2 = -dx * side;
    if (!blockedAt(ox + tx2, oy + ty2, radius, walls)) {
      actor.pos.x = ox + tx2; actor.pos.y = oy + ty2;
      actor.wallSide = -side;
      return true;
    }
    return false;
  }

  /* 冲刺类技能不能穿墙：返回线段上第一个安全终点 */
  function dashEnd(sx, sy, ex, ey, radius, game) {
    const dx = ex - sx, dy = ey - sy;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / 5));
    const walls = (game || RG.game) ? ((game || RG.game).walls || []) : [];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = sx + dx * t, y = sy + dy * t;
      for (let j = 0; j < walls.length; j++) {
        const pc = walls[j];
        if (!pc.dead && circleRect(x, y, radius, pc)) {
          return { x: sx + dx * ((i - 1) / steps), y: sy + dy * ((i - 1) / steps), blocked: true };
        }
      }
    }
    return { x: ex, y: ey, blocked: false };
  }

  function segmentBlocked(x1, y1, x2, y2, width, game) {
    const r = width || 2;
    const hit = dashEnd(x1, y1, x2, y2, r, game);
    return !!hit.blocked;
  }

  function damage(game, pc, amount, opts) {
    if (!pc || pc.dead) return 0;
    opts = opts || {};
    const dmg = Math.max(1, Math.round(amount || 0));
    pc.hp -= dmg;
    pc.flash = 0.08;
    if (!opts.silent) {
      RG.fx.text(pc.x + U.randFloat(-4, 4), pc.y - pc.h / 2 - 4, String(dmg), RG.PAL.text, 15);
      RG.audio.play('hit');
    }
    if (pc.hp <= 0) {
      pc.dead = true;
      RG.fx.burst(pc.x, pc.y, RG.PAL.wall || '#8A7965', 7, Math.max(pc.w, pc.h));
      RG.audio.play('bash');
    }
    return dmg;
  }

  function hit(pc, dmg, game, opts) {
    return damage(game, pc, dmg, opts);
  }

  function hitInRadius(game, x, y, radius, cb) {
    const walls = game.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.dead) continue;
      if (U.dist(x, y, pc.x, pc.y) <= radius + Math.max(pc.w, pc.h) * 0.5) cb(pc);
    }
  }

  function hitInLine(game, x1, y1, x2, y2, width, cb) {
    const walls = game.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.dead) continue;
      if (U.pointSegDist(pc.x, pc.y, x1, y1, x2, y2) <= width + Math.max(pc.w, pc.h) * 0.5) cb(pc);
    }
  }

  function hitInCone(game, px, py, dir, half, radius, cb) {
    const walls = game.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.dead) continue;
      if (U.inCone(pc.x, pc.y, px, py, dir, half, radius + Math.max(pc.w, pc.h) * 0.5)) cb(pc);
    }
  }

  /* 弹体撞墙：玩家弹体结算伤害，所有弹体都被截停 */
  function blockProjectile(game, pr) {
    if (!pr || pr.dead) return false;
    const walls = game.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.dead) continue;
      if (!circleRect(pr.x, pr.y, pr.r || 4, pc)) continue;
      pr.dead = true;
      if (pr.owner === 'player' && game.player) {
        RG.combat.dealDamage(game.player, pc, pr.mult || 1, game, {
          skill: !!pr.isSkill, skillPower: pr.skillPower || 1,
          color: RG.PAL.wall || '#8A7965'
        });
      }
      return true;
    }
    return false;
  }

  function update(game, dt) {
    const walls = game.walls || [];
    const C = cfg();
    const p = game.player;
    const prune = C.pruneDist || 2100;
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.flash > 0) pc.flash = Math.max(0, pc.flash - dt);
    }
    if (p && walls.length) {
      const keep = walls.filter(function (pc) {
        return !pc.dead && U.dist(pc.x, pc.y, p.pos.x, p.pos.y) <= prune;
      });
      if (keep.length !== walls.length) game.walls = keep;
    } else if (walls.length && walls.some(function (pc) { return pc.dead; })) {
      game.walls = walls.filter(function (pc) { return !pc.dead; });
    }
  }

  return {
    generateRun: generateRun, ensureAround: ensureAround, isClear: isClear,
    resolveCircle: resolveCircle, moveCircle: moveCircle, dashEnd: dashEnd, segmentBlocked: segmentBlocked,
    hit: hit, hitInRadius: hitInRadius, hitInLine: hitInLine, hitInCone: hitInCone,
    nearest: nearest, blockProjectile: blockProjectile, update: update, active: active
  };
})();
