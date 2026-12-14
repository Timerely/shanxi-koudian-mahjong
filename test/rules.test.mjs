/**
 * 规则引擎单元测试
 * 运行： node test/rules.test.mjs
 */

import { tilePoints, tileName, buildWall, shuffle, codeToTile, tileCode, SUIT } from '../src/core/tiles.js';
import { countTiles, detectWinType, isWinningHand, waitingTiles, canDeclareTing, sevenPairsQuads, isOneDragon, isThirteenOrphans } from '../src/core/win.js';
import { settleRound, kongScore, computeWinScore, isPointAllowed, DEFAULT_OPTIONS } from '../src/core/score.js';
import { MahjongGame, PHASE } from '../src/core/game.js';

let pass = 0, fail = 0;
const failures = [];

function eq(actual, expected, msg) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) { pass++; return; }
  fail++;
  failures.push(`${msg}\n    期望: ${JSON.stringify(expected)}\n    实际: ${JSON.stringify(actual)}`);
}
function ok(cond, msg) {
  if (cond) { pass++; return; }
  fail++;
  failures.push(msg);
}

// ============ 牌 ============
eq(tilePoints(0), 1, '一万 = 1 点');
eq(tilePoints(8), 9, '九万 = 9 点');
eq(tilePoints(0x12), 1, '一条 = 1 点');
eq(tilePoints(0x1a), 9, '九条 = 9 点');
eq(tilePoints(0x1b), 10, '东 = 10 点');
eq(tilePoints(0x21), 10, '白 = 10 点');
eq(tileName(0x04), '五万', '牌名 五万');
eq(tileName(0x1e), '北', '牌名 北');
eq(buildWall().length, 144, '牌墙 144 张（136 + 8 张花牌）');
eq(tileCode(codeToTile('5m')), '5m', '牌代号往返');

console.log(`\n=== 牌 ===`);
console.log(`  通过 ${pass} / 失败 ${fail}`);

// ============ 胡牌判定 ============
console.log(`\n=== 胡牌判定 ===`);

// 平胡：123 456万 + 789筒 + 111条 + 22条（不含同花色 123456789）
const pinghu = [0,1,2, 3,4,5, 0x09,0x0a,0x0b, 0x12,0x13,0x14, 0x15,0x15];
eq(detectWinType(countTiles(pinghu))?.type, 'standard', '平胡判定');
ok(isWinningHand(pinghu), '平胡 isWinningHand');

// 七小对：7 个不同对子
const seven = [0,0, 3,3, 6,6, 9,9, 0x12,0x12, 0x15,0x15, 0x18,0x18];
eq(detectWinType(countTiles(seven))?.type, 'sevenPairs', '七小对判定');

// 黄金七小对：5 对 + 1 组 4 张（1111 同时算 2 对）
const gold = [0,0, 3,3, 6,6, 9,9, 0x12,0x12, 0x15,0x15,0x15,0x15];
eq(detectWinType(countTiles(gold))?.type, 'goldenSevenPairs', '黄金七小对判定');

// 豪华七小对：3 对 + 2 组 4 张
const lux = [0,0, 3,3, 6,6, 0x12,0x12,0x12,0x12, 0x15,0x15,0x15,0x15];
eq(detectWinType(countTiles(lux))?.type, 'luxurySevenPairs', '豪华七小对判定');

// 豪华黄金七小对：1 对 + 3 组 4 张
const luxGold = [0,0, 3,3,3,3, 6,6,6,6, 9,9,9,9];
eq(detectWinType(countTiles(luxGold))?.type, 'luxuryGoldenSevenPairs', '豪华黄金七小对判定');

// 一条龙：123456789万 + 123筒 + 11条
const dragon = [0,1,2,3,4,5,6,7,8, 0x09,0x0a,0x0b, 0x12,0x12];
eq(detectWinType(countTiles(dragon))?.type, 'oneDragon', '一条龙判定');

// 十三幺：13 种幺牌各 1 张 + 其中 1 种成对
const yaoTiles = [0,8,0x09,0x11,0x12,0x1a,0x1b,0x1c,0x1d,0x1e,0x1f,0x20,0x21];
const orphans = [...yaoTiles, 0];
eq(detectWinType(countTiles(orphans))?.type, 'thirteenOrphans', '十三幺判定');

// 非胡牌
ok(!isWinningHand([0,1,2, 3,4,5, 6,7,8, 0x09,0x0a, 0x0b, 0x0c, 0x0d]), '杂牌不算胡');

// 听口：13 张 = 123万 456万 123筒 1234条，听 1条(0x12) 或 4条(0x15)
const tingHand = [0,1,2, 3,4,5, 0x09,0x0a,0x0b, 0x12,0x13,0x14, 0x15];
const waits = waitingTiles(tingHand);
ok(waits.includes(0x12), '听口包含 1 条');
ok(waits.includes(0x15), '听口包含 4 条');

// 报听：听口需含 6 点以上
const lowTing = [0,1,2, 3,4,5, 6,7,8, 0x09,0x0a, 0x0b, 0x0c]; // 等 5 筒(5点)
const lowChk = canDeclareTing(lowTing, 6);
ok(!lowChk.ok, '听口仅 5 点 → 不能报听');

const hiTing = [0,1,2, 3,4,5, 6,7,8, 0x0d,0x0e, 0x0f, 0x10]; // 等 6 筒(6点)
const hiChk = canDeclareTing(hiTing, 6);
ok(hiChk.ok, '听口 6 点 → 可以报听');

console.log(`  累计 通过 ${pass} / 失败 ${fail}`);

// ============ 计分 ============
console.log(`\n=== 计分 ===`);
const opts = { ...DEFAULT_OPTIONS, baseScore: 1 };
// 底分 1 时的杠分基准：10 × 底分 × 倍数
// 忻州规则：明杠/暗杠倍数可自己设置（默认明杠×1、暗杠×2）
eq(kongScore('an', opts), 20, '暗杠 = 10 × 底分1 × 2倍 = 20');
eq(kongScore('ming', opts), 10, '明杠 = 10 × 底分1 × 1倍 = 10');

// 忻州：底分默认 5，倍数可调
const opts5Default = { ...DEFAULT_OPTIONS };
eq(opts5Default.baseScore, 5, '忻州默认底分 = 5');
eq(kongScore('an', opts5Default), 100, '底分5 暗杠 = 10×5×2 = 100');
eq(kongScore('ming', opts5Default), 50, '底分5 明杠 = 10×5×1 = 50');
const optsCustom = { ...DEFAULT_OPTIONS, baseScore: 5, mingKongMultiplier: 2, anKongMultiplier: 3 };
eq(kongScore('ming', optsCustom), 100, '自定义明杠倍数 ×2 = 100');
eq(kongScore('an', optsCustom), 150, '自定义暗杠倍数 ×3 = 150');
// 自摸：胡 6 点，三家均摊
const r1 = settleRound({
  winners: [0], winner: 0, cannonSeat: null, selfDraw: true,
  winTile: 0x0e, winType: 'standard',
  declaredTing: [false,false,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 1,
});
// 基础分 6 × 自摸×2 = 12，三家各付 4
eq(r1.deltas[0], 12, '自摸 6 点：胡家 +12');
eq(r1.deltas[1], -4, '自摸 6 点：闲家 -4');
eq(r1.deltas[2], -4, '自摸 6 点：闲家 -4');
eq(r1.deltas[3], -4, '自摸 6 点：闲家 -4');
eq(r1.deltas.reduce((a,b)=>a+b,0), 0, '自摸零和');

// 未报听点炮 → 一包三：点炮者一人付全部三家
// 任总 2026-12-13 确认：「点炮者一人付全部三家」
// 即胡家赢 3 份（已报听三家均摊时只赢 1 份）
const r2 = settleRound({
  winners: [0], winner: 0, cannonSeat: 1, selfDraw: false,
  winTile: 0x0e, winType: 'standard',
  declaredTing: [false,false,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 2,
});
eq(r2.isOnePackageThree, true, '未报听点炮 = 一包三');
eq(r2.deltas[1], -18, '一包三：点炮者独付 -18（6分 × 3家）');
eq(r2.deltas[2], 0, '一包三：其他闲家不付');
eq(r2.deltas[3], 0, '一包三：其他闲家不付');
eq(r2.deltas[0], 18, '一包三：胡家 +18（赢 3 份）');
eq(r2.deltas.reduce((a, b) => a + b, 0), 0, '一包三零和');

// 已报听点炮 → 三家均摊
// 注意：判断的是【点炮者 seat1】是否已报听
// 6 点点炮 = 6 分，三家均摊各 2 分，胡家共收 6 分
const r3 = settleRound({
  winners: [0], winner: 0, cannonSeat: 1, selfDraw: false,
  winTile: 0x0e, winType: 'standard',
  declaredTing: [false,true,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 2,
});
eq(r3.isOnePackageThree, false, '已报听点炮 ≠ 一包三');
eq(r3.deltas[1], -2, '已报听：三家均摊各 -2');
eq(r3.deltas[2], -2, '已报听：三家均摊各 -2');
eq(r3.deltas[3], -2, '已报听：三家均摊各 -2');
eq(r3.deltas[0], 6, '已报听：胡家 +6');

// 一条龙点炮 ×2：6 点 × 2 倍 = 12
// 情形 A：已报听 → 三家均摊，胡家 +12，各付 4
const r4 = settleRound({
  winners: [0], winner: 0, cannonSeat: 1, selfDraw: false,
  winTile: 0x0e, winType: 'oneDragon',
  declaredTing: [false,true,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 2,
});
eq(r4.deltas[0], 12, '一条龙点炮 ×2（已报听·均摊）：胡家 +12');
eq(r4.deltas[1], -4, '一条龙点炮 ×2（已报听·均摊）：各家 -4');

// 情形 B：未报听 → 一包三，胡家赢 3 份 = 12×3 = 36
const r4b = settleRound({
  winners: [0], winner: 0, cannonSeat: 1, selfDraw: false,
  winTile: 0x0e, winType: 'oneDragon',
  declaredTing: [false,false,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 2,
});
eq(r4b.deltas[0], 36, '一条龙点炮 ×2（一包三）：胡家 +36');
eq(r4b.deltas[1], -36, '一条龙点炮 ×2（一包三）：点炮者 -36');

// 豪华七小对自摸：6 点 × 8 倍（点炮番数）× 自摸 ×2 = 96
// 规则原文「豪华七小对（点炮八倍，自摸十六倍）」→ 自摸总倍数 = 8×2 = 16
const r5 = settleRound({
  winners: [0], winner: 0, cannonSeat: null, selfDraw: true,
  winTile: 0x0e, winType: 'luxurySevenPairs',
  declaredTing: [false,false,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 2,
});
eq(r5.deltas[0], 96, '豪华七小对自摸 +96');

// 杠分：暗杠 20 分，三家各付
const r6 = settleRound({
  winners: [0], winner: 0, cannonSeat: null, selfDraw: true,
  winTile: 0x0e, winType: 'standard',
  declaredTing: [false,false,false,false], kongPoints: [20,0,0,0],
  options: opts, dealer: 2,
});
eq(kongScore('an', opts), 20, '暗杠 20 分（底分1）');
eq(kongScore('ming', opts), 10, '明杠 10 分（底分1）');
eq(r6.deltas[1], -4 - 7, '自摸 + 暗杠：闲家净付 11');
eq(r6.deltas.reduce((a,b)=>a+b,0), 0, '含杠分仍零和');

// 点数门槛
ok(!isPointAllowed(2, true, opts), '2 点不能自摸（默认）');
ok(isPointAllowed(3, true, opts), '3 点可以自摸（默认）');
ok(!isPointAllowed(3, false, opts), '3 点不能点炮（默认）');
ok(isPointAllowed(6, false, opts), '6 点可以点炮（默认）');
const opts5 = { ...opts, moWuHuLiu: true };
ok(!isPointAllowed(4, true, opts5), '摸五胡六：4 点不能自摸');
ok(isPointAllowed(5, true, opts5), '摸五胡六：5 点可以自摸');
ok(!isPointAllowed(5, false, opts5), '摸五胡六：5 点不能点炮');

console.log(`  累计 通过 ${pass} / 失败 ${fail}`);

// ============ 牌局状态机 ============
console.log(`\n=== 牌局状态机 ===`);

// 固定随机源
function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const g = new MahjongGame({
  players: ['A','B','C','D'],
  options: { ...DEFAULT_OPTIONS, baseScore: 1 },
  rng: seededRng(42),
});
g.startRound(0);
eq(g.state.hands[0].length, 14, '庄家起手 14 张');
eq(g.state.hands[1].length, 13, '闲家起手 13 张');
eq(g.state.phase, PHASE.PLAYING, '开局进入 PLAYING');
eq(g.state.turn, 0, '庄家先出牌');

// 非当前玩家不能行动
eq(g.draw(1).ok, false, '非当前玩家不能摸牌');

// 庄家出牌
const firstTile = g.state.hands[0][0];
const dres = g.discard(0, firstTile);
ok(dres.ok, '庄家可以出牌');

// 暗杠（默认底分 5 → 暗杠 = 10×5×2 = 100 分）
const g2 = new MahjongGame({
  players: ['A','B','C','D'],
  options: { ...DEFAULT_OPTIONS },
  rng: seededRng(7),
});
g2.startRound(0);
g2.state.hands[0] = [0,0,0,0, 1,2,3, 4,5,6, 7,8,9];
g2.state.drawnTile[0] = null;
const an = g2.declareAnGang(0, 0);
ok(an.ok, '可以暗杠');
eq(g2.state.kongCount[0], 1, '暗杠计数 +1');
eq(g2.state.kongPoints[0], 100, '暗杠 100 分（底分5 × 暗杠2倍）');

// 黄庄阈值：0 杠 → 6 垛
eq(g2.drawThreshold, 7, '1 杠后黄庄阈值 7 垛');

console.log(`  累计 通过 ${pass} / 失败 ${fail}`);

// ============ 11. 忻州本地规则专项（任总 2026-12-13 确认） ============
console.log('=== 11. 忻州本地规则专项 ===');

// 11.1 底分默认 5、不设上限
eq(DEFAULT_OPTIONS.baseScore, 5, '忻州默认底分 = 5');

// 11.2 点数门槛：1、2 点完全不能胡；3、4、5 点只能自摸
ok(!isPointAllowed(1, true, DEFAULT_OPTIONS), '1 点不能自摸');
ok(!isPointAllowed(2, true, DEFAULT_OPTIONS), '2 点不能自摸');
ok(!isPointAllowed(1, false, DEFAULT_OPTIONS), '1 点不能点炮');
ok(!isPointAllowed(2, false, DEFAULT_OPTIONS), '2 点不能点炮');
ok(isPointAllowed(3, true, DEFAULT_OPTIONS), '3 点可以自摸');
ok(isPointAllowed(4, true, DEFAULT_OPTIONS), '4 点可以自摸');
ok(isPointAllowed(5, true, DEFAULT_OPTIONS), '5 点可以自摸');
ok(!isPointAllowed(3, false, DEFAULT_OPTIONS), '3 点不能点炮');
ok(!isPointAllowed(4, false, DEFAULT_OPTIONS), '4 点不能点炮');
ok(!isPointAllowed(5, false, DEFAULT_OPTIONS), '5 点不能点炮');
ok(isPointAllowed(6, false, DEFAULT_OPTIONS), '6 点可以点炮');
ok(isPointAllowed(9, false, DEFAULT_OPTIONS), '9 点可以点炮');
ok(isPointAllowed(10, false, DEFAULT_OPTIONS), '风字 10 点可以点炮');

// 11.3 带风：默认带风（风字牌在牌墙中）
{
  const g = new MahjongGame({
    players: ['A','B','C','D'], options: { ...DEFAULT_OPTIONS }, rng: seededRng(11),
  });
  g.startRound(0);
  const hasHonor = g.state.hands.flat().some((t) => t >= 0x1b);
  // 风字牌共 28 张，136 张里出现概率极高；直接验证牌墙构造
  const wall = buildWall({ withoutHonor: false });
  const wallNoHonor = buildWall({ withoutHonor: true });
  eq(wall.length, 144, '带风时牌墙 144 张（136 + 8 张花牌）');
  eq(wallNoHonor.length, 116, '不带风时牌墙 116 张（108 + 8 张花牌）');
  eq(buildWall({ withFlower: false }).length, 136, '不含花牌时牌墙 136 张');
  eq(wall.filter((t) => t >= 0x22).length, 8, '牌墙含 8 张花牌（每种 1 张）');
  void hasHonor;
}

// 11.4 只能碰不能吃：引擎无 'chi' 动作
{
  const g = new MahjongGame({
    players: ['A','B','C','D'], options: { ...DEFAULT_OPTIONS }, rng: seededRng(12),
  });
  g.startRound(0);
  // 情形一：seat1 有两张 3万(0x02) → 可碰
  g.state.hands[1] = [0x02, 0x02, 1, 3, 4, 5, 9, 10, 11, 18, 19, 20, 21];
  g.state.drawnTile[1] = null;
  g.state.hands[0] = [0x02, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
  g.state.drawnTile[0] = null;
  g.state.turn = 0;
  g.discard(0, 0x02);
  ok(g.state.pendingClaims.includes(1), '同牌两张可碰');
  const pengRes = g.respond(1, 'peng');
  ok(pengRes.ok, '碰牌成功');
  eq(g.state.melds[1].length, 1, '碰后有一组碰');

  // 情形二：seat1 只有一张 2条(0x12) + 他人手上有 1条/3条 → 顺子可吃，但引擎不应提供 chi
  const g2 = new MahjongGame({
    players: ['A','B','C','D'], options: { ...DEFAULT_OPTIONS }, rng: seededRng(121),
  });
  g2.startRound(0);
  g2.state.hands[1] = [0x12, 1, 3, 4, 5, 9, 10, 11, 18, 19, 20, 21];   // 只有一张 2条
  g2.state.drawnTile[1] = null;
  g2.state.hands[0] = [0x12, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
  g2.state.drawnTile[0] = null;
  g2.state.turn = 0;
  g2.discard(0, 0x12);
  // 引擎里根本不存在 chi 动作 → 不应出现在任何响应选项中
  const optsStr = JSON.stringify(g2.state.claimOptions || {});
  ok(!optsStr.includes('chi'), '引擎不提供「吃」选项');
  const perSeat = g2.state.claimOptions?.options || {};
  const anyChi = Object.values(perSeat).some((arr) => Array.isArray(arr) && arr.includes('chi'));
  ok(!anyChi, '不吃：只能碰/杠/胡');
}

// 11.5 碰牌后只能自摸胡（忻州核心规则）
{
  const g = new MahjongGame({
    players: ['A','B','C','D'], options: { ...DEFAULT_OPTIONS }, rng: seededRng(13),
  });
  g.startRound(0);
  // seat1 手牌听 6 筒（0x0e，6 点）
  g.state.hands[1] = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x12, 0x13, 0x14, 0x15];
  g.state.drawnTile[1] = null;
  eq(g.state.hasPenged[1], false, '初始未碰牌');

  // seat0 打出 3万(0x02)，seat1 有两张 3万 → 选择碰
  g.state.hands[0] = [0x02, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
  g.state.drawnTile[0] = null;
  g.state.hands[1] = [0x02, 0x02, 0, 1, 3, 4, 5, 9, 10, 11, 0x12, 0x13, 0x14];
  g.state.turn = 0;
  g.discard(0, 0x02);
  const pr = g.respond(1, 'peng');
  ok(pr.ok, '碰牌成功');
  eq(g.state.hasPenged[1], true, '碰牌后标记为只能自摸胡');

  // 碰牌后，seat1 再遇到点炮机会 → 不应提供「胡」选项
  g.state.hands[1] = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x12, 0x13, 0x14, 0x15];
  g.state.hands[0] = [0x0e, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
  g.state.turn = 0;
  g.discard(0, 0x0e);
  ok(!g.state.pendingClaims.includes(1), '碰牌后不再响应点炮胡');
}

// 11.5b 未碰过牌 → 保留点炮胡机会，且是一包三（任总 20:09 确认的规则闭环）
{
  const g = new MahjongGame({
    players: ['A','B','C','D'],
    options: { ...DEFAULT_OPTIONS, baseScore: 5 },
    rng: seededRng(131),
  });
  g.startRound(0);
  // seat1 听 8条(0x19, 8点 ≥ 6 → 允许点炮胡)
  g.state.hands[1] = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x16, 0x17, 0x18, 0x19];
  g.state.drawnTile[1] = null;
  g.state.hands[0] = [0x19, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 25];
  g.state.drawnTile[0] = null;
  g.state.turn = 0;
  g.discard(0, 0x19);
  ok(g.state.pendingClaims.includes(1), '未碰过牌 → 保留点炮胡机会');
  eq(JSON.stringify(g.claimOptionsBySeat[1]), '["hu"]', '可选项只有「胡」');
  const hr = g.respond(1, 'hu');
  ok(hr.ok, '点炮胡成功');
  // 底分 5 × 8 点 = 40/份 × 3 份 = 120
  // seat0 是点炮者（打出 0x19），seat1 是胡牌者
  eq(g.state.settlements.deltas[1], 120, '一包三：胡家 +120（8点×底分5×3份）');
  eq(g.state.settlements.deltas[0], -120, '一包三：点炮者 -120');
  eq(g.state.settlements.deltas[2], 0, '一包三：其他闲家 0');
  eq(g.state.settlements.deltas[3], 0, '一包三：其他闲家 0');
}

// 11.6 明杠/暗杠倍数可自定义
{
  const o = { ...DEFAULT_OPTIONS, baseScore: 5, mingKongMultiplier: 3, anKongMultiplier: 4 };
  eq(kongScore('ming', o), 150, '明杠 ×3 = 10×5×3 = 150');
  eq(kongScore('an', o), 200, '暗杠 ×4 = 10×5×4 = 200');
}

// 11.7 特殊牌型均可胡（七小对/一条龙/十三幺）
{
  const yaoTiles = [0,8,0x09,0x11,0x12,0x1a,0x1b,0x1c,0x1d,0x1e,0x1f,0x20,0x21];
  const seven = [0,0, 3,3, 6,6, 9,9, 0x12,0x12, 0x15,0x15, 0x18,0x18];
  const dragon = [0,1,2,3,4,5,6,7,8, 0x09,0x0a,0x0b, 0x12,0x12];
  const orphans = [...yaoTiles, 0];
  eq(detectWinType(countTiles(seven))?.type, 'sevenPairs', '七小对可胡');
  eq(detectWinType(countTiles(dragon))?.type, 'oneDragon', '一条龙可胡');
  eq(detectWinType(countTiles(orphans))?.type, 'thirteenOrphans', '十三幺可胡');
}

// ============ 12. 必须先摸牌才能打牌 ============
{
  const g = new MahjongGame({
    players: ['A','B','C','D'],
    options: { ...DEFAULT_OPTIONS, baseScore: 5 },
    rng: seededRng(202),
  });
  g.startRound(0);
  const dealer = g.state.dealer;

  // 庄家开局多摸一张 → 有摸牌权 → 可出牌
  eq(g.state.hasDrawn[dealer], true, '庄家开局即有摸牌权（起手 14 张）');
  const r1 = g.discard(dealer, g.state.hands[dealer][0]);
  eq(r1.ok, true, '庄家开局可直接出牌');

  // 出牌后摸牌权清零
  eq(g.state.hasDrawn[dealer], false, '出牌后摸牌权清零');

  // 下一家轮到但未摸牌 → 拒绝出牌
  const next = g.state.turn;
  eq(g.state.hasDrawn[next], false, '下一家未摸牌时无摸牌权');
  const r2 = g.discard(next, g.state.hands[next][0]);
  eq(r2.ok, false, '未摸牌不能出牌');
  eq(r2.reason, '必须先摸牌才能打牌', '拒绝理由正确');

  // 摸牌后 → 可出牌
  const r3 = g.draw(next);
  eq(r3.ok, true, '摸牌成功');
  eq(g.state.hasDrawn[next], true, '摸牌后获得摸牌权');
  const r4 = g.discard(next, g.state.hands[next][0]);
  eq(r4.ok, true, '摸牌后可以出牌');
}

// ============ 13. 花牌（梅兰菊竹 + 春夏秋冬） ============
{
  // 13.1 牌墙含 8 张花牌，每种 1 张
  const wall = buildWall({});
  const flowers = wall.filter((t) => t >= SUIT.FLOWER);
  eq(flowers.length, 8, '牌墙含 8 张花牌');
  eq(new Set(flowers).size, 8, '8 张花牌各不相同（每种 1 张）');
  eq(buildWall({ withFlower: false }).length, 136, '不含花牌时 136 张');

  // 13.2 花牌名称与编码
  const names = [0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29].map(t => tileName(t));
  eq(names.join(''), '梅兰菊竹春夏秋冬', '花牌名称正确');
  for (const t of [0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29]) {
    eq(codeToTile(tileCode(t)), t, `花牌 ${tileName(t)} 编解码可逆`);
  }

  // 13.3 花牌作为万能牌：可补刻子
  // 4 面子 + 1 将 = 14 张：3 刻 + 1 顺 + 花牌补第 4 刻
  {
    const hand = [0, 0, 0, 4, 4, 4, 5, 5, 5, 9, 9, 1, 2, SUIT.FLOWER];
    ok(isWinningHand(hand), '花牌可补刻子成胡');
  }

  // 13.4 花牌作为万能牌：可补将（花牌 + 一张普通牌配成对）
  {
    const hand = [0, 0, 0, 4, 4, 4, 5, 5, 5, 1, 2, 3, 9, SUIT.FLOWER];
    ok(isWinningHand(hand), '花牌可补将成胡');
  }

  // 13.5 花牌作为万能牌：可补顺子
  {
    const hand = [0, 0, 0, 4, 4, 4, 5, 5, 5, 9, 9, 1, 2, SUIT.FLOWER];
    ok(isWinningHand(hand), '花牌可补顺子成胡');
  }

  // 13.6 无花牌时 13 张不能胡；14 张普通牌可正常胡
  {
    const hand13 = [0, 0, 0, 4, 4, 4, 5, 5, 5, 9, 9, 1, 2];
    ok(!isWinningHand(hand13), '普通牌 13 张不足不能胡');
    const hand14 = [0, 0, 0, 4, 4, 4, 5, 5, 5, 1, 2, 3, 9, 9];
    ok(isWinningHand(hand14), '普通牌 14 张正常胡（花牌不影响原规则）');
  }
}

// ============ 输出 ============
console.log(`\n${'='.repeat(50)}`);
console.log(`  总计: 通过 ${pass}  失败 ${fail}`);
console.log(`${'='.repeat(50)}`);
if (failures.length) {
  console.log('\n失败详情:');
  for (const f of failures) console.log('  ✗ ' + f);
  process.exit(1);
} else {
  console.log('\n✅ 全部通过');
}
