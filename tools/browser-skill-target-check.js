/* 真实 Chrome（CDP）验收：技能精研卡必须点名目标技能，暂停面板按槽位显示等级。
 * 前置：chrome --remote-debugging-port=9334 --remote-allow-origins=* --user-data-dir=...
 * 运行：node tools/browser-skill-target-check.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = 9334;
const SHOT = path.join(process.env.TEMP, 'rg-skill-target-shots');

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
  console.log('  PASS  ' + msg.replace(/^PASS /, ''));
}

(async function main() {
  const list = await getJson('/json');
  const page = list.filter(function (t) { return t.type === 'page'; })[0];
  if (!page) throw new Error('没有可用的 Chrome 页面目标');
  const c = await connect(page.webSocketDebuggerUrl);
  const send = c.send;

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: 'file:///H:/random-roguelite/index.html' });
  await sleep(1600);

  let ready = await ev(send, 'document.readyState + " / " + (typeof RG)');
  assert(ready === 'complete / object', '页面与 RG 已加载（' + ready + '）');

  await ev(send, 'document.getElementById("btn-start").click(); true');
  await sleep(500);
  await ev(send, 'document.getElementById("btn-confirm-class").click(); true');
  await sleep(900);

  let setup = await ev(send, `(function () {
    const p = RG.game.player;
    const bash = RG.SKILLS.filter(function (s) { return s.id === 'shield_bash'; })[0];
    const slam = RG.SKILLS.filter(function (s) { return s.id === 'ground_slam'; })[0];
    if (p.skills.length < 3) RG.skill.addSkill(p, bash, RG.game);
    if (p.skills.length < 3) RG.skill.addSkill(p, slam, RG.game);
    RG.skill.levelUpSkill(p, 0, 3);
    if (p.skills[1]) RG.skill.levelUpSkill(p, 1, 1);
    RG.player.recalc(p);
    RG.ui.syncHUD(RG.game);
    return p.skills.map(function (s) { return { id: s.def.id, name: s.def.name, lv: s.lv }; });
  })()`);
  assert(setup && setup.length === 3, '三个技能槽已就绪');
  assert(setup[0].lv === 4 && setup[1].lv === 2 && setup[2].lv === 1, '槽位等级为 4 / 2 / 1');

  let cardInfo = await ev(send, `(function () {
    const p = RG.game.player;
    const item = RG.ATTR_UPGRADES.filter(function (a) { return a.effects.skillLv_add && a.rarity === 'legend'; })[0];
    const s = p.skills[0];
    const card = RG.reward.cardFrom('attr', item, { targetSkill: s, targetSkillId: s.def.id, targetSlot: 0, lvBefore: s.lv });
    const filler1 = RG.reward.cardFrom('attr', RG.ATTR_UPGRADES.filter(function (a) { return a.effects.moveSpeed_add && a.rarity === 'common'; })[0]);
    const filler2 = RG.reward.cardFrom('skill', RG.SKILLS.filter(function (x) { return x.cls === 'melee' && x.type === 'active' && x.id !== 'whirlwind'; })[0], { lv: 1, cd: 6 });
    RG.game.state = 'LEVEL_UP';
    RG.game.offers = [card, filler1, filler2];
    RG.ui.showScreen('levelup');
    RG.ui.renderOffers(RG.game);
    return {
      name: card.name,
      icon: card.icon,
      meta: card.meta,
      targetSkillId: card.targetSkillId,
      targetSlot: card.targetSlot,
      lines: card.lines.map(function (l) { return l.text; })
    };
  })()`);
  assert(cardInfo && cardInfo.name.indexOf('技能精研 · ') === 0, '卡名以「技能精研 · 」开头');
  assert(cardInfo.name.indexOf(setup[0].name) >= 0, '卡名点名为旋风斩：' + cardInfo.name);
  assert(cardInfo.targetSkillId === 'whirlwind' && cardInfo.targetSlot === 0, '卡片绑定 whirlwind / 0 号槽');
  assert(cardInfo.lines.some(function (t) { return t.indexOf('Lv.4 → Lv.7') >= 0; }), '卡面显示 Lv.4 → Lv.7');

  let uiText = await ev(send, `(function () {
    const cards = Array.prototype.map.call(document.querySelectorAll('#offer-grid .card'), function (n) {
      return { name: n.querySelector('.card-name').textContent, meta: n.querySelector('.card-meta').textContent };
    });
    return cards;
  })()`);
  assert(uiText.length === 3, '升级界面渲染 3 张卡');
  assert(uiText[0].name.indexOf('技能精研') >= 0 && uiText[0].name.indexOf(setup[0].name) >= 0, 'DOM 卡名包含目标技能');
  assert(uiText[0].meta.indexOf('单体技能') >= 0, 'DOM 卡面标注单体技能');

  let applyRes = await ev(send, `(function () {
    const p = RG.game.player;
    const before = p.skills.map(function (s) { return s.lv; });
    const res = RG.reward.apply(RG.game, RG.game.offers[0]);
    return { before: before, after: p.skills.map(function (s) { return s.lv; }), ok: res.ok };
  })()`);
  assert(applyRes.ok && applyRes.after[0] === applyRes.before[0] + 3, '精研卡只给 0 号槽 +3');
  assert(applyRes.after[1] === applyRes.before[1] && applyRes.after[2] === applyRes.before[2], '1 / 2 号槽等级不变');

  let replaceRes = await ev(send, `(function () {
    const p = RG.game.player;
    const extra = RG.SKILLS.filter(function (s) { return s.cls === 'melee' && s.type === 'active' && s.id !== p.skills[0].def.id && s.id !== p.skills[1].def.id && s.id !== p.skills[2].def.id; })[0];
    RG.skill.replaceSkill(p, 0, extra);
    return { name: p.skills[0].def.name, lv: p.skills[0].lv };
  })()`);
  assert(replaceRes.lv === 1, '替换 ' + replaceRes.name + ' 后从 Lv.1 开始');

  await ev(send, `(function () {
    RG.game.state = 'PAUSE';
    RG.ui.showScreen('pause');
    RG.ui.renderPause(RG.game);
    return true;
  })()`);
  await sleep(300);

  let pauseInfo = await ev(send, `(function () {
    const stat = Array.prototype.find.call(document.querySelectorAll('#pause-stats .stat-cell'), function (n) {
      return n.querySelector('.k') && n.querySelector('.k').textContent === '技能等级';
    });
    const rows = Array.prototype.map.call(document.querySelectorAll('#pause-skills .pause-skill'), function (n) {
      return n.textContent;
    });
    return {
      lvText: stat ? stat.querySelector('.v').textContent : null,
      rows: rows
    };
  })()`);
  assert(pauseInfo.lvText === 'Lv.1 / Lv.2 / Lv.1', '暂停面板按槽位显示 1 / 2 / 1，实际 ' + pauseInfo.lvText);
  const activeRows = pauseInfo.rows.slice(0, 3);   // 被动不占固定行，前三行即三个主动槽
  assert(activeRows.length === 3 && activeRows[0].indexOf('Lv.1') >= 0 && activeRows[1].indexOf('Lv.2') >= 0, '暂停技能行显示单体等级');

  fs.mkdirSync(SHOT, { recursive: true });
  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(SHOT, name), Buffer.from(r.data, 'base64'));
  }
  /* 回到升级界面截卡，再回暂停面板截属性 */
  await ev(send, `(function () {
    RG.game.state = 'LEVEL_UP';
    RG.game.offers = [RG.reward.cardFrom('attr', RG.ATTR_UPGRADES.filter(function (a) { return a.effects.skillLv_add && a.rarity === 'legend'; })[0], { targetSkill: RG.game.player.skills[0], targetSkillId: RG.game.player.skills[0].def.id, targetSlot: 0, lvBefore: 1 })];
    const filler1 = RG.reward.cardFrom('attr', RG.ATTR_UPGRADES.filter(function (a) { return a.effects.moveSpeed_add && a.rarity === 'common'; })[0]);
    const filler2 = RG.reward.cardFrom('skill', RG.SKILLS.filter(function (x) { return x.cls === 'melee' && x.type === 'active' && x.id !== 'whirlwind'; })[0], { lv: 1, cd: 6 });
    RG.game.offers.push(filler1, filler2);
    RG.ui.showScreen('levelup');
    RG.ui.renderOffers(RG.game);
    return true;
  })()`);
  await sleep(250);
  await shot('offer-target.png');

  await ev(send, `(function () {
    RG.game.state = 'PAUSE';
    RG.ui.showScreen('pause');
    RG.ui.renderPause(RG.game);
    return true;
  })()`);
  await sleep(250);
  await shot('pause-skill-lv.png');

  /* 小窗口径：620×380 + pip-mode，确认“Lv.1 / Lv.2 / Lv.1”不会把 3 列属性网格撑坏 */
  await send('Emulation.setDeviceMetricsOverride', { width: 620, height: 380, deviceScaleFactor: 1, mobile: false });
  await ev(send, 'document.body.classList.add("pip-mode"); true');
  await sleep(300);
  await shot('pause-skill-lv-pip.png');

  console.log('\n截图：' + SHOT);
  console.log('真实浏览器验收通过');
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
