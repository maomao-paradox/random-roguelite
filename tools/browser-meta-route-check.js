/* 真实 Chrome（CDP）验收：命运殿堂 / 波间路线 / 随机事件 / 宝箱 / 边缘标记 / 火球爆炸范围在 620×380 小窗。
 * 前置：chrome --remote-debugging-port=9334 --remote-allow-origins=* --user-data-dir=...
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = 9334;
const SHOT = path.join(process.env.TEMP, 'rg-v13-shots');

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

  await send('Page.navigate', { url: 'file:///H:/random-roguelite/index.html' });
  await sleep(1200);
  await ev(send, `document.body.classList.add('pip-mode'); true`);

  const menu = await ev(send, `(function () {
    return {
      view: [window.innerWidth, window.innerHeight],
      record: document.getElementById('record-line').textContent,
      metaBtn: !!document.getElementById('btn-meta'),
      clearLabel: document.getElementById('btn-reset-record').textContent
    };
  })()`);
  if (menu.exception) throw new Error('菜单脚本异常: ' + menu.exception);
  assert(menu.view[0] === 620 && menu.view[1] === 380, '真实视口 620×380');
  assert(menu.record.indexOf('命运碎片') >= 0, '主菜单显示命运碎片：' + menu.record);
  assert(menu.metaBtn, '主菜单有「命运殿堂」按钮');
  assert(menu.clearLabel === '清空战绩', '清空按钮文案：' + menu.clearLabel);

  const meta = await ev(send, `(function () {
    localStorage.removeItem('rg_roguelite_v1');
    RG.Save.record({ wave: 5, level: 8, kills: 0, eliteKills: 2, classId: 'mage', collectibles: [], curseStacks: 0 });
    RG.ui.renderMenu();
    RG.api.gotoMeta();
    const screen = document.getElementById('screen-meta');
    const grid = document.getElementById('meta-grid');
    const cards = Array.prototype.slice.call(grid.querySelectorAll('.meta-card'));
    const cardRect = cards.length ? cards[0].getBoundingClientRect() : null;
    const gridRect = grid.getBoundingClientRect();
    return {
      state: RG.game.state,
      count: cards.length,
      shards: document.getElementById('meta-shards').textContent,
      screenScrollX: screen.scrollWidth > screen.clientWidth + 1,
      gridScrollX: grid.scrollWidth > grid.clientWidth + 1,
      cardRight: cardRect ? cardRect.right : null,
      gridBottom: gridRect.bottom,
      viewH: window.innerHeight,
      firstBtn: cards.length ? cards[0].querySelector('button').textContent : null
    };
  })()`);
  assert(!meta.exception, '命运殿堂脚本正常执行');
  assert(meta.state === 'META', '进入命运殿堂');
  assert(meta.count === 6, '6 张印记卡');
  assert(meta.shards.indexOf('30') >= 0, '碎片总数 30：' + meta.shards);
  assert(!meta.screenScrollX && !meta.gridScrollX, '命运殿堂无横向溢出');
  assert(meta.cardRight <= 620, '印记卡未超出右边界：' + meta.cardRight);
  assert(meta.gridBottom <= 380, '印记网格完整落在首屏：bottom=' + meta.gridBottom);
  console.log('  殿堂：' + meta.shards + ' / 首卡按钮「' + meta.firstBtn + '」');

  const unlock = await ev(send, `(function () {
    const first = document.querySelector('#meta-grid .meta-card');
    first.querySelector('button').click();
    const d = RG.Save.load();
    const on = document.querySelector('#meta-grid .meta-card').classList.contains('is-on');
    return { sigil: d.sigil, shards: d.shards, unlocked: !!d.unlocked.iron_heart, on: on };
  })()`);
  assert(unlock.unlocked && unlock.sigil === 'iron_heart', '点击解锁铁心护符并自动装备');
  assert(unlock.shards === 18, '解锁后剩 18 碎片：' + unlock.shards);
  assert(unlock.on, '装备卡高亮');
  const shotMeta = await shot(send, 'v13-meta-pip.png');

  const className = await ev(send, `(function () {
    document.getElementById('btn-meta-close').click();
    document.getElementById('btn-start').click();
    return document.getElementById('class-sigil').textContent;
  })()`);
  assert(className.indexOf('铁心护符') >= 0 && className.indexOf('致命伤') >= 0, '选职业页显示印记：' + className);

  await ev(send, 'document.getElementById("btn-confirm-class").click(); true');
  await sleep(500);

  const startState = await ev(send, `(function () {
    const p = RG.game.player;
    return { skills: p.skills.length, hp: p.stats.hp, maxHp: p.stats.maxHp };
  })()`);
  assert(startState.skills === 0, '开局技能槽为空，只保留普攻');
  console.log('  开局：主动技能 ' + startState.skills + ' 个，生命 ' + startState.hp + '/' + startState.maxHp);

  const route = await ev(send, `(function () {
    const g = RG.game;
    g.wave = 3;
    g.state = 'BATTLE';
    g.player.gold = 0;
    RG.sim.openRoute();
    const screen = document.getElementById('screen-route');
    const grid = document.getElementById('route-grid');
    const cards = Array.prototype.slice.call(grid.querySelectorAll('.route-card'));
    const gridRect = grid.getBoundingClientRect();
    return {
      state: g.state,
      count: cards.length,
      title: cards[0].querySelector('.route-title').textContent,
      detour: cards[1].querySelector('.route-title').textContent,
      safe: cards[0].classList.contains('route-safe'),
      shop: cards[1].classList.contains('route-shop'),
      screenScrollX: screen.scrollWidth > screen.clientWidth + 1,
      gridScrollX: grid.scrollWidth > grid.clientWidth + 1,
      cardRight: cards[1].getBoundingClientRect().right,
      gridBottom: gridRect.bottom,
      viewH: window.innerHeight
    };
  })()`);
  assert(!route.exception, '路线脚本正常执行');
  assert(route.state === 'ROUTE' && route.count === 2, '路线面板 2 张卡');
  assert(route.title === '继续深入' && route.detour === '绕行补给站', '第 3 波路牌：' + route.title + ' / ' + route.detour);
  assert(route.safe && route.shop, '稳推 / 补给站配色正确');
  assert(!route.screenScrollX && !route.gridScrollX, '路线面板无横向溢出');
  assert(route.cardRight <= 620, '路线卡未超出右边界：' + route.cardRight);
  assert(route.gridBottom <= 380, '路线卡完整落在首屏：bottom=' + route.gridBottom);
  const shotRoute = await shot(send, 'v13-route-pip.png');

  const event = await ev(send, `(function () {
    const g0 = RG.game;
    g0.wave = 2;
    g0.state = 'BATTLE';
    RG.sim.openRoute();
    const cards = document.querySelectorAll('#route-grid .route-card');
    cards[1].click();
    const g = RG.game;
    /* 固定血祭事件，避免随机抽到商队后把“结算进第 3 波”误判成守卫战 */
    g.bloodRites = 0;
    g.bloodAltarBroken = false;
    g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'blood_altar'; })[0];
    RG.ui.renderEvent(g);
    const screen = document.getElementById('screen-event');
    const grid = document.getElementById('event-grid');
    const opts = Array.prototype.slice.call(grid.querySelectorAll('.event-option'));
    const gridRect = grid.getBoundingClientRect();
    return {
      state: g.state,
      id: g.currentEvent && g.currentEvent.id,
      count: opts.length,
      title: document.getElementById('event-title').textContent,
      text: document.getElementById('event-text').textContent,
      optionTexts: opts.map(function (o) { return o.textContent; }),
      screenScrollX: screen.scrollWidth > screen.clientWidth + 1,
      gridScrollX: grid.scrollWidth > grid.clientWidth + 1,
      optRight: opts.length ? opts[opts.length - 1].getBoundingClientRect().right : 0,
      gridBottom: gridRect.bottom,
      viewH: window.innerHeight
    };
  })()`);
  if (event.exception) throw new Error('事件脚本异常: ' + event.exception);
  assert(event.state === 'EVENT' && event.count === 3, '事件面板 3 个选项');
  assert(event.title.length > 0 && event.text.length > 0, '事件标题 / 描述非空：' + event.title);
  assert(event.optionTexts.every(function (t) { return t.length > 0; }), '每个选项都有标题与收益文案');
  assert(!event.screenScrollX && !event.gridScrollX, '事件面板无横向溢出');
  assert(event.optRight <= 620, '事件卡未超出右边界：' + event.optRight);
  assert(event.gridBottom <= 380, '事件卡完整落在首屏：bottom=' + event.gridBottom);
  console.log('  事件：' + event.id + '「' + event.title + '」');
  const shotEvent = await shot(send, 'v13-event-pip.png');

  const after = await ev(send, `(function () {
    const g = RG.game;
    const opts = document.querySelectorAll('#event-grid .event-option');
    let idx = -1;
    for (let i = 0; i < opts.length; i++) {
      if (!opts[i].classList.contains('is-disabled')) { idx = i; break; }
    }
    opts[idx].click();
    return { state: g.state, wave: g.wave, hp: g.player.stats.hp, maxHp: g.player.stats.maxHp, idx: idx };
  })()`);
  assert(after.idx >= 0, '事件至少有一个可用选项');
  assert(after.state === 'BATTLE' && after.wave === 3, '事件结算后进入第 3 波');

  console.log('  结算：选项 ' + after.idx + '，生命 ' + after.hp + '/' + after.maxHp);

  const crate = await ev(send, `(function () {
    const g = RG.game;
    g.state = 'BATTLE';
    g.wave = 3;
    g.enemies = []; g.projectiles = []; g.crates = []; g.orbs = [];
    g.player.pos.x = 0; g.player.pos.y = 0;
    const c = RG.crate.build(3);
    c.pos.x = 0; c.pos.y = 0; c.spawnT = 0;
    g.crates.push(c);
    RG.crate.update(g, 4.0);
    RG.sim.render();
    return { holdT: c.holdT, openTime: c.openTime, inRange: c.inRange, dead: c.dead };
  })()`);
  assert(Math.abs(crate.holdT - 4.0) < 0.05, '站入范围 4 秒后 holdT 应约 4：' + crate.holdT);
  assert(crate.inRange && !crate.dead, '未满 5 秒仍处于开启中');
  const shotCrate = await shot(send, 'v13-crate-hold-pip.png');

  const crateDone = await ev(send, `(function () {
    const g = RG.game;
    const c = g.crates[0];
    const before = g.player.collectibles.length + g.player.curses.length;
    g.player.pos.x = 200;
    RG.crate.update(g, 0.2);
    const afterLeave = c.holdT;
    g.player.pos.x = 0;
    RG.crate.update(g, 0.9);
    const afterReturn = c.holdT;
    RG.crate.update(g, 4.2);
    return {
      afterLeave: afterLeave, afterReturn: afterReturn, dead: c.dead,
      looted: g.player.collectibles.length + g.player.curses.length - before
    };
  })()`);
  assert(crateDone.afterLeave === 0, '离开范围后计时未清零：' + crateDone.afterLeave);
  assert(crateDone.afterReturn > 0.8 && crateDone.afterReturn < 1.0, '返回范围后应重新计时：' + crateDone.afterReturn);
  assert(crateDone.dead, '累计满 5 秒后箱子应开启');
  assert(crateDone.looted === 1, '开启箱子应获得 1 份藏品或诅咒，实际 ' + crateDone.looted);

  const eventUi = await ev(send, `(function () {
    const g = RG.game;
    g.state = 'EVENT';
    g.wave = 2;
    g.player.stats.hp = g.player.stats.maxHp;
    g.bloodRites = 0;
    g.bloodAltarBroken = false;
    g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'blood_altar'; })[0];
    RG.ui.showScreen('event');
    RG.ui.renderEvent(g);
    const bloodTexts = [];
    document.querySelectorAll('#event-grid .event-option')[0].querySelectorAll('p').forEach(function (n) { bloodTexts.push(n.textContent); });
    return {
      risk: bloodTexts.join(' | '),
      optRight: document.querySelectorAll('#event-grid .event-option')[2].getBoundingClientRect().right,
      gridBottom: document.getElementById('event-grid').getBoundingClientRect().bottom,
      scrollX: document.getElementById('screen-event').scrollWidth > document.getElementById('screen-event').clientWidth + 1
    };
  })()`);
  assert(eventUi.risk.indexOf('本次诅咒概率') >= 0 && eventUi.risk.indexOf('祭坛失效') >= 0, '血祭风险行缺失：' + eventUi.risk);
  assert(!eventUi.scrollX && eventUi.optRight <= 620 && eventUi.gridBottom <= 380, '血祭事件 620×380 无溢出');
  const shotBlood = await shot(send, 'v13-event-blood-pip.png');

  const caravanUi = await ev(send, `(function () {
    const g = RG.game;
    g.player.collectibles = []; g.player.curses = []; g.player.curseStacks = 0;
    RG.player.recalc(g.player);
    g.player.stats.hp = g.player.stats.maxHp;
    g.player.gold = 0;
    g.caravanRoot = null; g.caravanVisited = false;
    g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
    RG.ui.showScreen('event');
    RG.ui.renderEvent(g);
    const opts = document.querySelectorAll('#event-grid .event-option');
    const first = opts[0];
    const second = opts[1];
    const third = opts[2];
    const disabledAtZero = second.classList.contains('is-disabled');
    const blockAtZero = second.querySelector('.event-blocked') ? second.querySelector('.event-blocked').textContent : '';
    const sellDisabledAtZero = third.classList.contains('is-disabled');
    const sellBlockAtZero = third.querySelector('.event-blocked') ? third.querySelector('.event-blocked').textContent : '';
    const rootSubbarVisible = !document.getElementById('event-subbar').hidden;
    const rootBackHidden = document.getElementById('event-back').hidden;
    const rootLeaveText = document.getElementById('event-leave').textContent;
    const allTextAtZero = document.getElementById('event-grid').textContent;

    /* 给足金币与已有藏品，再渲染一次，截图展示可购买 / 可出售的三选项 */
    g.player.gold = 10000;
    g.player.collectibles = [RG.COLLECTIBLES[0], RG.COLLECTIBLES[1]];
    RG.player.recalc(g.player);
    g.player.stats.hp = g.player.stats.maxHp;
    RG.ui.renderEvent(g);
    const opts2 = document.querySelectorAll('#event-grid .event-option');
    return { disabled: first.classList.contains('is-disabled'), text: first.textContent,
      disabledAtZero: disabledAtZero, blockAtZero: blockAtZero,
      sellDisabledAtZero: sellDisabledAtZero, sellBlockAtZero: sellBlockAtZero,
      secondEnabled: !opts2[1].classList.contains('is-disabled'), secondText: opts2[1].textContent,
      thirdEnabled: !opts2[2].classList.contains('is-disabled'), thirdText: opts2[2].textContent,
      rootSubbarVisible: rootSubbarVisible, rootBackHidden: rootBackHidden,
      rootLeaveText: rootLeaveText, allTextAtZero: allTextAtZero, gold: g.player.gold,
      optRight: opts2[2].getBoundingClientRect().right,
      gridBottom: document.getElementById('event-grid').getBoundingClientRect().bottom };
  })()`);
  assert(!caravanUi.disabled, '杀光商队不应因 0 金币置灰');
  assert(caravanUi.text.indexOf('满载之祸') >= 0, '商队卡未提示必得「满载之祸」：' + caravanUi.text);
  assert(caravanUi.disabledAtZero, '0 金币时购买藏品应置灰');
  assert(caravanUi.blockAtZero.indexOf('金币不足') >= 0, '0 金币时应提示金币不足：' + caravanUi.blockAtZero);
  assert(caravanUi.sellDisabledAtZero, '没有藏品时出售项应置灰');
  assert(caravanUi.sellBlockAtZero.indexOf('暂无可出售藏品') >= 0, '无藏品时应提示暂无可出售藏品：' + caravanUi.sellBlockAtZero);
  assert(caravanUi.rootSubbarVisible && caravanUi.rootBackHidden, '商队根界面应显示离开按钮、隐藏返回按钮');
  assert(caravanUi.rootLeaveText.indexOf('离开商队') >= 0, '商队根界面缺少离开商队入口：' + caravanUi.rootLeaveText);
  assert(caravanUi.secondEnabled, '金币足够时购买藏品应可用');
  assert(caravanUi.secondText.indexOf('金币购买藏品') >= 0, '商队中间项不是金币购买：' + caravanUi.secondText);
  assert(caravanUi.secondText.indexOf('-500 金起') >= 0, '商队购买项未标最低 500 金：' + caravanUi.secondText);
  assert(caravanUi.thirdEnabled, '有藏品时出售项应可用');
  assert(caravanUi.thirdText.indexOf('出售藏品') >= 0 && caravanUi.thirdText.indexOf('+350 金起') >= 0, '商队第三项不是按 70% 出售：' + caravanUi.thirdText);
  assert(caravanUi.allTextAtZero.indexOf('不碰货物') < 0 && caravanUi.allTextAtZero.indexOf('搜刮补给') < 0, '商队事件仍残留旧选项');
  assert(caravanUi.optRight <= 620 && caravanUi.gridBottom <= 380, '商队事件 620×380 无溢出');
  const shotCaravan = await shot(send, 'v13-event-caravan-pip.png');

  const caravanBuyUi = await ev(send, `(function () {
    const g = RG.game;
    const ownedBefore = g.player.collectibles.length;
    const goldBefore = g.player.gold;
    RG.api.chooseEvent(1);
    const opts = Array.prototype.slice.call(document.querySelectorAll('#event-grid .event-option'));
    const grid = document.getElementById('event-grid');
    const priceTable = RG.CFG.events.caravanPrice;
    const items = opts.map(function (o) {
      const name = o.querySelector('.event-label').textContent;
      return RG.COLLECTIBLES.filter(function (c) { return c.name === name; })[0];
    });
    return {
      state: g.state, id: g.currentEvent && g.currentEvent.id, rootId: g.caravanRoot && g.caravanRoot.id,
      count: opts.length, gold: g.player.gold, goldBefore: goldBefore, ownedBefore: ownedBefore,
      owned: g.player.collectibles.length,
      costs: opts.map(function (o) { return parseInt(o.querySelector('.event-cost').textContent.replace(/[^0-9]/g, ''), 10); }),
      pricesOk: items.every(function (item, i) {
        return item && opts[i].querySelector('.event-cost').textContent.indexOf('-' + priceTable[item.rarity] + ' 金') === 0;
      }),
      subbarVisible: !document.getElementById('event-subbar').hidden,
      backVisible: !document.getElementById('event-back').hidden,
      leaveVisible: !document.getElementById('event-leave').hidden,
      backText: document.getElementById('event-back').textContent,
      labels: opts.map(function (o) { return o.querySelector('.event-label').textContent; }),
      allOwned: opts.every(function (o) {
        return !g.player.collectibles.some(function (c) { return c.name === o.querySelector('.event-label').textContent; });
      }),
      optRight: opts.length ? opts[opts.length - 1].getBoundingClientRect().right : 0,
      gridBottom: grid.getBoundingClientRect().bottom,
      listScroll: grid.scrollHeight > grid.clientHeight + 1,
      screenScrollX: document.getElementById('screen-event').scrollWidth > document.getElementById('screen-event').clientWidth + 1
    };
  })()`);
  assert(caravanBuyUi.state === 'EVENT' && caravanBuyUi.id === 'caravan_buy', '点购买应进入商队货单');
  assert(caravanBuyUi.rootId === 'lost_caravan', '货单应保留商队根事件以便返回');
  assert(caravanBuyUi.count === 3, '货单应展示 3 件藏品，实际 ' + caravanBuyUi.count);
  assert(caravanBuyUi.gold === caravanBuyUi.goldBefore, '打开货单不应提前扣金币：' + caravanBuyUi.gold);
  assert(caravanBuyUi.owned === caravanBuyUi.ownedBefore, '打开货单不应直接发藏品');
  assert(caravanBuyUi.allOwned, '货单不应包含已拥有藏品');
  assert(caravanBuyUi.pricesOk && caravanBuyUi.costs.every(function (p) { return p >= 500; }), '每件货品都应按稀有度标价且不低于 500：' + caravanBuyUi.costs.join('/'));
  assert(caravanBuyUi.subbarVisible && caravanBuyUi.backVisible && caravanBuyUi.leaveVisible, '货单底部应有返回商队与离开商队');
  assert(caravanBuyUi.backText.indexOf('返回商队') >= 0 && caravanBuyUi.leaveVisible, '货单缺少离开商队入口');
  assert(!caravanBuyUi.screenScrollX && caravanBuyUi.optRight <= 620 && caravanBuyUi.gridBottom <= 380, '货单 620×380 无溢出');
  const shotCaravanBuy = await shot(send, 'v13-caravan-offers-pip.png');

  const caravanBuyAll = await ev(send, `(function () {
    const g = RG.game;
    const before = g.player.collectibles.length;
    const beforeGold = g.player.gold;
    const costs = g.currentEvent.options.map(function (o) { return o.cost.gold; });
    const sum = costs.reduce(function (a, b) { return a + b; }, 0);
    for (let i = 0; i < 3; i++) RG.api.chooseEvent(i);
    return { state: g.state, id: g.currentEvent && g.currentEvent.id, wave: g.wave,
      gold: g.player.gold, beforeGold: beforeGold, sum: sum,
      count: g.player.collectibles.length, before: before,
      allSold: g.currentEvent && g.currentEvent.options.every(function (o) { return o.sold; }),
      leaveVisible: !document.getElementById('event-leave').hidden,
      event: g.currentEvent, root: g.caravanRoot };
  })()`);
  assert(caravanBuyAll.state === 'EVENT' && caravanBuyAll.id === 'caravan_buy', '连续买 3 件后应仍留在货单');
  assert(caravanBuyAll.gold === caravanBuyAll.beforeGold - caravanBuyAll.sum, '三件共应扣 ' + caravanBuyAll.sum + ' 金，实际剩 ' + caravanBuyAll.gold);
  assert(caravanBuyAll.count === caravanBuyAll.before + 3, '三件都应买下');
  assert(caravanBuyAll.allSold, '三张货单卡都应标记已购入');
  assert(caravanBuyAll.leaveVisible, '买完后应显示离开商队按钮');
  const shotCaravanSoldAll = await shot(send, 'v13-caravan-bought-all-pip.png');

  const caravanLeave = await ev(send, `(function () {
    const g = RG.game;
    document.getElementById('event-leave').click();
    return { state: g.state, wave: g.wave, event: g.currentEvent, root: g.caravanRoot, visited: g.caravanVisited };
  })()`);
  assert(caravanLeave.state === 'BATTLE' && caravanLeave.wave === 3, '离开商队后应进入第 3 波');
  assert(caravanLeave.event === null && caravanLeave.root === null && !caravanLeave.visited, '离开后应清空商队状态');

  const caravanSellUi = await ev(send, `(function () {
    const g = RG.game;
    g.state = 'EVENT'; g.wave = 2;
    g.player.gold = 0;
    g.player.collectibles = RG.COLLECTIBLES.slice(0, 8);
    RG.player.recalc(g.player);
    g.player.stats.hp = g.player.stats.maxHp;
    g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
    g.caravanRoot = null; g.caravanVisited = false;
    RG.ui.showScreen('event');
    RG.ui.renderEvent(g);
    RG.api.chooseEvent(2);
    const opts = Array.prototype.slice.call(document.querySelectorAll('#event-grid .event-option'));
    const grid = document.getElementById('event-grid');
    const priceTable = RG.CFG.events.caravanPrice;
    const rate = RG.CFG.events.caravanSellRate;
    return {
      state: g.state, id: g.currentEvent && g.currentEvent.id,
      count: opts.length, gold: g.player.gold, owned: g.player.collectibles.length,
      subbarVisible: !document.getElementById('event-subbar').hidden,
      leaveVisible: !document.getElementById('event-leave').hidden,
      firstCost: opts[0].querySelector('.event-cost').textContent,
      expected0: Math.round(priceTable[g.player.collectibles[0].rarity] * rate),
      expected1: Math.round(priceTable[g.player.collectibles[1].rarity] * rate),
      listScroll: grid.scrollHeight > grid.clientHeight + 1,
      gridBottom: grid.getBoundingClientRect().bottom,
      optRight: opts.length ? opts[opts.length - 1].getBoundingClientRect().right : 0,
      screenScrollX: document.getElementById('screen-event').scrollWidth > document.getElementById('screen-event').clientWidth + 1
    };
  })()`);
  assert(caravanSellUi.state === 'EVENT' && caravanSellUi.id === 'caravan_sell', '点出售应进入商队回收');
  assert(caravanSellUi.count === 8 && caravanSellUi.owned === 8, '回收列表应列出全部 8 件藏品');
  assert(caravanSellUi.gold === 0, '打开回收不应提前给金币');
  assert(caravanSellUi.firstCost === '+' + caravanSellUi.expected0 + ' 金', '回收单价应为原价 70%：' + caravanSellUi.firstCost);
  assert(caravanSellUi.subbarVisible && caravanSellUi.leaveVisible, '回收界面应有返回商队与离开商队');
  assert(caravanSellUi.listScroll, '8 件藏品时回收列表应在面板内滚动');
  assert(!caravanSellUi.screenScrollX && caravanSellUi.optRight <= 620 && caravanSellUi.gridBottom <= 380, '回收列表 620×380 无溢出');
  const shotCaravanSell = await shot(send, 'v13-caravan-sell-pip.png');

  const caravanSold = await ev(send, `(function () {
    const g = RG.game;
    const before = g.player.collectibles.length;
    const s0 = Math.round(RG.CFG.events.caravanPrice[g.player.collectibles[0].rarity] * RG.CFG.events.caravanSellRate);
    const s1 = Math.round(RG.CFG.events.caravanPrice[g.player.collectibles[1].rarity] * RG.CFG.events.caravanSellRate);
    RG.api.chooseEvent(0);
    const gold1 = g.player.gold;
    RG.api.chooseEvent(1);
    return { state: g.state, id: g.currentEvent && g.currentEvent.id, wave: g.wave,
      gold: g.player.gold, gold1: gold1, s0: s0, s1: s1, before: before,
      count: g.player.collectibles.length,
      sold0: g.currentEvent.options[0].sold, sold1: g.currentEvent.options[1].sold,
      leaveVisible: !document.getElementById('event-leave').hidden,
      event: g.currentEvent, root: g.caravanRoot };
  })()`);
  assert(caravanSold.state === 'EVENT' && caravanSold.id === 'caravan_sell', '连续卖 2 件后应仍留在回收界面');
  assert(caravanSold.gold1 === caravanSold.s0, '卖第 1 件应得到 ' + caravanSold.s0 + ' 金，实际 ' + caravanSold.gold1);
  assert(caravanSold.gold === caravanSold.s0 + caravanSold.s1, '两件共应得到 ' + (caravanSold.s0 + caravanSold.s1) + ' 金，实际 ' + caravanSold.gold);
  assert(caravanSold.count === caravanSold.before - 2, '出售后藏品应 -2');
  assert(caravanSold.sold0 && caravanSold.sold1 && caravanSold.leaveVisible, '卖过的卡应标已售出并保留离开按钮');

  const caravanSellLeave = await ev(send, `(function () {
    const g = RG.game;
    document.getElementById('event-leave').click();
    return { state: g.state, wave: g.wave, event: g.currentEvent, root: g.caravanRoot, visited: g.caravanVisited };
  })()`);
  assert(caravanSellLeave.state === 'BATTLE' && caravanSellLeave.wave === 3, '出售后离开商队应进入第 3 波');
  assert(caravanSellLeave.event === null && caravanSellLeave.root === null && !caravanSellLeave.visited, '出售后离开应清空商队状态');

  const caravanBattle = await ev(send, `(function () {
    const g = RG.game;
    const beforeItems = g.player.collectibles.length;
    const beforeCurses = g.player.curses.length;
    g.state = 'EVENT'; g.wave = 2;
    g.player.dead = false;
    g.player.stats.hp = g.player.stats.maxHp;
    g.player.pos.x = 0; g.player.pos.y = 0;
    g.camera.x = 0; g.camera.y = 0;
    g.caravanRoot = null; g.caravanVisited = false; g.eventBattle = null;
    g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
    RG.ui.showScreen('event');
    RG.ui.renderEvent(g);
    RG.api.chooseEvent(0);
    /* 截图用：冻结守卫与技能冷却，避免 620×380 验收时已经跑散队形 */
    g.enemies.forEach(function (e) {
      e.speed = 0;
      e.attackTimer = 99;
      if (e.bossState) e.bossState.cd = 99;
    });
    const opts = { heavy: 0, archer: 0, mage: 0 };
    g.enemies.forEach(function (e) { opts[e.type]++; });
    return {
      state: g.state, wave: g.wave, eventBattle: !!g.eventBattle, resolved: g.eventBattle && g.eventBattle.resolved,
      items: g.player.collectibles.length, curses: g.player.curses.length,
      beforeItems: beforeItems, beforeCurses: beforeCurses,
      count: g.enemies.length, counts: opts,
      guards: g.enemies.every(function (e) { return e.guard && e.elite === 'caravan' && e.boss !== true && !!e.bossState; }),
      oneSkill: g.enemies.every(function (e) { return e.bossDef && e.bossDef.skillIds.length === 1; }),
      skills: g.enemies.map(function (e) { return e.bossDef.skillIds[0]; }),
      eventHidden: !document.getElementById('screen-event').classList.contains('is-open'),
      waveTotal: g.waveTotal, waveSpawned: g.waveSpawned,
      left: Math.min.apply(null, g.enemies.map(function (e) { return e.pos.x - e.r; })),
      right: Math.max.apply(null, g.enemies.map(function (e) { return e.pos.x + e.r; }))
    };
  })()`);
  assert(caravanBattle.state === 'BATTLE' && caravanBattle.wave === 2, '杀光商队应留在当前波次并进入守卫战');
  assert(caravanBattle.eventBattle && !caravanBattle.resolved, '守卫战应处于未结算状态');
  assert(caravanBattle.count === 4 && caravanBattle.counts.heavy === 1 &&
    caravanBattle.counts.archer === 2 && caravanBattle.counts.mage === 1, '守卫阵容应为 1 重装 / 2 弓箭 / 1 法师');
  assert(caravanBattle.guards, '4 名守卫都应是带技能状态机的商队精英');
  assert(caravanBattle.oneSkill, '每名守卫只应带 1 个技能：' + caravanBattle.skills.join('/'));
  assert(caravanBattle.items === caravanBattle.beforeItems && caravanBattle.curses === caravanBattle.beforeCurses,
    '战斗开始时不应提前发放藏品或诅咒');
  assert(caravanBattle.eventHidden, '进入守卫战后不应继续显示事件面板');
  assert(caravanBattle.waveTotal === 4 && caravanBattle.waveSpawned === 4, 'HUD 应显示 4 / 4 守卫');
  assert(caravanBattle.left >= -310 && caravanBattle.right <= 310 && caravanBattle.right - caravanBattle.left <= 620, '四名守卫初始位置应全部落在 620 宽视野内');
  const shotCaravanBattle = await shot(send, 'v13-caravan-guard-battle-pip.png');

  /* 结束截图用的冻结战斗，清掉事件战斗状态，继续后面的石碑 UI 校验 */
  await ev(send, `(function () {
    const g = RG.game;
    g.enemies = []; g.projectiles = []; g.orbs = []; g.spawnQueue = [];
    g.eventBattle = null; g.nextWaveTimer = -1; g.routeOptions = [];
    g.state = 'EVENT'; g.wave = 2;
    return true;
  })()`);

  const stoneUi = await ev(send, `(function () {
    const g = RG.game;
    g.state = 'EVENT'; g.wave = 2;
    g.player.skills = [];
    g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'name_stone'; })[0];
    RG.ui.showScreen('event');
    RG.ui.renderEvent(g);
    const first = document.querySelectorAll('#event-grid .event-option')[0];
    return { disabled: first.classList.contains('is-disabled'), text: first.textContent,
      optRight: document.querySelectorAll('#event-grid .event-option')[2].getBoundingClientRect().right,
      gridBottom: document.getElementById('event-grid').getBoundingClientRect().bottom };
  })()`);
  assert(stoneUi.disabled, '无主动技能时石碑升级选项应置灰');
  assert(stoneUi.text.indexOf('需要至少 1 个主动技能') >= 0, '石碑技能不足提示缺失：' + stoneUi.text);
  assert(stoneUi.optRight <= 620 && stoneUi.gridBottom <= 380, '石碑事件 620×380 无溢出');
  const shotStone = await shot(send, 'v13-event-stone-pip.png');

  const edge = await ev(send, `(function () {
    const g = RG.game;
    RG.ui.showScreen(null);
    g.state = 'BATTLE';
    g.wave = 3;
    g.camera.x = 0; g.camera.y = 0;
    g.player.pos.x = 0; g.player.pos.y = 0;
    g.player.dead = false;
    g.enemies = []; g.crates = []; g.projectiles = []; g.orbs = [];
    const boss = RG.enemy.build('heavy', 5, { boss: true });
    boss.boss = true;
    boss.dead = false;
    boss.pos.x = 2000; boss.pos.y = 0;
    g.enemies.push(boss);
    const box = RG.crate.build(3);
    box.pos.x = 0; box.pos.y = -2000;
    g.crates.push(box);
    RG.sim.render();
    const marks = RG.sim.edgeMarkers();
    const bossMark = marks.filter(function (m) { return m.kind === 'boss'; })[0];
    const crateMark = marks.filter(function (m) { return m.kind === 'crate'; })[0];
    return {
      count: marks.length,
      bossX: bossMark && bossMark.x,
      bossY: bossMark && bossMark.y,
      crateX: crateMark && crateMark.x,
      crateY: crateMark && crateMark.y,
      w: g.view.w, h: g.view.h
    };
  })()`);
  assert(edge.count === 2, 'Boss + 宝箱应各有一个边缘标记，实际 ' + edge.count);
  assert(edge.bossX >= 620 - 18 - 0.1, 'Boss 标记未贴右边：x=' + edge.bossX);
  assert(edge.bossY > 92 && edge.bossY < 380 - 60, 'Boss 标记纵向越界：y=' + edge.bossY);
  assert(edge.crateY <= 92 + 0.1, '宝箱标记未贴顶部：y=' + edge.crateY);
  assert(edge.crateX > 18 && edge.crateX < 620 - 18, '宝箱标记横向越界：x=' + edge.crateX);
  const shotEdge = await shot(send, 'v13-edge-markers-pip.png');

  const fireball = await ev(send, `(function () {
    const g = RG.game;
    RG.ui.showScreen(null);
    g.state = 'BATTLE';
    g.wave = 3;
    g.camera.x = 0; g.camera.y = 0;
    g.player = RG.player.create('mage', { maxHp: 100, atk: 10, defense: 5 }, null);
    g.player.pos.x = 0; g.player.pos.y = 0;
    g.player.resource.cur = 100;
    g.enemies = []; g.crates = []; g.projectiles = []; g.orbs = []; g.timeline = [];
    g.player.dead = false;
    const fire = RG.SKILLS.filter(function (s) { return s.id === 'fireball'; })[0];
    RG.skill.addSkill(g.player, fire, g);
    g.player.skills[0].growth = { count: 0, range: 2, duration: 0, hits: 0 };

    const target = RG.enemy.build('slime', 3);
    target.pos.x = 140; target.pos.y = 0; target.hp = 99999; target.maxHp = 99999;
    g.enemies.push(target);

    RG.fx.lists.blasts.length = 0;
    RG.fx.lists.rings.length = 0;
    RG.skill.cast(g.player, 0, g);
    RG.proj.update(g, 0.32);
    RG.fx.lists.texts.length = 0;
    RG.fx.lists.parts.length = 0;
    RG.fx.lists.rings.length = 0;
    RG.ui.syncHUD(g);
    RG.sim.render();
    const b = RG.fx.lists.blasts[0];
    return {
      left: g.projectiles.length,
      blasts: RG.fx.lists.blasts.length,
      r: b && b.r,
      label: b && b.label,
      state: g.state,
      view: [g.view.w, g.view.h]
    };
  })()`);
  if (fireball.exception) throw new Error('火球范围脚本异常: ' + fireball.exception);
  assert(fireball.left === 0, '火球命中后弹体已销毁');
  assert(fireball.blasts === 1, '命中爆炸留下 1 个范围标注，实际 ' + fireball.blasts);
  assert(fireball.r === 72, '范围成长后标注半径应为 72，实际 ' + fireball.r);
  assert(fireball.label.indexOf('半径 72') >= 0, '爆炸标注缺少半径文字：' + fireball.label);
  assert(fireball.view[0] === 620 && fireball.view[1] === 380, '爆炸标注在 620×380 视口内');
  const shotFireball = await shot(send, 'v13-fireball-blast-pip.png');

  /* 暂停面板：固定再生与百分比再生必须同屏可见且不溢出 */
  const regenPause = await ev(send, `(function () {
    const p = RG.game.player;
    p.add.regen = 1.2;
    p.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'vamp_fang'; })[0]);
    p.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'vamp_ring'; })[0]);
    p.curses.push(RG.CURSES.filter(function (c) { return c.id === 'broken_charm'; })[0]);
    RG.player.recalc(p);
    p.stats.hp = p.stats.maxHp * 0.7;
    RG.api.togglePause();
    var rows = Array.prototype.slice.call(document.querySelectorAll('#pause-stats .stat-cell')).map(function (cell) {
      return cell.children[0].textContent + '=' + cell.children[1].textContent;
    });
    var grid = document.getElementById('pause-stats');
    return {
      state: RG.game.state,
      line: rows.filter(function (r) { return r.indexOf('生命/秒=') === 0; })[0] || '',
      gridRight: grid.getBoundingClientRect().right,
      gridScrollX: grid.scrollWidth > grid.clientWidth + 1,
      view: [innerWidth, innerHeight]
    };
  })()`);
  if (regenPause.exception) throw new Error('暂停再生脚本异常: ' + regenPause.exception);
  assert(regenPause.state === 'PAUSE', '暂停面板未打开');
  assert(regenPause.view[0] === 620 && regenPause.view[1] === 380, '暂停面板视口应为 620×380');
  assert(regenPause.line.indexOf('固定') >= 0 && regenPause.line.indexOf('百分比') >= 0,
    '暂停面板未同时显示固定与百分比再生：' + regenPause.line);
  assert(regenPause.gridRight <= 620, '属性网格越界：right=' + regenPause.gridRight);
  assert(!regenPause.gridScrollX, '属性网格出现横向滚动');
  const shotRegenPause = await shot(send, 'v14-regen-pause-pip.png');
  console.log('  ' + regenPause.line);

  console.log('\n截图：' + [shotMeta, shotRoute, shotEvent, shotCrate, shotBlood, shotCaravan, shotCaravanBuy, shotCaravanSoldAll, shotCaravanSell, shotCaravanBattle, shotStone, shotEdge, shotFireball, shotRegenPause].join('\n       '));
  console.log('真实浏览器：命运殿堂 / 路线 / 三事件 / 商队三件全买与连续回收 / 商队 4 名守卫战 / 宝箱 / 边缘标记 / 火球爆炸范围 / 暂停再生面板 620×380 验收通过');
  process.exit(0);
})().catch(function (e) {
  console.error('FAIL: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
