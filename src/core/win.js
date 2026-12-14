/**
 * 胡牌判定 —— 山西扣点麻将（忻州地区）
 *
 * 基本型：4 组面子（顺子/刻子）+ 1 对将
 * 特殊型：七小对、黄金七小对、豪华七小对、豪华黄金七小对、一条龙、十三幺
 *
 * 注意：扣点麻将 **不可吃**，所以顺子只能自己摸出来。
 */

import { SUIT, tilePoints, isNumberTile, tileGroup } from './tiles.js?v=20261214-35';

/** 把 14 张（或 n 张）牌整理成计数字典 {tile: count} */
export function countTiles(hand) {
  const c = new Array(42).fill(0);
  for (const t of hand) c[t]++;
  return c;
}

/**
 * 判断能否拆成 melds + pair。
 * @returns {null | {meldType: 'sequence'|'triplet', tile: number}}
 */
export function decompose(counts, meldCount = 4) {
  // 尝试作为对将（将牌可以先取，也可以最后取）
  return tryMeld(counts.slice(), meldCount, firstNonZero(counts));
}

function firstNonZero(counts) {
  for (let i = 0; i < 42; i++) if (counts[i]) return i;
  return -1;
}

/**
 * 递归拆分面子。
 *
 * @param {number[]} counts 计数字典（会被临时修改）
 * @param {number} meldsLeft 还需要拆出多少组面子
 * @param {boolean} requirePair 是否要求拆完后正好剩一对将
 *        - true  ：拆完必须剩且仅剩一对将（标准型判定用）
 *        - false ：拆完后必须一张不剩（将牌已提前取走时用）
 */
function tryMeld(counts, meldsLeft, first, requirePair = true) {
  if (meldsLeft === 0) {
    if (requirePair) {
      // 全部拆完，剩下的必须正好是一对将
      let pairCount = 0;
      let pairTile = -1;
      for (let i = 0; i < 42; i++) {
        if (counts[i] === 0) continue;
        if (counts[i] === 2 && pairCount === 0) { pairCount = 1; pairTile = i; }
        else return null;
      }
      return pairCount === 1 ? { melds: [], pair: pairTile } : null;
    }
    // 不需要将牌：必须一张不剩
    for (let i = 0; i < 42; i++) if (counts[i]) return null;
    return { melds: [], pair: -1 };
  }

  // 找到最小的非零牌
  let f = -1;
  for (let i = 0; i < 42; i++) {
    if (counts[i]) { f = i; break; }
  }
  if (f < 0) return null;

  // 0) 花牌作为万能牌：可代替任意一张牌构成刻子/顺子/将
  if (f >= SUIT.FLOWER) {
    // 枚举花牌替代的牌型（只用普通牌，避免死循环）
    for (let cand = 0; cand < 34; cand++) {
      if (counts[cand] >= 3) {
        counts[cand] -= 2; counts[f] -= 1;   // 花牌补第三张成刻
        const r = tryMeld(counts, meldCount - 1, f, requirePair);
        if (r) {
          counts[cand] += 2; counts[f] += 1;
          r.melds.push({ meldType: 'triplet', tile: cand });
          return r;
        }
        counts[cand] += 2; counts[f] += 1;
      }
      // 花牌补顺子（仅数牌）
      if (isNumberTile(cand) && cand % 9 <= 6) {
        const g = tileGroup(cand);
        const r0 = cand % 9;
        // 花牌作第一张
        if (counts[cand + 1] > 0 && counts[cand + 2] > 0) {
          counts[cand + 1]--; counts[cand + 2]--; counts[f]--;
          const r = tryMeld(counts, meldCount - 1, f, requirePair);
          if (r) {
            counts[cand + 1]++; counts[cand + 2]++; counts[f]++;
            r.melds.push({ meldType: 'sequence', tile: cand });
            return r;
          }
          counts[cand + 1]++; counts[cand + 2]++; counts[f]++;
        }
        // 花牌作第二张
        if (r0 >= 1 && counts[cand - 1] > 0 && counts[cand + 1] > 0) {
          counts[cand - 1]--; counts[cand + 1]--; counts[f]--;
          const r = tryMeld(counts, meldCount - 1, f, requirePair);
          if (r) {
            counts[cand - 1]++; counts[cand + 1]++; counts[f]++;
            r.melds.push({ meldType: 'sequence', tile: cand - 1 });
            return r;
          }
          counts[cand - 1]++; counts[cand + 1]++; counts[f]++;
        }
        // 花牌作第三张
        if (r0 >= 2 && counts[cand - 1] > 0 && counts[cand - 2] > 0) {
          counts[cand - 1]--; counts[cand - 2]--; counts[f]--;
          const r = tryMeld(counts, meldCount - 1, f, requirePair);
          if (r) {
            counts[cand - 1]++; counts[cand - 2]++; counts[f]++;
            r.melds.push({ meldType: 'sequence', tile: cand - 2 });
            return r;
          }
          counts[cand - 1]++; counts[cand - 2]++; counts[f]++;
        }
      }
    }
    return null;
  }

  // 0.5) 若手里还有花牌，尝试把花牌补进当前最小的普通牌 f
  //      花牌索引最大，只有当它是剩余最小牌时才会走到上面 0) 分支，
  //      所以这里额外处理「花牌作为 f 的搭档」的情况。
  {
    let flowerIdx = -1;
    for (let t = SUIT.FLOWER; t < 42; t++) {
      if (counts[t] > 0) { flowerIdx = t; break; }
    }
    if (flowerIdx >= 0) {
      // a) 花牌补刻子：counts[f] === 2，第三张用花牌
      if (counts[f] === 2) {
        counts[f] -= 2; counts[flowerIdx] -= 1;
        const r = tryMeld(counts, meldsLeft - 1, f, requirePair);
        if (r) {
          counts[f] += 2; counts[flowerIdx] += 1;
          r.melds.push({ meldType: 'triplet', tile: f });
          return r;
        }
        counts[f] += 2; counts[flowerIdx] += 1;
      }
      // b) 花牌补顺子：f 为顺子的第 1 / 2 / 3 张
      if (isNumberTile(f)) {
        const r0 = f % 9;
        // f 在第 1 位：f, f+1, 花牌
        if (r0 <= 6 && counts[f + 1] > 0) {
          counts[f]--; counts[f + 1]--; counts[flowerIdx]--;
          const r = tryMeld(counts, meldsLeft - 1, f, requirePair);
          if (r) {
            counts[f]++; counts[f + 1]++; counts[flowerIdx]++;
            r.melds.push({ meldType: 'sequence', tile: f });
            return r;
          }
          counts[f]++; counts[f + 1]++; counts[flowerIdx]++;
        }
        // f 在第 2 位：f-1, f, 花牌
        if (r0 >= 1 && r0 <= 6 && counts[f - 1] > 0) {
          counts[f - 1]--; counts[f]--; counts[flowerIdx]--;
          const r = tryMeld(counts, meldsLeft - 1, f, requirePair);
          if (r) {
            counts[f - 1]++; counts[f]++; counts[flowerIdx]++;
            r.melds.push({ meldType: 'sequence', tile: f - 1 });
            return r;
          }
          counts[f - 1]++; counts[f]++; counts[flowerIdx]++;
        }
        // f 在第 3 位：花牌, f-1, f
        if (r0 >= 2 && counts[f - 1] > 0) {
          counts[f - 1]--; counts[f]--; counts[flowerIdx]--;
          const r = tryMeld(counts, meldsLeft - 1, f, requirePair);
          if (r) {
            counts[f - 1]++; counts[f]++; counts[flowerIdx]++;
            r.melds.push({ meldType: 'sequence', tile: f - 1 });
            return r;
          }
          counts[f - 1]++; counts[f]++; counts[flowerIdx]++;
        }
      }
    }
  }
  // 1) 尝试刻子
  if (counts[f] >= 3) {
    counts[f] -= 3;
    const r = tryMeld(counts, meldsLeft - 1, f, requirePair);
    if (r) { counts[f] += 3; r.melds.push({ meldType: 'triplet', tile: f }); return r; }
    counts[f] += 3;
  }

  // 2) 尝试顺子（仅数牌，且不跨花色边界）
  if (isNumberTile(f)) {
    const g = tileGroup(f);
    const r0 = f % 9;
    if (r0 <= 6 && counts[f + 1] > 0 && counts[f + 2] > 0) {
      counts[f]--; counts[f + 1]--; counts[f + 2]--;
      const r = tryMeld(counts, meldsLeft - 1, f, requirePair);
      if (r) {
        counts[f]++; counts[f + 1]++; counts[f + 2]++;
        r.melds.push({ meldType: 'sequence', tile: f });
        return r;
      }
      counts[f]++; counts[f + 1]++; counts[f + 2]++;
    }
  }
  return null;
}

/** 是否平胡（含特殊型时可另判） */
export function isStandardWin(counts) {
  // 找将：依次尝试每种牌当将，取走 2 张后能否拆成 4 组面子
  for (let p = 0; p < 42; p++) {
    if (counts[p] >= 2) {
      const c2 = counts.slice();
      c2[p] -= 2;
      // 将牌已取走 → 剩下必须一张不剩地拆成 4 组
      if (tryMeld(c2, 4, 0, false)) return true;
    }
  }
  // 花牌当将：花牌 + 一张普通牌 配成一对（花牌是万能牌）
  for (let t = SUIT.FLOWER; t < 42; t++) {
    if (counts[t] < 1) continue;
    for (let p = 0; p < 34; p++) {
      if (counts[p] < 1) continue;
      const c3 = counts.slice();
      c3[p] -= 1;
      c3[t] -= 1;
      if (tryMeld(c3, 4, 0, false)) return true;
      c3[p] += 1;
      c3[t] += 1;
    }
  }
  // 两张花牌互相配成一对
  for (let t = SUIT.FLOWER; t < 42; t++) {
    if (counts[t] < 1) continue;
    for (let u = t + 1; u < 42; u++) {
      if (counts[u] < 1) continue;
      const c4 = counts.slice();
      c4[t] -= 1;
      c4[u] -= 1;
      if (tryMeld(c4, 4, 0, false)) return true;
      c4[t] += 1;
      c4[u] += 1;
    }
  }
  return false;
}

/** 七小对：7 个不同的对子 */
export function isSevenPairs(counts) {
  let pairs = 0;
  for (let i = 0; i < 42; i++) {
    if (counts[i] === 0) continue;
    if (counts[i] === 2) { pairs++; continue; }
    if (counts[i] === 4) { pairs += 2; continue; } // 4 张可当 2 对
    return false;
  }
  return pairs === 7;
}

/**
 * 黄金/豪华七小对：
 *   黄金七小对     = 5 对 + 1 组 4 张   (11+11+11+11+11+1111)     → 14 张
 *   豪华七小对     = 3 对 + 2 组 4 张   (11+11+11+1111+1111)      → 14 张
 *   豪华黄金七小对 = 1 对 + 3 组 4 张   (11+1111+1111+1111)       → 14 张
 *
 * 规则原文的队形记法中，4 张相同的一组「1111」同时算作 **2 个对子**，
 * 因此 7 对 = pairs + quads*2 必须恒等于 7。
 *
 * 返回 quads 数量（0 = 普通七小对，-1 = 不是七小对系）
 */
export function sevenPairsQuads(counts) {
  let pairs = 0, quads = 0;
  for (let i = 0; i < 42; i++) {
    if (counts[i] === 0) continue;
    if (counts[i] === 2) { pairs++; continue; }
    if (counts[i] === 4) { pairs += 2; quads++; continue; }
    return -1;   // 出现 1 张或 3 张，不是七小对
  }
  if (pairs !== 7) return -1;
  // quads 数量直接决定牌型档位（0/1/2/3）
  if (quads >= 0 && quads <= 3) return quads;
  return -1;
}

/**
 * 一条龙：连续 123456789（同一花色） + 剩余面子 + 将
 * 例：123456789 + 123 + 11
 */
export function isOneDragon(counts) {
  for (const base of [SUIT.WAN, SUIT.TONG, SUIT.TIAO]) {
    const c = counts.slice();
    let ok = true;
    for (let i = 0; i < 9; i++) {
      if (c[base + i] < 1) { ok = false; break; }
      c[base + i]--;
    }
    if (!ok) continue;
    // 剩下 5 张：需拆成 1 组面子 + 1 对将
    let rest = 0;
    for (let i = 0; i < 42; i++) rest += c[i];
    if (rest !== 5) continue;
    for (let p = 0; p < 42; p++) {
      if (c[p] >= 2) {
        const c2 = c.slice();
        c2[p] -= 2;
        // 将牌已取走 → 剩下 3 张必须正好拆成 1 组面子
        if (tryMeld(c2, 1, 0, false)) return true;
      }
    }
  }
  return false;
}

/** 十三幺：3 种花色的 1/9 + 中发白东南西北，共 13 种，其中一种成对 */
export function isThirteenOrphans(counts) {
  const yao = [];
  for (const base of [SUIT.WAN, SUIT.TONG, SUIT.TIAO]) {
    yao.push(base, base + 8);
  }
  for (let t = SUIT.HONOR; t <= 0x21; t++) yao.push(t);
  // yao.length === 6 + 7 = 13 ✅
  let total = 0;
  for (let i = 0; i < 42; i++) total += counts[i];
  if (total !== 14) return false;
  let pairs = 0;
  for (const t of yao) {
    const c = counts[t];
    if (c === 0) continue;
    if (c === 2) { pairs++; continue; }
    if (c > 2) return false;
  }
  // 必须 13 种全齐 + 恰好一对
  let kinds = 0;
  for (const t of yao) if (counts[t] > 0) kinds++;
  return kinds === 13 && pairs === 1;
}

/**
 * 综合判定胡牌牌型
 * @returns {{type: string, quads: number, isDragon: boolean}}
 */
export function detectWinType(counts) {
  const quads = sevenPairsQuads(counts);
  if (quads >= 0) {
    return {
      type: quads === 0 ? 'sevenPairs'
        : quads === 1 ? 'goldenSevenPairs'
        : quads === 2 ? 'luxurySevenPairs'
        : 'luxuryGoldenSevenPairs',
      quads,
      isDragon: false,
    };
  }
  if (isThirteenOrphans(counts)) {
    return { type: 'thirteenOrphans', quads: 0, isDragon: false };
  }
  if (isOneDragon(counts)) {
    return { type: 'oneDragon', quads: 0, isDragon: true };
  }
  if (isStandardWin(counts)) {
    return { type: 'standard', quads: 0, isDragon: false };
  }
  return null;
}

/** 手牌是否已胡（直接传手牌数组） */
export function isWinningHand(hand) {
  return detectWinType(countTiles(hand)) !== null;
}

/**
 * 计算听口（能胡的牌集合）。
 * @param hand 手牌（13 或 14 张）
 * @param counts 可选的计数字典
 * @returns {number[]} 可胡的牌
 */
export function waitingTiles(hand, counts = null) {
  const base = counts ? counts.slice() : countTiles(hand);
  const out = [];
  // 花牌是万能牌：手里已无花牌时，摸到花牌也能胡，故需一并考虑；
  // 但花牌点数为 10，不应作为「听口」的报听点数依据（见 canDeclareTing）。
  for (let t = 0; t < 42; t++) {
    if (base[t] >= 4) continue;
    base[t]++;
    if (detectWinType(base)) out.push(t);
    base[t]--;
  }
  return out;
}

/**
 * 报听合法性检查：
 *  - 必须已听牌（听口非空）
 *  - 听口中必须包含点数 >= 6 的牌
 * @returns {{ok: boolean, reason?: string}}
 */
export function canDeclareTing(hand, minPoint = 6) {
  const waits = waitingTiles(hand);
  if (waits.length === 0) {
    return { ok: false, reason: '手牌未听牌，不能报听' };
  }
  // 花牌点数虽为 10，但它是万能牌（摸到即可胡），不算「点数听口」
  if (!waits.some((t) => t < SUIT.FLOWER && tilePoints(t) >= minPoint)) {
    return { ok: false, reason: `听口必须包含 ${minPoint} 点及以上的牌才能报听` };
  }
  return { ok: true, waits };
}
