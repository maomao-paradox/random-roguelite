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
  let codexTab = 'collectible';
  let rootApp = null;
  const cache = {};

  /* 小窗模式会把 #app 整体搬进 PiP 文档：之后查找 / 新建节点都必须跟着 #app 所在文档走 */
  function rootDoc() {
    return (rootApp && rootApp.ownerDocument) ? rootApp.ownerDocument : document;
  }

  function $(id) { return rootDoc().getElementById(id); }

  function el(tag, cls, text) {
    const e = rootDoc().createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  /* 静态按钮统一走文档级委托：小窗模式把 #app 搬进另一个 document 后，
   * 按钮上的旧监听在部分 Chromium 版本可能不再触发；委托只依赖当前文档，
   * 进入小窗时重新挂一次即可，也不会和旧监听重复执行。 */
  const staticActions = {
    'btn-start': function () { RG.api.gotoClassSelect(); },
    'btn-load-run': function () { RG.api.loadRun(); },
    'btn-preview': function () { RG.api.openPreview('melee'); },
    'btn-preview-close': function () { RG.api.closePreview(); },
    'btn-meta': function () { RG.api.gotoMeta(); },
    'btn-meta-close': function () { RG.api.closeMeta(); },
    'btn-codex-open': function () { RG.api.openCodex(); },
    'btn-codex-close': function () { RG.api.closeCodex(); },
    'btn-result-meta': function () { RG.api.gotoMeta(); },
    'btn-reset-record': function () {
      RG.Save.clear();
      renderMenu();
      toast('战绩已清空，命运碎片、印记、图鉴与禁用列表保留');
    },
    'btn-reroll-class': function () { RG.api.rerollClass(); },
    'btn-confirm-class': function () { RG.api.confirmClass(); },
    'btn-offer-reroll': function () { RG.api.rerollOffers(); },
    'btn-offer-skip': function () { RG.api.skipOffer(); },
    'btn-shop-close': function () { RG.api.closeShop(); },
    'btn-restart': function () { RG.api.gotoClassSelect(true); },
    'btn-to-menu': function () { RG.api.gotoMenu(); },
    'btn-resume': function () { RG.api.resume(); },
    'btn-save-run': function () { RG.api.saveRun(); },
    'btn-pause-restart': function () { RG.api.gotoClassSelect(true); },
    'btn-pause-menu': function () { RG.api.gotoMenu(); },
    'event-back': function () { RG.api.caravanBack(); },
    'event-leave': function () { RG.api.leaveCaravan(); },
    'btn-replace-abandon': function () { RG.api.replaceWith(null); },
    'assembly-confirm': function () { RG.api.confirmAssembly(); },
    'assembly-cancel': function () { RG.api.cancelAssembly(); },
    'assembly-discard': function () { RG.api.discardAssembly(); }
  };

  /* 直接监听 + 文档委托双保险：
   * 浏览器里 document 捕获先执行并标记事件，按钮自身的监听看到标记就跳过；
   * 迷你 DOM 测试工具不派发冒泡，只走按钮自身的监听，保证两种环境都能点。 */
  function bindStaticButtons() {
    Object.keys(staticActions).forEach(function (id) {
      const node = $(id);
      if (!node || node.__rgStaticBound) return;
      node.__rgStaticBound = true;
      node.addEventListener('click', function (ev) {
        if (ev.__rgStaticHandled) return;
        ev.__rgStaticHandled = true;
        staticActions[id]();
      });
    });
  }

  function init() {
    rootApp = document.getElementById('app');
    dom.menu = $('screen-menu');    dom.klass = $('screen-class');
    dom.levelup = $('screen-levelup');
    dom.shop = $('screen-shop');
    dom.route = $('screen-route');
    dom.event = $('screen-event');
    dom.meta = $('screen-meta');
    dom.codex = $('screen-codex');
    dom.result = $('screen-result');
    dom.pause = $('screen-pause');
    dom.replace = $('screen-replace');
    dom.assembly = $('screen-assembly');
    dom.preview = $('screen-preview');
    dom.previewTabs = $('preview-tabs');
    dom.previewSkills = $('preview-skills');
    dom.previewElements = $('preview-elements');
    dom.previewStat = $('preview-stat');
    dom.previewCount = $('preview-count');
    dom.previewDetail = $('preview-detail');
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
    dom.suppressBadge = $('suppress-badge');
    dom.suppressNum = $('suppress-num');
    dom.skillBar = $('skill-bar');
    dom.tip = $('tip');
    dom.toasts = $('toast-stack');
    dom.banner = $('banner');
    dom.recordLine = $('record-line');
    dom.codexProgress = $('codex-progress');
    dom.codexPreviewGrid = $('codex-preview-grid');
    dom.codexBanSummary = $('codex-ban-summary');
    dom.codexTitleCount = $('codex-title-count');
    dom.codexTabs = $('codex-tabs');
    dom.codexGrid = $('codex-grid');
    dom.codexBanLine = $('codex-ban-line');

    /* 静态按钮的点击统一由 bindWindow 在 document 上委托处理（见下） */

    /* 音效开关（常驻右上角，设置写入 localStorage） */
    if (RG.audio) {
      RG.audio.mount($('btn-sound'), function (muted) {
        toast(muted ? '音效已关闭' : '音效已开启');
      });
    }

    bindWindow(window);
    renderMenu();
  }

  /* 小窗里也要能跟随鼠标移动 tooltip（主窗口的 mousemove 收不到小窗事件）；
   * 静态按钮的点击也挂在当前 document 上，进入小窗后重新挂一份。 */
  function bindWindow(host) {
    /* 传 window 或 Document 都归一化到 Document：事件从按钮冒泡到 document 就结束，
     * 若挂在 window 上，target 的 parentNode 链到 document 即断，永远找不到按钮。 */
    const doc = (host && host.document) ? host.document : (host || document);
    if (!doc || doc.__rgUiBound) return;
    doc.__rgUiBound = true;
    doc.addEventListener('mousemove', function (ev) { positionTip(ev.clientX, ev.clientY); });
    doc.addEventListener('click', function (ev) {
      let node = ev.target;
      while (node && node !== doc) {
        if (node.id && staticActions[node.id]) {
          ev.__rgStaticHandled = true;
          staticActions[node.id]();
          return;
        }
        node = node.parentNode;
      }
    }, true);
    bindStaticButtons();
  }

  /* ---------- 屏幕切换 ---------- */
  function showScreen(name) {
    currentScreen = name;
    ['menu', 'klass', 'levelup', 'shop', 'route', 'event', 'meta', 'codex', 'preview', 'result', 'pause', 'replace', 'assembly'].forEach(function (k) {
      if (dom[k]) dom[k].classList.toggle('is-open', k === name);
    });
    dom.hud.classList.toggle('is-on', name === null);
    rootDoc().body.classList.toggle('is-modal', name !== null && name !== 'menu' && name !== 'klass');
    /* 切面板时清掉残留提示，避免小窗里挡住卡牌 / 属性行 */
    if (dom.toasts) dom.toasts.innerHTML = '';
    hideTip();
  }

  function renderDifficultyGrid() {
    const grid = $('difficulty-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const current = (RG.game && RG.game.difficultyId) || 'normal';
    (RG.DIFFICULTIES || []).forEach(function (d) {
      const btn = el('button', 'difficulty-card' + (d.id === current ? ' is-on' : ''));
      btn.type = 'button';
      btn.dataset.diff = d.id;
      btn.setAttribute('aria-pressed', d.id === current ? 'true' : 'false');
      btn.title = d.desc || d.name;
      btn.style.setProperty('--d', d.color);
      btn.appendChild(el('span', 'difficulty-name', d.name));
      btn.appendChild(el('span', 'difficulty-meta', d.baseCount + ' 怪 · ×' + d.statMult));
      btn.addEventListener('click', function () {
        RG.api.chooseDifficulty(d.id);
      });
      grid.appendChild(btn);
    });
  }

  function renderModeGrid() {
    const grid = $('mode-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const current = (RG.game && RG.game.modeId) || 'standard';
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    const modes = [
      { id: 'standard', name: en ? 'Standard' : '标准模式', desc: en ? 'Normal run rules.' : '按常规规则开始。', color: '#A8B0BD' },
      { id: 'beyond_life_death', name: en ? 'Beyond Life and Death' : '超越生死', desc: en ? 'Start with Beyond Life and Death; all Curse effects are reversed.' : '携带「超越生死」开局，只持有此藏品并翻转全部诅咒效果。', color: RG.PAL.legend }
    ];
    modes.forEach(function (mode) {
      const btn = el('button', 'mode-card' + (mode.id === current ? ' is-on' : ''));
      btn.type = 'button';
      btn.dataset.mode = mode.id;
      btn.setAttribute('aria-pressed', mode.id === current ? 'true' : 'false');
      btn.style.setProperty('--d', mode.color);
      btn.appendChild(el('span', 'mode-name', mode.name));
      btn.appendChild(el('span', 'mode-desc', mode.desc));
      btn.addEventListener('click', function () { RG.api.chooseMode(mode.id); });
      grid.appendChild(btn);
    });
  }

  function renderMenu() {
    hideTip();
    renderDifficultyGrid();
    renderModeGrid();
    const rec = RG.Save.load();
    const owned = Object.keys(rec.unlocked || {}).length;
    const meta = '命运碎片 ' + (rec.shards || 0) + ' · 印记 ' + owned + '/' + RG.SIGILS.length;
    if (!rec.runs) {
      dom.recordLine.textContent = '尚无记录 · ' + meta;
    } else {
      dom.recordLine.textContent = '最高波次 ' + rec.bestWave + ' · 最高等级 ' + rec.bestLevel +
        ' · 累计击杀 ' + rec.totalKills + ' · ' + meta;
    }
    const loadBtn = $('btn-load-run');
    if (loadBtn) {
      const hasRun = !!(RG.Save && RG.Save.hasRun && RG.Save.hasRun());
      loadBtn.disabled = !hasRun;
      loadBtn.textContent = hasRun ? '读取存档' : '暂无存档';
    }
    renderCodexPreview();
  }

  /* ---------- 首页角色技能预览：3 职业 + 6 Boss 技能演示 ---------- */
  function renderPreview() {
    const g = RG.game;
    const pv = g && g.preview;
    const p = g && g.player;
    if (!pv || !p || !dom.previewTabs) return;
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    const t = (RG.i18n && RG.i18n.t) ? RG.i18n.t : function (s) { return s; };

    /* 标签：职业在前，Boss 在后（虚线菱形标记区分） */
    dom.previewTabs.innerHTML = '';
    function addTab(key, label, tone, title, isBoss) {
      const tab = el('button', 'preview-tab' + (isBoss ? ' is-boss' : '') +
        (key === pv.sourceKey ? ' is-on' : ''), label);
      tab.type = 'button';
      tab.dataset.cls = key;
      tab.style.setProperty('--tone', tone);
      tab.setAttribute('aria-pressed', key === pv.sourceKey ? 'true' : 'false');
      tab.title = title;
      tab.addEventListener('click', function () { RG.api.previewClass(key); });
      dom.previewTabs.appendChild(tab);
    }
    Object.keys(RG.CLASSES).forEach(function (id) {
      const cls = RG.CLASSES[id];
      addTab(id, cls.role || cls.name, cls.color, cls.desc, false);
    });
    Object.keys(RG.BOSSES).forEach(function (id) {
      const b = RG.BOSSES[id];
      addTab('boss:' + id, t(b.name), b.color, t(b.title), true);
    });

    const st = pv.stats || {};
    const diff = pv.diffName || (en ? 'Normal' : '普通');
    const dummyCount = pv.dummies ? pv.dummies.length : 0;
    if (pv.bossId) {
      const b = RG.BOSSES[pv.bossId];
      setText(dom.previewStat, en
        ? t(b.name) + ' · ' + b.skillIds.length + ' skills · ' + dummyCount + ' Slime dummies' +
          ' · HP ' + (st.hp || 0) + ' · ATK ' + (st.atk || 0) + ' · DEF ' + (st.defense || 0) + ' · Move Speed ' + (st.speed || 0)
        : t(b.name) + ' · ' + b.skillIds.length + ' 个技能 · ' + dummyCount + ' 只史莱姆靶子' +
          ' · HP ' + (st.hp || 0) + ' · ATK ' + (st.atk || 0) + ' · DEF ' + (st.defense || 0) + ' · 移速 ' + (st.speed || 0));
    } else {
      setText(dom.previewStat, en
        ? 'Wave 1 · ' + diff + ' Slime ×' + dummyCount +
          ' · HP ' + (st.hp || 0) + ' · ATK ' + (st.atk || 0) + ' · DEF ' + (st.defense || 0) + ' · Move Speed ' + (st.speed || 0)
        : '第 1 波 · ' + diff + '史莱姆 ×' + dummyCount +
          ' · HP ' + (st.hp || 0) + ' · ATK ' + (st.atk || 0) + ' · DEF ' + (st.defense || 0) + ' · 移速 ' + (st.speed || 0));
    }
    setText(dom.previewCount, (en ? 'Slimes ' : '史莱姆 ') + dummyCount + ' / ' + dummyCount);

    dom.previewSkills.innerHTML = '';
    const cards = [];
    function renderAffinityOptions(def) {
      if (!dom.previewElements) return;
      dom.previewElements.innerHTML = '';
      if (!def || def.type !== 'active') return;
      const current = pv.elementId || 'physical';
      const names = en
        ? { physical: 'None', fire: 'Fire', frost: 'Frost', lightning: 'Lightning', poison: 'Poison', wind: 'Wind', curse: 'Curse' }
        : { physical: '无派系', fire: '火', frost: '冰', lightning: '雷', poison: '毒', wind: '风', curse: '咒' };
      dom.previewElements.appendChild(el('span', 'preview-element-label', en ? 'Affinity' : '元素派系'));
      ['physical'].concat(RG.ELEMENT_AFFINITY_ORDER).forEach(function (id) {
        const element = RG.ELEMENTS[id];
        const option = el('button', 'preview-element' + (id === current ? ' is-on' : ''),
          (element ? element.icon : '—') + ' ' + names[id]);
        option.type = 'button';
        option.dataset.element = id;
        option.style.setProperty('--tone', element ? element.color : 'var(--sub)');
        option.setAttribute('aria-pressed', id === current ? 'true' : 'false');
        option.addEventListener('click', function () {
          RG.api.previewAffinity(id === 'physical' ? null : id);
          renderPreview();
        });
        dom.previewElements.appendChild(option);
      });
    }
    function clearDetail() {
      setText(dom.previewDetail, '');
      if (dom.previewElements) dom.previewElements.innerHTML = '';
    }
    function select(id, def) {
      cards.forEach(function (triple) {
        triple[0].classList.toggle('is-on', triple[1] === id);
        triple[0].setAttribute('aria-pressed', triple[1] === id ? 'true' : 'false');
        if (triple[1] === id) setText(dom.previewDetail, triple[2]);
      });
      renderAffinityOptions(def);
    }

    if (pv.bossId) {
      /* Boss 技能卡：点击立即重建临时施法者并演示该技能 */
      const boss = RG.BOSSES[pv.bossId];
      boss.skillIds.forEach(function (sid) {
        const sk = boss.skills[sid];
        if (!sk) return;
        const card = el('button', 'preview-skill');
        card.type = 'button';
        card.dataset.skill = sid;
        card.dataset.bossSkill = sid;
        card.style.setProperty('--r', boss.color);
        card.setAttribute('aria-pressed', 'false');
        card.title = t(boss.name) + ' · ' + t(sk.label);
        const icon = el('span', 'preview-skill-icon', t(boss.name).charAt(0));
        const name = el('span', 'preview-skill-name', t(sk.label));
        const meta = el('span', 'preview-skill-meta',
          (en ? 'Tell ' : '预警 ') + (sk.telegraph || 0) + 's · CD ' + (sk.cd || 0) + 's');
        card.appendChild(icon);
        card.appendChild(name);
        card.appendChild(meta);
        const detail = (en ? 'Boss · ' : '首领 · ') + t(boss.name) + ' · ' + t(sk.label) +
          ' · ' + (en ? 'Tell ' : '预警 ') + (sk.telegraph || 0) + 's · CD ' + (sk.cd || 0) + 's' +
          (sk.radius ? ' · ' + (en ? 'Radius ' : '范围 ') + sk.radius : '') +
          (sk.mult ? ' · ' + (en ? 'Power ' : '倍率 ') + sk.mult : '') +
          (en ? ': click to demo' : '：点击演示');
        card.addEventListener('click', function () {
          RG.api.previewBossSkill(pv.bossId, sid);
          select(sid);
        });
        dom.previewSkills.appendChild(card);
        cards.push([card, sid, detail]);
      });
      const wanted = (pv.selectedSkill && boss.skills[pv.selectedSkill]) ? pv.selectedSkill : boss.skillIds[0];
      if (wanted) select(wanted, null);
      else clearDetail();
      return;
    }

    const skills = RG.SKILLS.filter(function (s) { return s.cls === pv.classId; });
    skills.forEach(function (def) {
      const rarity = (RG.RARITY[def.rarity] || RG.RARITY.common);
      const card = el('button', 'preview-skill' + (def.type === 'passive' ? ' is-passive' : ''));
      card.type = 'button';
      card.dataset.skill = def.id;
      card.style.setProperty('--r', rarity.color);
      card.setAttribute('aria-pressed', 'false');
      card.title = def.name + '：' + def.desc;
      const icon = el('span', 'preview-skill-icon', def.icon || '?');
      const name = el('span', 'preview-skill-name', def.name);
      const meta = el('span', 'preview-skill-meta',
        def.type === 'passive' ? '被动 · ' + def.tag : (def.cost + ' ' + p.resource.name + ' · CD ' + def.cd + 's'));
      card.appendChild(icon);
      card.appendChild(name);
      card.appendChild(meta);
      const kind = def.type === 'passive' ? (en ? 'Passive' : '被动') : (en ? 'Active' : '主动');
      const tail = def.type === 'passive' ? '' : (' · ' + def.cost + ' ' + p.resource.name + ' · CD ' + def.cd + 's');
      const detail = kind + ' · ' + def.name + tail + (en ? ': ' : '：') + def.desc;
      card.addEventListener('click', function () {
        if (def.type === 'active') RG.api.previewSkill(def.id);
        else RG.api.previewPickSkill(def.id);
        select(def.id, def);
      });
      dom.previewSkills.appendChild(card);
      cards.push([card, def.id, detail]);
    });

    const wanted = skills.filter(function (s) { return s.id === pv.selectedSkill; })[0] ||
      skills.filter(function (s) { return s.type === 'active'; })[0] || skills[0];
    if (wanted) select(wanted.id, wanted);
    else clearDetail();
  }

  function syncPreview(gameArg) {
    const g = gameArg || RG.game;
    const pv = g && g.preview;
    if (!pv || !dom.previewCount) return;
    /* 临时 Boss 施法者是技能来源，不计入史莱姆靶子存活数 */
    const alive = (g.enemies || []).filter(function (e) { return !e.dead && !e.previewCaster; }).length;
    setText(dom.previewCount, '史莱姆 ' + alive + ' / ' + (pv.dummies ? pv.dummies.length : 0));
  }
  /* ---------- 图鉴：主菜单预览 ---------- */
  function codexList(kind) {
    return kind === 'curse' ? RG.CURSES : RG.COLLECTIBLES;
  }

  function codexKey(kind) {
    return kind === 'curse' ? 'curses' : 'collectibles';
  }

  function codexColor(kind, item) {
    return kind === 'curse' ? RG.PAL.curseEdge : (RG.RARITY[item.rarity] || RG.RARITY.common).color;
  }

  function codexCardData(kind, item) {
    return RG.reward.cardFrom(kind, item, { player: null });
  }

  function codexCounts(rec, kind) {
    const list = codexList(kind);
    const key = codexKey(kind);
    return {
      total: list.length,
      unlocked: list.filter(function (item) { return !!rec.codex[key][item.id]; }).length
    };
  }

  function renderAssembly(game) {
      const ctx = game.pendingAssembly;
      if (!ctx) return;
      const p = game.player;
      setText($('assembly-title'), ctx.pandora ? '潘多拉卷轴' : '技能卷轴拼装');
      if (ctx.targetType === 'passive') setText($('assembly-title'), ctx.pandora ? '潘多拉被动卷轴' : '被动技能卷轴');
      setText($('assembly-note'), ctx.targetSlot >= 0 ? '重铸：每个词条池保留一个原技能词条继承位' : '逐池随机三选一；选择后不可反悔');

      const slotList = $('assembly-slot-list');
      slotList.innerHTML = '';
      if (ctx.targetType === 'passive') {
        if (!p.passives || p.passives.length === 0) {
          const empty = el('button', 'assembly-slot is-empty' + (ctx.targetSlot < 0 ? ' is-selected' : ''),
            '新建被动槽');
          empty.addEventListener('click', function () {
            ctx.targetSlot = -1;
            ctx.target = null;
            ctx.selections = {};
            ctx.candidates = {};
            RG.Assembly.PASSIVE_POOLS.forEach(function (pool) {
              ctx.candidates[pool.id] = RG.Assembly.makePassiveCandidates(null, pool.id);
            });
            ctx.choiceIndex = 0;
            ctx.stage = 'choice';
            ctx.poolOrder = U.shuffle(RG.Assembly.PASSIVE_POOLS.map(function (pool) { return pool.id; }));
            renderAssembly(game);
          });
          slotList.appendChild(empty);
        } else {
          p.passives.forEach(function (def, i) {
            const slot = el('button', 'assembly-slot' + (ctx.targetSlot === i ? ' is-selected' : ''),
              '被动槽 · ' + def.name + (def.reforged ? ' [重铸]' : ''));
            slot.addEventListener('click', function () {
              ctx.targetSlot = i;
              ctx.target = { def: def };
              ctx.candidates = {};
              RG.Assembly.PASSIVE_POOLS.forEach(function (pool) {
                ctx.candidates[pool.id] = RG.Assembly.makePassiveCandidates(def, pool.id);
              });
              ctx.selections = {};
              ctx.choiceIndex = 0;
              ctx.stage = 'choice';
              ctx.poolOrder = U.shuffle(RG.Assembly.PASSIVE_POOLS.map(function (pool) { return pool.id; }));
              renderAssembly(game);
            });
            slotList.appendChild(slot);
          });
        }
      } else {
      if (p.skills.length < 3) {
        const empty = el('button', 'assembly-slot is-empty' + (ctx.targetSlot < 0 ? ' is-selected' : ''), '新建技能槽');
        empty.addEventListener('click', function () {
          ctx.targetSlot = -1;
          ctx.target = null;
          ctx.selections = {};
          ctx.candidates = {};
          RG.Assembly.POOLS.forEach(function (pool) {
            ctx.candidates[pool.id] = RG.Assembly.makeCandidates(null, pool.id);
          });
          ctx.candidates && Object.keys(ctx.candidates).forEach(function (pool) {
            ctx.selections[pool] = ctx.candidates[pool][0];
          });
          renderAssembly(game);
        });
        slotList.appendChild(empty);
      }
      p.skills.forEach(function (s, i) {
        const slot = el('button', 'assembly-slot' + (ctx.targetSlot === i ? ' is-selected' : ''),
          (['J', 'K', 'L'][i] || '') + ' ' + s.def.name + (s.def.reforged ? ' [重铸]' : ''));
        slot.addEventListener('click', function () {
          ctx.targetSlot = i;
          ctx.target = s;
          ctx.candidates = {};
          RG.Assembly.POOLS.forEach(function (pool) { ctx.candidates[pool.id] = RG.Assembly.makeCandidates(s.def, pool.id); });
          ctx.selections = {};
          ctx.choiceIndex = 0;
          ctx.stage = 'choice';
          ctx.poolOrder = U.shuffle(RG.Assembly.POOLS.map(function (pool) { return pool.id; }));
          renderAssembly(game);
        });
        slotList.appendChild(slot);
      });
      }

      if (!ctx.candidates) ctx.candidates = {};
      const pools = ctx.targetType === 'passive' ? RG.Assembly.PASSIVE_POOLS : RG.Assembly.POOLS;
      pools.forEach(function (pool) {
        if (!ctx.candidates[pool.id]) {
          ctx.candidates[pool.id] = ctx.targetType === 'passive'
            ? RG.Assembly.makePassiveCandidates(ctx.target && ctx.target.def, pool.id)
            : RG.Assembly.makeCandidates(ctx.target && ctx.target.def, pool.id);
        }
      });

      const poolsNode = $('assembly-pools');
      poolsNode.innerHTML = '';
      if (ctx.stage === 'choice') {
          const poolId = ctx.poolOrder[ctx.choiceIndex];
          const pool = pools.filter(function (p) { return p.id === poolId; })[0] ||
            (poolId === 'start_event' ? { id: poolId, name: '开始事件', icon: '始' } :
             poolId === 'end_event' ? { id: poolId, name: '结束事件', icon: '终' } : null);
          if (!pool) {
            ctx.choiceIndex = ctx.poolOrder.length;
            ctx.stage = ctx.target ? 'choice_done' : 'name';
            return;
          }
          setText($('assembly-note'), '第 ' + (ctx.choiceIndex + 1) + ' / ' + ctx.poolOrder.length + ' 类型 · ' + pool.name);
          const box = el('section', 'assembly-pool');
          box.appendChild(el('h5', '', pool.icon + ' ' + pool.name));
          const options = el('div', 'assembly-options');
          ctx.candidates[poolId].forEach(function (candidate) {
            const option = el('button', 'assembly-option',
              candidate.name + (candidate.inherited ? ' · 原词条继承' : '') + ' · ' + (RG.RARITY[candidate.rarity].label || candidate.rarity));
            option.dataset.rarity = candidate.rarity;
            option.addEventListener('click', function () {
              RG.api.chooseAssemblyCandidate(poolId, candidate.id);
            });
            options.appendChild(option);
          });
          box.appendChild(options);
          poolsNode.appendChild(box);
          poolsNode.appendChild(el('p', 'assembly-selected-count', '已选词条：' + ctx.choiceIndex + ' / ' + ctx.poolOrder.length));
      } else if (ctx.stage === 'name') {
          setText($('assembly-note'), ctx.pandora ? '潘多拉成品已生成，请输入技能名称' : '全部词条已选择，请输入新技能名称');
          const nameBox = el('div', 'assembly-pool');
          nameBox.appendChild(el('h5', '', '技能名称'));
          const input = rootDoc().createElement('input');
          input.className = 'assembly-name-input';
          input.maxLength = 16;
          input.placeholder = '最多 16 个字符';
          input.value = ctx.name || '';
          input.addEventListener('input', function () { ctx.name = input.value; });
          nameBox.appendChild(input);
          poolsNode.appendChild(nameBox);
      } else if (ctx.stage === 'choice_done') {
          poolsNode.appendChild(el('p', 'assembly-selected-count', '重铸选择已完成'));
      }

      let preview;
      if (ctx.targetType === 'passive') {
        preview = ctx.generated || RG.Assembly.buildPassiveInstance(ctx.selections, ctx.pandora);
      } else {
        const base = ctx.target ? ctx.target.def : ctx.baseDef;
        preview = RG.Assembly.buildInstance(base, ctx.selections, ctx.pandora);
      }
      const card = $('assembly-preview-card');
      card.innerHTML = '';
      card.appendChild(el('strong', '', preview.def.name + (ctx.target ? ' [重铸]' : '')));
      card.appendChild(el('p', '', preview.def.desc || '由基础技能与词条组合'));
      const affixes = el('div', 'assembly-affix-list');
      Object.keys(preview.def.affixes).forEach(function (pool) {
        const c = preview.def.affixes[pool];
        const poolDef = pools.filter(function (p) { return p.id === pool; })[0];
        affixes.appendChild(el('span', 'assembly-affix', (poolDef ? poolDef.name : pool) + ' · ' + c.id));
      });
      card.appendChild(affixes);
      if (preview.def.derived) {
        card.appendChild(el('p', '', '高级词条 ' + preview.def.derived.rareCount +
          ' · 伤害 ×' + preview.def.derived.damageScale.toFixed(2) +
          ' · 冷却 ×' + preview.def.derived.cooldownScale.toFixed(2) +
          ' · 消耗 ×' + preview.def.derived.costScale.toFixed(2)));
      }
      setText($('assembly-budget'), '强度预算：' + preview.def.budget + ' / 100');
  }

  function renderCodexPreview() {
    if (!dom.codexPreviewGrid) return;
    const rec = RG.Save.load();
    const col = codexCounts(rec, 'collectible');
    const cur = codexCounts(rec, 'curse');
    setText(dom.codexProgress, '藏品 ' + col.unlocked + ' / ' + col.total + ' · 诅咒 ' + cur.unlocked + ' / ' + cur.total);
    const bans = rec.banned || { collectibles: [], curses: [] };
    setText(dom.codexBanSummary, '禁用 ' + bans.collectibles.length + ' / 3 · ' + bans.curses.length + ' / 3');

    dom.codexPreviewGrid.innerHTML = '';
    [['collectible', '藏品'], ['curse', '诅咒']].forEach(function (pair) {
      const kind = pair[0];
      const key = codexKey(kind);
      const list = codexList(kind);
      const unlocked = list.filter(function (item) { return !!rec.codex[key][item.id]; });
      const locked = list.filter(function (item) { return !rec.codex[key][item.id]; });
      const ordered = unlocked.concat(locked);
      const row = el('div', 'codex-mini-row');
      row.appendChild(el('span', 'codex-mini-label', pair[1]));
      const strip = el('div', 'codex-mini-grid');
      ordered.slice(0, 6).forEach(function (item) {
        const isUnlocked = !!rec.codex[key][item.id];
        const isBanned = bans[key].indexOf(item.id) >= 0;
        const chip = el('span', 'codex-mini' + (isUnlocked ? '' : ' is-locked') + (isBanned ? ' is-banned' : ''));
        chip.textContent = isUnlocked ? (item.icon || '?') : '?';
        chip.title = isUnlocked ? item.name : '未解锁';
        chip.setAttribute('role', 'button');
        chip.setAttribute('tabindex', '0');
        if (isUnlocked) {
          chip.style.setProperty('--r', codexColor(kind, item));
          bindTip(chip, codexCardData(kind, item));
        }
        chip.addEventListener('click', function () { RG.api.openCodex(); });
        chip.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); RG.api.openCodex(); }
        });
        strip.appendChild(chip);
      });
      row.appendChild(strip);
      dom.codexPreviewGrid.appendChild(row);
    });
  }

  /* ---------- 图鉴：完整面板 ---------- */
  function renderCodex(tab) {
    hideTip();
    if (!dom.codexGrid) return;
    if (tab) codexTab = tab;
    const rec = RG.Save.load();
    const bans = rec.banned || { collectibles: [], curses: [] };
    const col = codexCounts(rec, 'collectible');
    const cur = codexCounts(rec, 'curse');
    setText(dom.codexTitleCount, '已解锁 ' + col.unlocked + ' / ' + col.total + ' · ' + cur.unlocked + ' / ' + cur.total);
    setText(dom.codexBanLine, '禁用藏品 ' + bans.collectibles.length + ' / 3 · 禁用诅咒 ' + bans.curses.length + ' / 3');

    if (dom.codexTabs) {
      dom.codexTabs.innerHTML = '';
      [['collectible', '藏品', col], ['curse', '诅咒', cur]].forEach(function (pair) {
        const kind = pair[0];
        const btn = el('button', 'codex-tab' + (codexTab === kind ? ' is-on' : ''));
        btn.type = 'button';
        btn.dataset.kind = kind;
        btn.textContent = pair[1] + ' ' + pair[2].unlocked + ' / ' + pair[2].total;
        btn.addEventListener('click', function () { renderCodex(kind); });
        dom.codexTabs.appendChild(btn);
      });
    }

    const kind = codexTab;
    const key = codexKey(kind);
    const list = codexList(kind);
    const unlocked = list.filter(function (item) { return !!rec.codex[key][item.id]; });
    const locked = list.filter(function (item) { return !rec.codex[key][item.id]; });
    const ordered = unlocked.concat(locked);

    dom.codexGrid.innerHTML = '';
    ordered.forEach(function (item) {
      dom.codexGrid.appendChild(codexItemCard(kind, item, !!rec.codex[key][item.id], bans[key].indexOf(item.id) >= 0));
    });
  }

  function codexItemCard(kind, item, unlocked, banned) {
    const card = el('div', 'codex-card' + (unlocked ? '' : ' is-locked') + (banned ? ' is-banned' : ''));
    card.style.setProperty('--r', codexColor(kind, item));
    card.dataset.kind = kind;
    card.dataset.id = item.id;

    if (!unlocked) {
      card.appendChild(el('span', 'codex-icon is-locked', '?'));
      const body = el('div', 'codex-body');
      body.appendChild(el('h3', 'codex-name', '未解锁'));
      body.appendChild(el('p', 'codex-meta', kind === 'curse' ? '诅咒 · 未知' : '藏品 · 未知'));
      body.appendChild(el('p', 'codex-locked-note', '在任意一局中获得后解锁；未解锁不显示参数，也不能禁用'));
      card.appendChild(body);
      card.title = '未解锁：在任意一局中获得后开放查看与禁用';
      card.addEventListener('click', function () {
        toast('尚未解锁：在任意一局中获得后开放查看与禁用');
      });
      return card;
    }

    const data = codexCardData(kind, item);
    card.dataset.rarity = kind === 'curse' ? 'curse' : item.rarity;
    card.appendChild(el('span', 'codex-icon', item.icon || '?'));
    const body = el('div', 'codex-body');
    body.appendChild(el('h3', 'codex-name', data.name));
    body.appendChild(el('p', 'codex-meta', data.meta));
    const lines = el('ul', 'codex-lines');
    data.lines.forEach(function (l) {
      const sign = l.sign === false ? '' : (l.positive ? '+ ' : '− ');
      lines.appendChild(el('li', l.tone === 'muted' ? 'mute' : (l.positive ? 'pos' : 'neg'), sign + l.text));
    });
    body.appendChild(lines);
    card.appendChild(body);

    const foot = el('div', 'codex-foot');
    foot.appendChild(el('span', 'codex-state' + (banned ? ' is-banned' : ''), banned ? '已禁用 · 不进入随机池' : '已解锁'));
    const btn = el('button', 'codex-ban-btn' + (banned ? ' is-on' : ''), banned ? '取消禁用' : '禁用');
    btn.type = 'button';
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      RG.api.toggleCodexBan(kind, item.id);
    });
    foot.appendChild(btn);
    card.appendChild(foot);

    bindTip(card, data);
    return card;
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

    const sigNode = $('class-sigil');
    if (sigNode) {
      const rec = RG.Save.load();
      const sig = rec.sigil ? RG.SIGILS.filter(function (s) { return s.id === rec.sigil; })[0] : null;
      const en = !!(RG.i18n && RG.i18n.lang === 'en');
      sigNode.textContent = sig
        ? (en ? 'Run Sigil: ' : '本局印记：') + sig.icon + ' ' + sig.name + ' · ' + sig.desc
        : (en ? 'Run Sigil: None (unlock in the Hall of Fate)' : '本局印记：未装备（可在命运殿堂解锁）');
      sigNode.classList.toggle('is-on', !!sig);
    }
  }

  /* ---------- 技能条 ---------- */
  function renderSkillBar(game) {
    const p = game.player;
    if (!p) return;
    const keys = ['J', 'K', 'L'];
    const sig = p.skills.map(function (s) { return s.def.id + ':' + (s.lv || 1); }).join(',');
    if (dom.skillBar.dataset.sig !== sig) {
      dom.skillBar.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        const s = p.skills[i];
        const slot = el('div', 'skill-slot' + (s ? '' : ' is-empty'));
        slot.dataset.slot = String(i);
        slot.appendChild(el('span', 'skill-key', keys[i]));
        if (s) {
          slot.appendChild(el('span', 'skill-icon', s.def.icon));
          slot.appendChild(el('span', 'skill-name', s.def.name + (s.def.reforged ? ' [重铸]' : '')));
          slot.appendChild(el('span', 'skill-lv', 'Lv.' + (s.lv || 1)));
          const mask = el('div', 'skill-cd');
          slot.appendChild(mask);
          slot.dataset.mask = '1';
          slot.addEventListener('click', function () { RG.api.castSkill(i); });
        }
        dom.skillBar.appendChild(slot);
      }
      dom.skillBar.dataset.sig = sig;
    }
    const slots = dom.skillBar.children;
    for (let i = 0; i < slots.length; i++) {
      const s = p.skills[i];
      if (!s) continue;
      const mask = slots[i].querySelector('.skill-cd');
      if (!mask) continue;
      const total = s.cdMax || RG.skill.cooldown(p, s.def) || 1;
      const ratio = U.clamp(s.timer / total, 0, 1);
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
    const affinityId = p.elementAffinity && p.elementAffinity.id;
    const sig = p.collectibles.map(function (c) { return c.id; }).join(',') + '#' + p.curseStacks + '#' + (affinityId || '');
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
      if (affinityId && RG.ELEMENTS[affinityId]) {
        const affinityChip = el('span', 'collect-chip element-affinity-chip', RG.ELEMENTS[affinityId].icon);
        affinityChip.style.setProperty('--r', RG.ELEMENTS[affinityId].color);
        dom.collectStrip.appendChild(affinityChip);
      }
      dom.curseBadge.classList.toggle('is-on', p.curseStacks > 0);
      setText(dom.curseNum, '×' + p.curseStacks);
      dom.curseBadge.title = p.curseStacks
        ? '诅咒侵蚀：' + curseBurdenText(p) + (p.flags.curseBless
          ? '（反转后每层受伤 -2% / 回复 +2%）'
          : '（每层受伤 +2% / 回复 -2%）')
        : '暂无诅咒';
    }
    if (affinityId && RG.ELEMENTS[affinityId]) {
      const affinityChip = dom.collectStrip.querySelector('.element-affinity-chip');
      if (affinityChip) {
        const name = RG.ELEMENTS[affinityId].name;
        const wind = affinityId === 'wind' && p.elementWind && p.elementWind.timer > 0
          ? ' · ' + p.elementWind.timer.toFixed(1) + 's'
          : '';
        affinityChip.title = (RG.i18n ? RG.i18n.t('持有派系') : '持有派系') + '：' + name + wind;
      }
    }

    /* 重装统领的重力压制：HUD 常驻倒计时，避免只靠一次 toast 错过 */
    const suppress = (p.suppress && p.suppress.timer > 0) ? p.suppress : null;
    if (dom.suppressBadge) {
      dom.suppressBadge.classList.toggle('is-on', !!suppress);
      if (suppress) {
        setText(dom.suppressNum, suppress.timer.toFixed(1) + 's');
        dom.suppressBadge.title = '重力压制：攻速 -' + pct(suppress.attackSpeedPct || 0) +
          ' / 移速 -' + pct(suppress.moveSpeedPct || 0) +
          ' / 暴击 -' + pct(suppress.critFlat || 0) +
          '（' + (suppress.source || '重装统领') + '）';
      } else {
        dom.suppressBadge.title = '未被重力压制';
      }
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
      note.textContent = '诅咒层数 ' + p.curseStacks + ' · 堕落精英已进入刷新池 · ' + curseBurdenText(p);
    } else if (!p.skills.length) {
      note.textContent = '开局只有普攻 · 升级三选一只出属性与技能，藏品 / 诅咒来自波间事件';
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
      const crack = rootDoc().createElementNS('http://www.w3.org/2000/svg', 'svg');
      crack.setAttribute('class', 'card-crack');
      crack.setAttribute('viewBox', '0 0 100 100');
      crack.setAttribute('preserveAspectRatio', 'none');
      const path = rootDoc().createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M10 0 L38 34 L26 52 L58 66 L44 100');
      path.setAttribute('stroke', '#7F1D1D');
      path.setAttribute('stroke-width', '1.2');
      path.setAttribute('fill', 'none');
      crack.appendChild(path);
      node.appendChild(crack);
      node.appendChild(skullBadge());
    }

    const head = el('div', 'card-head');
    if (card.guaranteedSkill) head.appendChild(el('span', 'card-guarantee-tag', '保底'));
    head.appendChild(el('span', 'card-rarity', isCurse ? '诅咒' : RG.RARITY[card.rarity].label));
    if (card.kind === 'skill' && card.element) {
      const ele = RG.ELEMENTS[card.element];
      if (ele) {
        const badge = el('span', 'card-element', card.element === 'physical' ? '物理' : ele.icon + '元素');
        badge.style.setProperty('--el', ele.color);
        head.appendChild(badge);
      }
    }
    head.appendChild(el('span', 'card-icon', card.icon));
    node.appendChild(head);

    node.appendChild(el('h3', 'card-name', card.name));
    node.appendChild(el('p', 'card-meta', card.meta));

    const lines = el('ul', 'card-lines');
    card.lines.forEach(function (l) {
      const sign = l.sign === false ? '' : (l.positive ? '+ ' : '− ');
      lines.appendChild(el('li', l.tone === 'muted' ? 'mute' : (l.positive ? 'pos' : 'neg'), sign + l.text));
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
    const svg = rootDoc().createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'card-skull');
    svg.setAttribute('viewBox', '0 0 24 24');
    const p1 = rootDoc().createElementNS('http://www.w3.org/2000/svg', 'path');
    p1.setAttribute('d', 'M12 2c-4.4 0-7 2.8-7 6.4 0 2 1 3.2 2.4 4v3.2c0 .8.6 1.4 1.4 1.4h1.4v3.6c0 .6.4 1 1 1h3.4c.6 0 1-.4 1-1v-3.6h1.4c.8 0 1.4-.6 1.4-1.4v-3.2c1.4-.8 2.4-2 2.4-4C19 4.8 16.4 2 12 2z');
    p1.setAttribute('fill', '#7F1D1D');
    svg.appendChild(p1);
    const e1 = rootDoc().createElementNS('http://www.w3.org/2000/svg', 'circle');
    e1.setAttribute('cx', '9.4'); e1.setAttribute('cy', '9'); e1.setAttribute('r', '1.7'); e1.setAttribute('fill', '#0F1115');
    const e2 = rootDoc().createElementNS('http://www.w3.org/2000/svg', 'circle');
    e2.setAttribute('cx', '14.6'); e2.setAttribute('cy', '9'); e2.setAttribute('r', '1.7'); e2.setAttribute('fill', '#0F1115');
    svg.appendChild(e1); svg.appendChild(e2);
    return svg;
  }

  /* ---------- 暂停：完整角色面板 ---------- */
  function resNameOf(def) {
    const cls = RG.CLASSES[def.cls];
    return (cls && cls.resource && cls.resource.name) || '资源';
  }

  function pct(v) { return Math.round((v || 0) * 100) + '%'; }
  function pct1(v) { return (Math.round((v || 0) * 1000) / 10) + '%'; }
  function curseBurdenText(p) {
    const taken = p.flags.curseDamageTaken - 1;
    const healing = p.flags.healingReceived - 1;
    return '受伤 ' + (taken >= 0 ? '+' : '-') + pct(Math.abs(taken)) +
      ' / 回复 ' + (healing >= 0 ? '+' : '-') + pct(Math.abs(healing));
  }
  function regenText(p) {
    const parts = [];
    const healing = p.flags && typeof p.flags.healingReceived === 'number' ? p.flags.healingReceived : 1;
    /* 正向再生显示减疗后的实际值；负向流失不受减疗影响，仍显示原值 */
    if (p.stats.regen > 0) parts.push('固定+' + (Math.round(p.stats.regen * healing * 10) / 10));
    if (p.stats.regenPct > 0) parts.push('百分比+' + pct1(p.stats.regenPct * healing));
    if (p.stats.regenPct < 0) parts.push('百分比-' + pct1(-p.stats.regenPct));
    return parts.length ? parts.join(' · ') : '0';
  }
  /* 技能等级按槽位独立：J / K / L 依次显示，避免被误读成全局等级 */
  function skillLvText(p) {
    if (!p.skills || !p.skills.length) return '—';
    return p.skills.map(function (s) { return 'Lv.' + (s.lv || 1); }).join(' / ');
  }

  function renderPause(game) {
    const p = game.player;
    if (!p) return;

    const sum = $('pause-summary');
    if (sum) {
      sum.textContent = p.cls.name + ' · Lv.' + p.level + ' · 第 ' + game.wave + ' 波 · 击杀 ' + game.kills +
        ' · 金币 ' + Math.floor(p.gold);
    }

    /* 属性 */
    const grid = $('pause-stats');
    if (grid) {
      grid.innerHTML = '';
      const rows = [
        ['生命', Math.ceil(Math.max(0, p.stats.hp)) + ' / ' + Math.round(p.stats.maxHp), ''],
        [p.resource.name, Math.floor(p.resource.cur) + ' / ' + Math.round(p.resource.max), ''],
        ['攻击力', Math.round(p.stats.atk * 10) / 10, ''],
        ['攻击加成', pct(p.stats.atkPct || 0), ''],
        ['防御力', Math.round(p.stats.defense), ''],
        ['攻速', p.stats.atkSpeed.toFixed(2) + ' 次/秒', ''],
        ['冷却缩减', pct(p.stats.cdr), ''],
        ['技能等级', skillLvText(p), ''],
        ['暴击率', pct(p.stats.crit), ''],
        ['暴击伤害', '×' + p.stats.critDmg.toFixed(2), ''],
        ['射程', Math.round(p.stats.range) + ' px', ''],
        ['移速', Math.round(p.stats.moveSpeed) + ' px/s', ''],
        ['生命加成', pct(p.stats.maxHpPct || 0), ''],
        ['闪避', pct(p.stats.dodge), ''],
        ['吸血', pct(p.stats.lifesteal) + ' · 实际×' + (RG.CFG.lifestealFactor || 0.5), ''],
        ['反伤', pct(p.flags.reflect), ''],
        ['技能增伤', '×' + p.flags.skillDmg.toFixed(2), ''],
        ['受伤倍率', '×' + p.flags.damageTaken.toFixed(2), p.flags.damageTaken > 1 ? 'is-bad' : ''],
        ['诅咒侵蚀', p.curseStacks ? curseBurdenText(p) : '—',
          p.curseStacks && (p.flags.curseDamageTaken > 1 || p.flags.healingReceived < 1) ? 'is-bad' : ''],
        ['生命回复', '×' + p.flags.healingReceived.toFixed(2), p.flags.healingReceived < 1 ? 'is-bad' : ''],
        ['生命/秒', regenText(p), p.stats.regenPct < 0 ? 'is-bad' : ''],
        ['金币加成', '×' + (p.flags.goldMult || 1).toFixed(2), ''],
      ];
      rows.forEach(function (r) {
        const cell = el('div', 'stat-cell');
        cell.appendChild(el('span', 'k', r[0]));
        const v = el('span', 'v' + (r[2] ? ' ' + r[2] : ''), String(r[1]));
        cell.appendChild(v);
        grid.appendChild(cell);
      });
    }

    /* 技能：主动 3 槽 + 被动 */
    const skills = $('pause-skills');
    if (skills) {
      skills.innerHTML = '';
      const keys = ['J', 'K', 'L'];
      if (p.elementAffinity && RG.ELEMENTS[p.elementAffinity.id]) {
        const element = RG.ELEMENTS[p.elementAffinity.id];
        const affinityRow = el('div', 'pause-skill is-affinity');
        affinityRow.style.setProperty('--r', element.color);
        affinityRow.appendChild(el('span', 'pause-key', '素'));
        affinityRow.appendChild(el('span', 'pause-icon', element.icon));
        affinityRow.appendChild(el('span', 'pause-skill-name', element.name + (RG.i18n && RG.i18n.lang === 'en' ? ' Affinity' : '派系')));
        affinityRow.appendChild(el('span', 'pause-skill-meta',
          (RG.i18n && RG.i18n.lang === 'en' ? 'Applied to basic attacks and skills · ' : '普通攻击与技能命中生效 · ') +
          (p.elementAffinity.source === 'event'
            ? (RG.i18n && RG.i18n.lang === 'en' ? 'Event' : '事件')
            : (p.elementAffinity.source || ''))));
        skills.appendChild(affinityRow);
      }
      p.skills.forEach(function (s, i) {
        const row = el('div', 'pause-skill');
        const rarity = RG.RARITY[s.def.rarity] || RG.RARITY.common;
        row.style.setProperty('--r', rarity.color);
        row.dataset.rarity = rarity.key;
        const lv = s.lv || 1;
        const cd = RG.skill.cooldown(p, s.def);
        const cdText = Math.round(cd * 10) / 10;
        row.appendChild(el('span', 'pause-key', keys[i] || '·'));
        row.appendChild(el('span', 'pause-icon', s.def.icon));
        row.appendChild(el('span', 'pause-skill-name', s.def.name + (s.def.reforged ? ' [重铸]' : '')));
        const grow = RG.skill.growthText(s);
        row.appendChild(el('span', 'pause-skill-meta', '元素 ' + RG.ELEMENTS[RG.elementOfSkill(s.def)].name +
          ' · Lv.' + lv + ' / ' + RG.skill.MAX_LV + (grow ? ' · ' + grow : '') + ' · CD ' + cdText + 's · ' + resNameOf(s.def) + ' ' + s.def.cost));
        bindTip(row, RG.reward.cardFrom('skill', s.def, { lv: lv, power: RG.skill.power(s), cd: cd, growth: grow }));
        skills.appendChild(row);
      });
      p.passives.forEach(function (def) {
        const lv = RG.skill.passiveLevel ? RG.skill.passiveLevel(p, def) : 1;
        const row = el('div', 'pause-skill is-passive');
        const rarity = RG.RARITY[def.rarity] || RG.RARITY.common;
        row.style.setProperty('--r', rarity.color);
        row.dataset.rarity = rarity.key;
        row.appendChild(el('span', 'pause-key', '被'));
        row.appendChild(el('span', 'pause-icon', def.icon));
        row.appendChild(el('span', 'pause-skill-name', def.name));
        row.appendChild(el('span', 'pause-skill-meta', '元素 ' + RG.ELEMENTS[RG.elementOfSkill(def)].name +
          ' · Lv.' + lv + ' / ' + RG.skill.MAX_LV + ' · 被动 · 永久'));
        bindTip(row, RG.reward.cardFrom('skill', def, { lv: lv, power: RG.skill.power({ lv: lv }) }));
        skills.appendChild(row);
      });
      const total = p.skills.length + p.passives.length;
      setText($('pause-skill-count'), '共 ' + total + ' 个 · 主动 ' + p.skills.length + ' / 3 · 被动 ' + p.passives.length);
    }

    /* 收藏品 */
    const collect = $('pause-collects');
    if (collect) {
      collect.innerHTML = '';
      if (!p.collectibles.length) {
        collect.appendChild(el('span', 'pause-empty', '本局还没有收藏品'));
      }
      p.collectibles.forEach(function (c) {
        const chip = el('span', 'pause-chip');
        chip.style.setProperty('--r', RG.RARITY[c.rarity].color);
        chip.appendChild(el('span', 'chip-icon', c.icon));
        chip.appendChild(el('span', 'chip-name', c.name));
        bindTip(chip, RG.reward.cardFrom('collectible', c, { player: p }));
        collect.appendChild(chip);
      });
      setText($('pause-collect-count'), p.collectibles.length + ' / ' + (RG.COLLECTIBLES.length - RG.Save.getBans('collectible').length));
    }

    /* 诅咒（同名合并计数） */
    const curse = $('pause-curses');
    if (curse) {
      curse.innerHTML = '';
      const grouped = [];
      (p.curses || []).forEach(function (c) {
        const found = grouped.filter(function (g) { return g.item.id === c.id; })[0];
        if (found) found.n += 1;
        else grouped.push({ item: c, n: 1 });
      });
      if (!grouped.length) {
        curse.appendChild(el('span', 'pause-empty', '没有诅咒 · 安全构筑'));
      }
      grouped.forEach(function (g) {
        const chip = el('span', 'pause-chip is-curse');
        const blessed = !!(p.flags.curseBless && RG.player.curseSwapEnabled && RG.player.curseSwapEnabled(g.item));
        const veiled = !!(p.flags.curseVeil && RG.player.curseSwapEnabled && RG.player.curseSwapEnabled(g.item));
        chip.appendChild(el('span', 'chip-icon', g.item.icon || '咒'));
        chip.appendChild(el('span', 'chip-name', g.item.name + (g.n > 1 ? ' ×' + g.n : '') +
          (blessed ? ' · 换' : '') + (veiled ? ' · 净' : '')));
        bindTip(chip, RG.reward.cardFrom('curse', g.item, { player: p }));
        curse.appendChild(chip);
      });
      setText($('pause-curse-count'), (p.curseStacks || 0) + ' 层');
      const curseCount = $('pause-curse-count');
      if (curseCount) curseCount.title = '每层诅咒：受到伤害 +2% / 生命回复效果 -2%';
    }
  }

  /* 给列表项挂 tooltip（鼠标悬停 / 触屏轻点） */
  function bindTip(node, card) {
    node.addEventListener('mouseenter', function (ev) {
      scheduleTip(card, ev.clientX || 0, ev.clientY || 0);
    });
    node.addEventListener('mouseleave', hideTip);
    node.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse') return;   /* 桌面走 hover */
      showTip(card, ev.clientX || 0, ev.clientY || 0);
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 2600);
    });
  }

  /* 主动技能满槽时的替换面板 */
  function renderReplace(game) {
    const pending = game.pendingReplace;
    const wrap = $('replace-slots');
    wrap.innerHTML = '';
    if (!pending) return;
    $('replace-title').textContent = (RG.i18n && RG.i18n.lang === 'en' ? 'Skill slots full: ' : '技能槽已满：') + pending.name;

    const abandon = el('div', 'replace-slot is-abandon');
    abandon.appendChild(el('span', 'skill-icon', '×'));
    abandon.appendChild(el('span', 'skill-name', '放弃获得'));
    wrap.appendChild(abandon);

    game.player.skills.forEach(function (s, i) {
      const node = el('div', 'replace-slot');
      node.appendChild(el('span', 'skill-icon', s.def.icon));
      node.appendChild(el('span', 'skill-name', s.def.name));
      node.appendChild(el('span', 'skill-sub', '第 ' + (i + 1) + ' 槽 · Lv.' + (s.lv || 1)));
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

  /* ---------- 命运殿堂 ---------- */
  function renderMeta() {
    const rec = RG.Save.load();
    const owned = Object.keys(rec.unlocked || {}).length;
    const grid = $('meta-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const shard = $('meta-shards');
    if (shard) shard.textContent = '持有 ' + (rec.shards || 0) + ' 碎片 · 已解锁 ' + owned + ' / ' + RG.SIGILS.length;

    RG.SIGILS.forEach(function (sig) {
      const isOwned = !!rec.unlocked[sig.id];
      const isOn = rec.sigil === sig.id;
      const card = el('div', 'meta-card' + (isOwned ? ' is-owned' : '') + (isOn ? ' is-on' : ''));
      const head = el('div', 'meta-card-head');
      head.appendChild(el('span', 'meta-icon', sig.icon));
      const title = el('div', 'meta-title-wrap');
      title.appendChild(el('h3', 'meta-name', sig.name));
      title.appendChild(el('span', 'meta-desc', sig.desc));
      head.appendChild(title);
      card.appendChild(head);

      const foot = el('div', 'meta-card-foot');
      const en = !!(RG.i18n && RG.i18n.lang === 'en');
      const btn = el('button', 'btn btn-buy', isOn ? (en ? 'Equipped' : '已装备')
        : (isOwned ? (en ? 'Equip' : '装备') : (en ? 'Unlock · ' + sig.cost + ' Fate Shards' : '解锁 · ' + sig.cost + ' 碎片')));
      btn.disabled = isOn || (!isOwned && rec.shards < sig.cost);
      btn.addEventListener('click', function () { RG.api.unlockSigil(sig.id); });
      foot.appendChild(btn);
      if (!isOwned) foot.appendChild(el('span', 'meta-cost', rec.shards >= sig.cost ? (en ? 'Available' : '可解锁') : (en ? 'Not enough Shards' : '碎片不足')));
      else foot.appendChild(el('span', 'meta-cost', isOn ? (en ? 'Active this run' : '本局生效') : (en ? 'Click to equip' : '点击装备')));
      card.appendChild(foot);
      grid.appendChild(card);
    });
  }

  /* ---------- 波间路线 ---------- */
  function renderRoute(game) {
    const grid = $('route-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    $('route-wave').textContent = String(game.wave);
    if ($('route-prefix')) $('route-prefix').textContent = en ? 'Wave ' : '第 ';
    if ($('route-suffix')) $('route-suffix').textContent = en ? ' cleared' : ' 波已清除';
    $('route-note').textContent = en
      ? 'Before Wave ' + (game.wave + 1) + ' · push on or take a detour?'
      : '第 ' + (game.wave + 1) + ' 波前 · 稳推还是绕路，由你决定';

    (game.routeOptions || []).forEach(function (opt) {
      const card = el('div', 'route-card route-' + (opt.accent || 'safe'));
      const head = el('div', 'route-head');
      head.appendChild(el('span', 'route-tag', opt.tag));
      const typeLabel = opt.type === 'battle' ? '战斗' :
        (opt.type === 'shop' ? '商店' : (opt.type === 'elite' ? '精英' : '事件'));
      head.appendChild(el('span', 'route-type', RG.i18n ? RG.i18n.t(typeLabel) : typeLabel));
      card.appendChild(head);
      card.appendChild(el('h3', 'route-title', opt.title));
      card.appendChild(el('p', 'route-desc', opt.desc));
      card.appendChild(el('div', 'route-deal', opt.deal));
      card.appendChild(el('span', 'route-go', RG.i18n ? RG.i18n.t('选择 →') : '选择 →'));
      card.addEventListener('click', function () { RG.api.chooseRoute(opt.id); });
      grid.appendChild(card);
    });
  }

  /* ---------- 随机事件 ---------- */
  function renderEvent(game) {
    const ev = game.currentEvent;
    if (!ev) return;
    const grid = $('event-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const rootCaravan = !!(ev && ev.id === 'lost_caravan');
    if (grid.classList) grid.classList.toggle('is-caravan-list', !!(game.caravanRoot || game.caravanVisited || rootCaravan));
    const subbar = $('event-subbar');
    const showBar = !!(game.caravanRoot || game.caravanVisited || rootCaravan);
    if (subbar) subbar.hidden = !showBar;
    const backBtn = $('event-back');
    if (backBtn) backBtn.hidden = !game.caravanRoot;
    const leaveBtn = $('event-leave');
    if (leaveBtn) leaveBtn.hidden = !showBar;
    $('event-icon').textContent = ev.icon || '?';
    $('event-title').textContent = ev.title;
    $('event-text').textContent = ev.text;

    ev.options.forEach(function (opt, idx) {
      const usable = RG.api.eventOptionUsable(opt);
      const needSkill = !!opt.requiresSkill && !RG.api.hasActiveSkill(game.player);
      const goldNeed = (opt.cost && opt.cost.gold) || opt.requiresGold || 0;
      const needGold = goldNeed > 0 && game.player.gold < goldNeed;
      const noGoods = !!opt.requiresCollectible && (!game.player.collectibles || !game.player.collectibles.length);
      const noCurse = !!opt.requiresCurse && (!game.player.curses || !game.player.curses.length);
      const noCursePool = !!(opt.effect && opt.effect.grantRandomCurse) && RG.reward.curseStock().length === 0;
      const collectionFull = !!(opt.effect && opt.effect.caravanBuy) &&
        RG.reward.collectibleStock(game.player, { wave: game.wave, source: 'caravan' }).length === 0;
      const sold = !!opt.sold;
      const card = el('div', 'event-option' + (usable ? '' : ' is-disabled') + (sold ? ' is-sold' : ''));
      const head = el('div', 'event-option-head');
      head.appendChild(el('span', 'event-label', opt.label));
      head.appendChild(el('span', 'event-cost', opt.costText || '无代价'));
      card.appendChild(head);
      card.appendChild(el('p', 'event-desc', opt.desc));

      /* 显式剧情诅咒若已被图鉴禁用：提前说明不会附加，避免玩家误以为描述失效 */
      if (opt.effect && opt.effect.curse && RG.Save.isBanned('curse', opt.effect.curse)) {
        const curse = RG.CURSES.filter(function (c) { return c.id === opt.effect.curse; })[0];
        card.appendChild(el('p', 'event-risk', '已禁用「' + (curse ? curse.name : opt.effect.curse) + '」：本次事件不会附带该诅咒'));
      }

      /* 风险行：血色祭坛把「下一次」的真实概率直接摊开，避免盲赌 */
      let risk = opt.risk;
      if (opt.effect && opt.effect.altarRite) {
        risk = '本次诅咒概率 ' + Math.round(RG.api.bloodCurseChance() * 100) + '% · 中咒后祭坛失效';
      }
      if (risk) card.appendChild(el('p', 'event-risk', '风险：' + risk));

      if (!usable && !sold) {
        let blocked = '资源不足';
        if (needSkill) blocked = '需要至少 1 个主动技能';
        else if (needGold) blocked = '金币不足（需 ' + goldNeed + '）';
        else if (noGoods) blocked = '暂无可出售藏品';
        else if (noCursePool) blocked = '没有可获得的诅咒：所有诅咒均已禁用';
        else if (noCurse) blocked = '当前没有诅咒可净化';
        else if (collectionFull) blocked = '藏品已集齐';
        card.appendChild(el('span', 'event-blocked', blocked));
      }
      card.addEventListener('click', function () { if (usable) RG.api.chooseEvent(idx); });
      grid.appendChild(card);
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
      body.appendChild(el('p', 'result-shard', '命运碎片 +' + rec.shardsEarned + ' · 累计 ' + rec.totalShards +
        ' · 可前往命运殿堂解锁开局印记'));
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
      ['冷却缩减', Math.round(p.stats.cdr * 100) + '%'],
      ['技能等级', skillLvText(p)],
      ['暴击率', Math.round(p.stats.crit * 100) + '%'],
      ['暴击伤害', '×' + p.stats.critDmg.toFixed(2)],
      ['射程', p.stats.range + ' px'],
      ['移速', Math.round(p.stats.moveSpeed) + ' px/s'],
      ['闪避', Math.round(p.stats.dodge * 100) + '%'],
      ['吸血', Math.round(p.stats.lifesteal * 100) + '% · 实际×' + (RG.CFG.lifestealFactor || 0.5)],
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
    if (card.kind === 'skill' && card.element && RG.ELEMENTS[card.element]) {
      const ele = RG.ELEMENTS[card.element];
      const tag = el('div', 'tip-element', card.element === 'physical' ? '物理伤害' : ele.name + '元素');
      tag.style.color = ele.color;
      dom.tip.appendChild(tag);
    }
    dom.tip.appendChild(el('div', 'tip-meta', card.meta));

    const list = el('ul', 'tip-lines');
    card.lines.forEach(function (l) {
      const sign = l.sign === false ? '' : (l.positive ? '+ ' : '− ');
      list.appendChild(el('li', l.tone === 'muted' ? 'mute' : (l.positive ? 'pos' : 'neg'), sign + l.text));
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
    const vp = (RG.pip && RG.pip.viewport) ? RG.pip.viewport() : { w: window.innerWidth, h: window.innerHeight };
    let left = x + pad;
    let top = y + pad;
    if (left + rect.width > vp.w - 8) left = x - rect.width - pad;
    if (top + rect.height > vp.h - 8) top = vp.h - rect.height - 8;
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
    const node = el('div', 'toast', RG.i18n ? RG.i18n.t(msg) : msg);
    dom.toasts.appendChild(node);
    setTimeout(function () { node.classList.add('is-out'); }, 2200);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2800);
  }

  function banner(text, sub) {
    if (!dom.banner) return;
    dom.banner.classList.remove('is-on');
    dom.banner.innerHTML = '';
    dom.banner.appendChild(el('span', 'banner-main', RG.i18n ? RG.i18n.t(text) : text));
    if (sub) dom.banner.appendChild(el('span', 'banner-sub', RG.i18n ? RG.i18n.t(sub) : sub));
    /* 触发重排以重启动画 */
    void dom.banner.offsetWidth;
    dom.banner.classList.add('is-on');
  }

  function screen() { return currentScreen; }

  return {
    init: init, showScreen: showScreen, syncHUD: syncHUD, renderMenu: renderMenu,
    renderClassSelect: renderClassSelect, renderOffers: renderOffers, renderShop: renderShop,
    renderRoute: renderRoute, renderEvent: renderEvent, renderMeta: renderMeta,
    renderResult: renderResult, renderReplace: renderReplace, renderPause: renderPause,
    renderCodex: renderCodex, renderCodexPreview: renderCodexPreview,
    renderPreview: renderPreview, syncPreview: syncPreview, renderAssembly: renderAssembly,
    toast: toast, banner: banner, hideTip: hideTip, screen: screen, buildCard: buildCard,
    bindWindow: bindWindow
  };
})();
