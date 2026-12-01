/* 真实 Chrome（CDP）验收：被动进入技能精研池 / Lv.15 封顶 / 每 5 级成长 / 满级移出目标池。620×380。 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = 9334;
const SHOT = path.join(process.env.TEMP, 'rg-skill-lv-shots');
const URL = 'file:///H:/random-roguelite/index.html';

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
  await sleep(260);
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
  await send('Page.navigate', { url: URL });
  await sleep(1200);
  await ev(send, `localStorage.clear(); document.body.classList.add('pip-mode'); true`);
  await ev(send, `document.getElementById('btn-start').click(); true`);
  await sleep(300);
  await ev(send, `document.getElementById('btn-confirm-class').click(); true`);
  await sleep(600);

  /* 1. 只带一个被动，升到 Lv.5，生成真实的被动精研卡 */
  const refine = await ev(send, `(function () {
    const g = RG.game;
    const p = g.player;
    p.skills.length = 0;
    p.passives.length = 0;
    p.passiveLv = {};
    const thorn = RG.SKILLS.filter(function (s) { return s.id === 'thorns'; })[0];
    RG.skill.addSkill(p, thorn, g);
    RG.skill.levelUpPassive(p, 'thorns', 4);
    RG.player.recalc(p);

    const ctx = RG.reward.skillUpCtx(p, 5);
    const skillAttr = RG.ATTR_UPGRADES.filter(function (a) {
      return a.rarity === 'legend' && a.effects && a.effects.skillLv_add;
    })[0];
    const card = RG.reward.cardFrom('attr', skillAttr, ctx);
    const fillerA = RG.ATTR_UPGRADES.filter(function (a) { return a.rarity === 'common' && a.effects && a.effects.maxHp_add; })[0];
    const fillerB = RG.ATTR_UPGRADES.filter(function (a) { return a.rarity === 'common' && a.effects && a.effects.atk_add; })[0];
    g.offers = [card, RG.reward.cardFrom('attr', fillerA), RG.reward.cardFrom('attr', fillerB)];
    g.state = 'LEVEL_UP';
    RG.ui.renderOffers(g);
    RG.ui.showScreen('levelup');
    RG.sim.render();

    const grid = document.getElementById('offer-grid');
    const cards = Array.prototype.slice.call(grid.querySelectorAll('.card'));
    return {
      state: g.state,
      targetKind: card.targetKind,
      targetPassiveId: card.targetPassiveId,
      name: card.name,
      meta: card.meta,
      lines: card.lines.map(function (l) { return l.text; }),
      passiveLv: RG.skill.passiveLevel(p, thorn),
      reflect: p.flags.reflect,
      power5: RG.skill.power({ lv: 5 }),
      cardCount: cards.length,
      gridRight: cards.length ? cards[0].getBoundingClientRect().right : null,
      gridScrollX: grid.scrollWidth > grid.clientWidth + 1,
      screenScrollX: document.getElementById('screen-levelup').scrollWidth > document.getElementById('screen-levelup').clientWidth + 1,
      view: [innerWidth, innerHeight]
    };
  })()`);
  if (refine.exception) throw new Error('被动精研卡脚本异常: ' + refine.exception);
  assert(refine.state === 'LEVEL_UP', '进入升级三选一');
  assert(refine.view[0] === 620 && refine.view[1] === 380, '真实视口 620×380');
  assert(refine.targetKind === 'passive' && refine.targetPassiveId === 'thorns', '精研目标选中被动荆棘护甲');
  assert(refine.name === '技能精研 · 荆棘护甲', '卡面标题点名被动：' + refine.name);
  assert(refine.meta.indexOf('单体被动') >= 0, '卡面 meta 标注单体被动：' + refine.meta);
  assert(refine.lines[0].indexOf('Lv.5 → Lv.10') >= 0, '卡面等级按每 5 级步进：' + refine.lines[0]);
  assert(refine.passiveLv === 5 && Math.abs(refine.reflect - 0.42) < 1e-9, '被动 Lv.5 反伤 0.42');
  assert(refine.power5 === 1.4, 'Lv.5 技能倍率 1.40');
  assert(refine.cardCount === 3, '三张卡完整显示');
  assert(refine.gridRight <= 620 && !refine.gridScrollX && !refine.screenScrollX, '620×380 卡面不横向溢出');
  const shotRefine = await shot(send, 'v20-passive-refine-pip.png');

  /* 2. 暂停面板：主动与被动都显示 Lv.N / 15 */
  const pause = await ev(send, `(function () {
    const g = RG.game;
    const p = g.player;
    const active = RG.SKILLS.filter(function (s) { return s.cls === p.classId && s.type === 'active'; })[0];
    RG.skill.addSkill(p, active, g);
    RG.skill.levelUpSkill(p, 0, 4);
    p.passives.push(RG.SKILLS.filter(function (s) { return s.id === 'shield_block'; })[0]);
    p.passiveLv.shield_block = 1;
    RG.player.recalc(p);
    g.state = 'BATTLE';
    RG.ui.showScreen(null);
    RG.api.togglePause();
    const rows = Array.prototype.slice.call(document.querySelectorAll('#pause-skills .pause-skill')).map(function (row) {
      return {
        passive: row.classList.contains('is-passive'),
        name: row.querySelector('.pause-skill-name').textContent,
        meta: row.querySelector('.pause-skill-meta').textContent
      };
    });
    return {
      state: g.state,
      rows: rows,
      count: document.getElementById('pause-skill-count').textContent,
      view: [innerWidth, innerHeight]
    };
  })()`);
  if (pause.exception) throw new Error('暂停面板脚本异常: ' + pause.exception);
  assert(pause.state === 'PAUSE', '暂停面板打开');
  assert(pause.rows.length === 3, '暂停面板显示 2 个主动技能位与 1 个被动');
  assert(pause.rows[0].meta.indexOf('Lv.5 / 15') === 0, '主动技能显示 Lv.5 / 15：' + pause.rows[0].meta);
  assert(pause.rows[2].passive && pause.rows[2].meta.indexOf('Lv.1 / 15') === 0, '被动显示 Lv.1 / 15：' + pause.rows[2].meta);
  assert(pause.count.indexOf('主动 1 / 3') >= 0 && pause.count.indexOf('被动 2') >= 0, '技能计数正确：' + pause.count);
  await ev(send, `document.getElementById('pause-skills').scrollIntoView({ block: 'center' }); true`);
  await sleep(300);
  const shotPause = await shot(send, 'v20-passive-lv-pip.png');

  /* 3. 满级封顶与移出目标池 */
  const cap = await ev(send, `(function () {
    const g = RG.game;
    const p = g.player;
    const thorn = p.passives[0];
    const toMax = RG.skill.levelUpPassive(p, thorn.id, 20);
    const activeMax = RG.skill.levelUpSkill(p, 0, 20);
    RG.skill.levelUpPassive(p, 'shield_block', 20);
    RG.player.recalc(p);
    const skillLvStock = RG.reward.attrStock(p).filter(function (a) { return a.effects && a.effects.skillLv_add; });
    const ctx = RG.reward.skillUpCtx(p, 5);
    RG.api.resume();
    const rows = Array.prototype.slice.call(document.querySelectorAll('#pause-skills .pause-skill')).map(function (row) {
      return row.querySelector('.pause-skill-meta').textContent;
    });
    return {
      passiveMax: toMax,
      activeMax: activeMax,
      skillLvStock: skillLvStock.length,
      ctx: ctx,
      hasUpgrade: RG.reward.hasUpgradeableSkill(p),
      rows: rows,
      powerMax: RG.skill.power({ lv: 15 })
    };
  })()`);
  if (cap.exception) throw new Error('满级脚本异常: ' + cap.exception);
  assert(cap.passiveMax === 15, '被动最高 Lv.15，实际 ' + cap.passiveMax);
  assert(cap.activeMax === 15, '主动最高 Lv.15，实际 ' + cap.activeMax);
  assert(cap.skillLvStock === 0, '全部满级后属性池不再出现技能精研');
  assert(cap.ctx === null && cap.hasUpgrade === false, '全部满级后不再生成精研目标');
  assert(Math.abs(cap.powerMax - 2.4) < 1e-9, 'Lv.15 技能倍率 2.40');
  assert(cap.rows.every(function (r) { return r.indexOf('/ 15') >= 0; }), '满级技能面板仍显示 / 15');

  console.log('\n截图：\n       ' + [shotRefine, shotPause].join('\n       '));
  console.log('真实浏览器：被动精研卡 / 被动与主动 Lv.N / 15 暂停面板 / 满级移出精研池 620×380 验收通过');
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
