/* 真实 Chrome（CDP）验收：三职业被动只出现在技能池，抽到后才生效。
 * 前置：chrome --remote-debugging-port=9334 --remote-allow-origins=* --user-data-dir=...
 * 运行：node tools/browser-v11-passive-check.js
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
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
  console.log('  PASS  ' + msg);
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'file:///H:/random-roguelite/index.html' });
  await sleep(1600);

  let ready = await ev(send, 'document.readyState + " / " + (typeof RG)');
  assert(ready === 'complete / object', '页面与 RG 已加载（' + ready + '）');

  await ev(send, 'document.getElementById("btn-start").click(); true');
  await sleep(400);

  let classInfo = await ev(send, `(function () {
    const cards = Array.prototype.map.call(document.querySelectorAll('#class-grid .class-card'), function (n) {
      return { text: n.textContent, innate: !!n.querySelector('.class-innate') };
    });
    const passives = ['melee', 'archer', 'mage'].map(function (cls) {
      return RG.SKILLS.filter(function (s) { return s.cls === cls && s.type === 'passive'; }).length;
    });
    return { cards: cards, passives: passives, hasInnateField: ['melee', 'archer', 'mage'].some(function (c) { return !!RG.CLASSES[c].innate; }) };
  })()`);
  assert(classInfo.cards.length === 3 && classInfo.cards.every(function (c) { return !c.innate; }), '职业卡不再预置常驻被动');
  assert(!classInfo.hasInnateField, 'RG.CLASSES 已无 innate 字段');
  assert(classInfo.passives.join('/') === '3/3/3', '三职业技能池被动数 3/3/3，实际 ' + classInfo.passives.join('/'));

  await send('Page.captureScreenshot', { format: 'png', fromSurface: true }).then(function (r) {
    fs.mkdirSync(SHOT, { recursive: true });
    fs.writeFileSync(path.join(SHOT, 'v11-pool-class.png'), Buffer.from(r.data, 'base64'));
  });

  await ev(send, 'document.getElementById("btn-confirm-class").click(); true');
  await sleep(900);

  let before = await ev(send, `(function () {
    const p = RG.game.player;
    return { cls: p.classId, skills: p.skills.length, passives: p.passives.length, block: p.flags.shieldBlock };
  })()`);
  assert(before.skills >= 1 && before.passives === 0 && before.block === 0, '开局未预置被动（技能 ' + before.skills + ' / 被动 ' + before.passives + '）');

  let offer = await ev(send, `(function () {
    const id = 'shield_block';
    const def = RG.SKILLS.filter(function (s) { return s.id === id; })[0];
    const card = RG.reward.cardFrom('skill', def, { lv: 1, cd: 4 });
    const attr = RG.reward.cardFrom('attr', RG.ATTR_UPGRADES[0]);
    const skill = RG.reward.cardFrom('skill', RG.SKILLS.filter(function (s) { return s.cls === 'melee' && s.type === 'active' && s.id !== 'whirlwind'; })[0], { lv: 1, cd: 6 });
    RG.game.state = 'LEVEL_UP';
    RG.game.offers = [card, attr, skill];
    RG.ui.showScreen('levelup');
    RG.ui.renderOffers(RG.game);
    const dom = Array.prototype.map.call(document.querySelectorAll('#offer-grid .card'), function (n) {
      const r = n.getBoundingClientRect();
      const cs = getComputedStyle(n);
      return { name: n.querySelector('.card-name').textContent, meta: n.querySelector('.card-meta').textContent,
        left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width),
        opacity: cs.opacity, display: cs.display, position: cs.position, visibility: cs.visibility };
    });
    return { name: card.name, meta: card.meta, lines: card.lines.map(function (l) { return l.text; }), dom: dom, offers: RG.game.offers.length };
  })()`);
  assert(offer.name === '盾牌格挡', '被动卡名为「盾牌格挡」');
  assert(offer.meta.indexOf('被动') >= 0 && offer.meta.indexOf('不占技能槽') >= 0, '卡面写明被动 / 不占技能槽');
  assert(offer.dom.length === 3 && offer.offers === 3, '技能池渲染 3 张卡（offers ' + offer.offers + ' / DOM ' + offer.dom.length + '）');
  assert(offer.dom[0].name.indexOf('盾牌格挡') >= 0, '技能池卡片在 DOM 中可见');
  assert(offer.lines.some(function (t) { return t.indexOf('40%') >= 0; }), '卡面写明 40% 减伤');

  await sleep(900);   /* 等三张卡的依次弹入动画结束，避免截图只拍到第一张 */
  let anim = await ev(send, `Array.prototype.map.call(document.querySelectorAll('#offer-grid .card'), function (n) {
    const r = n.getBoundingClientRect();
    const cs = getComputedStyle(n);
    return { left: Math.round(r.left), opacity: cs.opacity, visibility: cs.visibility, display: cs.display };
  })`);
  console.log('  卡片矩形 / 不透明度：' + JSON.stringify(anim));
  assert(anim.length === 3 && anim.every(function (c) { return c.opacity > 0.9 && c.visibility !== 'hidden' && c.display !== 'none'; }), '三张卡动画结束后全部可见');
  assert(anim[0].left !== anim[1].left && anim[1].left !== anim[2].left, '三张卡横向排开、未互相遮挡');
  await send('Page.captureScreenshot', { format: 'png', fromSurface: true }).then(function (r) {
    fs.writeFileSync(path.join(SHOT, 'v11-pool-offer.png'), Buffer.from(r.data, 'base64'));
  });

  await ev(send, 'document.querySelectorAll("#offer-grid .card")[0].click(); true');
  await sleep(500);

  let after = await ev(send, `(function () {
    const p = RG.game.player;
    return { skills: p.skills.length, passives: p.passives.map(function (s) { return s.id; }), block: p.flags.shieldBlock, arc: p.flags.shieldArc };
  })()`);
  assert(after.passives.indexOf('shield_block') >= 0, '抽到后进入被动列表');
  assert(after.block === 0.4 && Math.abs(after.arc - Math.PI / 3) < 0.01, '抽到后被动数值生效（40% / 120°）');
  assert(after.skills === before.skills, '被动未占用主动槽');

  await ev(send, `(function () {
    RG.game.state = 'PAUSE';
    RG.ui.showScreen('pause');
    RG.ui.renderPause(RG.game);
    return true;
  })()`);
  await sleep(300);

  let pause = await ev(send, `(function () {
    const rows = Array.prototype.map.call(document.querySelectorAll('#pause-skills .pause-skill'), function (n) { return n.textContent; });
    return rows;
  })()`);
  assert(pause.some(function (t) { return t.indexOf('盾牌格挡') >= 0 && t.indexOf('被动') >= 0; }), '暂停面板显示已抽到的被动');
  assert(pause.length === before.skills + 1, '暂停列表 = 主动槽 + 已抽被动，实际 ' + pause.length);

  await send('Page.captureScreenshot', { format: 'png', fromSurface: true }).then(function (r) {
    fs.writeFileSync(path.join(SHOT, 'v11-pool-pause.png'), Buffer.from(r.data, 'base64'));
  });

  await send('Emulation.setDeviceMetricsOverride', { width: 620, height: 380, deviceScaleFactor: 1, mobile: false });
  await ev(send, 'document.body.classList.add("pip-mode"); true');
  await sleep(300);
  await ev(send, 'document.querySelector(".pause-shell").scrollTop = 260; true');
  await sleep(200);
  await send('Page.captureScreenshot', { format: 'png', fromSurface: true }).then(function (r) {
    fs.writeFileSync(path.join(SHOT, 'v11-pool-pause-pip.png'), Buffer.from(r.data, 'base64'));
  });
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });

  console.log('\n截图：' + SHOT);
  console.log('真实浏览器被动技能池验收通过');
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
