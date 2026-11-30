/* =========================================================
 * ui.js — HUD、三选一、商店、结算、tooltip（第 13 节）
 * 只负责 DOM 渲染与交互绑定，不含游戏规则
 * ========================================================= */
window.RG = window.RG || {};

RG.ui = (function () {
  const U = RG.U;

  const dom = {};
  let tipTimer = null;
  let tipEl = null;
  let currentScreen = 'menu';
  const cache = {};

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function init() {
    dom.menu = $('screen-menu');
    dom.klass = $('screen-class');
    dom.levelup = $('screen-levelup');
    dom.shop = $('screen-shop');
    dom.result = $('screen-result');
    dom.pause = $('screen-pause');
    dom.replace = $('screen-replace');
    dom.hud = $('hud');

    dom.hudWave = $('hud-wave');
    dom.expFill = $('exp-fill');
    dom.expText = $('exp-text');
    dom.hudLv = $('hud-lv');
    dom.hudGold = $('hud-gold');
    dom.hpFill = $('hp-fill');
    dom.hpText = $('hp-text');
    dom.resFill = $('res-fill');
    dom.resLabel = $('res-label');
    dom.resText = $('res-text');
    dom.collectStrip = $('collect-strip');
    dom.curseBadge = $('curse-badge');
    dom.curseNum = $('curse-num');
    dom.skillBar = $('skill-bar');
    dom.tip = $('tip');
    dom.toasts = $('toast-stack');
    dom.banner = $('banner');
    dom.recordLine = $('record-line');

    /* 菜单 */
    $('btn-start').addEventListener('click', function () { RG.api.gotoClassSelect(); });
    $('btn-reset-record').addEventListener('click', function () {
      RG.Save.clear();
      renderMenu();
      toast('记录已清空');
    });

    /* 选职业 */
    $('btn-reroll-class').addEventListener('click', function () { RG.api.rerollClass(); });
    $('btn-confirm-class').addEventListener('click', function () { RG.api.confirmClass(); });

    /* 三选一 */
    $('btn-offer-reroll').addEventListener('click', function () { RG.api.rerollOffers(); });
    $('btn-offer-skip').addEventListener('click', function () { RG.api.skipOffer(); });

    /* 商店 */
    $('btn-shop-close').addEventListener('click', function () { RG.api.closeShop(); });

    /* 结算 */
    $('btn-restart').addEventListener('click', function () { RG.api.gotoClassSelect(true); });
    $('btn-to-menu').addEventListener('click', function () { RG.api.gotoMenu(); });

    /* 暂停 */
    $('btn-resume').addEventListener('click', function () { RG.api.resume(); });
    $('btn-pause-restart').addEventListener('click', function () { RG.api.gotoClassSelect(true); });
    $('btn-pause-menu').addEventListener('click', function () { RG.api.gotoMenu(); });

    /* 技能替换 */
    $('btn-replace-abandon').addEventListener('click', function () { RG.api.replaceWith(null); });

    /* 音效开关（常驻右上角，设置写入 localStorage） */
    if (RG.audio) {
      RG.audio.mount($('btn-sound'), function (muted) {
        toast(muted ? '音效已关闭' : '音效已开启');
      });
    }

    document.addEventListener('mousemove', function (ev) { positionTip(ev.clientX, ev.clientY); });
    renderMenu();
  }

  /* ---------- 屏幕切换 ---------- */
  function showScreen(name) {
    currentScreen = name;
    ['menu', 'klass', 'levelup', 'shop', 'result', 'pause', 'replace'].forEach(function (k) {
      if (dom[k]) dom[k].classList.toggle('is-open', k === name);
    });
    dom.hud.classList.toggle('is-on', name === null);
    document.body.classList.toggle('is-modal', name !== null && name !== 'menu' && name !== 'klass');
    hideTip();
  }

  function renderMenu() {
    const rec = RG.Save.load();
    if (!rec.runs) {
      dom.recordLine.textContent = '尚无记录 · 第一局由你定义';
  
    } else {
      dom.recordLine.textContent = '最高波次 ' + rec.bestWave + ' · 最高等级 ' + rec.bestLevel + ' · 累计击杀 ' + rec.totalKills;
    }
  }

  /* ---------- 选职业 ---------- */
  let classView = { rolls: {}, selected: 'melee', rerolls: 1 };

  function renderClassSelect(rolls, selected, rerolls) {
    classView = { rolls: rolls, selected: selected, rerolls: rerolls };
    const grid = $('class-grid');
    grid.innerHTML = '';
    ['melee', 'archer', 'mage'].forEach(function (id) {
      const cls = RG.CLASSES[id];
      const roll = rolls[id] || RG.player.roll(id);
      const card = el('div', 'class-card' + (selected === id ? ' is-selected' : ''));
      card.style.setProperty('--cls', cls.color);
      card.dataset.cls = id;

      const head = el('div', 'class-head');
      const name = el('h3', 'class-name', cls.name);
      const role = el('span', 'class-role', cls.role);
      head.appendChild(name);
      head.appendChild(role);

      const vals = el('ul', 'class-vals');
      [['生命', roll.maxHp], ['攻击', roll.atk], ['防御', roll.defense]].forEach(function (pair) {
        const li = el('li');
        li.appendChild(el('span', 'k', pair[0]));
        li.appendChild(el('span', 'v', String(pair[1])));
        vals.appendChild(li);
      });
      [['攻速', cls.atkSpeed.toFixed(1)], ['射程', cls.range + ' px'], ['移速', cls.moveSpeed + ' px/s'],
       ['暴击', Math.round(cls.crit * 100) + '%'], ['资源', cls.resource.name]].forEach(function (pair) {
        const li = el('li');
        li.appendChild(el('span', 'k', pair[0]));
        li.appendChild(el('span', 'v', String(pair[1])));
        vals.appendChild(li);
      });

      const desc = el('p', 'class-desc', cls.desc);
      const tag = el('span', 'class-tag', cls.tag);
      card.appendChild(head);
      card.appendChild(vals);
      card.appendChild(desc);
      card.appendChild(tag);
      card.addEventListener('click', function () { RG.api.selectClass(id); });
      grid.appendChild(card);
    });

    const rollBtn = $('btn-reroll-class');
    rollBtn.textContent = classView.rerolls > 0 ? '重 roll（剩 1 次）' : '重 roll（已用尽）';
    rollBtn.disabled = classView.rerolls <= 0;
  }

  /* ---------- 技能条 ---------- */
  function renderSkillBar(game) {
    const p = game.player;
    if (!p) return;
    const keys = ['J', 'K', 'L'];
    if (dom.skillBar.dataset.sig !== (p.skills.length + '|' + p.skills.map(function (s) { return s.def.id; }).join(','))) {
      dom.skillBar.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        const s = p.skills[i];
        const slot = el('div', 'skill-slot' + (s ? '' : ' is-empty'));
        slot.dataset.slot = String(i);
        slot.appendChild(el('span', 'skill-key', keys[i]));
        if (s) {
          slot.appendChild(el('span', 'skill-icon', s.def.icon));
          slot.appendChild(el('span', 'skill-name', s.def.name));
          const mask = el('div', 'skill-cd');
          slot.appendChild(mask);
          slot.dataset.mask = '1';
          slot.addEventListener('click', function () { RG.api.castSkill(i); });
        }
        dom.skillBar.appendChild(slot);
      }
      dom.skillBar.dataset.sig = (p.skills.length + '|' + p.skills.map(function (s) { return s.def.id; }).join(','));
    }
    const slots = dom.skillBar.children;
    for (let i = 0; i < slots.length; i++) {
      const s = p.skills[i];
      if (!s) continue;
      const mask = slots[i].querySelector('.skill-cd');
      if (!mask) continue;
      const ratio = s.timer / (s.def.cd || 1);
      mask.style.height = (ratio * 100) + '%';
      slots[i].classList.toggle('is-ready', s.timer <= 0);
      const can = RG.skill.canCast(p, i);
      slots[i].classList.toggle('is-blocked', !can.ok);
    }
  }

  /* ---------- HUD ---------- */
  function syncHUD(game) {
    const p = game.player;
    if (!p) return;

    setText(dom.hudWave, String(game.wave));
    setText(dom.hudLv, 'Lv.' + p.level);
    setText(dom.hudGold, String(Math.floor(p.gold)));

    const need = U.expNeed(p.level);
    const pctExp = U.clamp(p.exp / need, 0, 1);
    setStyle(dom.expFill, 'width', (pctExp * 100).toFixed(1) + '%');
    setText(dom.expText, Math.floor(p.exp) + ' / ' + need);

    const hpPct = U.clamp(p.stats.hp / p.stats.maxHp, 0, 1);
    setStyle(dom.hpFill, 'width', (hpPct * 100).toFixed(1) + '%');
    setText(dom.hpText, Math.ceil(Math.max(0, p.stats.hp)) + ' / ' + Math.round(p.stats.maxHp));
    dom.hpFill.classList.toggle('is-low', hpPct < RG.CFG.lowHpPulse);

    const resPct = U.clamp(p.resource.cur / p.resource.max, 0, 1);
    setStyle(dom.resFill, 'width', (resPct * 100).toFixed(1) + '%');
    setStyle(dom.resFill, 'background', p.resource.color);
    setText(dom.resLabel, p.resource.name);
    setText(dom.resText, Math.floor(p.resource.cur) + ' / ' + Math.round(p.resource.max));

    /* 收藏品横排（超过 8 折叠） */
    const sig = p.collectibles.map(function (c) { return c.id; }).join(',') + '#' + p.curseStacks;
    if (cache.collectSig !== sig) {
      cache.collectSig = sig;
      dom.collectStrip.innerHTML = '';
      const shown = p.collectibles.slice(0, 8);
      shown.forEach(function (c) {
        const chip = el('span', 'collect-chip', c.icon);
        chip.style.setProperty('--r', RG.RARITY[c.rarity].color);
        chip.title = c.name;
        dom.collectStrip.appendChild(chip);
      });
      if (p.collectibles.length > 8) {
        dom.collectStrip.appendChild(el('span', 'collect-more', '+' + (p.collectibles.length - 8)));
      }
      dom.curseBadge.classList.toggle('is-on', p.curseStacks > 0);
      setText(dom.curseNum, '×' + p.curseStacks);
    }

    renderSkillBar(game);
  }

  function setText(node, text) {
    if (!node) return;
    if (node.__t !== text) { node.textContent = text; node.__t = text; }
  }
  function setStyle(node, prop, val) {
    if (!node) return;
    const key = '__' + prop;
    if (node[key] !== val) { node.style[prop] = val; node[key] = val; }
  }

  /* ---------- 三选一 ---------- */
  function renderOffers(game) {
    const p = game.player;
    const grid = $('offer-grid');
    grid.innerHTML = '';

    if (game.pendingLegend > 0) {
      grid.dataset.hint = '传说保底已生效';
    }

    game.offers.forEach(function (card, i) {
      const node = buildCard(card, i);
      node.addEventListener('click', function (ev) {
        if (ev.target && ev.target.classList.contains('card-lock')) return;
        RG.api.chooseCard(card.uid);
      });
      grid.appendChild(node);
    });

    const rerollBtn = $('btn-offer-reroll');
    rerollBtn.textContent = '重掷 ×' + p.rerolls;
    rerollBtn.disabled = p.rerolls <= 0;

    $('btn-offer-skip').textContent = '跳过 +' + RG.CFG.skipGold + ' 金';

    const note = $('offer-note');
    if (p.lockedCard) {
      note.textContent = '已锁定：' + p.lockedCard.name + '（下次仍会出现）';
    } else if (p.curseStacks >= 3) {
      note.textContent = '诅咒层数 ' + p.curseStacks + ' · 堕落精英已进入刷新池';
    } else {
      note.textContent = '选择一张卡继续 · 稀有度越高越罕见';
    }
  }

  function buildCard(card, index) {
    const isCurse = card.kind === 'curse';
    const node = el('div', 'card' + (isCurse ? ' is-curse' : ''));
    node.dataset.rarity = card.rarity;
    node.style.setProperty('--i', String(index));
    node.style.setProperty('--rc', isCurse ? RG.PAL.curseEdge : RG.RARITY[card.rarity].color);

    if (isCurse) {
      const crack = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      crack.setAttribute('class', 'card-crack');
      crack.setAttribute('viewBox', '0 0 100 100');
      crack.setAttribute('preserveAspectRatio', 'none');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M10 0 L38 34 L26 52 L58 66 L44 100');
      path.setAttribute('stroke', '#7F1D1D');
      path.setAttribute('stroke-width', '1.2');
      path.setAttribute('fill', 'none');
      crack.appendChild(path);
      node.appendChild(crack);
      node.appendChild(skullBadge());
    }

    const head = el('div', 'card-head');
    head.appendChild(el('span', 'card-rarity', isCurse ? '诅咒' : RG.RARITY[card.rarity].label));
    head.appendChild(el('span', 'card-icon', card.icon));
    node.appendChild(head);

    node.appendChild(el('h3', 'card-name', card.name));
    node.appendChild(el('p', 'card-meta', card.meta));

    const lines = el('ul', 'card-lines');
    card.lines.forEach(function (l) {
      const sign = l.sign === false ? '' : (l.positive ? '+ ' : '− ');
      lines.appendChild(el('li', l.positive ? 'pos' : 'neg', sign + l.text));
    });
    node.appendChild(lines);

    if (card.tag) node.appendChild(el('p', 'card-tag', '适配：' + card.tag));

    if (!isCurse) {
      const lock = el('span', 'card-lock', '锁定');
      lock.addEventListener('click', function (ev) {
        ev.stopPropagation();
        RG.api.lockCard(card.uid);
      });
      node.appendChild(lock);
    }

    node.addEventListener('mouseenter', function (ev) { scheduleTip(card, ev.clientX, ev.clientY); });
    node.addEventListener('mouseleave', hideTip);
    return node;
  }

  function skullBadge() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'card-skull');
    svg.setAttribute('viewBox', '0 0 24 24');
    const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p1.setAttribute('d', 'M12 2c-4.4 0-7 2.8-7 6.4 0 2 1 3.2 2.4 4v3.2c0 .8.6 1.4 1.4 1.4h1.4v3.6c0 .6.4 1 1 1h3.4c.6 0 1-.4 1-1v-3.6h1.4c.8 0 1.4-.6 1.4-1.4v-3.2c1.4-.8 2.4-2 2.4-4C19 4.8 16.4 2 12 2z');
    p1.setAttribute('fill', '#7F1D1D');
    svg.appendChild(p1);
    const e1 = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    e1.setAttribute('cx', '9.4'); e1.setAttribute('cy', '9'); e1.setAttribute('r', '1.7'); e1.setAttribute('fill', '#0F1115');
    const e2 = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    e2.setAttribute('cx', '14.6'); e2.setAttribute('cy', '9'); e2.setAttribute('r', '1.7'); e2.setAttribute('fill', '#0F1115');
    svg.appendChild(e1); svg.appendChild(e2);
    return svg;
  }

  /* 主动技能满槽时的替换面板 */
  function renderReplace(game) {
    const pending = game.pendingReplace;
    const wrap = $('replace-slots');
    wrap.innerHTML = '';
    if (!pending) return;
    $('replace-title').textContent = '技能槽已满：' + pending.name;

    const abandon = el('div', 'replace-slot is-abandon');
    abandon.appendChild(el('span', 'skill-icon', '×'));
    abandon.appendChild(el('span', 'skill-name', '放弃获得'));
    wrap.appendChild(abandon);

    game.player.skills.forEach(function (s, i) {
      const node = el('div', 'replace-slot');
      node.appendChild(el('span', 'skill-icon', s.def.icon));
      node.appendChild(el('span', 'skill-name', s.def.name));
      node.appendChild(el('span', 'skill-sub', 'J/K/L 第 ' + (i + 1) + ' 槽'));
      node.addEventListener('click', function () { RG.api.replaceWith(i); });
      wrap.appendChild(node);
    });
  }

  /* ---------- 商店 ---------- */
  function renderShop(game) {
    const grid = $('shop-grid');
    grid.innerHTML = '';
    $('shop-gold').textContent = '持有 ' + Math.floor(game.player.gold) + ' 金';

    (game.shopOffers || []).forEach(function (item, idx) {
      const node = el('div', 'shop-item' + (item.sold ? ' is-sold' : ''));
      node.appendChild(el('span', 'shop-icon', item.icon));
      node.appendChild(el('h3', 'shop-name', item.name));
      node.appendChild(el('p', 'shop-desc', item.desc));
      const buy = el('button', 'btn btn-buy', item.sold ? '已购买' : ('购买 · ' + item.price + ' 金'));
      buy.disabled = item.sold || game.player.gold < item.price;
      buy.addEventListener('click', function () { RG.api.buyShopItem(idx); });
      node.appendChild(buy);
      grid.appendChild(node);
    });
  }

  /* ---------- 结算 ---------- */
  function renderResult(game) {
    const p = game.player;
    const body = $('result-body');
    body.innerHTML = '';

    const head = el('div', 'result-head');
    const title = el('div', 'result-block');
    title.appendChild(el('span', 'r-k', '职业'));
    title.appendChild(el('span', 'r-v', p.cls.name));
    const lv = el('div', 'result-block');
    lv.appendChild(el('span', 'r-k', '等级'));
    lv.appendChild(el('span', 'r-v', 'Lv.' + p.level));
    const wv = el('div', 'result-block');
    wv.appendChild(el('span', 'r-k', '最终波次'));
    wv.appendChild(el('span', 'r-v', String(game.wave)));
    head.appendChild(title); head.appendChild(lv); head.appendChild(wv);
    body.appendChild(head);

    const rec = game.recordInfo;
    if (rec) {
      const line = el('p', 'result-record', rec.fresh ? '新纪录：最高波次 ' + rec.data.bestWave + ' · 最高等级 ' + rec.data.bestLevel
        : '历史最佳：波次 ' + rec.data.bestWave + ' · 等级 ' + rec.data.bestLevel);
      body.appendChild(line);
    }

    /* 属性面板 */
    const stats = el('div', 'result-panel');
    stats.appendChild(el('h4', 'panel-title', '最终属性'));
    const grid = el('div', 'stat-grid');
    const rows = [
      ['生命上限', Math.round(p.stats.maxHp)],
      ['攻击力', p.stats.atk],
      ['防御力', Math.round(p.stats.defense)],
      ['攻速', p.stats.atkSpeed.toFixed(2)],
      ['暴击率', Math.round(p.stats.crit * 100) + '%'],
      ['暴击伤害', '×' + p.stats.critDmg.toFixed(2)],
      ['射程', p.stats.range + ' px'],
      ['移速', Math.round(p.stats.moveSpeed) + ' px/s'],
      ['闪避', Math.round(p.stats.dodge * 100) + '%'],
      ['吸血', Math.round(p.stats.lifesteal * 100) + '%'],
      ['反伤', Math.round(p.flags.reflect * 100) + '%'],
      ['技能增伤', '×' + p.flags.skillDmg.toFixed(2)]
    ];
    rows.forEach(function (r) {
      const cell = el('div', 'stat-cell');
      cell.appendChild(el('span', 'k', r[0]));
      cell.appendChild(el('span', 'v', String(r[1])));
      grid.appendChild(cell);
    });
    stats.appendChild(grid);
    body.appendChild(stats);

    /* 收藏品 / 诅咒 */
    const build = el('div', 'result-panel');
    build.appendChild(el('h4', 'panel-title', '构筑产出'));
    const list = el('div', 'build-list');
    if (!p.collectibles.length) {
      list.appendChild(el('span', 'build-empty', '本局没有获得收藏品'));
    }
    p.collectibles.forEach(function (c) {
      const chip = el('span', 'build-chip', c.name);
      chip.style.setProperty('--r', RG.RARITY[c.rarity].color);
      chip.title = c.name;
      list.appendChild(chip);
    });
    body.appendChild(build);
    build.appendChild(list);

    const curseRow = el('div', 'build-list');
    const cchip = el('span', 'build-chip is-curse', '诅咒 ' + p.curseStacks + ' 层');
    curseRow.appendChild(cchip);
    curseRow.appendChild(el('span', 'build-note', '堕落事件触发 ' + (game.curseEvents || 0) + ' 次'));
    build.appendChild(curseRow);

    /* 决策时间轴 */
    const tl = el('div', 'result-panel');
    tl.appendChild(el('h4', 'panel-title', '关键决策'));
    const ol = el('ol', 'timeline');
    (game.timeline || []).forEach(function (entry) {
      const li = el('li');
      li.appendChild(el('span', 't-lv', 'Lv.' + entry.level));
      li.appendChild(el('span', 't-txt', entry.text));
      ol.appendChild(li);
    });
    if (!game.timeline || !game.timeline.length) ol.appendChild(el('li', 't-empty', '本局没有升级决策'));
    tl.appendChild(ol);
    body.appendChild(tl);
  }

  /* ---------- Tooltip ---------- */
  function scheduleTip(card, x, y) {
    clearTimeout(tipTimer);
    const data = { card: card, x: x, y: y };
    tipTimer = setTimeout(function () { showTip(data.card, data.x, data.y); }, 300);
  }

  function showTip(card, x, y) {
    if (!dom.tip) return;
    tipEl = card;
    dom.tip.innerHTML = '';
    const title = el('div', 'tip-title', card.name);
    title.style.color = card.kind === 'curse' ? RG.PAL.hp : RG.RARITY[card.rarity].color;
    dom.tip.appendChild(title);
    dom.tip.appendChild(el('div', 'tip-meta', card.meta));

    const list = el('ul', 'tip-lines');
    card.lines.forEach(function (l) {
      const sign = l.sign === false ? '' : (l.positive ? '+ ' : '− ');
      list.appendChild(el('li', l.positive ? 'pos' : 'neg', sign + l.text));
    });
    dom.tip.appendChild(list);
    if (card.tag) dom.tip.appendChild(el('div', 'tip-tag', '适配：' + card.tag));
    dom.tip.classList.add('is-on');
    positionTip(x, y);
  }

  function positionTip(x, y) {
    if (!dom.tip || !dom.tip.classList.contains('is-on')) return;
    const pad = 16;
    const rect = dom.tip.getBoundingClientRect();
    let left = x + pad;
    let top = y + pad;
    if (left + rect.width > window.innerWidth - 8) left = x - rect.width - pad;
    if (top + rect.height > window.innerHeight - 8) top = window.innerHeight - rect.height - 8;
    if (top < 8) top = 8;
    dom.tip.style.left = left + 'px';
    dom.tip.style.top = top + 'px';
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tipEl = null;
    if (dom.tip) dom.tip.classList.remove('is-on');
  }

  /* ---------- 提示条 ---------- */
  function toast(msg) {
    if (!dom.toasts) return;
    const node = el('div', 'toast', msg);
    dom.toasts.appendChild(node);
    setTimeout(function () { node.classList.add('is-out'); }, 2200);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2800);
  }

  function banner(text, sub) {
    if (!dom.banner) return;
    dom.banner.classList.remove('is-on');
    dom.banner.innerHTML = '';
    dom.banner.appendChild(el('span', 'banner-main', text));
    if (sub) dom.banner.appendChild(el('span', 'banner-sub', sub));
    /* 触发重排以重启动画 */
    void dom.banner.offsetWidth;
    dom.banner.classList.add('is-on');
  }

  function screen() { return currentScreen; }

  return {
    init: init, showScreen: showScreen, syncHUD: syncHUD, renderMenu: renderMenu,
    renderClassSelect: renderClassSelect, renderOffers: renderOffers, renderShop: renderShop,
    renderResult: renderResult, renderReplace: renderReplace,
    toast: toast, banner: banner, hideTip: hideTip, screen: screen, buildCard: buildCard
  };
})();
