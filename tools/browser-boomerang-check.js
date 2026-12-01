/* 真实 Chrome（CDP）验收：回旋符文回程用贝塞尔曲线追向玩家当前位置。
 * 前置：chrome --remote-debugging-port=9334 --remote-allow-origins=* --user-data-dir=...
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = 9334;
const SHOT = path.join(process.env.TEMP, 'rg-v11-shots');

function getJson(p) {
  return new Promise(function (res, rej) {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, function (r) {
      let b = '';
      r.on('data', function (c) { b += c; });
      r.on('end', function () { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
function connect(url) {
  return new Promise(function (resolve, reject) {
    const ws = new WebSocket(url);
    let seq = 0;
    const pending = new Map();
    ws.onmessage = function (ev) {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
      }
    };
    ws.onerror = reject;
    ws.onopen = function () {
      resolve({
        send: function (method, params) {
          return new Promise(function (res, rej) {
            const id = ++seq;
            pending.set(id, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
          });
        }
      });
    };
  });
}
function ev(send, expression) {
  return send('Runtime.evaluate', { expression: expression, awaitPromise: true, returnByValue: true, userGesture: true })
    .then(function (r) {
      return r.exceptionDetails
        ? { exception: (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text }
        : r.result.value;
    });
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function assert(cond, msg) { if (!cond) throw new Error(msg); console.log('  PASS  ' + msg); }

(async function main() {
  const list = await getJson('/json');
  const page = list.filter(function (t) { return t.type === 'page'; })[0];
  if (!page) throw new Error('没有可用的 Chrome 页面目标');
  const c = await connect(page.webSocketDebuggerUrl);
  const send = c.send;

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'file:///H:/random-roguelite/index.html' });
  await sleep(1600);

  assert((await ev(send, 'document.readyState + " / " + (typeof RG)')) === 'complete / object', '页面与 RG 已加载');
  await ev(send, 'document.getElementById("btn-start").click(); true');
  await sleep(400);

  let cls = await ev(send, `(function () {
    const cards = Array.prototype.slice.call(document.querySelectorAll('#class-grid .class-card'));
    const i = cards.findIndex(function (n) { return n.textContent.indexOf('法师') >= 0; });
    cards[i].click();
    return i;
  })()`);
  assert(cls >= 0, '选中法师职业');
  await sleep(250);
  await ev(send, 'document.getElementById("btn-confirm-class").click(); true');
  await sleep(900);

  let setup = await ev(send, `(function () {
    const g = RG.game;
    g.state = 'BATTLE';
    g.enemies = [];
    g.projectiles = [];
    g.phase = 'battle';
    RG.ui.showScreen(null);
    const p = g.player;
    p.pos.x = 0; p.pos.y = 0;
    p.dead = false;
    g.camera.x = 0; g.camera.y = 0;
    g.spawnQueue = [];
    g.waveTimer = 99;
    const dummy = RG.enemy.build('slime', 1, {});
    dummy.pos.x = 1500; dummy.pos.y = -1500;
    dummy.hp = 1e9; dummy.maxHp = 1e9;
    dummy.speed = 0; dummy.spd = 0;
    g.enemies.push(dummy);   // 防止「本波清除」大字盖住回程轨迹
    const boom = RG.proj.spawnBoomerang(p, g, 0, 1, { range: 320, speed: 600 });
    window.__boom = boom;
    window.__trail = [{ x: boom.x, y: boom.y }];
    window.__step = function (n) {
      for (let i = 0; i < n; i++) {
        RG.sim.simulate(1 / 60);
        if (boom.back && !boom.dead) window.__trail.push({ x: boom.x, y: boom.y });
      }
      RG.sim.render();
    };
    window.__drawTrail = function () {
      const cv = document.getElementById('stage');
      const ctx = cv.getContext('2d');
      const g = RG.game;
      const sx = function (x) { return x - g.camera.x + g.view.w / 2; };
      const sy = function (y) { return y - g.camera.y + g.view.h / 2; };
      ctx.save();
      ctx.strokeStyle = 'rgba(185,132,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      window.__trail.forEach(function (pt, i) {
        if (i === 0) ctx.moveTo(sx(pt.x), sy(pt.y)); else ctx.lineTo(sx(pt.x), sy(pt.y));
      });
      ctx.stroke();
      ctx.fillStyle = 'rgba(120,210,255,0.9)';
      ctx.beginPath();
      ctx.arc(sx(RG.game.player.pos.x), sy(RG.game.player.pos.y), 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    return { cls: p.classId, hp: p.stats.hp, x: boom.x, y: boom.y, life: boom.life };
  })()`);
  assert(setup.cls === 'mage', '玩家为法师');
  assert(setup.hp > 0, '玩家存活');

  await ev(send, `(function () {
    window.__step(48);      // 去程 0.53s + 回程约 0.27s
    const g = RG.game, p = g.player;
    p.pos.x = 10; p.pos.y = 172;
    g.camera.x = 0; g.camera.y = 60;
    window.__step(20);      // 回程中段
    return true;
  })()`);
  let mid = await ev(send, `(function () {
    const g = RG.game, p = g.player, b = window.__boom;
    return { state: g.state, phase: g.phase, back: b.back, age: b.path && b.path.age, retT: b.path && b.path.retT, targetX: b.path && b.path.tx, targetY: b.path && b.path.ty,
      px: p.pos.x, py: p.pos.y, x: b.x, y: b.y, dead: b.dead };
  })()`);
  assert(mid.back, '回旋符文已进入回程 ' + JSON.stringify(mid));
  assert(mid.retT > 0.2 && mid.retT < 0.9, '截图时处于回程中段（t=' + mid.retT.toFixed(2) + '）');
  assert(mid.targetX === mid.px && mid.targetY === mid.py, '回程终点已切到玩家移动后的新位置');

  await ev(send, `document.getElementById('banner').classList.remove('is-on'); window.__drawTrail(); true`);
  await send('Page.captureScreenshot', { format: 'png', fromSurface: true }).then(function (r) {
    fs.mkdirSync(SHOT, { recursive: true });
    fs.writeFileSync(path.join(SHOT, 'v11-boomerang-pip.png'), Buffer.from(r.data, 'base64'));
  });

  await ev(send, 'window.__step(90); true');
  let end = await ev(send, `(function () {
    const g = RG.game, p = g.player, b = window.__boom;
    return { dead: b.dead, retT: b.path && b.path.retT, x: b.x, y: b.y, px: p.pos.x, py: p.pos.y };
  })()`);
  assert(end.dead && end.retT >= 1, '回程贝塞尔已收束完成');
  assert(Math.hypot(end.x - end.px, end.y - end.py) < 0.01,
    '最终落点为玩家当前位置（' + end.x.toFixed(1) + ',' + end.y.toFixed(1) + '）');
  assert((await ev(send, 'RG.game.projectiles.indexOf(window.__boom)')) < 0, '收束后弹体已从列表中移除');

  console.log('\n截图：' + path.join(SHOT, 'v11-boomerang-pip.png'));
  console.log('真实浏览器回旋贝塞尔验收通过');
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
