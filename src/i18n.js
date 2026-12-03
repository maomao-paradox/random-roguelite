/* =========================================================
 * src/i18n.js — 中 / 英双语层
 * 设计原则：
 *  1. 数据表原文只存一份中文；切换语言时只改可显示字段，切回中文恢复原文。
 *  2. 静态 DOM 文本、title / aria-label / placeholder 运行时翻译；
 *     MutationObserver 兜住后续 render / toast / tooltip 新节点。
 *  3. 动态拼接文案用正则模板处理，避免为每个数值组合写死整句。
 *  4. Canvas 内文字由各绘制点直接调用 RG.i18n.t / tr。
 *  5. 语言选择写入 localStorage，刷新后保持。
 * ========================================================= */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.RG) return;

  /* ---------- 英文词典（由 1239 条中文字符串机器翻译 + 人工术语覆盖） ---------- */
  var EN = {"% / 暴击 -":"%/Crit -","% / 移速 -":"% / movement speed -","% · 中咒后祭坛失效":"% · The altar becomes ineffective after being cursed","% · 实际×":"% · Actual ×","% × n/√(1+n/300)]，n 为诅咒层数":"% × n/√(1+n/300)], n is the number of curse layers","% 卖给商队，稀有度越高回收越多；可连续出售":"% Sold to caravans, the higher the rarity, the more can be recovered; can be sold continuously","% 回收，稀有度越高越值钱；可以连续出售。":"% recycling, the higher the rarity, the more valuable it is; it can be sold continuously.","% 时触发低血增益":"Trigger low health buff at %","% 最大生命":"% max life","% 概率追加一箭":"% probability to add an arrow","% 生命上限":"% life limit","% 直接斩杀":"% Kill directly","%（回复量按实际伤害×":"% (recovery amount is based on actual damage ×","%，持续":"%, continuous","%，持续 1 秒":"% for 1 second","+10% 最大生命":"+10% Max Life","+30 金":"+30 gold","+45 金":"+45 gold","+8% 最大生命":"+8% Max Life","-20% 当前生命":"-20% current life","/ 3 · 禁用诅咒":"/ 3 · Disable curse","/ 3 · 被动":"/ 3 · Passive","/ 回复 -":"/reply-","/ 暴击 -":"/ crit -","/ 生命回复 -":"/life regeneration -","/ 移速 -":"/ movement speed -","0.5 秒前摇后向前冲撞 260px，造成 180% 伤害并击退":"For 0.5 seconds, shake forward and then dash forward 260px, causing 180% damage and knocking back","1 重装 · 2 弓箭 · 1 法师 · 全员精英":"1 heavy weapon · 2 bows · 1 mage · all elites","3 件随机商品":"3 random items","30% 概率获得诅咒":"30% chance of getting cursed","4 名守卫倒下，商队货物已无主":"4 guards fell and the caravan's cargo was lost.","4 名精英守卫 · 失败即死亡 · 建议 Lv.3 以上":"4 Elite Guards · Failure means death · Recommended Lv.3 or above","5 秒内攻击力 +40%":"Attack power +40% for 5 seconds","BOSS 召唤援军 ×":"BOSS summons reinforcements ×","Boss 专属":"Boss exclusive","Boss 击破 ·":"Boss defeated ·","Boss 击破：额外一次三选一":"Boss defeated: choose one of three extra times","Boss 战利品：":"Boss loot:","Boss 诅咒 · 击败后叠加":"Boss Curse · Stacks after defeating","Boss 诅咒叠加：":"Boss Curse Stacking:","HP · 攻击 ×":"HP·Attack ×","WASD 移动 · 点击主动技能立即施放 · Esc 返回":"WASD move · Click the active skill to cast immediately · Esc to return","· 保留命运翻转":"· Preserve Fate Flip","· 净":"· Net","· 出售可得":"· Available for sale","· 半径":"· Radius","· 单体技能":"· Single target skills","· 单体被动":"· Single passive","· 印记":"· imprint","· 印记「":"· Mark \"","· 可前往命运殿堂解锁开局印记":"· You can go to the Hall of Destiny to unlock the starting mark","· 命运合契":"· Destiny matches","· 堕落精英已进入刷新池 · 受伤 +":"· Fallen Elite has entered the refresh pool · Injured +","· 实际×":"· Actual ×","· 换":"· Change","· 最高等级":"·Highest level","· 生命回满":"· Life restored","· 移速":"· Movement speed","· 第":"· No.","· 等级":"· Level","· 累计":"· Cumulative","· 累计击杀":"· Cumulative kills","· 被动 · 永久":"· Passive · Permanent","· 诅咒":"· Curse","· 诅咒印记已结算":"· Curse Mark has been resolved","· 金币":"· Gold coins","·分裂体":"·Split body","·分身":"·Clone","·幻象":"·Illusion","← 首页":"← Home","」 · 恢复":"\"·Recovery","」 · 诅咒层数 -1":"》·Curse layer -1","」· 当前":"\"· Current","」（祭坛已失效）":"” (The altar has expired)","」：本次事件不会附带该诅咒":"\": This event will not be accompanied by this curse.","一件永远干不透的红色嫁衣。穿上它的人都说，婚礼进行到一半，新郎就不见了。":"A red wedding dress that never dries out. People who wear it say that in the middle of the wedding, the groom disappears.","一副没钥匙的旧镣铐。戴上它，你走不快也躲不开，但刀砍上来会先崩个口。":"An old pair of shackles without a key. Wearing it, you can't walk fast and you can't dodge, but if the knife cuts you, it will break first.","一只从墓里伸出来的手，搭上肩膀就不肯松。它教你更狠的法术，也慢慢抽走你的热气。":"A hand stretched out from the tomb, put it on the shoulder and refused to let go. It teaches you harder spells and slowly drains your heat.","一小片绷紧的鼓皮，敲一下心跳就跟着加速。老兵说，鼓声一响，退路就没了。":"A small piece of taut drum skin will make your heart beat faster. The veteran said that as soon as the drums sounded, there was no way out.","一张还没有写过任何命运的白纸。入手时，所有诅咒与其他藏品都会被抹去，生命回到满值；若你随身带着一块破碎的怀表，它会与白纸拼成另一种命运。":"A blank piece of paper on which no fate has yet been written. When you buy it, all curses and other collections will be erased, and your life will return to full value; if you carry a broken pocket watch with you, it will be combined with the white paper to form another destiny.","一把没有钥匙孔的心形锁，扣在胸口时能听见另一个人的心跳。你分不清那是谁的。":"A heart-shaped lock without a keyhole can hear the heartbeat of another person when it is clasped on the chest. You couldn't tell whose it was.","一顶镶满黑宝石的旧王冠。每颗宝石都对应一条诅咒，戴得越久，越舍不得摘。":"An old crown studded with black stones. Each gem corresponds to a curse. The longer you wear it, the harder it is to take it off.","万":"million","三段震地":"Three sections of earthquake","不碰商队货物，转身离开":"Don't touch the caravan's goods, turn around and leave","不足":"Insufficient","个 · 主动":"Individual · Initiative","中毒":"Poisoned","串":"string","主动":"Take the initiative","主动 ·":"Active ·","主动技能最多 3 个":"Up to 3 active skills","主循环已停止，计时与刷新全部冻结":"The main loop has stopped, and timing and refresh are all frozen.","事件":"event","事件「":"Event \"","事件三选一":"Choose one of three events","二连射":"Two shots","亡者起身":"The dead rise","亡者起身 ×":"The dead rise ×","人偶的脸被烛泪盖住了一半，剩下的一半在笑。它的左手缺了一根小指，断口很旧，像是被人反复摩挲过。":"Half of the doll's face was covered with candle tears, and the remaining half was smiling. A little finger was missing from its left hand, and the fracture was very old, as if it had been rubbed repeatedly.","什么也没有发生":"nothing happened","从一片被诅咒的荆棘林里剥下来的。穿上它的人总说：疼是疼了点，但对面更疼。":"Peeled from a cursed forest of thorns. People who wear it always say: It hurts a little, but it hurts more on the other side.","从商队货单里买藏品，最低":"Buy collection items from caravan manifests, minimum","从永冻湖底捞上来的心脏，仍在缓慢结冰。靠近它的人动作会变慢，敌人也是。":"The heart fished out from the bottom of the permafrost lake is still slowly freezing. People near it will slow down, as will enemies.","以血换宝":"Exchange blood for treasure","件可买；最低":"Pieces can be purchased; minimum","件可按原价 70% 回收。":"Pieces can be recycled at 70% of original price.","件未拥有藏品，最低":"items do not have collections, minimum","件藏品 ·":"Collection ·","件藏品。商队按原购买价的":"pieces of collection. The caravan is paid at the original purchase price","件藏品并背负「满载之祸」":"A collection of items and carrying the \"full burden of disaster\"","件，仍有":"There are still","传说":"legend","传说 · 无视所有诅咒负面":"Legend · Ignore all negative curses","传说 · 清空诅咒与其他藏品 / 回满生命 / 与怀表合成":"Legend · Clear curses and other collections / Restore health / Combine with pocket watch","传说 · 翻转所有诅咒负面":"Legend · Flip all curse negatives","传说保底已生效":"The legendary guarantee has taken effect","传说戴上它的人能骗过第一次死亡。面纱边缘有干涸的暗红，没人愿意细问来历。":"Legend has it that anyone who wears it can cheat death for the first time. There is a dried dark red color on the edge of the veil, and no one wants to ask about its origin.","低血攻击":"low health attack","低血阈值":"low blood threshold","体":"body","余温尚存。它救不了凤凰，但愿意再救你一次——只是你此后挥刀会轻一些。":"There is still residual warmth. It can't save the Phoenix, but it's willing to save you again - you'll just have to swing the knife a little lighter afterwards.","余烬瓶":"ember bottle","保命":"Save your life","保命 / 禁忌":"Save life / taboo","保底":"Guaranteed","信":"letter","信纸边缘被火燎过，只剩半句“等打完这一仗，我就回来”。落款处的名字被水洇开了，看不清是谁。":"The edge of the letter was burned by fire, leaving only half of the sentence \"I will come back after this battle is over.\" The name on the signature line was smeared with water, making it difficult to see who it was.","俯冲与尖啸":"Dive and scream","俯冲撕咬":"dive bite","偶":"even","元素":"element","元素涌动":"elemental surge","共":"total","关键决策":"key decisions","关闭 · 进入下一波":"Close · Go to next wave","关闭小窗 · 回到大窗口":"Close small window · Return to large window","关闭小窗右上角的 ×，或点下面的按钮，即可回到这里。":"Close the × in the upper right corner of the small window, or click the button below to return here.","再生":"regeneration","冠":"crown","冰":"ice","冰霜之心":"Heart of Frost","冰霜新星":"frost nova","决":"decide","决斗手套":"dueling gloves","冷":"cold","冷却中":"Cooling down","冷却缩减":"Cooldown reduction","冷却缩减 -8% · 攻击力 -10% · 每秒法力 -5":"Cooldown reduction -8% · Attack power -10% · Mana per second -5","净":"net","净化":"purify","净化「":"Purify","净化之泪":"Tears of Purification","净化流 · 生存":"Purification Flow·Survival","净化流 · 续航":"Purification flow · battery life","净化瓶":"purification bottle","准":"Accurate","凝":"condense","凤凰羽":"Phoenix Feather","凤凰羽触发：以 30% 生命复活":"Phoenix Feather Trigger: Resurrect with 30% HP","凤凰羽：复活":"Phoenix Feather: Resurrection","出售藏品":"Collection for sale","击杀后攻速 +":"Attack speed + after kill","击杀攻速":"Kill attack speed","击杀攻速层数":"Kill attack speed stacks","击杀攻速持续":"Kill attack speed lasts","击杀攻速最多叠":"The most stack of kills and attack speeds","击败 4 名商队守卫":"Defeat 4 caravan guards","刀":"Knife","刃":"blade","分裂":"split","分裂与酸蚀":"Split and Acid Etch","分身":"clone","刑":"punishment","初夜面纱":"first night veil","初始补给箱 ×":"Initial Supply Box ×","券":"coupon","刻下名字":"Carve a name","前排 · 爆发 · 溅射":"Front row · Explosion · Sputter","前方 100° 冲击波，220% 伤害并大幅击退":"100° shock wave in front, 220% damage and large knockback","前方扇形 120° 造成 150% 伤害并击退":"Sector 120° ahead, dealing 150% damage and knocking back","势":"potential","北境狂战士的心脏，泡在烈酒里仍会跳动。靠近它的人会莫名想吼一嗓子。":"The heart of the northern berserker will still beat when soaked in strong liquor. People who get close to it will want to roar for no reason.","升空":"Lift off","升空闪避":"Take off and dodge","升空：近战暂时打不到":"Lift-off: Melee combat is temporarily unavailable","升级":"Upgrade","单机 · 单局制 · 无限波次":"Single player · Single game system · Unlimited waves","印":"seal","印记 受伤 +":"Mark injured +","厄运钱袋":"Money bag of doom","历史最佳：波次":"Best of all time: Waves","压":"press","双":"double","双 Boss · 数量 / 属性 ×1.5":"Double Boss · Quantity / Attribute ×1.5","双箭":"double arrows","双箭齐发":"Two arrows fired in unison","反伤":"Counterattack","反伤 / 苦修":"Counterattack / Penance","反弹 25% 受击伤害":"Reflects 25% of damage taken","反弹 30% 受击伤害":"Reflects 30% of damage taken","发射火球，命中后爆炸，200% 伤害并溅射 60px":"Fires a fireball that explodes on hit, dealing 200% damage and splashing 60px","发现补给箱：站进范围，连续驻留 5 秒开启":"Found a supply box: stand within range and stay there for 5 seconds to open it","取消禁用":"Undisable","取走供品":"Take the offerings","受伤 +":"injured +","受伤倍率":"Injury multiplier","受到伤害":"be hurt","受到伤害 +18% · 移速 -8%":"Damage taken +18% · Movement speed -8%","受到伤害 +20% · 移速 -10%":"Damage taken +20% · Movement speed -10%","受到伤害 +30%":"Damage taken +30%","只":"only","召唤半血分身 ×":"Summon half-blood clone ×","召唤彗星环绕自身 10 秒，每 0.8 秒自动轰击 260px 内最近敌人（80% 伤害）":"Summons a comet to surround itself for 10 seconds, automatically bombarding the nearest enemy within 260px every 0.8 seconds (80% damage)","可解锁":"Unlockable","史莱姆":"Slime","史莱姆 4 / 4":"Slime 4 / 4","史莱姆 ×":"Slime ×","史诗":"epic","合十离开":"Put your hands together and leave","后期成长：第":"Later growth: Chapter","向前掷出战斧，命中造成 160% 伤害":"Throws the ax forward, dealing 160% damage on hit","向移动方向冲刺 200px，0.5 秒无敌":"Sprint 200px in the direction of movement, invincible for 0.5 seconds","吸血":"Vampire","吸血 / 欲望":"Vampire/Desire","吸血 / 爆发":"Vampiric / Burst","吸血指环":"vampire ring","吸血鬼之牙":"Vampire Fang","吸附被挣脱":"Adsorption is broken free","吸附：持续移动或打痛它才能挣脱":"Adsorption: Keep moving or hurt it to break free.","吼":"roar","周围 150px 内敌人 120% 伤害并减速 50% 持续 2 秒":"Enemies within 150px around are dealt 120% damage and slowed by 50% for 2 seconds.","命中使敌人移速降低":"Hit reduces the enemy's movement speed","命中减速":"Slow on hit","命中减速 +25% · 防御 +8%":"Hit Slow +25% · Defense +8%","命中后爆炸，150% 伤害并溅射 85px":"Explodes on hit, 150% damage and splashes 85px","命中次数":"Number of hits","命运合契：崭新命运 + 破碎的怀表 → 命运翻转":"Destiny match: new destiny + broken pocket watch → fate reversal","命运殿堂":"Palace of Destiny","命运硬币":"destiny coin","命运碎片":"Shards of destiny","命运碎片 +":"Shards of Destiny +","命运碎片不足：需要":"Not enough Fate Shards: Required","命运翻转":"Fate reversed","咒":"curse","咒力王冠":"Spell Crown","咒火提灯":"Cursed Fire Lantern","响":"ring","商":"Business","商店":"shop","商队印章":"caravan seal","商队回收":"caravan recycling","商队守卫全灭":"All caravan guards destroyed","商队守卫战":"caravan guard battle","商队弓手":"caravan archer","商队没有你未拥有的藏品了":"The caravan has no collections that you don't own.","商队法师":"Caravan Mage","商队货单":"caravan manifest","商队重装":"Caravan reloading","商队首领死后留下的右眼。它总盯着钱袋看，连带着让你也忘了躲刀。":"The right eye left behind by the caravan leader after his death. It always stares at the money bag, making you forget to hide from the knife.","噩梦":"nightmare","囊":"sac","回":"return","回主菜单":"Return to main menu","回复":"Reply","回复 10% 最大生命，继续赶路":"Recover 10% of maximum life and continue on your way","回复 40% 最大生命":"Restores 40% of maximum life","回复 8% 最大生命，碑面恢复平整":"Recover 8% of maximum life, and restore the level of the monument","回旋符文":"Whirling Rune","困难":"difficult","固定+":"fixed+","图":"Figure","图鉴解锁：":"Unlock the illustrated book:","图鉴解锁：诅咒 ·":"Pokédex Unlocked: Curse ·","图鉴预览":"Picture book preview","圣女在净化瘟疫时落下的最后一滴泪。它洗不掉诅咒，但能让你缓一口气。":"The last tear shed by the saint as she purified the plague. It won't wash away the curse, but it will give you some relief.","在任意一局中获得后解锁；未解锁不显示参数，也不能禁用":"It is unlocked after being obtained in any game; if it is not unlocked, the parameters will not be displayed and cannot be disabled.","在最近敌人头顶预警 0.6 秒后倾泻箭雨，140px 内 130% 伤害":"A rain of arrows will appear over the nearest enemy's head after 0.6 seconds of warning, 130% damage within 140px","在最近敌人头顶预警 0.75 秒后陨石砸落，150px 内 240% 伤害":"A meteorite will fall after 0.75 seconds of warning above the nearest enemy, 240% damage within 150px","地图画到一半就停了，最后一笔停在海岸线外。角落里写着“此处之后，别信罗盘”。":"The map stopped halfway through, with the last stroke just outside the coastline. In the corner is written \"After this point, don't trust the compass.\"","地狱":"hell","坚硬":"hard","坛":"altar","坦克":"tank","坦克 / 反伤":"Tank / Counter damage","坦克 · 反伤":"Tank · Counter damage","坦克 · 格挡":"Tank · Block","坦克 · 生存":"Tank · Survival","堕落事件触发":"Fall event triggers","堕落精英将至":"The Fallen Elite is Coming","堕落精英已陨落：下次三选一保底传说":"The fallen elite has fallen: choose one of the three to guarantee the legend next time","墙片":"wall piece","处决":"execution","处决突进":"execution rush","处刑者":"executioner","复活":"resurrection","多":"Much","多重射击":"multi shot","夜":"night","夜翼母皇":"Nightwing Queen","夜翼母皇的尖啸钻进脚踝。你跑得越急，越觉得有什么东西从背后轻轻拽住你。":"The Queen Nightwing's scream penetrated her ankles. The faster you run, the more you feel something gently pulling you from behind.","失去 20% 当前生命，获得 1 件随机藏品；有概率被诅咒，每次献祭都会提高概率，中咒后祭坛失效":"Lose 20% of current life and obtain 1 random collection; there is a chance of being cursed, and the probability will increase with each sacrifice. The altar will become ineffective after being cursed.","夹":"clip","奇":"odd","奇点牵引":"Singularity pulling","契":"deed","套":"set","奥":"Oh","奥术回响":"Arcane Echoes","奥术奇点":"Arcane Singularity","奥术宝珠":"Arcane Orb","奥术幻象":"Arcane Illusion","奥术幻象出现：会复读一次弹幕":"Arcane illusion appears: the barrage will be read again","奥术弹幕":"Arcane Barrage","奥术新星":"Arcane Nova","奥术涌流":"Arcane Flow","奥术涌流 · 法力燃烧":"Arcane Flow · Mana Burn","奥术畸体":"arcane anomaly","奥术畸体的相位残响缠上你的法术。咒文仍能念完，只是每一道术式都比原来暗一截。":"The phasic reverberations of the arcane anomaly cling to your spells. The mantra can still be recited, but each spell is darker than before.","奥术精通":"Arcane Mastery","婚":"get married","嫁":"marry","学者手记":"Scholar's Notes","学院优等生的毕业礼物。它很聪明，聪明到会自己抽走你的法力去“优化”法术。":"Graduation gift for top students of the college. It's smart, so smart that it takes away your mana to \"optimize\" your spells.","射出一支高速追猎箭，首次从玩家攻击范围内选最近目标；命中后以命中目标为圆心、玩家攻击范围为半径继续选最近目标，连续命中至多 5 名不同敌人，每次 90% 伤害；升级可增加命中数与攻击范围":"Shoots a high-speed hunting arrow and selects the nearest target within the player's attack range for the first time; after hitting, continue to select the nearest target with the hit target as the center and the player's attack range as the radius, hitting up to 5 different enemies in a row, with 90% damage each time; upgrade to increase the number of hits and attack range","射出一枚沿正弦曲线飞行的奥术弹，可穿透 2 个目标":"Fires an arcane projectile that travels in a sinusoidal curve, piercing 2 targets","射出穿透所有敌人的箭，150% 伤害":"Shoots an arrow that penetrates all enemies, 150% damage","射程":"range","射程 -25% · 暴击率 -8%":"Range -25% · Critical hit rate -8%","射程 -30% · 暴击率 -5%":"Range -30% · Critical hit rate -5%","小窗不可用":"Small window is not available","小窗会悬浮在其他网页和窗口上方。":"Small windows will float above other web pages and windows.","小窗打开失败，请确认浏览器允许画中画":"The small window failed to open, please confirm that the browser allows picture-in-picture","小窗打开失败，请确认浏览器版本后重试":"The small window failed to open, please confirm the browser version and try again.","小窗模式":"small window mode","小窗模式 · 悬浮置顶":"Small window mode · Floating on top","小窗模式（浏览器不支持）":"Small window mode (not supported by the browser)","小窗继续":"Small window continues","尚无记录 ·":"No records yet ·","尚未解锁：在任意一局中获得后开放查看与禁用":"Not yet unlocked: open for viewing and disabling after obtaining it in any game","层":"layer","层诅咒":"layer curse","层）":"layer)","展开护盾，6 秒内受到的伤害 -40%":"Expand the shield and take -40% damage for 6 seconds","属性强化":"Attribute enhancement","属性强化 ·":"Attribute enhancement ·","屠夫砍刀":"butcher machete","崭新命运":"new destiny","崭新命运：清空":"New Destiny: Clear","巢":"nest","巨人之躯":"giant body","已取消禁用":"Disabled","已售出":"sold","已拥有":"Already owned","已暂停":"Suspended","已禁用":"Disabled","已禁用 · 不进入随机池":"Disabled · Do not enter the random pool","已禁用「":"Disabled","已装备":"Equipped","已装备「":"Equipped \"","已解锁":"Unlocked","已购买":"Purchased","已购入":"Purchased","已进入小窗模式 · 点一下画面即缩成小窗，Esc 仍可暂停":"Entered small window mode · Click the screen to shrink it to a small window, and you can still pause it by pressing Esc","已锁定：":"Locked:","币":"coins","布置陷阱":"Lay a trap","幸运币":"lucky coin","幻象":"illusion","幻象冲击":"phantom blast","开启补给箱 · 获得「":"Open the supply box and get \"","开始":"start","开局即怪潮，属性翻倍，只给硬核构筑":"There is a strange tide at the beginning, the attributes are doubled, only for hardcore builds","开局只有普攻 · 升级三选一只出属性与技能，藏品 / 诅咒来自波间事件":"There is only basic attack at the beginning. Upgrade and choose one of three to get attributes and skills. The collection/curse comes from the wave event.","开局重掷 +1":"Opening reroll +1","开局金币 +35":"Starting gold +35","弓箭":"bow and arrow","弓箭 · 位移":"Bow and arrow · displacement","弓箭 · 持续伤害":"Bow and arrow · continuous damage","弓箭 · 易伤":"Bow and arrow · easy to damage","弓箭 · 清场":"Bow and arrow · clearing the area","弓箭 · 直线":"Bow and arrow · straight line","弓箭 · 精准":"Bow and arrow · Accurate","弓箭 · 自动追猎":"Bow and arrow · automatic hunting","弓箭 · 范围":"Bow and arrow range","弓箭 · 连射":"Bow and arrow · continuous shooting","弓箭 · 连杀":"Bow and arrow ·Kill streak","弓箭 · 预判控场":"Bow and arrow · Predictive field control","弓箭手":"Archer","弦":"string","弱":"weak","弹体命中后小范围爆炸；法力低于 20 时技能伤害下降 30%。":"The projectile explodes in a small area after hitting it; when the mana is less than 20, the skill damage is reduced by 30%.","弹幕与相位":"Barrage and phase","强":"Strong","强健体魄":"Strong body","强制分裂：半血分身 ×":"Forced split: half-blood clone ×","当前主动技能等级":"Current active skill level","当前没有诅咒":"There is currently no curse","当前浏览器不支持置顶小窗（需 Chrome / Edge 116+）":"The current browser does not support sticky windows (requires Chrome / Edge 116+)","当前浏览器不支持置顶小窗，请使用 Chrome / Edge 116 及以上版本":"The current browser does not support sticky windows, please use Chrome / Edge 116 and above.","当铺里最常见的赃物。戴着它，你会慢慢觉得别人的血比自己的暖。":"The most common stolen items found in pawn shops. Wearing it, you will gradually feel that other people's blood is warmer than your own.","彗":"comet","彗星环绕":"Comet surrounds","影":"shadow","影披风":"Shadow Cloak","影烙印":"shadow brand","心":"heart","怎么发声":"How to pronounce","怒":"angry","怒气":"anger","怪 · ×":"Strange · ×","恍":"awed","悬停条目查看细节；触屏设备轻点条目查看":"Hover an item to see details; tap an item to see details on a touch screen device","愈":"heal","感电":"Induction","成长":"grow","成长 / 法师":"Growth/Mage","戒":"quit","戒面是一张半闭的眼。戴上后，你会在敌人流血时感到一阵不合时宜的愉悦。":"The ring face is a half-closed eye. Wearing it, you'll feel an untimely rush of pleasure as your enemies bleed.","战吼":"war cry","战士":"warrior","战斗":"fight","战斗恍惚":"fighting trance","战绩已清空，命运碎片、印记、图鉴与禁用列表保留":"The record has been cleared, but the destiny fragments, marks, illustrations and banned lists are retained.","战车冲撞":"Chariot collision","战鼓皮":"war drum skin","所有诅咒的负面效果翻转为收益":"All negative effects of curses are turned into benefits","扇形 90° 挥砍，命中积攒怒气；怒气过半时攻击附带范围溅射。":"Slash with a 90° fan shape, and the hit will accumulate anger; when the anger is over, the attack will cause a range splash.","手总比脑子先伸出去。钱是多了，可你也总站在最不该站的地方。":"The hand always reaches out before the mind. You have a lot of money, but you always stand in the wrong place.","扔手套是决斗的开始。这只手套扔出去过十七次，捡回来的只有十六次。":"Throwing the gloves is the start of the duel. This glove has been thrown out seventeen times, but it has been picked up only sixteen times.","技能":"Skills","技能 +1 级":"Skill +1 level","技能伤害":"Skill damage","技能伤害 +18% · 金币 +10%":"Skill damage +18% · Gold +10%","技能伤害 +20%":"Skill damage +20%","技能伤害 +22% · 冷却缩减 +5%":"Skill damage +22% · Cooldown reduction +5%","技能伤害 +25%":"Skill damage +25%","技能伤害 +25% · 经验 +12%":"Skill damage +25% · Experience +12%","技能伤害 -15%":"Skill damage -15%","技能伤害 ×1.25，最大法力 +20":"Skill damage ×1.25, maximum mana +20","技能命中回蓝":"Skills return mana on hit","技能命中敌人时回复":"Recover when skill hits enemy","技能命中敌人时回复 2 点法力，技能伤害 ×1.05":"When the skill hits an enemy, 2 mana points are restored, and the skill damage is ×1.05.","技能增伤":"Skill damage increase","技能成长":"Skill growth","技能槽已满":"Skill slot is full","技能槽已满：":"Skill slot is full:","技能等级":"Skill level","技能等级 Lv.":"Skill level Lv.","技能精研":"Skill refinement","技能精研 ·":"Skill refinement ·","技能精研「":"Skill refinement","技能精研：":"Skill refinement:","技能预览":"Skill preview","抄下碑文":"Copy the inscription","把已拥有的藏品按原购买价的":"Pay the original purchase price of the collection you already own","投掷战斧":"Throwing tomahawk","抗压":"Resistant to stress","护":"protect","护盾 减伤":"Shield damage reduction","抹去刻痕":"Erase the scratches","持有":"hold","持有 0 碎片":"Holds 0 shards","持有 0 金":"Holds 0 gold","挂在驿站檐角的小铃。风一响，赶路的人就忍不住加快脚步，哪怕前面是悬崖。":"A small bell hanging on the eaves of the inn. As soon as the wind blows, those on the road can't help but speed up their pace, even if there is a cliff ahead.","指定来源":"Specify source","指针不指北，只指“有东西的地方”。前任主人说它从不出错，只是不保证那东西是宝箱。":"The pointer does not point to north, but only to \"where there is something\". The previous owner said it never went wrong, but there was no guarantee the thing was a treasure chest.","捕兽夹":"bear trap","捕兽夹触发：短暂定身":"Bear trap trigger: temporarily immobilize","据说取自一位不愿死去的伯爵。牙根仍带着温热，握久了会听见有人在耳边劝你“再咬一口”。":"It is said to be taken from a count who did not want to die. The root of the tooth is still warm, and if you hold it for a long time, you will hear someone urging you to \"take another bite\" in your ear.","掠":"plunder","掠食":"Prey","掠食本能":"predatory instinct","控场":"Control the field","控场 / 风险":"Control/Risk","搁浅商队":"Stranded caravan","撞":"hit","撞墙":"hit the wall","收割":"harvest","收取货物 · 准备进入下一波":"Receive goods · Prepare to enter the next wave","收藏品":"collectibles","收藏品 ·":"Collectibles ·","攻击":"attack","攻击 +":"Attack +","攻击力":"Attack power","攻击力 +20%":"Attack power +20%","攻击力 +25% · 吸血 +5%":"Attack power +25% · Lifesteal +5%","攻击力 -12% · 每秒流失 0.4% 最大生命":"Attack power -12% · Loss of 0.4% of maximum health per second","攻击力 ×[1 +":"Attack power ×[1 +","攻击加成":"Attack bonus","攻击速度":"attack speed","攻击速度 +18%":"Attack speed +18%","攻速":"Attack speed","攻速 +20% · 吸血 +4%":"Attack speed +20% · Lifesteal +4%","攻速 +50%":"Attack speed +50%","攻速 -12% · 攻击力 -8%":"Attack speed -12% · Attack power -8%","攻速 -18% · 移速 -8%":"Attack speed -18% · Movement speed -8%","攻速 -25% · 移速 -10%":"Attack speed -25% · Movement speed -10%","攻速 / 机动":"Attack speed / maneuver","攻速 / 闪避":"Attack speed/dodge","攻速 / 风险":"Attack speed / risk","攻速流":"Attack speed flow","放出猎犬":"unleash the hounds","放弃新技能":"Give up new skills","放弃获得":"give up getting","故事藏品":"story collection","故事藏品 ·":"Story Collection ·","故事：":"Story:","敌人生命低于":"The enemy's health is lower than","教堂圣水兑了半瓶井水。神父说心诚则灵，你尝了一口，觉得主要还是井水在起作用。":"The church's holy water was half filled with well water. The priest said that sincerity leads to spiritual success. After you take a sip, you feel that the main effect is the well water.","数量":"Quantity","斧":"ax","斩杀线":"kill line","断头台上一片没擦干净的刃。它不挑主人，只挑残血的人。":"There was an unclean blade on the guillotine. It doesn't pick its masters, only those with weak blood.","新":"new","新纪录：最高波次":"New Record: Highest Wave","旋":"spin","旋风斩":"Whirlwind","无代价":"no price","无名石碑":"Unnamed Monument","无名钥匙":"nameless key","无咒面纱":"Unspelled Veil","无尸可起：自身攻击强化":"There is no corpse left to rise: Strengthen your own attack","无技能":"No skills","无效果可交换":"No effect can be exchanged","无此选项":"No option","无法禁用该条目":"The entry cannot be disabled","无法解锁":"Unable to unlock","无法锁定：重掷次数不足或该卡不可锁":"Unable to lock: Insufficient rerolls or the card cannot be locked","无目标":"No goal","无视诅咒的负面效果":"Ignore the negative effects of the curse","旧罗盘":"old compass","时长":"duration","时间凝滞":"time freeze","普攻有":"Basic attack has","普通":"Ordinary","普通攻击有 25% 概率额外射出一支同方向箭，第二支独立暴击":"Normal attacks have a 25% chance of shooting an additional arrow in the same direction, and the second arrow will critically hit independently.","晶":"Crystal","暂停":"pause","暂无可出售藏品":"There are currently no collections for sale","暂无诅咒":"No curse yet","暴":"violence","暴击":"critical hit","暴击 / 攻速":"Critical hit/Attack speed","暴击伤害":"Critical damage","暴击伤害 +30%":"Critical damage +30%","暴击伤害 +35%":"Critical damage +35%","暴击伤害 +40%":"Critical damage +40%","暴击流":"critical hit flow","暴击率":"Critical hit rate","暴击率 +10% · 暴击伤害 +20%":"Critical hit rate +10% · Critical hit damage +20%","暴击率 +10%，射程 ×1.2":"Critical hit rate +10%, range ×1.2","暴击率 +12%":"Critical hit rate +12%","暴击率 +4%":"Critical hit rate +4%","暴击率 -5% · 暴击伤害 -15%":"Critical hit rate -5% · Critical hit damage -15%","暴击透镜":"critical lens","更多敌人与更硬的属性，容错开始收紧":"With more enemies and tougher attributes, fault tolerance begins to tighten.","替换后新技能从 Lv.1 开始":"After replacement, the new skills start from Lv.1","最大法力":"Maximum mana","最大法力 -20 · 受到伤害 +15%":"Max Mana -20 · Damage taken +15%","最大法力 -25 · 冷却缩减 -6%":"Max Mana -25 · Cooldown Reduction -6%","最大生命":"maximum life","最大生命 -12% · 攻击力 -10% · 金币 -20%":"Maximum life -12% · Attack power -10% · Gold coins -20%","最大生命 -15% · 攻击力 -15% · 移速 -15% · 金币 -30%":"Maximum life -15% · Attack power -15% · Movement speed -15% · Gold coins -30%","最大生命 -15% · 每秒流失 0.3% 最大生命":"Maximum health -15% · Loss of 0.3% of maximum health per second","最大生命 -18% · 每秒法力 -3":"Max Life -18% · Mana per second -3","最大生命 -20% · 防御 -4":"Max HP -20% · Defense -4","最大生命 -22% · 攻速 -10%":"Max HP -22% · Attack Speed -10%","最大生命 -25%":"Maximum health -25%","最大生命 -8% · 防御 -2":"Max HP -8% · Defense -2","最终属性":"final properties","最终波次":"final wave","最高波次":"highest wave","未知":"unknown","未竟地图":"unfinished map","未被重力压制":"not suppressed by gravity","未解锁":"Not unlocked","未解锁条目不能禁用":"Unlocked entries cannot be disabled","未解锁：在任意一局中获得后开放查看与禁用":"Unlocked: open to view and disabled after being obtained in any game","本局印记：":"Seal of this Bureau:","本局印记：未装备（可在命运殿堂解锁）":"Mark of this game: Not equipped (can be unlocked in the Hall of Destiny)","本局没有升级决策":"This bureau has no decision to upgrade","本局没有获得收藏品":"This bureau did not obtain any collectibles","本局生效":"This office takes effect","本局结束":"End of this round","本局还没有收藏品":"There are no collections in this bureau yet","本次诅咒概率":"The probability of this curse","术士":"Warlock","机动":"maneuverable","杀光商队，夺走货物":"Kill all the caravans and take away the goods","杀光商队：4 名精英守卫已围上来，胜利后才能拿走货物":"Kill all the caravans: 4 elite guards have surrounded them. Only after victory can the goods be taken away.","条件或资源不足，无法选择":"Insufficient conditions or resources to choose","极乐锁链":"Chain of Bliss","极限输出":"Extreme output","构筑产出":"Build output","构筑复盘 · 关键决策 · 属性快照":"Build a review · Key decisions · Attribute snapshot","枯":"dry","架起铁壁：绕后或打破正面":"Put up an iron wall: go around the back or break the front","标准开局，适合熟悉战斗与构筑":"Standard start, suitable for familiarity with combat and construction","标记最近敌人 6 秒，其受到伤害 +25%":"Marks the nearest enemy for 6 seconds, taking +25% damage","格":"grid","格挡":"block","格挡减伤":"Block damage reduction","格挡扇区角度固定，不随等级变化":"The angle of the blocking sector is fixed and does not change with the level.","格挡角度":"Block angle","框":"box","梦":"dream","梦里有人和你签了字。醒来后法力少了，可你记住的咒文比昨天多。":"Someone signed with you in the dream. When you wake up, you have less mana, but you remember more spells than yesterday.","梦魔之角":"Nightmare's Corner","棱":"edge","棱镜里封着七道没散干净的魂。它们轮流替你施法，也轮流提醒你：下一个可能就是你。":"Seven souls that have not been scattered are sealed in the prism. They take turns casting spells for you, and they also take turns reminding you: You may be next.","槽 · Lv.":"Groove · Lv.","次":"times","次/秒":"times/second","欲":"Desire","欲望颈环":"desire neck ring","正在开启补给箱：保持驻留":"Opening supply box: stay parked","正在打开小窗…":"Opening small window...","正面 120° 扇形内受到的伤害降低 40%；侧身与背身不减":"Damage received within the 120° frontal sector is reduced by 40%; damage taken from the side and back is not reduced","正面刻“再来一次”，背面刻“最后一次”。赌徒都说它灵，只是没人活到验证。":"\"One more time\" is engraved on the front and \"Last time\" is engraved on the back. Gamblers say it works, but no one lives long enough to verify it.","正面格挡减伤":"Frontal block damage reduction","死亡分裂 2 只":"Death Split 2","死亡时以 30% 生命复活一次":"Resurrection once upon death with 30% health","残破家书":"Broken family letters","毅":"Yi","每 3 波可绕行 ·":"Can be detoured every 3 waves ·","每一道伤都像被什么东西舔过。疼得越清楚，你下手越准。":"Every wound felt like it had been licked by something. The clearer the pain, the more accurate your move will be.","每净化 1 个诅咒，恢复":"Each curse purified restores","每局首次致命伤保留 1 生命":"The first fatal wound in each round retains 1 life","每层诅咒 攻击力 +":"Each layer of curse Attack power +","每层诅咒：受到伤害 +2% / 生命回复效果 -2%":"Each layer of curse: Damage taken +2% / Life recovery effect -2%","每拾取 1 颗经验球，回复":"Each experience orb picked up will restore","每拾取一颗经验球回复 2 点法力，不超过法力上限":"Each experience orb picked up will restore 2 mana points, up to the maximum mana limit.","每次击杀后攻速 +5%，持续 4 秒，最多叠加 5 层":"After each kill, attack speed +5%, lasting 4 seconds, stacking up to 5 times","每秒回复":"Reply per second","每秒回复法力 +3，技能伤害 ×1.1":"Mana recovery +3 per second, skill damage ×1.1","每秒恢复":"Recovery per second","每秒最大生命":"Maximum lives per second","每秒法力":"mana per second","每秒流失":"Loss per second","每秒流失 0.8% 最大生命":"Loss 0.8% of maximum life per second","每秒流失 0.8% 最大生命 · 最大生命 -10%":"Loss of 0.8% of maximum life per second · Maximum life -10%","每秒生命":"lives per second","每类最多禁用 3 个":"Maximum of 3 banned per category","每获得 1 个诅咒，+":"For each curse gained, +","每获得 1 个诅咒，生命上限 +":"For each curse gained, maximum health +","毒":"Poison","毒液箭":"Venom Arrow","水手求来的护身符。它让手快如闪电，也让眼睛只看得见眼前三尺。":"Amulet requested by a sailor. It makes the hands as fast as lightning and the eyes can only see three feet in front of them.","求知镜":"Mirror of knowledge","没有可结算的负面效果":"No resolvable negative effects","没有诅咒 · 安全构筑":"No Curse · Safe Construct","治疗药水":"healing potion","法力":"Mana","法力回馈":"Mana feedback","法力在经脉里发酸发臭。你放不出几招，但每一招都带着腐蚀的甜味。":"The mana is sour and smelly in the meridians. You can't unleash a few moves, but every move carries a corrosive sweetness.","法力护盾":"Mana Shield","法力水晶":"Mana Crystal","法师":"mage","法师 / 收割":"Mage / Harvest","法师 / 梦魇":"Mage/Nightmare","法师 / 燃烧":"Mage/Burn","法师 · 位移":"Mage · Displacement","法师 · 削蓝":"Mage · Cut Blue","法师 · 召唤":"Mage·Summon","法师 · 回旋弹道":"Mage · Whirling Ballistic Trajectory","法师 · 回蓝":"Mage · Return to blue","法师 · 增伤":"Mage·Increase damage","法师 · 强控":"Mage · Forced Control","法师 · 控场":"Mage·Control","法师 · 曲线弹道":"Mage·Curve Trajectory","法师 · 爆发":"Mage · Explosion","法师 · 生存":"Mage·Survival","法师 · 续航":"Mage · Battery life","法师 · 聚怪爆发":"Mage · Gathering Monsters Explosion","法师 · 范围":"Mage · Range","法师 · 连锁":"Mage·Chain","法师怪":"mage monster","波":"wave","波 · 击杀":"wave · kill","波。":"Wave.","波前 · 稳推还是绕路，由你决定":"Wavefront · Steady push or detour, it’s up to you","波动魔弹":"Fluctuating magic bullet","波取得）":"wave obtained)","波后":"After the wave","波后 ·":"After wave ·","波后开放":"Open after wave","波固定 2 个不同 Boss + 3 个非 Boss 精英，怪物数量与属性 ×1.5；标记精英必掉 1 件藏品。":"The wave is fixed with 2 different bosses + 3 non-boss elites, the number and attributes of monsters ×1.5; marked elites will lose 1 collection.","波已清除":"wave cleared","波开始 · 敌人":"Wave Start · Enemy","波次":"waves","波次缩放：×":"Wave scaling: ×","波正常来袭，没有额外敌人。":"Waves come as normal, with no additional enemies.","波清除":"wave clear","泪":"tears","消耗 12% 最大生命，6 秒内攻击力 ×1.7":"Consumes 12% of maximum life, attack power ×1.7 within 6 seconds","消耗 18% 最大生命，立即获得 50 怒气，并在 8 秒内攻击力 +25%":"Consumes 18% of max health, instantly gains 50 Rage, and gains +25% attack power for 8 seconds","消耗 2 层连击，射出毒箭造成 110% 伤害，并使目标每秒损失 8% 攻击力的生命，持续 5 秒":"Consumes 2 stacks of combos, shoots poisonous arrows, causing 110% damage, and causing the target to lose 8% of attack power's health every second for 5 seconds.","消耗 3 层连击，在目标位置布置陷阱，6 秒内敌人进入则受到 80% 伤害并减速 40%":"Consumes 3 layers of combos to set up a trap at the target location. If the enemy enters within 6 seconds, they will receive 80% damage and be slowed down by 40%.","消耗 30 怒气，前方 120° 造成 170% 伤害，使命中敌人防御 -30%，持续 4 秒":"Consumes 30 rage, causes 170% damage at 120° in front, and reduces the enemy's defense by -30% for 4 seconds.","消耗 30 怒气，对周围 120px 内所有敌人造成 180% 攻击伤害":"Consumes 30 Rage and causes 180% attack damage to all enemies within 120px.","消耗 30 法力，对前方直线敌人造成 180% 技能伤害，并燃烧其 20% 当前法力（对无法力敌人转为额外伤害）":"Consumes 30 mana, causes 180% skill damage to enemies in a straight line in front, and burns 20% of their current mana (converted to additional damage to enemies without power)","消耗 45 怒气，向前突进 220px，对路径敌人造成 240% 伤害；对生命低于 20% 的敌人直接处决":"Consumes 45 rage, lunges forward 220px, causes 240% damage to enemies in the path; directly executes enemies with less than 20% health","消耗 45 法力，冻结周围 180px 内敌人 1.5 秒；冻结期间敌人受到伤害 +15%":"Consumes 45 mana and freezes enemies within 180px for 1.5 seconds; enemies take +15% damage during the freeze","消耗 5 层连击，一次射出 5 支扇形箭，每支 70% 伤害":"Consumes 5 stacks of combos to shoot 5 fan-shaped arrows at once, each with 70% damage","消耗 5 层连击，向扇形区域射出 8 支穿透箭，每支 90% 伤害":"Consumes 5 stacks of combos to fire 8 piercing arrows into the fan-shaped area, each with 90% damage","消耗 60 法力，在目标位置生成奇点，1 秒内将 620px 内所有敌人吸向中心（数量不限），随后对 140px 内造成 220% 伤害":"Consumes 60 mana to generate a singularity at the target location, sucking all enemies within 620px to the center within 1 second (no limit on the number), and then causing 220% damage to enemies within 140px","涌":"gushing","清空战绩":"Clear record","游侠":"Ranger","游侠 · 机动":"Ranger·Mobile","游戏正在小窗中运行":"The game is running in a small window","滚":"roll","火":"fire","火球术":"fireball","火球爆炸":"fireball explosion","灯":"lamp","灯油是诅咒熬的。灯越亮，你身上的黑纹越明显，钱袋也越鼓。":"Lamp oil is boiled by a curse. The brighter the light, the more obvious the dark lines on your body will be, and the more bulging your wallet will be.","灵魂棱镜":"Soul Prism","灼":"burn","灼烧":"burning","炮":"gun","点击装备":"Click on equipment","点法力":"mana","炼金术士用它找矿脉，后来发现看人喉咙更准。缺点是看得太清楚，反而下不了重手。":"Alchemists used it to find veins of minerals, and later discovered that it was more accurate at looking at people's throats. The disadvantage is that if you see it too clearly, you can't make a heavy move.","烙":"brand","烙印在看不见的地方。你总想躲，可一旦躲开，反击就格外狠。":"Imprinted in invisible places. You always want to dodge, but once you dodge, the counterattack will be extremely ruthless.","烙在锁骨下的黑印，夜里会微微发烫。它提醒你：被影子盯上的人，跑得总比常人快。":"The black mark branded under the collarbone will feel slightly hot at night. It reminds you: people who are targeted by shadows always run faster than ordinary people.","爆":"explode","爆发流":"burst flow","爆炸":"explosion","爆炸半径":"Explosion radius","爆裂箭":"Explosive Arrow","牙":"Teeth","牢笼":"cage","物理":"Physics","物理伤害":"physical damage","狂战之心":"Crazy fighting heart","狂暴":"violent","狂暴：攻速与技能节奏加快":"Fury: Attack speed and skill rhythm are accelerated","狙击与箭雨":"Sniper and arrow rain","狙击被打断":"Sniper interrupted","猎":"hunt","猎场守望":"Game Watch","猎场守望的最后一箭没有射穿你，只在你眉心留下一个记号。从那以后，你总差一点才能命中要害。":"The gamekeeper's last arrow did not penetrate you, leaving only a mark between your eyebrows. From then on, you were always just shy of hitting the mark.","猎场箭雨":"hunting arrows","猎手印记":"Hunter's Mark","猎手夹":"hunter clip","猎犬":"hound","献":"offer","献祭 -":"Sacrifice -","王":"king","王冠内侧刻着十几个被凿掉的名字。戴着它的人不会变强，只会偶尔梦见一座没有门的宫殿。":"There are more than a dozen chiseled names engraved on the inside of the crown. The person wearing it will not become stronger and will only occasionally dream of a palace without a door.","环":"ring","环形音波":"ring sound wave","环绕彗星":"orbiting comet","玻璃大炮":"glass cannon","珠":"beads","瓶":"bottle","瓶里封着一场没烧完的火。摇一摇，火苗会朝敌人方向歪头。":"There is an unfinished fire sealed in the bottle. Shake it and the flame will tilt its head in the direction of the enemy.","生命":"life","生命 /":"life /","生命/秒":"life/second","生命上限":"Life limit","生命上限 +":"Life limit +","生命不足":"Not enough life","生命低于":"life below","生命低于 40% 时，攻击力 +30%":"When health is below 40%, attack power +30%","生命加成":"health bonus","生命回复":"life regeneration","生命过低时攻击力 +":"Attack power + when health is too low","生命（固定）":"life (fixed)","生存":"Survive","生存 / 束缚":"survival / bondage","生存成长":"Survive and grow","用不知名指骨磨成的骰子。掷出六点时它会笑，掷出一点时它笑得更大声。":"A dice ground from an unknown finger bone. It laughs on a six and laughs louder on a one.","用结算获得的命运碎片解锁开局印记 ·":"Use the destiny fragments obtained from settlement to unlock the opening mark ·","用金币换战力。离开商店后直接进入第":"Exchange gold coins for combat power. After leaving the store, go directly to the","甲":"A","电":"electricity","疾行":"Run quickly","疾行靴":"Boots of Speed","疾风之靴":"Boots of the Wind","疾风步":"Wind Step","白纸与破碎的怀表拼合后的完整命运。表盘上不再是指针，而是一圈倒着走的刻度；自此以后，你身上每一条诅咒的负面都会被翻成收益。":"The complete destiny after the piece of white paper and the broken pocket watch are put together. There is no longer a pointer on the dial, but a circle of scales running backwards; from now on, every negative aspect of the curse on you will be turned into a benefit.","白骨将军":"Bone General","白骨将军的骨粉落进你的血里。你仍站着，但身体里有一小块已经开始风化。":"General Bones' bone powder falls into your blood. You're still standing, but a small piece of your body has begun to weather.","白骨牢笼":"bone cage","白骨牢笼已破":"The cage of bones has been broken","白骨牢笼已破：一根骨头被打碎":"The bone cage is broken: a bone is broken","百分比+":"Percent+","百分比-":"Percent -","的锁定被打破，技能中断":"The lock is broken and the skill is interrupted","皮肤下像有蚂蚁在爬。你出手越来越快，也越来越难从战斗里停下来。":"It feels like there are ants crawling under the skin. You strike faster and faster, and it becomes harder and harder to stop fighting.","皮革内侧刻着前任主人的名字，已被指甲划烂。它让你出手更快，也让伤口更疼。":"The previous owner's name was engraved on the inside of the leather, which had been scratched by fingernails. It makes you shoot faster and makes the wound hurt more.","盖过它的人都说生意兴隆，只有印章自己记得：每一笔利润后面都跟着一具尸体。":"Everyone who stamped it said business was booming, but only the stamp itself remembered: every profit was followed by a corpse.","盗贼公会的入门礼。披上它，你变轻了，也变薄了。":"The initiation ceremony of the Thieves Guild. Put it on and you become lighter and thinner.","盘":"plate","目标技能已不在槽位，本次精研作废":"The target skill is no longer in the slot, and this intensive research is invalid.","目标被动已不在列表中，本次精研作废":"The target passive is no longer in the list, and this intensive research is invalid.","盲":"blind","相位爆破":"Phase Blast","相框里没有照片，只有一层反复擦拭留下的薄痕。背面刻着一行小字：别让她看见我现在的样子。":"There were no photos in the frame, just a thin layer of scratches left by repeated wiping. There is a line of small words engraved on the back: Don't let her see what I look like now.","盾":"shield","盾兵":"Shield Soldier","盾兵全灭：":"All shield soldiers are destroyed:","盾击":"Shield Bash","盾牌格挡":"shield block","眼":"eye","眼前蒙上一层灰膜。你看不清远处，但一旦砍中，就砍得比谁都深。":"A layer of gray film covered my eyes. You can't see far, but once you hit it, it cuts deeper than anyone else.","瞬移 180px，并获得 1 秒无敌":"Teleport 180px and gain invincibility for 1 second","瞳":"Hitomi","矮人工匠的失败品：威力惊人，但炮身薄如酒瓶。他临终前说：“反正你们人类也不爱惜自己。”":"The failure of the dwarf craftsman: the power is amazing, but the gun body is as thin as a wine bottle. Before he died, he said: \"You humans don't care about yourselves anyway.\"","石":"stone","石化巨人的一片表皮。贴上去很安心，代价是你也开始像石头一样慢。":"A piece of skin from a petrified giant. It feels safe to stick to it, but the price is that you start to slow down like a stone.","石台上摆着未熄的烛火。供品还在，但拿走它的人似乎都没走远。":"There are unextinguished candles on the stone platform. The offering was still there, but whoever took it didn't seem to be far away.","石碑低语：诅咒「":"The stele whispers: Curse \"","石肤":"stone skin","石面上有一道没写完的签名。据说每个签下它的人都觉得自己能控制代价。":"There is an unfinished signature on the stone surface. Supposedly everyone who signed it felt they had control over the price.","矿洞里最常见的蓝色结晶。法师们拿它当电池，战士拿它当镇纸。":"The most common blue crystal in mines. Mages use it as a battery, and warriors use it as a paperweight.","研":"Research","破":"break","破军之势":"Breaking the army","破甲重击":"Armor Breaking Blow","破碎的怀表":"broken pocket watch","碎片":"fragments","碎片 · 已解锁":"Shard · Unlocked","碎片不足":"Not enough fragments","碑":"monument","碑面没有名字，只有一圈深深刻痕。刻刀仍插在缝隙里。":"There is no name on the monument, only a circle of deep marks. The carving knife was still stuck in the gap.","祭坛反噬：诅咒「":"Altar Backlash: Curse \"","祭坛沉默 · 下次献祭诅咒概率":"Altar Silence · Probability of Curse for Next Sacrifice","祸":"Disaster","禁用":"Disable","禁用 0 / 3 · 0 / 3":"Disabled 0 / 3 · 0 / 3","禁用藏品":"Disabled collection","离开商队 · 进入下一波":"Leave the caravan and enter the next wave","秒":"seconds","移动":"move","移动速度":"Movement speed","移动速度 +8%":"Movement speed +8%","移速":"Movement speed","移速 +60%":"Movement speed +60%","移速 -12%":"Movement speed -12%","移速 -20% · 闪避 -8%":"Movement speed -20% · Dodge -8%","移速 ×1.12，攻速 +0.1":"Movement speed ×1.12, attack speed +0.1","移除诅咒":"remove curse","稀有":"Rare","稳":"stable","空白相框":"Blank photo frame","穿云狙击":"Cloud-piercing sniper","穿云箭":"Cloud-Piercing Arrow","穿透箭":"penetrating arrow","符":"symbol","符文飞出后沿贝塞尔弧线回到当前位置，去程与回程各结算一次伤害":"After the rune flies out, it returns to the current position along the Bezier arc, and the damage is calculated once each on the outbound and return journeys.","第":"No.","第 1 波 ·":"Wave 1 ·","等级":"level","管理 →":"Management →","箭雨":"rain of arrows","箭雨来袭":"Arrows are coming","箱":"box","箱子开启：强制获得诅咒「":"Open the box: Forced to obtain the curse \"","箱子开启：获得收藏品「":"Open the box: get the collectible \"","箱子挡线":"Box line blocking","精灵游侠用月光搓成的弦。射得极远，但拉满一次要喘半天。":"The elf ranger made a string made of moonlight. It shoots very far, but it takes a long time to breathe once it's full.","精英":"Elite","精英狩猎":"elite hunting","精英狩猎 · 下一波额外精英，击杀必掉藏品":"Elite Hunting · The next wave of additional elites will drop the collection if you kill them","精英狩猎 · 数量 / 属性 ×1.5":"Elite Hunting · Quantity / Attribute ×1.5","精英狩猎 · 获得藏品「":"Elite Hunting · Acquire Collection \"","精英狩猎战利品：藏品「":"Elite Hunting Trophies: Collection \"","精英狩猎战利品：藏品已全部收集":"Elite Hunting Trophies: The collection is all collected","精英率":"elite rate","素":"vegetarian","纱":"yarn","织入面纱的是一段“未发生的诅咒”。戴上它，诅咒仍在，只是不再碰你。":"Woven into the veil is a \"curse that never happened.\" Wear it and the curse is still there, it just doesn't touch you anymore.","经济 / 运营":"Economics / Operations","经济流":"economic flow","经验球回蓝":"Experience orb returns blue","经验获取":"Experience gained","经验获取 +8%":"Experience gain +8%","结束交易，离开商队":"End the transaction and leave the caravan","绕行未知之地":"Detouring the unknown","绕行补给站":"Detour supply depot","继续":"continue","继续深入":"Continue to go deeper","继续深入 · +":"Go deeper · +","续航":"Battery life","缓":"slow","缚":"tie","缚心锁":"Heart-binding lock","罪鞭":"whip of sin","羞":"shy","羽":"Feather","翻滚":"roll","老兵退役时留下的护心镜。镜面坑坑洼洼，每一道凹痕都写着“我没退”。":"Breast shields left behind by veterans when they retire. The mirror surface is full of pits, and every dent says \"I didn't retreat.\"","老猎人的备用夹，锈得厉害。它夹住过狼、熊和三个偷猎者，最后一个至今没人找到。":"An old hunter's spare clip was badly rusted. It has trapped wolves, bears and three poachers, the last of which has never been found.","耳边总有一声没敲完的钟。它压着你的命和钱，却在每次暴击时替你多喊一嗓子。":"There is always an unfinished bell ringing in my ears. It costs your life and money, but gives you an extra shout every time you hit a critical hit.","职业":"Profession","肉铺老板的传家刀，刀背厚得能当砧板。他说：“切肉和切人，区别只是顾客会不会还价。”":"The butcher's heirloom knife has a back so thick it can be used as a cutting board. He said: \"The only difference between cutting meat and cutting people is whether the customer will counter-offer.\"","胸腔里像被掏空了一块。你轻了，快了，也更容易被一阵风撂倒。":"It felt like a piece of my chest had been hollowed out. You are lighter, faster, and more likely to be knocked down by a gust of wind.","能卖的藏品都处理完了，点「离开商队」继续。":"After all the collections that can be sold are processed, click \"Leave Caravan\" to continue.","腐化粘液":"Corrupt Slime","腐化粘液的酸还留在伤口边缘。它不疼，只是让你的盔甲一层层变薄。":"The acid that corrupted the mucus remained at the edges of the wound. It doesn't hurt, it just makes your armor thinner.","腹部总有一阵空落落的凉意。它催你不断施法，像在填一个填不满的洞。":"There is always a feeling of empty coolness in the abdomen. It urges you to keep casting spells, like filling a hole that cannot be filled.","膛":"chamber","自动攻击最近敌人 · 你只需走位与放技能":"Automatically attack the nearest enemy · You only need to move and use skills","自然生命恢复与流失归零":"Natural life restoration and loss return to zero","节点":"node","节点已碎":"Node is broken","苦修士每念一遍就勒紧一颗。他们说疼痛让人清醒，清醒的人不容易死。":"The ascetic tightens one every time he recites it. They say pain makes people sober, and people who are sober are less likely to die.","范围":"scope","荆":"Jing","荆棘念珠":"Rosary of Thorns","荆棘护甲":"Thorn Armor","药":"medicine","获取门槛：第":"Access threshold: No.","获得 30 金币，碑文内容无人能懂":"Earn 30 gold coins. No one can understand the content of the inscription.","获得 45 金币，不触发任何代价":"Get 45 gold coins without triggering any cost","获得「":"Obtain \"","获得时清空所有诅咒与其他藏品（保留命运翻转），并回满生命；若带有破碎的怀表，则合成为命运翻转":"When obtained, all curses and other collections will be cleared (retaining Fate Flip), and life will be restored; if it has a broken pocket watch, it will be synthesized into Fate Flip.","蓄力…":"Accumulating strength…","藏品":"Collection","藏品 0 / 48 · 诅咒 0 / 23":"Collection 0 / 48 · Curse 0 / 23","藏品 · 未知":"Collection · Unknown","藏品「":"Collection \"","藏品与诅咒图鉴":"Collections and Curses Illustrated Books","藏品与诅咒图鉴预览":"Collection and Curses Illustrated Preview","藏品已全部收集":"All collections have been collected","藏品已集齐":"The collection has been collected","藏品附带诅咒：":"The collection comes with a curse:","藏品：":"Collection:","蚀":"eclipse","蜡泪人偶":"Wax Tears Doll","蝙蝠":"bat","血契石":"blood pact stone","血契石上那道没写完的签名终于渗出血来。你每走一步，都在替某个看不见的人偿还利息。":"The unfinished signature on the blood contract stone finally oozed blood. Every step you take, you are paying back the interest for someone invisible.","血嫁衣":"blood wedding dress","血怒":"blood rage","血怒 攻击 ×":"Blood Rage Attack ×","血色祭坛":"Blood Altar","血里结了细冰。你动作慢，但碰到你的人也会跟着僵住。":"There was fine ice in the blood. You move slowly, but anyone who touches you will also freeze.","行囊":"Luggage","补给":"supplies","补给站":"supply depot","补给箱":"supply box","补给箱已空：能拿的藏品都已收集":"The supply box is empty: all available items have been collected","表":"table","表盖裂了一道细缝，指针停在 3:17，再也没有动过。把它贴在耳边，能听见两声滴答：一声来自表里，另一声像是从很远的地方应答。表壳内侧刻着半句话——“另一半在……”。":"There was a small crack in the cover, and the hands stopped at 3:17 and never moved again. Put it against your ear and you can hear two ticks: one from outside and inside, and the other as if responding from a far away place. Half of a sentence is engraved on the inside of the case - \"The other half is...\".","袋":"bag","袋口缝着九枚不同教派的封印。每解开一枚，钱袋就鼓一点，你的脸色就白一点。":"There are nine seals of different sects sewn on the bag's mouth. Every time you untie a piece, the money bag will bulge a little bit, and your face will turn a little whiter.","被":"Be","被动":"Passive","被动 ·":"Passive ·","被动 · 不占技能槽 · 永久生效":"Passive · Does not occupy skill slot · Permanent","被动不占技能槽，精研后永久生效":"Passive does not occupy the skill slot and becomes permanent after refinement.","被动精研「":"Passive research","被动精研：":"Passive research:","裂":"crack","裂地猛击":"Earthshatter","装备":"Equipment","角":"angle","角尖残留着别人梦里的温度。它让法术更锋利，也让你的睡眠越来越浅。":"The tip of the corner retains the warmth of someone else's dream. It makes your spells sharper and your sleep shallower.","角色属性":"Role attributes","角色技能预览":"Character skill preview","解锁 ·":"Unlock ·","解锁并装备「":"Unlock and equip \"","触发一次随机事件，可能得到宝物，也可能付出生命与金币。":"Trigger a random event, you may get treasures, or you may pay life and gold coins.","誓词只有一句：“直到死亡把我们分开。”可死亡看起来并不打算守约。":"The oath has only one sentence: \"Until death do us part.\" \"But Death doesn't seem to intend to keep his promise.","记":"remember","诅咒":"Curse","诅咒 · 命运翻转 + 无咒面纱：负面已无视":"Curse · Fate Reversal + Uncursed Veil: Negatives have been ignored","诅咒 · 命运翻转：负面翻转为收益":"Curse · Fate Reversal: Negative flips into gains","诅咒 · 无咒面纱：已无视负面":"Curse · Curseless Veil: Ignores negative effects","诅咒 · 未知":"Curse · Unknown","诅咒 · 永久保留":"Curse · Keep forever","诅咒·丧钟":"Curse·Death Knell","诅咒·反噬":"Curse·Backlash","诅咒·夜缚":"Curse·Nightbind","诅咒·奥蚀":"Curse·Arcane","诅咒·枯手":"Curse·Withered Hand","诅咒·枯萎":"Curse·Blight","诅咒·梦契":"Curse·Dream Pact","诅咒·欲念":"Curse·Desire","诅咒·残暴":"Curse·Cruelty","诅咒·法蚀":"Curse·Erosion","诅咒·流血":"Curse·Bleeding","诅咒·烙印":"Curse·Brand","诅咒·猎印":"Curse·Hunting Mark","诅咒·痛缚":"Curse·Bound","诅咒·盲眼":"Curse·Blindness","诅咒·空巢":"Curse·Empty Nest","诅咒·空膛":"Curse·Empty Chamber","诅咒·虚无":"Curse · Nothingness","诅咒·血契":"Curse·Blood Pact","诅咒·血婚誓":"Curse·Blood Wedding Vow","诅咒·血誓":"Curse·Blood Oath","诅咒·贪婪":"Curse·Greed","诅咒·贪手":"Curse·Greedy Hand","诅咒·迟滞":"Curse·Retardation","诅咒·酸蚀":"Curse·Acid Erosion","诅咒·重压":"Curse·Stress","诅咒·铁镣":"Curse·Iron Shackles","诅咒·霜脉":"Curse·Frost Vein","诅咒·饥荒":"Curse·Famine","诅咒·骨枯":"Curse·Bone","诅咒「":"Curse \"","诅咒侵蚀":"Cursed Erosion","诅咒侵蚀：受伤 +":"Cursed Erosion: Damage +","诅咒印记：":"Cursed Mark:","诅咒层数":"Curse Layers","诅咒层数 -1（最低 0）":"Curse stacks -1 (minimum 0)","诅咒层数攻击曲线":"Curse layer attack curve","诅咒概率随献祭递增":"The probability of curse increases with sacrifice","诅咒流 · 攻击曲线":"Curse Flow·Attack Curve","诅咒流 · 混合":"Cursed Flow·Mixed","诅咒流 · 经济":"Cursed Flow·Economy","诅咒：":"Curse:","负面效果已全部无视":"All negative effects have been ignored","货单上的藏品都已买下，点「离开商队」继续。":"All the collections on the manifest have been purchased, click \"Leave Caravan\" to continue.","货单上还有":"There's also something on the manifest","货单上陈列":"displayed on the manifest","贪":"Greedy","贪婪之瞳":"Eye of Greed","购买 ·":"Purchase ·","购买失败，金币已退回":"Purchase failed, gold coins have been returned","贯":"through","资源":"Resources","资源 -":"Resources -","资源不足":"Insufficient resources","赌徒 / 暴击":"Gambler/Crit","走":"go","走位 / 闪避":"Movement/dodge","走位流":"bit flow","跳过":"skip","跳过 +":"Skip +","跳过奖励，换取":"Skip rewards and exchange for","身上没有可出售的藏品":"I have no collection for sale","躯":"body","车辕断在泥里，货箱却没被翻动。主人也许只是先走了一步。":"The carriage shaft was broken in the mud, but the cargo box was not turned over. The master may have just taken the first step.","输出":"output","输出成长":"Output growth","迅捷":"Swift","运营":"Operation","运营 / 探索":"Operation/Exploration","近战":"Melee","近战 / 距离":"Melee / distance","近战 / 重击":"Melee / Heavy attack","近战 · 增伤":"Melee · Increased damage","近战 · 控制":"Melee · Control","近战 · 控场":"Melee · Control","近战 · 收割":"Melee · Harvest","近战 · 清场":"Melee · Clear the field","近战 · 爆发":"Melee · Burst","近战 · 生命换怒气":"Melee · Life for rage","近战 · 破甲":"Melee · Armor Breaking","近战 · 突进":"Melee · Rush","近战 · 远程":"Melee · Ranged","近战 · 逆境":"Melee · Adversity","返回主菜单":"Return to main menu","返回商队":"Return to caravan","这件藏品已经不在货单上":"This collection is no longer on the inventory","这件藏品已经不在身上":"This collection is no longer with me","进入商队守卫战：击败 1 名重装、2 名弓箭、1 名法师（全员精英），胜利后获得":"Enter the caravan guard battle: Defeat 1 heavy armor, 2 archers, and 1 mage (all elites), and obtain after victory","进入战斗":"Enter the battle","进入时自动 roll 该职业的属性区间，点击职业卡即确认":"Automatically roll the attribute range of the profession when entering. Click on the profession card to confirm.","远程 · 技能 · 控场":"Remote · Skill · Field Control","远程 · 高频 · 暴击":"Remote · High Frequency · Critical Hit","连击":"combo","连锁闪电":"chain lightning","追":"chase","追猎箭":"hunting arrow","退出小窗":"Exit small window","退出小窗 · 回到大窗口":"Exit small window · Return to large window","适配：":"Adaptation:","逆":"reverse","选择 →":"Select →","选择「":"Select \"","选择一张卡继续 · 稀有度越高越罕见":"Select a card to continue · The higher the rarity, the rarer it is","选择下一站":"Select next stop","选择职业":"Choose a career","速":"speed","遗忘王冠":"Forgotten Crown","酸":"Acid","酸液吸附":"Acid adsorption","酸液喷发":"acid eruption","重 roll":"heavy roll","重 roll（剩 1 次）":"Re-roll (1 remaining)","重 roll（已用尽）":"Heavy roll (exhausted)","重力压制":"Gravity suppression","重力压制：攻速 -":"Gravity Suppression: Attack Speed -","重力锁链":"gravity chain","重掷":"re-roll","重掷 ×":"Reroll ×","重掷券":"re-roll coupon","重掷次数":"Number of rerolls","重掷次数 +1":"Number of rerolls +1","重掷次数已用尽":"The number of rerolls has been exhausted","重新开始":"Start over","重装兵":"Heavy troops","重装冲撞":"Heavy collision","重装统领":"Heavy Commander","重装统领倒下后，它的铁靴仍踩在你肩上。每次挥刀都比上一次更沉。":"After the heavy commander falls, his iron boots are still on your shoulders. Each swing of the knife was heavier than the last.","野蛮冲撞":"brutal collision","金":"gold","金币":"gold coins","金币 +35% · 经验 +10%":"Gold +35% · Experience +10%","金币 -25% · 移速 -10%":"Gold coins -25% · Movement speed -10%","金币不足（需":"Insufficient gold coins (need","金币与经验 +15%":"Gold coins and experience +15%","金币加成":"gold coin bonus","金币获取":"Get gold coins","金币购买藏品":"Gold coins to buy collections","金起":"Jinqi","金起，越稀有越贵。":"Starting from gold, the rarer it is, the more expensive it is.","金起，越稀有越贵；货单上的藏品都能买下。":"Starting from gold, the rarer the item, the more expensive it is; all the collections on the inventory can be bought.","金起，越稀有越贵；货单里的藏品都能买下，不附带诅咒":"Starting from gold, the rarer the more expensive it is; all the collections in the inventory can be purchased without curses attached.","金，买下藏品「":"Gold, bought the collection \"","钟":"clock","钢铁意志":"iron will","钢铁碾压者":"steel crusher","钥":"key","钥匙齿纹早就磨平了，挂在腰间会发出很轻的响。你总觉得它应该能打开某扇门，但一直没找到那扇门。":"The key's tooth pattern has long been smoothed, and it will make a very light sound when hung around the waist. You always feel like it should open some door, but you never find that door.","铁":"iron","铁壁":"iron wall","铁壁失衡，陷入硬直":"The iron wall is unbalanced and falls into a rigid state","铁壁架盾":"iron ledge shield","铁壁破碎，陷入硬直":"The iron wall is broken, falling into hardness","铁心护符":"Iron Heart Amulet","铁心护符 · 不倒":"Iron Heart Talisman · Not Falling","铁心护符：以 1 点生命撑住":"Amulet of Iron Heart: Hold on with 1 life","铁蒺藜":"Tribulus","铁躯":"iron body","铃":"bell","链":"chain","链节上刻满看不懂的祷词。缠在手腕上时，疼痛和快感会同时变得迟钝。":"The chain links were engraved with incomprehensible prayers. When wrapped around the wrist, pain and pleasure are dulled simultaneously.","锁":"lock","锁定":"Lock","锁链落空":"chain failed","锐利之刃":"sharp blade","锐眼":"sharp eyes","镜":"mirror","镣":"shackles","长弓弦":"long bow string","闪":"flash","闪现":"flash","闪电在最多 4 个敌人间跳跃，每跳递减 20%":"Lightning jumps between up to 4 enemies, decreasing by 20% with each jump.","闪避":"dodge","闪避 +10% · 暴击伤害 +25%":"Dodge +10% · Critical damage +25%","闪避 +8%":"Dodge +8%","闪避 / 暴击":"Dodge/Crit","闪避流":"dodge flow","防御":"defense","防御 +8，最大生命 ×1.15":"Defense +8, Max HP ×1.15","防御 -5 · 每秒流失 0.5% 最大生命":"Defense -5 · Loss 0.5% of maximum health per second","防御 -6 · 最大生命 -8%":"Defense -6 · Max HP -8%","防御力":"Defense","防御力 +15%":"Defense +15%","防御力 +20%":"Defense +20%","防御力 -15% · 受到伤害 +12%":"Defense -15% · Damage received +12%","附带诅咒 ·":"Comes with a curse ·","陨":"fall","陨石术":"Meteorite","陨石来袭":"Meteor strikes","陷":"trap","陷阱射击":"trap shooting","陷阱触发":"Trap triggered","随机 +10% 某项属性":"Random +10% to a certain attribute","随机 roll 属性开局，升级三选一构筑，在诅咒的风险下注里挑战更高波次。":"Start with random roll attributes, upgrade one of three structures, and challenge higher waves in the cursed risk bet.","随机主动技能 +1 级并触发随机强化；有 30% 概率额外获得 1 个诅咒":"Random active skills +1 level and trigger random enhancements; there is a 30% chance of receiving an additional curse","随机强化":"Random reinforcement","随机肉鸽":"Random meat pigeon","随机肉鸽 · 构筑原型":"Random Meat Pigeon · Prototype Building","难度":"difficulty","雨":"rain","雷":"thunder","需要至少 1 个主动技能":"Requires at least 1 active skill","霜":"frost","霜缓":"Frost eases","非传说藏品属性反转；传说藏品与复活 / 斩杀 / 护盾等特性不变":"The attributes of non-legendary collections are reversed; the characteristics of legendary collections and resurrection/execution/shield remain unchanged.","靴":"boots","鞋底刻着一行小字：“跑得快的人，不需要盔甲。”落款已被磨平。":"There is a line of small words engraved on the sole: \"Those who run fast do not need armor.\" The inscription has been polished off.","鞭":"Whip","鞭梢嵌着细小的倒刺。挥动时它会自己找上最疼的地方，仿佛记得每一个旧主人。":"The tip of the whip is embedded with tiny barbs. When waving, it will find the most painful place on its own, as if it remembers every old owner.","音效已关闭":"Sound effects are off","音效已关闭 · 点击开启":"Sound effects are off · Click to turn on","音效已开启":"Sound effects are on","音效已开启 · 点击关闭":"Sound effects are on · Click to close","音效开关":"Sound effect switch","音爆标记":"sonic boom mark","页边写满批注，最后一页只有一句：“我算错了，但来不及改。”":"The margins of the page are filled with comments, and there is only one sentence on the last page: \"I made a mistake in my calculations, but it was too late to correct it.\"","项）":"items)","预警":"early warning","额外成长：":"Additional growth:","额外成长：每 5 级 1 项 ·":"Additional Growth: 1 per 5 levels ·","风":"wind","风暴护符":"Storm Talisman","风暴齐射":"storm salvo","风铃":"wind chimes","风险":"risk","风险：":"Risks:","馈":"feed","首次获得即解锁。已解锁条目可查看参数，并设为本局禁用；藏品与诅咒各最多禁用 3 个。":"Unlocked upon first acquisition. The parameters of unlocked entries can be viewed and set as disabled for this round; a maximum of 3 collections and curses can be disabled each.","驻留":"stay","骨制骰子":"bone dice","骨甲":"bone armor","骨甲 +":"Bone Armor +","骨甲 -1":"Bone Armor -1","骨甲尽碎，掉落骨片":"The bone armor is shattered and bone fragments fall off","骨矢与死灵":"Bone arrows and undead","骨矢齐射":"Bone Arrow Volley","骨裂":"Bone fracture","骰":"dice","骷髅兵":"Skeleton Soldier","高压怪群，走位与技能节奏都要跟上":"High-pressure monster group, the movement and skill rhythm must keep up.","高攻流":"High attack flow","高攻速 / 近战":"High attack speed / melee","高速直线箭矢，连击层数提升暴击；满层触发必暴击并清空。":"High-speed straight arrows, the number of combo layers increases the critical hit; triggering a full stack will result in a critical hit and clear the target.","魅":"Charming","魅魔指环":"Succubus Ring","鲜血献祭":"blood sacrifice","鹰":"eagle","鹰眼":"eagle eye","黏液跃击":"Slime Leap","鼓":"Drum","（下次仍会出现）":"(will still appear next time)","（技能效果 ×":"(Skill effect ×","（本次 +":"(This time +","（本次未跨 5 级）":"(This time we did not cross level 5)","（每层 +2% / -2%）":"(+2% / -2% per level)","（第":"(No.","（诅咒）":"(curse)","：下一波将出现堕落精英":":Fallen elites will appear in the next wave","：卖出藏品「":"：Sell collection \"","：当前被无咒面纱无视":":Currently ignored by Curseless Veil","：技能效果 ×":":Skill effect ×","：站进范围，连续驻留 5 秒开启":"：Stand into the range and stay there for 5 seconds to turn on","：花费":": spend"};

  /* 关键术语与按钮人工覆盖；这些优先于机器翻译。 */
  var EXACT = {
    /* 职业卡说明：机器直译会出现 anger / clear the target，手动改成游戏术语。 */
    '扇形 90° 挥砍，命中积攒怒气；怒气过半时攻击附带范围溅射。':
      'Sweep a 90° arc; hits build Rage, and above half Rage your attacks splash.',
    '高速直线箭矢，连击层数提升暴击；满层触发必暴击并清空。':
      'Fast straight arrows; Combo stacks raise Crit Chance, and at full stacks the next shot always crits and resets Combo.',
    '弹体命中后小范围爆炸；法力低于 20 时技能伤害下降 30%。':
      'Projectiles explode in a small radius on hit; below 20 Mana, skill damage is reduced by 30%.',
    '重 roll（剩 1 次）': 'Reroll (1 left)',
    '重 roll（已用尽）': 'Reroll (none left)',
    '进入战斗': 'Enter Battle',
    '随机肉鸽': 'Random Roguelite',
    '随机肉鸽 · 构筑原型': 'Random Roguelite · Build Prototype',
    '收藏品': 'Collectible',
    '藏品': 'Collectible',
    '藏品与诅咒图鉴': 'Collectible & Curse Codex',
    '藏品与诅咒图鉴预览': 'Collectible & Curse Codex Preview',
    '图鉴': 'Codex',
    '诅咒': 'Curse',
    '命运殿堂': 'Hall of Fate',
    '命运碎片': 'Fate Shards',
    '印记': 'Sigils',
    '小窗模式': 'Mini Window',
    '小窗模式 · 悬浮置顶': 'Mini Window · Always on Top',
    '小窗继续': 'Continue in Mini Window',
    '小窗模式（置顶悬浮，Chromium 116+）': 'Mini Window (Always on Top, Chromium 116+)',
    '游戏正在小窗中运行': 'Game is running in Mini Window',
    '小窗会悬浮在其他网页和窗口上方。': 'The mini window floats above other pages and windows.',
    '关闭小窗右上角的 ×，或点下面的按钮，即可回到这里。': 'Close the × in the top-right corner, or click the button below to return here.',
    '关闭小窗 · 回到大窗口': 'Close Mini Window · Back to Main Window',
    '普通': 'Common',
    '稀有': 'Rare',
    '史诗': 'Epic',
    '传说': 'Legendary',
    '技能等级': 'Skill Level',
    '：技能效果 ×': ' (skill power ×',
    '额外成长：': 'Extra growth: ',
    '主动': 'Active',
    '被动': 'Passive',
    '被动 · 不占技能槽 · 永久生效': 'Passive · No skill slot · Permanent',
    '负面效果已全部无视': 'All negative effects ignored',
    '没有可结算的负面效果': 'No negative effects to resolve',
    '无效果可交换': 'No effects to swap',
    '诅咒 · 永久保留': 'Curse · Permanent',
    'Boss 诅咒 · 击败后叠加': 'Boss Curse · Stacks after defeat',
    '诅咒 · 命运翻转：负面翻转为收益': 'Curse · Fate Reversal: negatives become benefits',
    '诅咒 · 无咒面纱：已无视负面': 'Curse · Veil of No Curses: negatives ignored',
    '诅咒 · 命运翻转 + 无咒面纱：负面已无视': 'Curse · Fate Reversal + Veil of No Curses: negatives ignored',
    '被动不占技能槽，精研后永久生效': 'Passives do not use skill slots; refinement is permanent',
    '替换后新技能从 Lv.1 开始': 'The new skill starts at Lv.1 after replacement',
    '近战': 'Melee',
    '弓箭': 'Archer',
    '法师': 'Mage',
    '战士': 'Warrior',
    '游侠': 'Ranger',
    '术士': 'Warlock',
    '连击': 'Combo',
    '怒气': 'Rage',
    '法力': 'Mana',
    '生命': 'Health',
    '生命值': 'Health',
    '最大生命': 'Max Health',
    '当前生命': 'Current Health',
    '攻击力': 'Attack',
    '防御力': 'Defense',
    '攻击速度': 'Attack Speed',
    '移动速度': 'Move Speed',
    '暴击率': 'Crit Chance',
    '暴击伤害': 'Crit Damage',
    '吸血': 'Lifesteal',
    '闪避': 'Dodge',
    '金币': 'Gold',
    '波次': 'Wave',
    '等级': 'Level',
    '职业': 'Class',
    '技能': 'Skill',
    '主动': 'Active',
    '被动': 'Passive',
    '事件': 'Event',
    '战斗': 'Battle',
    '商店': 'Shop',
    '精英': 'Elite',
    '补给站': 'Supply Cache',
    '难度': 'Difficulty',
    '开始': 'Start',
    '升级': 'Level Up',
    '首页': 'Home',
    '继续': 'Resume',
    '暂停': 'Pause',
    '已暂停': 'Paused',
    '重新开始': 'Restart',
    '返回主菜单': 'Back to Menu',
    '回主菜单': 'Back to Menu',
    '技能预览': 'Skill Preview',
    '清空战绩': 'Reset Record',
    '选择职业': 'Choose Class',
    '选择下一站': 'Choose Next Stop',
    '选择 →': 'Choose →',
    '进入战斗': 'Enter Battle',
    '本局结束': 'Run Over',
    '重掷': 'Reroll',
    '跳过': 'Skip',
    '管理 →': 'Manage →',
    '返回商队': 'Back to Caravan',
    '关闭 · 进入下一波': 'Close · Next Wave',
    '离开商队 · 进入下一波': 'Leave Caravan · Next Wave',
    '技能槽已满': 'Skill Slots Full',
    '放弃新技能': 'Discard New Skill',
    '主动技能最多 3 个': 'Max 3 Active Skills',
    '角色属性': 'Character Stats',
    '角色技能预览': 'Character Skill Preview',
    '角色技能预览（首页训练场）': 'Character Skill Preview (Training Ground)',
    '选择一张卡继续 · 稀有度越高越罕见': 'Choose a card to continue · Higher rarity is rarer',
    '构筑复盘 · 关键决策 · 属性快照': 'Build Recap · Key Decisions · Stat Snapshot',
    '悬停条目查看细节；触屏设备轻点条目查看': 'Hover for details; tap on touch devices',
    '自动攻击最近敌人 · 你只需走位与放技能': 'Auto-attack the nearest enemy · Just move and cast skills',
    '单机 · 单局制 · 无限波次': 'Single-player · Run-based · Endless Waves',
    '主循环已停止，计时与刷新全部冻结': 'Main loop stopped; timers and updates are frozen',
    '首次获得即解锁。已解锁条目可查看参数，并设为本局禁用；藏品与诅咒各最多禁用 3 个。':
      'Unlocked on first pickup. Unlocked entries show full stats and can be banned for this run; up to 3 each.',
    '右上角图鉴预览：首屏即可看到解锁进度与禁用位': 'Codex preview in the top-right: unlock progress and ban slots at a glance',
    '进入时自动 roll 该职业的属性区间，点击职业卡即确认': 'Stats are rolled on entry; click a class card to confirm',
    '随机 roll 属性开局，升级三选一构筑，在诅咒的风险下注里挑战更高波次。':
      'Roll your stats, build through level-up choices, and wager against curses to push higher waves.',
    '用结算获得的命运碎片解锁开局印记 · ': 'Unlock starting Sigils with Fate Shards earned from runs · ',
    '每 3 波可绕行 · ': 'A detour every 3 waves · ',
    '重 roll': 'Reroll',
    '表': '⌚',
    '逆': '↺',
    '返回首页': 'Back to Menu',
    '音效开关': 'Sound',
    '波已清除': 'Wave Cleared',
    '持有 0 金': 'Hold 0 Gold',
    '持有 0 碎片': 'Hold 0 Fate Shards',
    '本局印记：未装备（可在命运殿堂解锁）': 'Run Sigil: None (unlock in the Hall of Fate)',
    '小窗模式下原窗口的占位提示（游戏本体被搬进置顶小窗）':
      'Placeholder in the original window while the game runs in the mini window',
    '开关音效': 'Toggle sound',
    '音效已开启': 'Sound on',
    '音效已关闭': 'Sound off',
    '继续深入': 'Keep Going',
    '绕行补给站': 'Detour to Supply Cache',
    '已购买': 'Purchased',
    '禁用': 'Ban',
    '取消禁用': 'Unban',
    '解锁': 'Unlock',
    '已解锁': 'Unlocked',
    '装备': 'Equip',
    '装备中': 'Equipped',
    '已装备': 'Equipped',
    '故事藏品': 'Story Collectible',
    '属性强化': 'Attribute Upgrade',
    '单体被动': 'Single Passive',
    '单体技能': 'Single Skill',
    '技能精研': 'Skill Refinement',
    '命运合契': 'Fate Resonance',
    '附带诅咒': 'Bound Curse',
    'Boss 专属': 'Boss Only',
    '指定来源': 'Specific Source',
    '获取门槛：': 'Unlock: ',
    '未解锁': 'Locked',
    '未解锁：在任意一局中获得后开放查看与禁用': 'Locked: obtain it in any run to view details and ban it',
    '在任意一局中获得后解锁；未解锁不显示参数，也不能禁用': 'Unlocked by obtaining it in any run; locked entries show no stats and cannot be banned',
    '尚未解锁：在任意一局中获得后开放查看与禁用': 'Not unlocked yet: obtain it in any run to view details and ban it',
    '已禁用 · 不进入随机池': 'Banned · Excluded from random pool',
    '没有诅咒 · 安全构筑': 'No Curses · Safe build',
    '可解锁': 'Available',
    '碎片不足': 'Not enough Shards',
    '本局生效': 'Active this run',
    '点击装备': 'Click to equip',
    '新纪录': 'New Record',
    '历史最佳': 'Personal Best',
    '最终属性': 'Final Stats',
    '关键决策': 'Key Decisions',
    '移速': 'Move Speed',
    '生命上限': 'Max Health',
    '攻速': 'Attack Speed',
    '射程': 'Range',
    '构筑产出': 'Build Output',
    '本局没有获得收藏品': 'No collectibles this run',
    '需要至少 1 个主动技能': 'Requires at least 1 Active Skill',
    '暂无可出售藏品': 'No collectibles to sell',
    '藏品已集齐': 'All collectibles collected',
    '资源不足': 'Not enough resources',
    '风险：': 'Risk: ',
    '无此选项': 'Option unavailable',
    '当前没有诅咒': 'No Curses active',
    '重掷次数已用尽': 'No rerolls left',
    '无法锁定：重掷次数不足或该卡不可锁': 'Cannot lock: no rerolls left or this card cannot be locked',
    '凤凰羽触发：以 30% 生命复活': 'Phoenix Feather triggered: revived with 30% Health',
    '无法解锁': 'Cannot unlock',
    '已购入': 'Purchased',
    '已售出': 'Sold',
    '当前浏览器不支持置顶小窗（需 Chrome / Edge 116+）': 'This browser does not support always-on-top PiP (Chrome / Edge 116+)',
    '退出小窗 · 回到大窗口': 'Exit Miniwindow · Back to Main Window',
    '小窗模式 · 悬浮置顶': 'Miniwindow · Always on Top',
    '小窗模式（浏览器不支持）': 'Miniwindow (unsupported browser)',
    '正在打开小窗…': 'Opening Miniwindow…',
    '退出小窗': 'Exit Miniwindow',
    '小窗模式': 'Miniwindow',
    '小窗不可用': 'Miniwindow unavailable',
    '小窗继续': 'Continue in Miniwindow',
    '当前浏览器不支持置顶小窗，请使用 Chrome / Edge 116 及以上版本': 'This browser does not support always-on-top PiP. Use Chrome / Edge 116 or newer.',
    '小窗打开失败，请确认浏览器版本后重试': 'Failed to open Miniwindow. Check your browser version and try again.',
    '小窗打开失败，请确认浏览器允许画中画': 'Failed to open Miniwindow. Make sure Picture-in-Picture is allowed.',
    '已进入小窗模式 · 点一下画面即缩成小窗，Esc 仍可暂停': 'Miniwindow active · click the screen to shrink it; Esc still pauses',
    '发现补给箱：站进范围，连续驻留 5 秒开启': 'Supply Crate found: stand in range and stay for 5 seconds to open',
    '补给箱已空：能拿的藏品都已收集': 'Supply Crate empty: all available collectibles are already collected',
    '正在开启补给箱：保持驻留 5 秒': 'Opening Supply Crate: keep staying for 5 seconds',
    '图鉴预览': 'Codex Preview',
    '攻击': 'Attack',
    '防御': 'Defense',
    '暴击': 'Crit Chance',
    '资源': 'Resource',
    '攻速': 'Attack Speed',
    '前排 · 爆发 · 溅射': 'Frontline · Burst · Splash',
    '远程 · 高频 · 暴击': 'Ranged · Rapid · Crit',
    '远程 · 技能 · 控场': 'Ranged · Skills · Control',
    '困难': 'Hard',
    '噩梦': 'Nightmare',
    '地狱': 'Hell',
    '物理': 'Physical',
    '火': 'Fire',
    '冰': 'Frost',
    '雷': 'Lightning',
    '毒': 'Poison',
    '灼烧': 'Burn',
    '霜缓': 'Chill',
    '感电': 'Shock',
    '中毒': 'Poison',
    '狂暴': 'Frenzied',
    '坚硬': 'Tough',
    '迅捷': 'Swift',
    '分裂': 'Splitting',
    '重装统领': 'Heavy Commander',
    '钢铁碾压者': 'Iron Crusher',
    '腐化粘液': 'Corrupted Slime',
    '分裂与酸蚀': 'Split & Acid',
    '夜翼母皇': 'Nightwing Empress',
    '俯冲与尖啸': 'Dive & Shriek',
    '白骨将军': 'Bone General',
    '骨矢与死灵': 'Bone Arrows & Necromancy',
    '猎场守望': 'Hunt Warden',
    '狙击与箭雨': 'Snipe & Arrow Rain',
    '奥术畸体': 'Arcane Aberration',
    '弹幕与相位': 'Barrage & Phase',
    '命运翻转': 'Fate Reversal',
    '崭新命运': 'New Fate',
    '破碎的怀表': 'Broken Pocket Watch',
    '无咒面纱': 'Veil of No Curses',
    '血契': 'Blood Pact',
    '吸血鬼之牙': 'Vampire Fang',
    '玻璃大炮': 'Glass Cannon',
    '狂战之心': 'Berserker Heart',
    '贪婪之眼': 'Greedy Eye',
    '奥术宝珠': 'Arcane Orb',
    '长弓弦': 'Longbow String',
    '铁意志': 'Iron Will',
    '霜之心': 'Frost Heart',
    '商人印记': 'Merchant Sigil',
    '血新娘礼服': 'Blood Bride Dress',
    '初始补给箱': 'Starting Supply Crate',
    '发现补给箱': 'Supply Crate Found',
    '补给箱已空：能拿的藏品都已收集': 'Supply crate empty: all available collectibles collected',
    '白骨牢笼已破': 'Bone Cage broken',
    '白骨牢笼已破：一根骨头被打碎': 'Bone Cage broken: one bone shattered',
    '捕兽夹触发：短暂定身': 'Trap triggered: briefly immobilized',
    '奥术幻象出现：会复读一次弹幕': 'Arcane illusion appears: repeats one barrage',
    '4 名守卫倒下，商队货物已无主': 'All 4 guards down; the caravan cargo is unclaimed',
    '商队没有你未拥有的藏品了': 'The caravan has no collectibles you do not own',
    '身上没有可出售的藏品': 'You have no collectibles to sell',
    '这件藏品已经不在货单上': 'That collectible is no longer on the manifest',
    '购买失败，金币已退回': 'Purchase failed; Gold refunded',
    '条件或资源不足，无法选择': 'Requirements or resources not met',
    '无此选项': 'No such option',
    '当前没有诅咒': 'No active Curses',
    '重掷次数 +1': 'Rerolls +1',
    '重掷次数已用尽': 'No rerolls left',
    '无法锁定：重掷次数不足或该卡不可锁': 'Cannot lock: no rerolls left or card is not lockable',
    '凤凰羽触发：以 30% 生命复活': 'Phoenix Feather: revived at 30% Health',
    '铁心护符：以 1 点生命撑住': 'Iron Heart Sigil: survived at 1 Health',
    '目标被动已不在列表中，本次精研作废': 'Target passive is no longer available; refinement cancelled',
    '目标技能已不在槽位，本次精研作废': 'Target skill is no longer slotted; refinement cancelled',
    '图鉴解锁：': 'Codex unlocked: ',
    'Boss 击破：额外一次三选一': 'Boss defeated: one extra choice',
    '精英狩猎战利品：藏品已全部收集': 'Elite Hunt loot: all collectibles collected',
    '堕落精英已陨落：下次三选一保底传说': 'Fallen elite defeated: next choice guarantees a Legendary'
  };

  var LANG_KEY = 'rg_roguelite_lang_v1';
  var lang = 'zh';
  var appEl = null;
  var observedDocs = [];
  var textStore = new WeakMap();
  var attrStore = new WeakMap();
  var fieldStore = new WeakMap();
  var FIXED = new WeakMap();
  var labelOrig = null;
  var growthOrig = null;
  var translating = false;

  var RARITY_EN = { common: 'Common', rare: 'Rare', epic: 'Epic', legend: 'Legendary' };
  var DIFF_EN = { normal: 'Normal', hard: 'Hard', nightmare: 'Nightmare', hell: 'Hell' };
  var DISPLAY_FIELDS = [
    'name', 'desc', 'tag', 'title', 'label', 'hint', 'text', 'sub', 'role',
    'tagline', 'flavor', 'status', 'risk', 'costText'
  ];
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CANVAS: 1, CODE: 1, PRE: 1 };

  function hasCJK(s) {
    return /[\u3400-\u9fff]/.test(s);
  }

  function buildReverse() {
    var rev = {};
    Object.keys(EN).forEach(function (k) {
      var v = EN[k];
      if (v && !rev[v]) rev[v] = k;
    });
    Object.keys(EXACT).forEach(function (k) {
      var v = EXACT[k];
      if (v && !rev[v]) rev[v] = k;
    });
    return rev;
  }
  var REV = buildReverse();

  function fixEn(s) {
    if (!s) return s;
    return s
      .replace(/Random meat pigeon/gi, 'Random Roguelite')
      .replace(/Palace of Destiny/gi, 'Hall of Fate')
      .replace(/small window mode/gi, 'Mini Window')
      .replace(/Shards of destiny/gi, 'Fate Shards')
      .replace(/Gold coins/gi, 'Gold')
      .replace(/gold coins/gi, 'Gold')
      .replace(/Curse·/g, 'Curse · ')
      .replace(/Curse \u00b7/g, 'Curse · ')
      .replace(/Collections/g, 'Collectibles')
      .replace(/Collection/g, 'Collectible');
  }

  function localizeText(src) {
    if (lang === 'en') return tr(src);
    var core = String(src || '').trim();
    if (core && !hasCJK(core) && REV[core]) {
      var lead = String(src).match(/^\s*/)[0];
      var trail = String(src).match(/\s*$/)[0];
      return lead + REV[core] + trail;
    }
    return src;
  }

  function tr(src) {
    if (src === null || src === undefined) return src;
    var s = String(src);
    if (!s) return s;
    var lead = s.match(/^\s*/)[0];
    var trail = s.match(/\s*$/)[0];
    var core = s.trim();
    if (!core) return s;
    if (!hasCJK(core)) return s;
    var out = EXACT[core] || EN[core];
    /* 其余单字大多是图标 / 角标（咒、骨、影……），保留原字形，避免译成 table / reverse。 */
    if (!out && core.length === 1) return s;
    if (out) return lead + fixEn(out) + trail;
    var p = pattern(core);
    if (p !== null && p !== core) return lead + p + trail;
    return s;
  }

  function trPart(s) { return tr(s); }

  function pattern(core) {
    var RULES = [
      [/^藏品 (\d+) \/ (\d+) · 诅咒 (\d+) \/ (\d+)$/, 'Collectibles $1 / $2 · Curses $3 / $4'],
      [/^禁用 (\d+) \/ 3 · (\d+) \/ 3$/, 'Banned $1 / 3 · $2 / 3'],
      [/^禁用藏品 (\d+) \/ 3 · 禁用诅咒 (\d+) \/ 3$/, 'Banned Collectibles $1 / 3 · Banned Curses $2 / 3'],
      [/^已解锁 (\d+) \/ (\d+) · (\d+) \/ (\d+)$/, 'Unlocked $1 / $2 · $3 / $4'],
      [/^持有 (\d+) 碎片 · 已解锁 (\d+) \/ (\d+)$/, 'Hold $1 Fate Shards · Unlocked $2 / $3'],
      [/^持有 (\d+) 碎片$/, '$1 Fate Shards'],
      [/^持有 (\d+) 金$/, '$1 Gold'],
      [/^购买 · (\d+) 金$/, 'Buy · $1 Gold'],
      [/^最高波次 (\d+) · 最高等级 (\d+) · 累计击杀 (\d+) · 命运碎片 (\d+) · 印记 (\d+)\/(\d+)$/,
        'Best Wave $1 · Best Level $2 · Total Kills $3 · Fate Shards $4 · Sigils $5/$6'],
      [/^尚无记录 · 命运碎片 (\d+) · 印记 (\d+)\/(\d+)$/, 'No record yet · Fate Shards $1 · Sigils $2/$3'],
      [/^命运碎片 (\d+) · 印记 (\d+)\/(\d+)$/, 'Fate Shards $1 · Sigils $2/$3'],
      [/^(.+?) · Lv\.(\d+) · 第 (\d+) 波 · 击杀 (\d+) · 金币 (\d+)$/,
        function (m) { return trPart(m[1]) + ' · Lv.' + m[2] + ' · Wave ' + m[3] + ' · Kills ' + m[4] + ' · Gold ' + m[5]; }],
      [/^第 (\d+) 波已清除$/, 'Wave $1 cleared'],
      [/^第 (\d+) 波前 · 稳推还是绕路，由你决定$/, 'Before Wave $1 · Push on or take a detour?'],
      [/^第 (\d+) 波$/, 'Wave $1'],
      [/^第 (\d+) 波 · (.+)$/, function (m) { return 'Wave ' + m[1] + ' · ' + trPart(m[2]); }],
      [/^获取门槛：第 (\d+) 波后 · Boss 专属$/, 'Unlock: after Wave $1 · Boss only'],
      [/^获取门槛：第 (\d+) 波后 · 指定来源$/, 'Unlock: after Wave $1 · Specific source'],
      [/^获取门槛：第 (\d+) 波后$/, 'Unlock: after Wave $1'],
      [/^第 (\d+) 波开始 · 敌人 (\d+) 只$/, 'Wave $1 begins · $2 enemies'],
      [/^继续深入 · \+(\d+) 金币$/, 'Keep going · +$1 Gold'],
      [/^金币不足（需 (\d+)）$/, 'Not enough Gold (need $1)'],
      [/^(.+)：花费 (\d+) 金，买下藏品「(.+)」$/, function (m) {
        return trPart(m[1]) + ': paid ' + m[2] + ' Gold for collectible "' + trPart(m[3]) + '"';
      }],
      [/^(.+)：卖出藏品「(.+)」，\+(\d+) 金$/, function (m) {
        return trPart(m[1]) + ': sold collectible "' + trPart(m[2]) + '" for +' + m[3] + ' Gold';
      }],
      [/^回复 (\d+) 生命$/, 'Restore $1 Health'],
      [/^净化「(.+)」 · 恢复 (\d+)% 生命上限$/, function (m) {
        return 'Cleanse "' + trPart(m[1]) + '" · restore ' + m[2] + '% Max Health';
      }],
      [/^净化「(.+)」 · 诅咒层数 -1$/, function (m) {
        return 'Cleanse "' + trPart(m[1]) + '" · Curse stacks -1';
      }],
      [/^命运碎片不足：需要 (\d+)$/, 'Not enough Fate Shards: need $1'],
      [/^已装备「(.+)」$/, 'Equipped "$1"'],
      [/^解锁并装备「(.+)」$/, 'Unlocked and equipped "$1"'],
      [/^已禁用：(.+)$/, 'Banned: $1'],
      [/^已取消禁用：(.+)$/, 'Unbanned: $1'],
      [/^图鉴解锁：诅咒 · (.+)$/, 'Codex unlocked: Curse · $1'],
      [/^图鉴解锁：(.+)$/, 'Codex unlocked: $1'],
      [/^诅咒层数 (\d+)：下一波将出现堕落精英$/, 'Curse stacks $1: a Fallen Elite appears next wave'],
      [/^诅咒印记：(.+)$/, function (m) { return 'Curse mark: ' + trPart(m[1]); }],
      [/^被动精研：(.+) Lv\.(\d+) → Lv\.(\d+)$/, function (m) {
        return 'Passive refinement: ' + trPart(m[1]) + ' Lv.' + m[2] + ' → Lv.' + m[3];
      }],
      [/^技能精研：(.+) 随机强化 (.+)$/, function (m) {
        return 'Skill refinement: ' + trPart(m[1]) + ' randomly gained ' + trPart(m[2]);
      }],
      [/^命运合契：崭新命运 \+ 破碎的怀表 → 命运翻转$/, 'Fate Resonance: New Fate + Broken Pocket Watch → Fate Reversal'],
      [/^箱子开启：强制获得诅咒「(.+)」· 当前 (\d+) 层$/, function (m) {
        return 'Crate opened: forced Curse "' + trPart(m[1]) + '" · ' + m[2] + ' stacks';
      }],
      [/^箱子开启：获得收藏品「(.+)」$/, function (m) { return 'Crate opened: got collectible "' + trPart(m[1]) + '"'; }],
      [/^精英狩猎战利品：藏品「(.+)」$/, function (m) { return 'Elite Hunt loot: collectible "' + trPart(m[1]) + '"'; }],
      [/^Boss 战利品：(.+)「(.+)」$/, function (m) { return 'Boss loot: ' + trPart(m[1]) + ' "' + trPart(m[2]) + '"'; }],
      [/^Boss 诅咒叠加：(.+)（第 (\d+) 层）$/, function (m) {
        return 'Boss Curse stacked: ' + trPart(m[1]) + ' (stack ' + m[2] + ')';
      }],
      [/^(.+) 强制分裂：半血分身 ×(\d+)$/, function (m) {
        return trPart(m[1]) + ' forced split: half-Health clones ×' + m[2];
      }],
      [/^(.+) 升空：近战暂时打不到$/, function (m) { return trPart(m[1]) + ' airborne: melee cannot reach it'; }],
      [/^(.+) 召唤半血分身 ×(\d+)$/, function (m) { return trPart(m[1]) + ' summons half-Health clones ×' + m[2]; }],
      [/^(.+) 铁壁破碎，陷入硬直$/, function (m) { return trPart(m[1]) + ': Iron Wall shattered; stunned'; }],
      [/^(.+) 骨甲尽碎，掉落骨片$/, function (m) { return trPart(m[1]) + ': Bone Armor shattered; bone shards drop'; }],
      [/^(.+) 的锁定被打破，技能中断$/, function (m) { return trPart(m[1]) + ': lock broken; skill interrupted'; }],
      [/^(.+) 吸附被挣脱$/, function (m) { return trPart(m[1]) + ': pull broken'; }],
      [/^(.+) 架起铁壁：绕后或打破正面$/, function (m) { return trPart(m[1]) + ': Iron Wall raised — flank it or break the front'; }],
      [/^(.+) 吸附：持续移动或打痛它才能挣脱$/, function (m) { return trPart(m[1]) + ': pulled — keep moving or hurt it to break free'; }],
      [/^(.+) 放出猎犬$/, function (m) { return trPart(m[1]) + ' releases hounds'; }],
      [/^(.+) 狂暴：攻速与技能节奏加快$/, function (m) { return trPart(m[1]) + ' enraged: faster attacks and skills'; }],
      [/^(.+) 无尸可起：自身攻击强化 (\d+)%$/, function (m) { return trPart(m[1]) + ': no corpses — Attack +' + m[2] + '%'; }],
      [/^(.+) 亡者起身 ×(\d+)$/, function (m) { return trPart(m[1]) + ': undead rise ×' + m[2]; }],
      [/^盾兵全灭：(.+) 铁壁失衡，陷入硬直$/, function (m) { return 'Shieldmen wiped: ' + trPart(m[1]) + ': Iron Wall broken; stunned'; }],
      [/^正在开启补给箱：保持驻留 (\d+(?:\.\d+)?) 秒$/, 'Opening supply crate: hold for $1s'],
      [/^初始补给箱 ×(\d+)：站进范围，连续驻留 5 秒开启$/, 'Starting supply crates ×$1: stand in range and hold 5s to open'],
      [/^发现补给箱：站进范围，连续驻留 5 秒开启$/, 'Supply crate found: stand in range and hold 5s to open'],
      [/^(.+) · (\d+) 生命 \/ (\d+) 攻击$/, function (m) { return trPart(m[1]) + ' · ' + m[2] + ' Health / ' + m[3] + ' Attack'; }],
      [/^(.+) \+10%$/, function (m) { return trPart(m[1]) + ' +10%'; }],
      [/^藏品 (\d+) \/ (\d+)$/, 'Collectibles $1 / $2'],
      [/^诅咒 (\d+) \/ (\d+)$/, 'Curses $1 / $2'],
      [/^史莱姆 (\d+) \/ (\d+)$/, 'Slimes $1 / $2'],
      [/^新纪录：最高波次 (\d+) · 最高等级 (\d+)$/, 'New Record: Best Wave $1 · Best Level $2'],
      [/^历史最佳：波次 (\d+) · 等级 (\d+)$/, 'Personal Best: Wave $1 · Level $2'],
      [/^技能槽已满：(.+)$/, function (m) { return 'Skill slots full: ' + trPart(m[1]); }],
      [/^本局印记：(.+)$/, function (m) { return 'Run Sigil: ' + trPart(m[1]); }],
      [/^命运碎片 \+(\d+) · 累计 (\d+) · 可前往命运殿堂解锁开局印记$/, 'Fate Shards +$1 · Total $2 · Unlock starting Sigils in the Hall of Fate'],
      [/^风险：(.+)$/, function (m) { return 'Risk: ' + trPart(m[1]); }],
      [/^第 (\d+) 波开始 · 敌人 (\d+) 只$/, 'Wave $1 begins · $2 enemies'],
      [/^4 名守卫倒下，商队货物已无主$/, 'The 4 guards are down; the caravan cargo is unclaimed'],
      [/^继续深入 · \+(\d+) 金币$/, 'Descend Deeper · +$1 Gold'],
      [/^精英狩猎 · 下一波额外精英，击杀必掉藏品$/, 'Elite Hunt · extra elites next wave; marked kills drop a collectible'],
      [/^商队没有你未拥有的藏品了$/, 'The caravan has no collectibles you do not own'],
      [/^身上没有可出售的藏品$/, 'You have no collectibles to sell'],
      [/^杀光商队：4 名精英守卫已围上来，胜利后才能拿走货物$/, 'Wipe out the caravan: 4 elite guards have surrounded you; win to claim the cargo'],
      [/^这件藏品已经不在货单上$/, 'That collectible is no longer on the manifest'],
      [/^金币不足（需 (\d+)）$/, 'Not enough Gold (need $1)'],
      [/^购买失败，金币已退回$/, 'Purchase failed; Gold refunded'],
      [/^(.+)：花费 (\d+) 金，买下藏品「(.+)」$/, function (m) { return trPart(m[1]) + ': Spent ' + m[2] + ' Gold to buy "' + trPart(m[3]) + '"'; }],
      [/^这件藏品已经不在身上$/, 'That collectible is no longer in your inventory'],
      [/^(.+)：卖出藏品「(.+)」，\+(\d+) 金$/, function (m) { return trPart(m[1]) + ': Sold "' + trPart(m[2]) + '" for +' + m[3] + ' Gold'; }],
      [/^条件或资源不足，无法选择$/, 'Conditions or resources insufficient; cannot choose'],
      [/^回复 (\d+) 生命$/, 'Restored $1 Health'],
      [/^重掷次数 \+1$/, 'Rerolls +1'],
      [/^净化「(.+)」 · 恢复 (\d+)% 生命上限$/, function (m) { return 'Purged "' + trPart(m[1]) + '" · Restored $2% Max Health'; }],
      [/^净化「(.+)」 · 诅咒层数 -1$/, function (m) { return 'Purged "' + trPart(m[1]) + '" · Curse stacks -1'; }],
      [/^命运碎片不足：需要 (\d+)$/, 'Not enough Fate Shards: need $1'],
      [/^已装备「(.+)」$/, function (m) { return 'Equipped "' + trPart(m[1]) + '"'; }],
      [/^解锁并装备「(.+)」$/, function (m) { return 'Unlocked and equipped "' + trPart(m[1]) + '"'; }],
      [/^已禁用：(.+)$/, function (m) { return 'Banned: ' + trPart(m[1]); }],
      [/^已取消禁用：(.+)$/, function (m) { return 'Unbanned: ' + trPart(m[1]); }],
      [/^初始补给箱 ×(\d+)：站进范围，连续驻留 5 秒开启$/, 'Initial Supply Crates ×$1: stand in range and stay for 5 seconds to open'],
      [/^箱子开启：强制获得诅咒「(.+)」· 当前 (\d+) 层$/, function (m) { return 'Crate opened: gained Curse "' + trPart(m[1]) + '" · ' + m[2] + ' stacks'; }],
      [/^箱子开启：获得收藏品「(.+)」$/, function (m) { return 'Crate opened: gained Collectible "' + trPart(m[1]) + '"'; }],
      [/^（诅咒）开启补给箱 · 获得「(.+)」$/, function (m) { return '(Curse) Opened Supply Crate · Got "' + trPart(m[1]) + '"'; }],
      [/^开启补给箱 · 获得「(.+)」$/, function (m) { return 'Opened Supply Crate · Got "' + trPart(m[1]) + '"'; }],
      [/^(\d+) 怪 · ×(\d+(?:\.\d+)?)$/, '$1 enemies · ×$2'],
      [/^诅咒 (\d+) 层$/, '$1 Curse Stacks'],
      [/^(\d+) 层诅咒$/, '$1 Curse Stacks'],
      [/^(\d+) 件藏品$/, '$1 Collectibles'],
      [/^(\d+) 碎片$/, '$1 Fate Shards'],
      [/^(\d+) 金币$/, '$1 Gold'],
      [/^(\d+) 生命$/, '$1 Health'],
      [/^(\d+) 印记$/, '$1 Sigils'],
      [/^(\d+) 层$/, '$1 stacks'],
      [/^(\d+) 件$/, '$1'],
      [/^(\d+) 只$/, '$1'],
      [/^(\d+) 次\/秒$/, '$1/s'],
      [/^(\d+) 点$/, '$1'],
      [/^(\d+) 秒$/, '$1s'],
      [/^(\d+) 金$/, '$1 Gold'],
      [/^(\d+) 波$/, 'Wave $1'],
      [/^(\d+) 波前$/, 'before Wave $1'],
      [/^(\d+) 秒后$/, 'after $1s'],
      [/^(\d+) 个$/, '$1']
    ];
    for (var i = 0; i < RULES.length; i++) {
      var m = RULES[i][0].exec(core);
      if (!m) continue;
      var rep = RULES[i][1];
      if (typeof rep === 'function') return rep(m);
      return rep.replace(/\$(\d+)/g, function (_, n) { return m[Number(n)] || ''; });
    }
    return null;
  }

  function fixedFor(obj, field) {
    var m = FIXED.get(obj);
    return m && m[field];
  }

  function setField(obj, field, value) {
    var store = fieldStore.get(obj);
    if (!store) {
      store = {};
      fieldStore.set(obj, store);
    }
    if (store[field] === undefined) store[field] = value;
    obj[field] = lang === 'en' ? (fixedFor(obj, field) || tr(store[field])) : store[field];
  }

  function walkData(obj, seen) {
    if (!obj || typeof obj !== 'object' || seen.has(obj)) return;
    seen.add(obj);
    if (Array.isArray(obj)) {
      obj.forEach(function (v) { walkData(v, seen); });
      return;
    }
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if (typeof v === 'string') {
        if (DISPLAY_FIELDS.indexOf(k) >= 0) setField(obj, k, v);
        return;
      }
      if (k === 'resource' && v && typeof v === 'object' && typeof v.name === 'string') {
        if (!seen.has(v)) {
          seen.add(v);
          setField(v, 'name', v.name);
        }
        return;
      }
      if (v && typeof v === 'object') walkData(v, seen);
    });
  }

  function applyData() {
    if (!window.RG) return;
    var RG = window.RG;
    /* 稀有度 / 难度同名不同义：普通 = Common（稀有度）与 Normal（难度），必须单独固定 */
    if (RG.RARITY) {
      Object.keys(RG.RARITY).forEach(function (k) {
        if (RG.RARITY[k]) FIXED.set(RG.RARITY[k], { label: RARITY_EN[k] || RG.RARITY[k].label });
      });
    }
    if (RG.DIFFICULTIES) {
      RG.DIFFICULTIES.forEach(function (d) {
        if (d && DIFF_EN[d.id]) FIXED.set(d, { name: DIFF_EN[d.id] });
      });
    }
    var roots = [
      RG.CLASSES, RG.DIFFICULTIES, RG.ATTR_UPGRADES, RG.ATTR_LATE_UPGRADES,
      RG.SKILLS, RG.COLLECTIBLES, RG.CURSES, RG.ENEMIES, RG.CARAVAN_GUARDS,
      RG.BOSSES, RG.ELITES, RG.SIGILS, RG.EVENTS, RG.SHOP, RG.RARITY, RG.ELEMENTS
    ];
    roots.forEach(function (r) { if (r) walkData(r, new WeakSet()); });

    if (RG.EFFECT_LABEL) {
      if (!labelOrig) {
        labelOrig = {};
        Object.keys(RG.EFFECT_LABEL).forEach(function (k) { labelOrig[k] = RG.EFFECT_LABEL[k]; });
      }
      Object.keys(labelOrig).forEach(function (k) {
        RG.EFFECT_LABEL[k] = lang === 'en' ? tr(labelOrig[k]) : labelOrig[k];
      });
    }
    if (RG.GROWTH_LABEL) {
      if (!growthOrig) {
        growthOrig = {};
        Object.keys(RG.GROWTH_LABEL).forEach(function (k) { growthOrig[k] = RG.GROWTH_LABEL[k]; });
      }
      Object.keys(growthOrig).forEach(function (k) {
        RG.GROWTH_LABEL[k] = lang === 'en' ? tr(growthOrig[k]) : growthOrig[k];
      });
    }
  }

  function pct(v) { return Math.round(Math.abs(Number(v)) * 100); }

  function effect(key, value, res) {
    if (lang !== 'en') return res;
    var RG = window.RG || {};
    var out = {};
    Object.keys(res || {}).forEach(function (k) { out[k] = res[k]; });
    var label = (window.RG && RG.EFFECT_LABEL && RG.EFFECT_LABEL[key]) || key;
    function txt(t, sign) {
      out.text = t;
      if (typeof sign === 'boolean') out.sign = sign;
      return out;
    }
    var n = Math.abs(Number(value));
    switch (key) {
      case 'revive_once': return txt('Revive once at ' + pct(value) + '% Health', false);
      case 'executeThreshold': return txt('Execute enemies below ' + pct(value) + '% Health', false);
      case 'onHitSlow': return txt('Hits slow enemies by ' + pct(value) + '% for 1s', false);
      case 'damageTaken_mult':
        return txt('Damage taken ' + (Number(value) >= 1 ? '+' : '−') + pct(value - 1) + '%', false);
      case 'atkPerCurseCurve':
        return txt('Attack ×[1 + ' + pct(value) + '% × n/√(1+n/300)] (n = Curse stacks)', false);
      case 'atkPerCurse': return txt('Attack +' + pct(value) + '% per Curse stack', false);
      case 'cleanseHealPct': return txt('Restore ' + pct(value) + '% Max Health when a Curse is cleansed', false);
      case 'goldPerCurse': return txt('+' + Number(value) + ' Gold per Curse gained', false);
      case 'maxHpPerCurse': return txt('+' + Number(value) + ' Max Health per Curse gained', false);
      case 'curseVeil': return txt('Ignore all negative Curse effects', false);
      case 'curseBless': return txt('Negative Curse effects become benefits', false);
      case 'collectibleBless':
        return txt('Non-Legendary collectible stats are reversed; Legendary traits such as revive, execute and shields are unchanged', false);
      case 'clearCollectibles':
        return txt('On pickup: clear all Curses and other collectibles, keep Fate Reversal, and fully heal; fuses with Broken Pocket Watch into Fate Reversal', false);
      case 'noNaturalRegen': return txt('Natural Health regen and drain are reduced to zero', false);
      case 'lifesteal_add': return txt('Lifesteal ' + pct(value) + '% (healing = actual damage ×0.5)', false);
      case 'shieldBlock': return txt('Block ' + pct(value) + '% of damage from the front', false);
      case 'shieldArc': return txt('Block arc is fixed; it does not scale with level', false);
      case 'doubleShot': return txt(pct(value) + '% chance to fire an extra arrow on a basic attack', false);
      case 'arcaneEcho': return txt('+' + Number(value) + ' Mana per EXP orb', false);
      case 'lowHpAtk': return txt('+' + pct(value) + '% Attack at low Health', false);
      case 'lowHpThreshold': return txt('Low-Health bonus triggers below ' + pct(value) + '% Health', false);
      case 'killAtkSpeed': return txt('+' + pct(value) + '% Attack Speed after a kill', false);
      case 'killAtkDuration': return txt('Kill Attack Speed lasts ' + Number(value) + 's', false);
      case 'killStackMax': return txt('Kill Attack Speed stacks up to ' + Number(value), false);
      case 'manaOnSkillHit': return txt('+' + Number(value) + ' Mana when a skill hits', false);
      case 'regen_add':
        return txt((Number(value) >= 0 ? 'Regenerate ' : 'Lose ') + n + ' Health/s', false);
      case 'regenPct_add':
        return txt((Number(value) >= 0 ? 'Regenerate ' : 'Lose ') + pct(value) + '% Max Health/s', false);
      default:
        break;
    }
    if (key.indexOf('_mult') >= 0) {
      return txt(label + ' ' + (Number(value) >= 0 ? '+' : '−') + pct(value) + '%', false);
    }
    if (key.indexOf('_add') >= 0) {
      return txt(label + ' ' + (Number(value) >= 0 ? '+' : '−') + n, false);
    }
    if (RG.EFFECT_UNIT && RG.EFFECT_UNIT[key] === 'pct') {
      return txt(label + ' ' + (Number(value) >= 0 ? '+' : '−') + pct(value) + '%', false);
    }
    return txt(label + ' ' + (Number(value) >= 0 ? '+' : '−') + n, false);
  }

  function eachNode(root, fn) {
    if (!root) return;
    fn(root);
    var kids = root.childNodes;
    if (kids && kids.length) {
      for (var i = 0; i < kids.length; i++) eachNode(kids[i], fn);
    } else if (root.children && root.children.length) {
      for (var j = 0; j < root.children.length; j++) eachNode(root.children[j], fn);
    }
  }

  function isSkipped(node) {
    var p = node;
    while (p) {
      if (p.nodeType === 1) {
        if (SKIP_TAGS[p.tagName]) return true;
        if (p.getAttribute && p.getAttribute('data-i18n-skip') !== null) return true;
      }
      p = p.parentNode;
    }
    return false;
  }

  function translateTextNode(node) {
    if (isSkipped(node)) return;
    var rec = textStore.get(node);
    if (!rec) {
      rec = { src: node.nodeValue, out: null };
      textStore.set(node, rec);
    } else if (node.nodeValue !== rec.out) {
      rec.src = node.nodeValue;
    }
    var out = localizeText(rec.src);
    if (out !== node.nodeValue) {
      translating = true;
      rec.out = out;
      node.nodeValue = out;
      translating = false;
    } else {
      rec.out = node.nodeValue;
    }
  }

  function translateAttr(el, name) {
    if (!el.getAttribute || !el.setAttribute) return;
    if (isSkipped(el)) return;
    var val = el.getAttribute(name);
    if (!val) return;
    var recs = attrStore.get(el);
    if (!recs) {
      recs = {};
      attrStore.set(el, recs);
    }
    var rec = recs[name];
    if (!rec) {
      rec = { src: val, out: null };
      recs[name] = rec;
    } else if (val !== rec.out) {
      rec.src = val;
    }
    var out = localizeText(rec.src);
    if (out !== val) el.setAttribute(name, out);
    rec.out = out;
  }

  function applyDOM(doc) {
    doc = doc || document;
    if (!doc || !doc.body) return;
    eachNode(doc.body, function (node) {
      if (node.nodeType === 3) {
        translateTextNode(node);
      } else if (node.nodeType === 1) {
        translateAttr(node, 'title');
        translateAttr(node, 'aria-label');
        translateAttr(node, 'placeholder');
      }
    });
  }

  function observe(doc) {
    if (!doc || !doc.body || typeof MutationObserver === 'undefined') return;
    for (var i = 0; i < observedDocs.length; i++) if (observedDocs[i].doc === doc) return;
    var mo = new MutationObserver(function () {
      if (translating) return;
      applyDOM(doc);
    });
    mo.observe(doc.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['title', 'aria-label', 'placeholder']
    });
    observedDocs.push({ doc: doc, mo: mo });
  }

  function currentDocs() {
    var docs = [document];
    if (appEl && appEl.ownerDocument && appEl.ownerDocument !== document) docs.push(appEl.ownerDocument);
    return docs;
  }

  function applyAll() {
    currentDocs().forEach(function (d) {
      applyDOM(d);
      observe(d);
    });
  }

  function updateButton() {
    var btn = document.getElementById('btn-lang');
    if (!btn) return;
    btn.textContent = lang === 'en' ? '中文' : 'EN';
    var title = lang === 'en' ? 'Switch to Chinese' : '切换到英文';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    if (document.documentElement) document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.title = lang === 'en' ? 'Random Roguelite · Build Prototype' : '随机肉鸽 · 构筑原型';
  }

  function setLang(next, persist) {
    lang = next === 'en' ? 'en' : 'zh';
    if (persist !== false) {
      try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* ignore */ }
    }
    if (document.body && document.body.classList) {
      document.body.classList.toggle('lang-en', lang === 'en');
      document.body.classList.toggle('lang-zh', lang === 'zh');
    }
    applyData();
    updateButton();
    applyAll();
    if (window.RG && RG.ui && RG.ui.renderMenu && RG.game && RG.game.state === 'MENU') {
      try { RG.ui.renderMenu(); } catch (e) { /* ignore */ }
    }
    if (window.RG && RG.ui && RG.ui.renderRoute && RG.game && RG.game.state === 'ROUTE') {
      try { RG.ui.renderRoute(RG.game); } catch (e) { /* ignore */ }
    }
  }

  function toggle() { setLang(lang === 'en' ? 'zh' : 'en', true); }

  function init() {
    try {
      var saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'zh') lang = saved;
    } catch (e) { /* ignore */ }
    appEl = document.getElementById('app');
    if (document.body && document.body.classList) {
      document.body.classList.toggle('lang-en', lang === 'en');
      document.body.classList.toggle('lang-zh', lang === 'zh');
    }
    applyData();
    updateButton();
    var btn = document.getElementById('btn-lang');
    if (btn && btn.addEventListener) btn.addEventListener('click', toggle);
    applyAll();
  }

  RG.i18n = {
    get lang() { return lang; },
    t: function (s) { return lang === 'en' ? tr(s) : s; },
    tr: tr,
    setLang: setLang,
    toggle: toggle,
    applyData: applyData,
    applyDOM: applyDOM,
    applyAll: applyAll,
    effect: effect,
    hasCJK: hasCJK,
    isEnglish: function () { return lang === 'en'; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
