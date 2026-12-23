/* 真实 Chrome 620×380 验收：精英狩猎路线卡 / 狩猎横幅 / 第 25 波双 Boss 横幅
 * 前置：chrome --remote-debugging-port=9334 --remote-allow-origins=* --user-data-dir=...
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = 9334;
const TARGET_URL = process.env.RG_URL || 'file:///H:/random-roguelite/index.html';
const SHOT = path.join(process.env.TEMP, process.env.RG_SHOT_DIR || 'rg-v21-shots');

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
  await sleep(1200);
  await ev(send, `document.body.classList.add('pip-mode'); true`);

  await ev(send, `document.getElementById('btn-start').click(); true`);
  await sleep(200);
  await ev(send, `document.getElementById('btn-confirm-class').click(); true`);
  await sleep(500);

  const route = await ev(send, `(function () {
    const g = RG.game;
    g.wave = 10;
    g.huntRouteCheckWave = 10;
    g.huntRouteAvailable = true;
    g.state = 'BATTLE';
    g.routeElite = false;
    RG.sim.openRoute();
    const screen = document.getElementById('screen-route');
    const grid = document.getElementById('route-grid');
    const cards = Array.prototype.slice.call(grid.querySelectorAll('.route-card'));
    const desc = cards[1].querySelector('.route-desc');
    const cardRect = cards[1].getBoundingClientRect();
    const descRect = desc.getBoundingClientRect();
    return {
      state: g.state, count: cards.length,
      title: cards[1].querySelector('.route-title').textContent,
      desc: desc.textContent,
      deal: cards[1].querySelector('.route-deal') ? cards[1].querySelector('.route-deal').textContent : '',
      screenScrollX: screen.scrollWidth > screen.clientWidth + 1,
      gridScrollX: grid.scrollWidth > grid.clientWidth + 1,
      cardRight: cardRect.right, cardBottom: cardRect.bottom,
      descRight: descRect.right, descBottom: descRect.bottom,
      descScrollX: desc.scrollWidth > desc.clientWidth + 1,
      view: [window.innerWidth, window.innerHeight]
    };
  })()`);
  if (route.exception) throw new Error('路线脚本异常: ' + route.exception);
  assert(route.state === 'ROUTE' && route.count === 2, '第 10 波路线面板 2 张卡');
  assert(route.title === '精英狩猎', '第 10 波路线卡是精英狩猎：' + route.title);
  assert(route.desc.indexOf('2 个不同 Boss') >= 0 && route.desc.indexOf('3 个非 Boss 精英') >= 0, '路线卡写明双 Boss + 三精英');
  assert(route.desc.indexOf('×1.5') >= 0, '路线卡写明数量 / 属性 ×1.5');
  assert(!route.screenScrollX && !route.gridScrollX, '路线面板无横向溢出');
  assert(!route.descScrollX, '狩猎描述无横向溢出');
  assert(route.cardRight <= 620 && route.descRight <= 620, '狩猎路线卡未超出右边界');
  assert(route.cardBottom <= 380, '狩猎路线卡完整落在首屏：bottom=' + route.cardBottom);
  console.log('  路线卡：' + route.desc);
  const routeShot = await shot(send, 'v21-hunt-route-pip.png');

  await ev(send, `document.querySelectorAll('#route-grid .route-card')[1].click(); true`);
  await sleep(400);
  const hunt = await ev(send, `(function () {
    const g = RG.game;
    const q = g.spawnQueue || [];
    const bosses = q.filter(function (x) { return x.spec && x.spec.boss; });
    const elites = q.filter(function (x) { return x.spec && x.spec.elite; });
    const marked = q.filter(function (x) { return x.spec && x.spec.routeElite; });
    const sub = document.querySelector('#banner .banner-sub');
    return {
      state: g.state, wave: g.wave, total: g.waveTotal, expectedTotal: Math.max(5, Math.round(RG.enemy.waveBaseCount(g.wave, g) * RG.CFG.huntCountMult)), queueLen: q.length,
      bosses: bosses.length, elites: elites.length, marked: marked.length,
      bossTypes: bosses.map(function (x) { return x.spec.type; }),
      eliteTypes: elites.map(function (x) { return x.spec.type; }),
      statMults: q.map(function (x) { return x.spec.statMult; }),
      banner: sub ? sub.textContent : '',
      bannerScrollX: document.getElementById('banner').scrollWidth > document.getElementById('banner').clientWidth + 1
    };
  })()`);
  assert(hunt.state === 'BATTLE' && hunt.wave === 11, '点击狩猎进入第 11 波');
  assert(hunt.total === hunt.expectedTotal, '狩猎总数应为普通波数量 ×1.5');
  assert(hunt.bosses === 2 && new Set(hunt.bossTypes).size === 2, '狩猎 2 个不同 Boss');
  assert(hunt.elites === 3, '狩猎 3 个精英');
  assert(hunt.marked === 1, '狩猎 1 只标记掉落精英');
  assert(hunt.eliteTypes.every(function (t) { return hunt.bossTypes.indexOf(t) < 0; }), '精英兵种不等于 Boss');
  assert(hunt.statMults.every(function (m) { return m === 1.5; }), '全部怪物带 1.5 倍属性');
  assert(hunt.banner.indexOf('精英狩猎') >= 0 && hunt.banner.indexOf('×1.5') >= 0, '狩猎横幅副标题正确：' + hunt.banner);
  assert(!hunt.bannerScrollX, '狩猎横幅无横向溢出');
  const huntShot = await shot(send, 'v21-hunt-banner-pip.png');

  await ev(send, `(function () {
    const g = RG.game;
    g.enemies = [];
    g.projectiles = [];
    g.wave = 24;
    g.state = 'BATTLE';
    g.pendingCorrupt = false;
    g.routeElite = false;
    RG.sim.startWave(25);
    return true;
  })()`);
  await sleep(350);
  const dual = await ev(send, `(function () {
    const g = RG.game;
    const q = g.spawnQueue || [];
    const bosses = q.filter(function (x) { return x.spec && x.spec.boss; });
    const sub = document.querySelector('#banner .banner-sub');
    return {
      wave: g.wave,
      bosses: bosses.length,
      types: bosses.map(function (x) { return x.spec.type; }),
      banner: sub ? sub.textContent : '',
      bannerScrollX: document.getElementById('banner').scrollWidth > document.getElementById('banner').clientWidth + 1
    };
  })()`);
  assert(dual.wave === 25, '进入第 25 波');
  assert(dual.bosses === 2 && new Set(dual.types).size === 2, '第 25 波双 Boss 且兵种不同');
  assert(dual.banner.indexOf('BOSS ×2') >= 0, '第 25 波横幅显示 BOSS ×2：' + dual.banner);
  assert(!dual.bannerScrollX, '双 Boss 横幅无横向溢出');
  const dualShot = await shot(send, 'v21-boss-x2-banner-pip.png');

  console.log('SCREENSHOTS ' + JSON.stringify({ routeShot, huntShot, dualShot }));
  console.log('验收通过');
  process.exit(0);
})().catch(function (e) { console.error(e && e.stack || e); process.exit(1); });
