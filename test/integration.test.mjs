/**
 * 集成测试：模拟四人完整对局
 *
 * 验证：
 *   - 发牌张数正确
 *   - 回合流转正确（摸牌 → 出牌 → 下一家）
 *   - 碰/杠/胡 响应链路
 *   - 报听流程
 *   - 积分守恒（每局总分变化为 0）
 *   - 结算与传庄
 *   - 机器人补位能正常决策
 */

import { MahjongGame, PHASE } from '../src/core/game.js';
import { RobotBot } from '../src/core/bot.js';
import { DEFAULT_OPTIONS } from '../src/core/score.js';

let pass = 0, fail = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { pass++; return; }
  fail++; failures.push(msg);
}
function eq(a, b, msg) {
  if (JSON.stringify(a) === JSON.stringify(b)) { pass++; return; }
  fail++; failures.push(`${msg}\n    期望: ${JSON.stringify(b)}\n    实际: ${JSON.stringify(a)}`);
}

function seededRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// ============ 1. 基本开局 ============
console.log('\n=== 1. 基本开局 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS, baseScore: 2 },
    rng: seededRng(1001),
  });
  g.startRound(0);
  eq(g.state.hands.map((h) => h.length), [14, 13, 13, 13], '开局手牌张数 14/13/13/13');
  eq(g.state.turn, 0, '庄家先行动');
  eq(g.state.dealer, 0, '庄家 = 0');
  eq(g.state.phase, PHASE.PLAYING, '开局进入 PLAYING');
  eq(g.state.wall.length - g.state.wallIndex, 144 - 52 - 1, '牌墙剩余 = 144 - 52 - 1（含 8 张花牌）');
}

// ============ 2. 回合流转 ============
console.log('=== 2. 回合流转 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(2002),
  });
  g.startRound(0);

  // 庄家弃牌
  const t0 = g.state.hands[0][0];
  const r = g.discard(0, t0);
  ok(r.ok, '庄家弃牌成功');
  // 无人响应 → 自动轮到下家
  eq(g.state.turn, 1, '轮到下家 seat1');
  eq(g.state.lastDiscard, null, '回合推进后清空 lastDiscard');

  // seat1 摸牌 + 弃牌
  g.draw(1);
  eq(g.state.hands[1].length, 14, 'seat1 摸牌后 14 张');
  const t1 = g.state.hands[1][0];
  g.discard(1, t1);
  // 若有人可碰/胡，先让响应方过牌，回合才会推进到 seat2
  if (g.state.pendingClaims.length) {
    for (const seat of [...g.state.pendingClaims]) g.respond(seat, 'pass');
  }
  eq(g.state.turn, 2, '轮到 seat2');

  // 非当前玩家不能行动
  eq(g.draw(0).ok, false, '非当前玩家摸牌被拒');
  eq(g.discard(3, 99).ok, false, '出不存在的牌被拒');
}

// ============ 3. 碰牌链路 ============
console.log('=== 3. 碰牌链路 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(3003),
  });
  g.startRound(0);
  // 构造：seat0 打出 3万，seat1 手里有 2 张 3万
  g.state.hands[1] = [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  g.state.drawnTile[1] = null;
  g.state.turn = 0;
  g.state.hands[0] = [0, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
  g.state.drawnTile[0] = null;

  const r = g.discard(0, 0);
  ok(r.ok, 'seat0 打出 3万');
  ok(g.state.pendingClaims.includes(1), 'seat1 进入待响应列表');
  const pr = g.respond(1, 'peng');
  ok(pr.ok, 'seat1 碰牌成功');
  eq(g.state.melds[1].length, 1, 'seat1 有一组碰');
  eq(g.state.melds[1][0].type, 'peng', '碰牌型正确');
  eq(g.state.turn, 1, '碰后轮到自己出牌');
  eq(g.state.hands[1].length, 11, '碰后手牌剩 11 张');
}

// ============ 4. 杠牌链路 ============
console.log('=== 4. 杠牌链路 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(4004),
  });
  g.startRound(0);
  // 暗杠
  g.state.hands[0] = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  g.state.drawnTile[0] = null;
  g.state.turn = 0;
  const gr = g.declareAnGang(0, 0);
  ok(gr.ok, '暗杠成功');
  eq(g.state.kongCount[0], 1, '杠计数 +1');
  eq(g.state.kongPoints[0], 100, '暗杠 100 分（底分5 × 暗杠2倍）');
  eq(g.state.hands[0].length, 10, '暗杠后手牌 = 13-4+1 = 10');
  eq(g.drawThreshold, 7, '1 杠 → 黄庄阈值 7 垛');
}

// ============ 5. 报听流程 ============
console.log('=== 5. 报听流程 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(5005),
  });
  g.startRound(0);
  // 造一手听牌：123万 456万 123筒 1234条 → 听 1条/4条
  g.state.hands[1] = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x12, 0x13, 0x14, 0x15];
  g.state.drawnTile[1] = null;

  const bad = g.declareTing(1);
  ok(!bad.ok, '听口仅 1 点/4 点 → 报听被拒（需 ≥6 点）');

  // 造一手含 6 点以上听口的：等 6 条(0x17, 6点)
  g.state.hands[1] = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x12, 0x13, 0x14, 0x17];
  const good = g.declareTing(1);
  ok(good.ok, '听口含 6 点 → 报听成功');
  eq(g.state.declaredTing[1], true, '已报听标记');

  // 报听后不能换牌
  g.state.turn = 1;
  g.state.drawnTile[1] = 0x16;
  const wrong = g.discard(1, 0x14);
  ok(!wrong.ok, '已报听不能换牌');
}

// ============ 6. 自摸胡与结算守恒 ============
console.log('=== 6. 自摸胡与积分守恒 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS, baseScore: 1 },
    rng: seededRng(6006),
  });
  g.startRound(0);
  // 造 seat0 自摸胡：手牌 14 张（含刚摸的牌）
  // 123万 456万 123筒 5,6,7条 + 摸到 8条(0x19) 成顺 → 平胡
  g.state.hands[0] = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x16, 0x17, 0x18, 0x19, 0x19];
  g.state.drawnTile[0] = 0x19;  // 8条 (0x19)
  g.state.turn = 0;

  const chk = g.checkSelfWin(0);
  ok(chk.canWin, 'seat0 可以自摸胡');
  const before = g.state.scores.slice();
  g.finishSelfWin(0, chk.winTile, chk.winType);
  eq(g.state.phase, PHASE.SETTLED, '自摸后进入 SETTLED');
  eq(g.state.winners, [0], '胡牌者为 seat0');

  const delta = g.state.scores.map((s, i) => s - before[i]);
  eq(delta.reduce((a, b) => a + b, 0), 0, '自摸结算零和');
  ok(g.state.scores[0] > before[0], '胡家分数增加');
}

// ============ 7. 点炮胡（未报听 → 一包三） ============
console.log('=== 7. 点炮胡 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS, baseScore: 1 },
    rng: seededRng(7007),
  });
  g.startRound(0);
  g.state.hands[0] = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x16, 0x17, 0x18, 0x19]; // 等 7条(8点)
  g.state.declaredTing = [false, false, false, false];

  const res = g.finishCannonWin(0, 1, 0x19, 'standard');
  eq(res.isOnePackageThree, true, '未报听点炮 = 一包三');
  eq(res.deltas[1], -24, '点炮者独付 -24（8分 × 3家）');
  eq(res.deltas[2], 0, '其他闲家不付');
  eq(res.deltas[3], 0, '其他闲家不付');
  eq(res.deltas[0], 24, '胡家 +24（赢 3 份）');
  eq(res.deltas.reduce((a, b) => a + b, 0), 0, '点炮结算零和');
}

// ============ 8. 传庄 ============
console.log('=== 8. 传庄 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(8008),
  });
  g.startRound(0);
  // 庄家胡牌 → 连庄
  g.finishSelfWin(0, 22, 'standard');
  eq(g.state.nextDealer, 0, '庄家胡牌 → 连庄');

  // 闲家胡牌 → 下家坐庄
  const g2 = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(8009),
  });
  g2.startRound(0);
  g2.finishSelfWin(2, 22, 'standard');
  eq(g2.state.nextDealer, 1, '闲家胡牌 → 庄家下家坐庄');

  // 荒庄：无杠 → 庄家坐庄
  const g3 = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(8010),
  });
  g3.startRound(0);
  g3.endRoundDraw();
  eq(g3.state.nextDealer, 0, '荒庄无杠 → 庄家坐庄');

  // 荒庄：有杠 → 下家坐庄
  const g4 = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS },
    rng: seededRng(8011),
  });
  g4.startRound(0);
  g4.state.kongCount[1] = 1;
  g4.endRoundDraw();
  eq(g4.state.nextDealer, 1, '荒庄有杠 → 庄家下家坐庄');
}

// ============ 9. 机器人决策 ============
console.log('=== 9. 机器人决策 ===');
{
  const bot = new RobotBot(2, '测试机器人');
  ok(!bot.accepted, '机器人初始未接受邀请');
  bot.accept();
  ok(bot.accepted, '机器人接受邀请后入座');

  // 能胡就胡（手牌 123万 456万 123筒 456条 + 将一对7条 = 14 张已胡）
  const hand = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x16, 0x17, 0x18, 0x19, 0x19];
  const d = bot.decide({ hand, drawnTile: 0x19, declaredTing: false, options: DEFAULT_OPTIONS });
  eq(d.action, 'hu', '机器人会胡牌');

  // 听牌时优先报听
  const tingHand = [0, 1, 2, 3, 4, 5, 9, 10, 11, 0x12, 0x13, 0x14, 0x17];
  const d2 = bot.decide({ hand: tingHand, drawnTile: null, declaredTing: false, options: DEFAULT_OPTIONS });
  eq(d2.action, 'declareTing', '机器人会报听');

  // 普通场景 → 打牌（不成牌型的散牌，不会触发报听）
  const normal = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 1, 5];
  const d3 = bot.decide({ hand: normal, drawnTile: 1, declaredTing: false, options: DEFAULT_OPTIONS });
  eq(d3.action, 'discard', '机器人会出牌');
  ok(normal.includes(d3.tile), '机器人出的牌在手里');

  // 响应：能碰就碰
  const resp = bot.respond({ tile: 5, hand: [5, 5, 0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11], options: DEFAULT_OPTIONS });
  ok(['peng', 'gang', 'hu'].includes(resp.action), '机器人响应合法');
}

// ============ 10. 完整对局模拟（机器人全接手） ============
console.log('=== 10. 完整对局模拟 ===');
{
  const g = new MahjongGame({
    players: ['A', 'B', 'C', 'D'],
    options: { ...DEFAULT_OPTIONS, baseScore: 1 },
    rng: seededRng(9009),
  });
  const bots = [0, 1, 2, 3].map((s) => new RobotBot(s, `bot${s}`));
  bots.forEach((b) => b.accept());

  g.startRound(0);
  let guard = 0;
  let rounds = 0;

  while (g.state.phase !== PHASE.SETTLED && guard < 500) {
    guard++;
    const seat = g.state.turn;
    const bot = bots[seat];
    // CLAIM 阶段：处理待响应座位（注意：此时 state.turn 仍是打牌的人）
    if (g.state.phase === PHASE.CLAIM) {
      const pending = g.state.pendingClaims.slice();
      let handled = false;
      for (const pseat of pending) {
        const pbot = bots[pseat];
        if (!pbot) continue;
        if (g.state.claimOptions?.type === 'selfWin') {
          const chk = g.checkSelfWin(pseat);
          if (chk.canWin) g.finishSelfWin(pseat, chk.winTile, chk.winType);
          else g.respond(pseat, 'pass');
        } else {
          const myOpts = (g.claimOptionsBySeat || {})[pseat] || [];
          if (myOpts.includes('hu')) {
            g.respond(pseat, 'hu');
          } else {
            const r = pbot.respond({
              tile: g.state.claimOptions?.tile,
              hand: g.state.hands[pseat],
              options: g.options,
            });
            const act = r.action === 'peng' ? 'peng'
              : r.action === 'gang' ? 'gang'
              : r.action === 'hu' ? 'hu'
              : 'pass';
            g.respond(pseat, act);
          }
        }
        handled = true;
        break;
      }
      if (!handled) { ok(false, 'CLAIM 阶段无人可响应 → 死锁'); break; }
      continue;
    }
    // 轮到某人行动：必须先摸牌才能出牌
    if (g.state.hasDrawn[seat]) {
      const d = bot.decide({
        hand: g.state.hands[seat],
        drawnTile: g.state.drawnTile[seat],
        declaredTing: g.state.declaredTing[seat],
        options: g.options,
      });
      if (d.action === 'hu') {
        const chk = g.checkSelfWin(seat);
        if (chk.canWin) g.finishSelfWin(seat, chk.winTile, chk.winType);
        else g.discard(seat, g.state.hands[seat][0]);
      } else if (d.action === 'declareTing') {
        g.declareTing(seat);
      } else {
        g.discard(seat, d.tile);
      }
    } else {
      g.draw(seat);
    }
  }

  ok(guard < 500, '对局在 500 步内结束（无死循环）');
  eq(g.state.phase, PHASE.SETTLED, '对局正常结束');
  eq(g.state.scores.reduce((a, b) => a + b, 0), 0, '完整对局积分守恒');
  ok(g.state.history.length === 1, '结算历史记录 1 局');
  ok(!!g.state.settlements, '结算对象存在');
  console.log(`    结束原因: ${g.state.settlements.type === 'draw' ? '流局' : '有人胡牌'}, 各家积分: ${g.state.scores.join(', ')}`);
}

// ============ 输出 ============
console.log(`\n${'='.repeat(50)}`);
console.log(`  集成测试: 通过 ${pass}  失败 ${fail}`);
console.log(`${'='.repeat(50)}`);
if (failures.length) {
  console.log('\n失败详情:');
  for (const f of failures) console.log('  ✗ ' + f);
  process.exit(1);
} else {
  console.log('\n✅ 全部通过');
}
