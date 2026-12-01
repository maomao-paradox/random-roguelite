/* 真实 Chrome（CDP）验收：升级三选一按“属性效果 / 技能精研”家族去重。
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
  await send('Emulation.setDeviceMetricsOverride', { width: 620, height: 380, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'file:///H:/random-roguelite/index.html' });
  await sleep(1500);
  await ev(send, `document.body.classList.add('pip-mode'); true`);
  await ev(send, 'document.getElementById("btn-start").click(); true');
  await sleep(350);
  await ev(send, `(function () {
    const cards = Array.prototype.slice.call(document.querySelectorAll('#class-grid .class-card'));
    const i = cards.findIndex(function (n) { return n.textContent.indexOf('法师') >= 0; });
    cards[i].click();
    return i;
  })()`);
  await sleep(250);
  await ev(send, 'document.getElementById("btn-confirm-class").click(); true');
  await sleep(900);

  const report = await ev(send, `(function () {
    const g = RG.game, p = g.player;
    const fam = RG.reward.offerFamily;
    const commonDef = RG.ATTR_UPGRADES.filter(function (a) { return a.id === 'attr_defense_add_common'; })[0];
    const rareDef = RG.ATTR_UPGRADES.filter(function (a) { return a.id === 'attr_defense_add_rare'; })[0];
    const crossRaritySame = fam('attr', commonDef) === fam('attr', rareDef);

    let found = null, fallback = null, dup = 0, multiResearch = 0, samples = 0;
    g.dryStreak = 0;
    g.pendingLegend = 0;
    p.lockedCard = null;
    for (let i = 0; i < 600; i++) {
      const offers = RG.reward.makeOffers(g, { bonus: false });
      const keys = offers.map(function (c) { return fam(c.kind, c.item); });
      const families = keys.filter(function (k, idx) { return keys.indexOf(k) !== idx; });
      if (families.length) dup += 1;
      if (keys.filter(function (k) { return k === 'attr:skillLv_add'; }).length > 1) multiResearch += 1;
      samples += 1;
      const hasResearch = keys.indexOf('attr:skillLv_add') >= 0 && families.length === 0;
      if (hasResearch && !fallback) fallback = offers;
      if (hasResearch && !found && offers.some(function (c) { return c.item.id === 'attr_skillLv_add_rare'; })) {
        found = offers;
      }
    }
    if (!found) found = fallback;

    p.lockedCard = RG.reward.cardFrom('attr', rareDef);
    const lockedOffers = RG.reward.makeOffers(g, { bonus: false });
    const lockedKeys = lockedOffers.map(function (c) { return fam(c.kind, c.item); });
    const lockedDup = lockedKeys.filter(function (k) { return k === 'attr:defense_add'; }).length;
    p.lockedCard = null;

    if (found) {
      g.offers = found;
      g.state = 'LEVELUP';
      RG.ui.renderOffers(g);
      RG.ui.syncHUD(g);
      RG.ui.showScreen('levelup');
      RG.sim.render();
    }
    return {
      crossRaritySame: crossRaritySame, samples: samples, dup: dup, multiResearch: multiResearch,
      lockedDup: lockedDup, found: !!found,
      names: found ? found.map(function (c) { return c.name; }) : [],
      families: found ? found.map(function (c) { return fam(c.kind, c.item); }) : [],
      rarities: found ? found.map(function (c) { return c.rarity; }) : []
    };
  })()`);

  assert(!report.exception, '页面脚本正常执行');
  assert(report.crossRaritySame, '同属性不同稀有度已归入同一家族');
  assert(report.dup === 0, '600 次抽卡无重复家族（重复次数 ' + report.dup + '）');
  assert(report.multiResearch === 0, '600 次抽卡最多一张技能精研（违例 ' + report.multiResearch + ' 次）');
  assert(report.lockedDup === 1, '锁定卡后同属性家族恰好 1 个（实际 ' + report.lockedDup + '）');
  assert(report.found, '已找到含技能精研的三张卡');
  assert(report.names.length === 3, '示例卡数量 ' + report.names.length);
  assert(new Set(report.families).size === 3, '示例卡三个家族互不重复：' + report.families.join(','));

  console.log('  示例：' + report.names.join(' | '));
  console.log('  稀有度：' + report.rarities.join(' / '));
  await sleep(300);
  await send('Page.captureScreenshot', { format: 'png', fromSurface: true }).then(function (r) {
    fs.mkdirSync(SHOT, { recursive: true });
    fs.writeFileSync(path.join(SHOT, 'v11-offer-dedupe-pip.png'), Buffer.from(r.data, 'base64'));
  });

  console.log('\n截图：' + path.join(SHOT, 'v11-offer-dedupe-pip.png'));
  console.log('真实浏览器三选一去重验收通过');
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
