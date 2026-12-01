/* 真实 Chrome 620×380 验收：首页四档难度 / 默认普通 / 各档第 1 波真实数量与倍率
 * 前置：chrome --remote-debugging-port=9334 --remote-allow-origins=* --user-data-dir=...
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = 9334;
const TARGET_URL = process.env.RG_URL || 'file:///H:/random-roguelite/index.html';
const SHOT = path.join(process.env.TEMP, process.env.RG_SHOT_DIR || 'rg-v22-shots');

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
async function shot(send, name) {
  await sleep(220);
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.mkdirSync(SHOT, { recursive: true });
  const file = path.join(SHOT, name);
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  return file;
}
async function menuInfo(send) {
  const info = await ev(send, `(function () {
    const screen = document.getElementById('screen-menu');
    const inner = document.querySelector('.menu-inner');
    const picker = document.querySelector('.difficulty-picker');
    const grid = document.getElementById('difficulty-grid');
    const cards = Array.prototype.slice.call(grid.querySelectorAll('.difficulty-card'));
    const rect = function (el) { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
    return {
      count: cards.length,
      names: cards.map(function (c) { return c.querySelector('.difficulty-name').textContent; }),
      metas: cards.map(function (c) { return c.querySelector('.difficulty-meta').textContent; }),
      selected: cards.filter(function (c) { return c.classList.contains('is-on'); }).map(function (c) { return c.dataset.diff; }),
      current: RG.game.difficultyId,
      view: [window.innerWidth, window.innerHeight],
      screenScrollY: screen.scrollHeight > screen.clientHeight + 1,
      screenScrollX: screen.scrollWidth > screen.clientWidth + 1,
      inner: rect(inner), picker: rect(picker), grid: rect(grid),
      cardRects: cards.map(rect),
      gridScrollX: grid.scrollWidth > grid.clientWidth + 1
    };
  })()`);
  if (info.exception) throw new Error('菜单脚本异常: ' + info.exception);
  return info;
}

(async function main() {
  const list = await getJson('/json');
  const page = list.filter(function (t) { return t.type === 'page'; })[0];
  if (!page) throw new Error('没有可用的 Chrome 页面目标');
  const c = await connect(page.webSocketDebuggerUrl);
  const send = c.send;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 620, height: 380, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: TARGET_URL });
  await sleep(1100);
  await ev(send, `document.body.classList.add('pip-mode'); RG.api.gotoMenu(); true`);
  await sleep(120);

  const menu = await menuInfo(send);
  console.log('  菜单：' + JSON.stringify({ count: menu.count, names: menu.names, selected: menu.selected, inner: menu.inner, picker: menu.picker }));
  const menuShot = await shot(send, 'v22-difficulty-menu-normal.png');
  assert(menu.count === 4, '首页应有四档难度卡');
  assert(menu.names.join(',') === '普通,困难,噩梦,地狱', '难度名称应为普通 / 困难 / 噩梦 / 地狱');
  assert(menu.current === 'normal' && menu.selected.join(',') === 'normal', '默认难度应为普通且高亮');
  assert(!menu.screenScrollX && !menu.gridScrollX, '620×380 首页难度区无横向溢出');
  assert(menu.picker.right <= 620 && menu.grid.right <= 620, '难度区未超出右边界');
  assert(menu.inner.bottom <= 380, '首页整体落在 620×380 首屏：bottom=' + menu.inner.bottom + '，screenScrollY=' + menu.screenScrollY);

  const expected = [
    { id: 'normal', name: '普通', base: 10, mult: 1 },
    { id: 'hard', name: '困难', base: 15, mult: 1.25 },
    { id: 'nightmare', name: '噩梦', base: 20, mult: 1.5 },
    { id: 'hell', name: '地狱', base: 30, mult: 2 }
  ];

  for (let i = 0; i < expected.length; i++) {
    const d = expected[i];
    await ev(send, `RG.api.gotoMenu(); true`);
    await sleep(80);
    await ev(send, `(function(){ const b=document.querySelector('.difficulty-card[data-diff="${d.id}"]'); b.click(); return true; })()`);
    await sleep(120);
    const selected = await ev(send, `(function(){
      const cards = Array.prototype.slice.call(document.querySelectorAll('.difficulty-card'));
      return { id: RG.game.difficultyId, mult: RG.game.difficulty.statMult, selected: cards.filter(function(c){return c.classList.contains('is-on');}).map(function(c){return c.dataset.diff;}) };
    })()`);
    assert(selected.id === d.id && selected.mult === d.mult, d.name + ' 点击后写入 game.difficulty');
    assert(selected.selected.join(',') === d.id, d.name + ' 卡片高亮错误');

    if (d.id === 'hell') await shot(send, 'v22-difficulty-menu-hell.png');
    await ev(send, `document.getElementById('btn-start').click(); true`);
    await sleep(120);
    await ev(send, `document.getElementById('btn-confirm-class').click(); true`);
    await sleep(380);
    const battle = await ev(send, `(function(){
      const g = RG.game;
      return {
        state: g.state, wave: g.wave, total: g.waveTotal,
        queue: g.spawnQueue.length, spawned: g.waveSpawned,
        diff: g.difficultyId, mult: g.waveStatMult,
        queueMults: g.spawnQueue.map(function(q){ return q.spec && q.spec.statMult; }),
        enemies: g.enemies.length
      };
    })()`);
    if (battle.exception) throw new Error(d.name + ' 战斗脚本异常: ' + battle.exception);
    console.log('  ' + d.name + ' 第 1 波：' + JSON.stringify(battle));
    assert(battle.state === 'BATTLE' && battle.wave === 1, d.name + ' 未进入第 1 波');
    assert(battle.total === d.base, d.name + ' 第 1 波总数应为 ' + d.base + '，实际 ' + battle.total);
    assert(battle.mult === d.mult, d.name + ' 战斗倍率应为 ' + d.mult + '，实际 ' + battle.mult);
    assert(battle.queueMults.every(function (m) { return m === d.mult; }), d.name + ' 后续刷怪队列未带难度倍率');
    if (d.id === 'normal') await shot(send, 'v22-normal-wave1.png');
    if (d.id === 'hell') {
      await sleep(180);
      await shot(send, 'v22-hell-wave1.png');
    }
    await ev(send, `RG.api.gotoMenu(); true`);
    await sleep(100);
  }

  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: TARGET_URL });
  await sleep(1000);
  const main = await menuInfo(send);
  await shot(send, 'v22-difficulty-menu-main.png');
  assert(!main.screenScrollX && !main.gridScrollX, '1000×760 首页难度区无横向溢出');
  assert(main.picker.right <= 1000, '1000×760 难度区未超出右边界');
  console.log('  1000×760 菜单：' + JSON.stringify({ count: main.count, inner: main.inner }));
  console.log('截图目录：' + SHOT);
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + e.message);
  process.exit(1);
});
