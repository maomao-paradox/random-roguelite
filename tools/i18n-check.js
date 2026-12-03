/* tools/i18n-check.js — 中英双语切换的无头校验 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

const store = {};
const sandbox = {
  console, Math, Date, JSON, Object, Array, String, Number, Boolean, Error,
  isNaN, parseInt, parseFloat,
  setTimeout: function () { return 0; }, clearTimeout: function () {},
  setInterval: function () { return 0; }, clearInterval: function () {},
  localStorage: {
    getItem: function (k) { return store[k] === undefined ? null : store[k]; },
    setItem: function (k, v) { store[k] = String(v); }
  },
  RG: { headless: true }
};
sandbox.window = sandbox;
sandbox.document = {
  readyState: 'complete', title: '',
  body: null,
  getElementById: function () { return null; },
  addEventListener: function () {}, removeEventListener: function () {},
  createElement: function () { return { style: {}, appendChild() {}, setAttribute() {} }; }
};
sandbox.navigator = { language: 'zh-CN' };
vm.createContext(sandbox);
['src/config.js', 'src/i18n.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
});

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log('  PASS  ' + name); pass++; }
  catch (e) { console.log('  FAIL  ' + name + '\n        ' + e.message); fail++; }
}
function assert(v, msg) { if (!v) throw new Error(msg || 'assert failed'); }
function noCJK(s) { return !/[\u3400-\u9fff]/.test(String(s)); }

const I = sandbox.RG.i18n;
const zhName = sandbox.RG.COLLECTIBLES[0].name;
console.log('[I18N] 双语切换');
check('默认语言为中文，localStorage 无记录', function () {
  assert(I.lang === 'zh', '默认语言不是 zh');
});
check('切英文后数据表名称 / 稀有度 / 难度已本地化', function () {
  I.setLang('en', false);
  assert(I.lang === 'en');
  assert(noCJK(sandbox.RG.COLLECTIBLES[0].name), '藏品名称仍有中文: ' + sandbox.RG.COLLECTIBLES[0].name);
  assert(noCJK(sandbox.RG.CURSES[0].name), '诅咒名称仍有中文');
  assert(noCJK(sandbox.RG.SKILLS[0].name), '技能名称仍有中文');
  assert(sandbox.RG.RARITY.common.label === 'Common', '普通稀有度未映射 Common');
  assert(sandbox.RG.DIFFICULTIES.filter(function (d) { return d.id === 'normal'; })[0].name === 'Normal', '普通难度未映射 Normal');
  assert(I.t('藏品') === 'Collectible', '按钮术语未映射 Collectible');
});
check('英文效果描述不带中文', function () {
  const d = sandbox.RG.describeEffect('atk_add', 0.2);
  assert(d && noCJK(d.text), '效果描述仍有中文: ' + (d && d.text));
});
check('语言写回 localStorage，切回中文恢复原文', function () {
  I.setLang('en', true);
  assert(store['rg_roguelite_lang_v1'] === 'en', '未写入语言 key');
  I.setLang('zh', true);
  assert(I.lang === 'zh');
  assert(sandbox.RG.COLLECTIBLES[0].name === zhName, '藏品名称未恢复中文');
  assert(sandbox.RG.RARITY.common.label === '普通', '稀有度未恢复中文');
  assert(store['rg_roguelite_lang_v1'] === 'zh', '中文未写回 localStorage');
});
check('toggle 在两种语言之间往返', function () {
  I.toggle();
  assert(I.lang === 'en');
  I.toggle();
  assert(I.lang === 'zh');
});
console.log('\n通过 ' + pass + ' 项，失败 ' + fail + ' 项');
if (fail) process.exit(1);
