/**
 * 规则引擎单元测试
 * 运行： node test/rules.test.mjs
 */

import { tilePoints, tileName, buildWall, shuffle, codeToTile, tileCode } from '../src/core/tiles.js';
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
eq(buildWall().length, 136, '牌墙 136 张');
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

// 未报听点炮 → 一包三：由点炮者独付全部胡分
// 注意：「一包三」改变的是【谁付】，不是【付多少】——胡家依然只赢 total 分
const r2 = settleRound({
  winners: [0], winner: 0, cannonSeat: 1, selfDraw: false,
  winTile: 0x0e, winType: 'standard',
  declaredTing: [false,false,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 2,
});
eq(r2.isOnePackageThree, true, '未报听点炮 = 一包三');
eq(r2.deltas[1], -6, '一包三：点炮者独付 -6');
eq(r2.deltas[2], 0, '一包三：其他闲家不付');
eq(r2.deltas[3], 0, '一包三：其他闲家不付');
eq(r2.deltas[0], 6, '一包三：胡家 +6');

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
const r4 = settleRound({
  winners: [0], winner: 0, cannonSeat: 1, selfDraw: false,
  winTile: 0x0e, winType: 'oneDragon',
  declaredTing: [true,false,false,false], kongPoints: [0,0,0,0],
  options: opts, dealer: 2,
});
eq(r4.deltas[0], 12, '一条龙点炮 ×2：胡家 +12');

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
eq(kongScore('an', opts), 20, '暗杠 20 分');
eq(kongScore('ming', opts), 10, '明杠 10 分');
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

// 暗杠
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
eq(g2.state.kongPoints[0], 20, '暗杠 20 分');

// 黄庄阈值：0 杠 → 6 垛
eq(g2.drawThreshold, 7, '1 杠后黄庄阈值 7 垛');

console.log(`  累计 通过 ${pass} / 失败 ${fail}`);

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
