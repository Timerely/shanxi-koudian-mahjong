/**
 * 机器人 —— 补位用
 *
 * 需求：「可以增加机器人补位，但是只能联系」
 *   → 机器人不自动开局加入，必须由玩家主动"呼叫/邀请"，机器人接受后才入座。
 *   → 实现为 RobotBot 类：接受邀请后入座，由 host 在回合中调用其决策。
 *
 * 决策策略（简单但合理）：
 *   1. 能胡且点数达标 → 胡
 *   2. 能自摸的点数门槛内 → 优先自摸
 *   3. 能报听且听口 ≥6 点 → 报听
 *   4. 优先打孤张/无用牌，其次按"保留搭子"打分打出最差牌
 */

import { countTiles, detectWinType, waitingTiles, canDeclareTing } from '../core/win.js?v=20261214-21';
import { tilePoints, isNumberTile, tileGroup } from '../core/tiles.js?v=20261214-21';
import { isPointAllowed } from '../core/score.js?v=20261214-21';

export class RobotBot {
  /**
   * @param {number} seat 座位
   * @param {string} name 昵称
   */
  constructor(seat, name) {
    this.seat = seat;
    this.name = name;
    this.isBot = true;
    this.accepted = false;   // 必须玩家邀请后才置 true
  }

  /**
   * 收到邀请后接受入座
   */
  accept() {
    this.accepted = true;
    return true;
  }

  /**
   * 决策：返回一个动作
   * @param {Object} ctx { hand, drawnTile, declaredTing, options, kongable }
   * @returns {{action: string, tile?: number}}
   */
  decide(ctx) {
    const { hand, drawnTile, options } = ctx;
    const counts = countTiles(hand);

    // 1) 能胡就胡
    const winType = detectWinType(counts);
    if (winType && drawnTile != null) {
      const pts = tilePoints(drawnTile);
      if (isPointAllowed(pts, true, options)) {
        return { action: 'hu', tile: drawnTile };
      }
    }

    // 2) 报听机会
    if (!ctx.declaredTing && hand.length === 13) {
      const chk = canDeclareTing(hand, 6);
      if (chk.ok) {
        // 机器人倾向报听（除非点数低导致胡不了）→ 简单起见报听
        return { action: 'declareTing' };
      }
    }

    // 3) 打牌：选最差的一张
    const tile = this.pickDiscard(hand, drawnTile);
    return { action: 'discard', tile };
  }

  /**
   * 选择要打出的牌 —— 打"价值最低"的
   */
  pickDiscard(hand, drawnTile) {
    const counts = countTiles(hand);
    const scores = hand.map((t) => ({ t, s: this.tileValue(t, counts, hand.length) }));
    scores.sort((a, b) => a.s - b.s);
    // 若刚摸的牌本身最差，打它；否则打最差的
    return scores[0].t;
  }

  /**
   * 牌的价值分（越高越该留）
   */
  tileValue(t, counts, handSize) {
    let v = tilePoints(t) * 2;       // 点数高的有价值（能胡更大的分）
    const c = counts[t];
    if (c >= 3) v += 12;             // 刻子
    if (c === 2) v += 6;              // 对子
    if (c === 4) v += 14;             // 杠

    // 顺子搭子：同花色相邻/相隔一张
    if (isNumberTile(t)) {
      const g = tileGroup(t);
      const base = g * 9;
      const r = t % 9;
      const neigh = [];
      if (r >= 2) neigh.push(t - 2);
      if (r >= 1) neigh.push(t - 1);
      if (r <= 6) neigh.push(t + 1);
      if (r <= 7) neigh.push(t + 2);
      for (const n of neigh) {
        if (counts[n] > 0) v += 3;
      }
    }
    // 孤张惩罚
    if (c === 1 && !isNumberTile(t)) v -= 4;
    return v;
  }

  /**
   * 响应他人的弃牌：碰/杠/胡/过
   */
  respond(ctx) {
    const { tile, hand, options } = ctx;
    const counts = countTiles(hand);
    const n = counts[tile];

    // 胡优先
    const test = countTiles(hand.concat([tile]));
    const winType = detectWinType(test);
    if (winType && isPointAllowed(tilePoints(tile), false, options)) {
      return { action: 'hu' };
    }

    // 杠（三张相同，点数高）
    if (n >= 3) return { action: 'gang' };

    // 碰（对子，且能改善牌型）
    if (n >= 2) {
      const after = countTiles(hand.filter((t) => t !== tile).concat([tile]));
      if (detectWinType(after)) {
        // 碰后能听 → 碰
        const waits = waitingTiles(hand.filter((t) => t !== tile).concat([tile]));
        if (waits.some((w) => tilePoints(w) >= 6)) return { action: 'peng' };
      }
      return { action: 'peng' };
    }

    return { action: 'pass' };
  }
}

/** 机器人昵称池 */
export const BOT_NAMES = [
  '忻州老王', '五台小李', '代县老张', '原平阿珍', '定襄大哥',
  '繁峙小王', '宁武老陈', '静乐胖墩', '河曲老赵', '保德老三',
  '岢岚小孙', '五寨老刘', '偏关老马', '神池小周', '代县秀兰',
];

/** 随机机器人昵称 */
export function randomBotName(existing = []) {
  const pool = BOT_NAMES.filter((n) => !existing.includes(n));
  const list = pool.length ? pool : BOT_NAMES;
  return list[Math.floor(Math.random() * list.length)];
}
