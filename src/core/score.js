/**
 * 计分 —— 山西扣点麻将（忻州地区）
 *
 * 核心概念：
 *   - 「扣点」= 按胡牌那张牌的点数，从其他未胡玩家处扣除相应分数
 *   - 点数：万筒条 1-9，风字 10
 *   - 自摸 ×2；杠分倍数可由房主设置（明杠/暗杠各自独立）
 *   - 报听与否决定赔付结构（一包三 vs 三家均摊）
 *
 * 忻州本地规则（任总 2026-12-13 确认）：
 *   1、2 点不能胡；3、4、5 点只能自摸
 *   只能碰牌不能吃牌
 *   **碰了牌之后就只能自摸胡**
 *   带风（东南西北中发白）
 *   七小对、一条龙、十三幺等牌型可以胡
 *   明杠/暗杠翻倍数可自己设置
 *   底分默认 5 分、不设上限，每局开始前可调整
 */

import { tilePoints } from './tiles.js?v=20261214-15';

/** 默认房间规则开关 */
export const DEFAULT_OPTIONS = {
  baseScore: 5,            // 底分（房主可设置，不设上限）
  bringDealerBonus: false, // 带庄多五分
  dealerSelfDrawDouble: false, // 自摸庄分翻倍（依赖带庄）
  pointKongPackage: false, // 点杠包杠
  pointCannonPackageKong: false, // 点炮包杠
  alwaysWin: false,        // 有胡必胡
  moWuHuLiu: false,        // 摸五胡六（收紧点数门槛）
  qingYiSeAddFan: false,   // 清一色一条龙加番
  changeTingNoKong: false, // 改变听口不能杠
  withoutHonor: false,     // 不带风（忻州默认带风）
  quanZuiZi: false,        // 风嘴子
  rounds: 'oneRound',      // 'oneRound' 一圈 | 'bringDealer'
  mouseMode: 'none',       // 'none' | 'mouse' | 'windMouse' | 'doubleMouse'
  // 杠分倍数（忻州：明杠暗杠翻倍数可自己设置）
  mingKongMultiplier: 1,   // 明杠/补杠/点杠 得分倍数（基于 10 分）
  anKongMultiplier: 2,     // 暗杠 得分倍数（基于 10 分）
  // 碰牌后只能自摸胡（忻州本地规则）
  pengOnlySelfDraw: true,  // 碰牌/杠牌后只能自摸胡，不能点炮胡
};

/**
 * 牌型 → 番数倍率（点炮 / 自摸）
 *
 * 注意：这里的数值是 **牌型自身的番数倍率**，不含「自摸 ×2」基础翻倍。
 * 基础翻倍在 settleRound 里单独乘一次（selfDrawBase）。
 * 依据规则原文：
 *   - 一条龙：点炮胡两倍，自摸胡四倍
 *   - 黄金七小对：点炮胡四倍，自模胡八倍
 *   - 豪华七小对：点炮八倍，自摸十六倍
 *   - 豪华黄金七小对：点炮十六倍，自摸三十二倍
 *   - 清一色 / 七小对 / 十三幺：不加番
 */
export const FAN_MULTIPLIER = {
  standard: { cannon: 1, selfDraw: 1 },
  sevenPairs: { cannon: 1, selfDraw: 1 },
  thirteenOrphans: { cannon: 1, selfDraw: 1 },
  qingYiSe: { cannon: 1, selfDraw: 1 },
  oneDragon: { cannon: 2, selfDraw: 2 },
  goldenSevenPairs: { cannon: 4, selfDraw: 4 },
  luxurySevenPairs: { cannon: 8, selfDraw: 8 },
  luxuryGoldenSevenPairs: { cannon: 16, selfDraw: 16 },
};

/**
 * 点数门槛校验。
 * 默认：一二点不可胡；三四五点仅自摸；六点及以上自摸/点炮皆可。
 * 勾选「摸五胡六」：一二三四点不可胡；五点仅自摸；六点及以上皆可。
 *
 * @returns {boolean} 该点数是否允许以此方式胡牌
 */
/**
 * 点数门槛校验（忻州本地规则，任总 2026-12-13 确认）：
 *
 *   - **1、2 点不能胡**（自摸点炮都不行）
 *   - **3、4、5 点只能自摸**
 *   - **6 点及以上自摸、点炮皆可**
 *
 * 勾选「摸五胡六」则进一步收紧：≤4 点完全不能胡，5 点只能自摸。
 */
export function isPointAllowed(points, selfDraw, options) {
  const minCannon = options.moWuHuLiu ? 6 : 6;   // 点炮门槛：6 点及以上
  const minSelf = options.moWuHuLiu ? 5 : 3;      // 自摸门槛：3 点及以上
  if (selfDraw) return points >= minSelf;
  return points >= minCannon;
}

/**
 * 计算单局结算。
 *
 * @param {Object} p
 * @param {number[]} p.winners        胡牌者座位索引
 * @param {number}   p.winner         主胡者（点炮时为胡牌者；自摸时为唯一胡者）
 * @param {number|null} p.cannonSeat  点炮者座位（自摸为 null）
 * @param {boolean}  p.selfDraw       是否自摸
 * @param {number}   p.winTile        胡的那张牌
 * @param {string}   p.winType        牌型 key
 * @param {boolean[]} p.declaredTing  各家是否已报听
 * @param {number[]} p.kongPoints     各家本局已杠出的分数（用于结算汇总）
 * @param {Object}   p.options        规则开关
 * @param {number[]} p.dealer         庄家座位
 * @returns {{deltas: number[], detail: Object[]}}
 */
export function settleRound(p) {
  const {
    winners, winner, cannonSeat, selfDraw, winTile, winType,
    declaredTing, kongPoints, options, dealer,
  } = p;

  const n = 4;
  const deltas = new Array(n).fill(0);
  const detail = [];
  const base = options.baseScore;

  const points = tilePoints(winTile);
  const mult = FAN_MULTIPLIER[winType] || FAN_MULTIPLIER.standard;

  // 计算胡牌基础分
  let winScore = points * base;
  if (winType === 'qingYiSe' && options.qingYiSeAddFan) winScore *= 2;
  if (winType === 'oneDragon' && options.qingYiSeAddFan) winScore *= 2;

  const typeMult = selfDraw ? mult.selfDraw : mult.cannon;
  // 自摸基础翻倍 ×2（规则：自摸、暗杠分数 ×2）
  const selfDrawBase = selfDraw ? 2 : 1;
  let total = winScore * typeMult * selfDrawBase;

  /**
   * 一包三判定：点炮 + 未报听
   *
   * 规则原文：「未报听：点炮包胡；点炮点杠后三家均摊」
   * 「报听后：点炮三家均摊」
   *
   * 关键：判断的是 **点炮者** 是否已报听。
   * 未报听者点炮 → 独付三家（一包三）；已报听者点炮 → 三家均摊。
   */
  const isOnePackageThree = !selfDraw && cannonSeat !== null && !declaredTing[cannonSeat];

  // 庄家加成
  let dealerAdjust = 0;
  if (options.bringDealerBonus) {
    const dealerIsWinner = winners.includes(dealer);
    const dealerIsCannon = cannonSeat === dealer;
    if (selfDraw) {
      // 自摸庄分翻倍：庄家输赢都多 10 分
      if (options.dealerSelfDrawDouble) {
        dealerAdjust = 10 * base * (dealerIsWinner ? 1 : -1);
      } else {
        dealerAdjust = 5 * base * (dealerIsWinner ? 1 : -1);
      }
    } else {
      // 点炮胡：庄家赢多 5 分 / 输多 5 分
      dealerAdjust = 5 * base * (dealerIsWinner ? 1 : (dealerIsCannon ? -1 : 0));
    }
  }

  if (selfDraw) {
    // 自摸：三家均摊付给胡牌者
    const each = Math.round(total / 3);
    for (let i = 0; i < n; i++) {
      if (i === winner) continue;
      deltas[winner] += each;
      deltas[i] -= each;
      detail.push({ from: i, to: winner, amount: each, type: 'selfDraw' });
    }
    if (dealerAdjust !== 0) {
      deltas[dealer] += dealerAdjust;
      deltas[winner] -= dealerAdjust;
      detail.push({ from: dealer, to: winner, amount: dealerAdjust, type: 'dealerAdjust' });
    }
  } else {
    // 点炮
    if (isOnePackageThree) {
      // 未报听 → 点炮者一包三：一人付全部三家
      // 任总 2026-12-13 确认：「点炮者一人付全部三家」
      //
      // 语义：点炮者代替另外三家全额买单。
      //   - 已报听三家均摊：胡家赢 1 份（total），三家各付 total/3
      //   - 未报听一包三  ：胡家赢 3 份（total×3），全部由点炮者一个人付
      const total3 = total * 3;
      deltas[cannonSeat] -= total3;
      deltas[winner] += total3;
      detail.push({ from: cannonSeat, to: winner, amount: total3, type: 'cannonOnePackageThree' });
    } else {
      // 已报听 → 三家均摊（胡牌者之外的三家，其中点炮者也参与均摊）
      const others = [];
      for (let i = 0; i < n; i++) {
        if (i === winner) continue;
        others.push(i);
      }
      const each = Math.round(total / others.length);
      for (const o of others) {
        deltas[o] -= each;
        deltas[winner] += each;
        detail.push({ from: o, to: winner, amount: each, type: 'cannonShare' });
      }
    }
    if (dealerAdjust !== 0) {
      const dealerDelta = dealerAdjust > 0 ? 1 : -1;
      deltas[dealer] += dealerAdjust;
      // 庄家多付/少付由点炮方承担（点炮结构下由胡牌者侧平衡）
      deltas[winner] -= dealerAdjust;
      detail.push({ from: dealer, to: winner, amount: dealerAdjust, type: 'dealerAdjust', dir: dealerDelta });
    }
  }

  // 杠分汇总（从三家收取）
  for (let i = 0; i < n; i++) {
    if (!kongPoints || !kongPoints[i]) continue;
    const kp = kongPoints[i];
    const each = Math.round(kp / 3);
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      deltas[i] += each;
      deltas[j] -= each;
    }
    detail.push({ kongPlayer: i, amount: kp, type: 'kong' });
  }

  return { deltas, detail, winScore: total, points, isOnePackageThree };
}

/**
 * 杠分计算
 *
 * 忻州本地规则：明杠、暗杠的翻倍数可由房主自己设置。
 * 杠牌基础分 = 风字牌点数 10 × 底分
 *   - 明杠（补杠/点杠）得分 = 10 × 底分 × mingKongMultiplier
 *   - 暗杠得分 = 10 × 底分 × anKongMultiplier
 *
 * @param {'ming'|'an'} type 明杠/补杠 或 暗杠
 */
export function kongScore(type, options) {
  const base = options.baseScore;
  const mult = type === 'an'
    ? (options.anKongMultiplier ?? 2)
    : (options.mingKongMultiplier ?? 1);
  return 10 * base * mult;
}

/**
 * 扣点核心：单局胡牌得分 = 胡牌牌点数 × 底分 × 牌型倍数 × (自摸?2:1)
 * 独立导出，便于 UI 展示"这一把值多少点"
 */
export function computeWinScore(winTile, winType, selfDraw, options) {
  const base = options.baseScore;
  const points = tilePoints(winTile);
  const mult = FAN_MULTIPLIER[winType] || FAN_MULTIPLIER.standard;
  let score = points * base;
  if ((winType === 'qingYiSe' || winType === 'oneDragon') && options.qingYiSeAddFan) score *= 2;
  const typeMult = selfDraw ? mult.selfDraw : mult.cannon;
  return score * typeMult * (selfDraw ? 2 : 1);
}
