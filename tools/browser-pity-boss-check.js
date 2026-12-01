/* 真实 Chrome（CDP）验收：每 3 级技能保底 + 法师 Boss 密集弹幕视觉。
 * 前置：chrome --remote-debugging-port=9334 --remote-allow-origins=* --user-data-dir=...
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = 9334;
const SHOT = path.join(process.env.TEMP, 'rg-v12-shots');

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
  await sleep(200);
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

  async function bootMage() {
    await send('Page.navigate', { url: 'file:///H:/random-roguelite/index.html' });
    await sleep(1200);
    await ev(send, `document.body.classList.add('pip-mode'); true`);
    await ev(send, 'document.getElementById("btn-start").click(); true');
    await sleep(300);
    await ev(send, `(function () {
      const cards = Array.prototype.slice.call(document.querySelectorAll('#class-grid .class-card'));
      const i = cards.findIndex(function (n) { return n.textContent.indexOf('法师') >= 0; });
      cards[i].click();
      return i;
    })()`);
    await sleep(220);
    await ev(send, 'document.getElementById("btn-confirm-class").click(); true');
    await sleep(800);
  }

  /* ---------- 1. 真实升到 3 级，下一次 offer 必带技能 ---------- */
  await bootMage();
  const pity = await ev(send, `(function () {
    const g = RG.game, p = g.player;
    g.enemies = []; g.projectiles = [];
    p.pos.x = 0; p.pos.y = 0;
    p.level = 2;
    p.exp = RG.U.expNeed(2);
    g.pendingPicks = 0;
    g.skillPityPending = 0;
    g.currentOfferForceSkill = false;
    g.state = 'BATTLE';
    RG.sim.checkLevelUp();
    const offers = g.offers || [];
    const isSkill = function (c) {
      return c.kind === 'skill' || (c.kind === 'attr' && c.item.effects && !!c.item.effects.skillLv_add);
    };
    const skills = offers.filter(isSkill);
    const keys = offers.map(function (c) { return RG.reward.offerFamily(c.kind, c.item); });
    const info = {
      level: p.level, pendingPicks: g.pendingPicks, pityPending: g.skillPityPending,
      force: g.currentOfferForceSkill, state: g.state, count: offers.length,
      names: offers.map(function (c) { return c.name; }),
      rarities: offers.map(function (c) { return c.rarity; }),
      skillCount: skills.length,
      guaranteed: skills.map(function (c) { return !!c.guaranteedSkill; }),
      unique: new Set(keys).size === keys.length
    };
    g.state = 'LEVELUP';
    RG.ui.renderOffers(g);
    RG.ui.syncHUD(g);
    RG.ui.showScreen('levelup');
    RG.sim.render();
    return info;
  })()`);
  assert(!pity.exception, '3 级升级页面脚本正常执行');
  assert(pity.level === 3, '玩家真实到达 3 级（level=' + pity.level + '）');
  assert(pity.force === true, 'openLevelUp 已消费三级保底标记');
  assert(pity.pityPending === 0, '保底待触发计数已清空');
  assert(pity.skillCount >= 1, '三张卡里必有技能奖励（实际 ' + pity.skillCount + ' 张）');
  assert(pity.guaranteed.indexOf(true) >= 0, '保底技能卡带 guaranteedSkill 标记');
  assert(pity.unique, '保底卡与同屏卡家族不重复');
  console.log('  3 级示例：' + pity.names.join(' | '));
  const shotPity = await shot(send, 'v12-level3-pity-pip.png');

  /* ---------- 2. 法师 Boss：扇形预警 + 18 发密集弹幕 ---------- */
  await bootMage();
  const setup = await ev(send, `(function () {
    const g = RG.game, p = g.player;
    RG.api.togglePause();
    RG.ui.showScreen(null);
    g.state = 'BATTLE';
    g.enemies = []; g.projectiles = []; g.orbs = []; g.crates = [];
    g.camera.x = 0; g.camera.y = 0;
    g.wave = 30;
    p.pos.x = 0; p.pos.y = 0;
    p.stats.hp = 99999;
    const b = RG.enemy.build('mage', 30, { boss: true });
    b.pos.x = -180; b.pos.y = -80;
    b.bossState.cd = 999;
    b.bossState.cur = 'barrage';
    b.bossState.phase = 'telegraph';
    b.bossState.total = 0.9;
    b.bossState.timer = 0.55;
    b.bossState.dir = Math.atan2(p.pos.y - b.pos.y, p.pos.x - b.pos.x);
    b.bossState.targets = [{ x: p.pos.x, y: p.pos.y }];
    g.enemies.push(b);
    RG.ui.syncHUD(g);
    RG.sim.render();
    return {
      count: g.projectiles.length,
      warn: b.bossState.cur,
      label: RG.BOSSES.mage.skills.barrage.label,
      bossLabel: RG.BOSSES.mage.name
    };
  })()`);
  assert(!setup.exception, 'Boss 场景脚本正常执行');
  assert(setup.label === '奥术弹幕', 'Boss 技能名为奥术弹幕');
  const shotCone = await shot(send, 'v12-mage-barrage-cone-pip.png');

  const barrage = await ev(send, `(function () {
    const g = RG.game, b = g.enemies[0], p = g.player;
    b.bossState.timer = 0.05;
    for (let k = 0; k < 4; k++) RG.enemy.updateAll(g, 0.17);
    for (let i = 0; i < 4; i++) {
      RG.proj.update(g, 0.08);
      RG.fx.update(0.08);
    }
    RG.sim.render();
    const bullets = g.projectiles.filter(function (pr) { return pr.owner === 'enemy'; });
    return {
      count: bullets.length,
      volleyCount: RG.BOSSES.mage.skills.barrage.volleys,
      ranks: RG.BOSSES.mage.skills.barrage.ranks || 1,
      homing: bullets.filter(function (pr) { return pr.homing; }).length,
      sine: bullets.filter(function (pr) { return pr.path && pr.path.kind === 'sine'; }).length,
      spread: RG.BOSSES.mage.skills.barrage.spread,
      cone: RG.BOSSES.mage.skills.barrage.warn,
      phase: b.bossState.phase,
      hp: p.stats.hp
    };
  })()`);
  assert(barrage.count >= 15 * barrage.volleyCount * barrage.ranks, '三波双排奥术弹幕至少 90 发（实际 ' + barrage.count + '）');
  assert(barrage.sine === barrage.count, '全部弹体使用正弦路径');
  assert(barrage.homing === 0, '密集弹幕不追踪，靠走位躲');
  assert(barrage.cone === 'cone', '预警是扇形而非圆形');
  const shotBullets = await shot(send, 'v12-mage-barrage-bullets-pip.png');

  console.log('  弹幕：' + barrage.count + ' 发 / ' + barrage.volleyCount + ' 波 / ' + barrage.ranks + ' 排，spread=' + barrage.spread + '，正弦 ' + barrage.sine + '，追踪 ' + barrage.homing);
  console.log('\n截图：' + [shotPity, shotCone, shotBullets].join('\n       '));
  console.log('真实浏览器：三级技能保底 + 法师 Boss 密集弹幕验收通过');
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
