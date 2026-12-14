/**
 * 牌定义 —— 山西扣点麻将（忻州地区）
 *
 * 编码：
 *   0x00-0x08  一万~九万   点 1-9
 *   0x09-0x11  一筒~九筒   点 1-9
 *   0x12-0x1A  一条~九条   点 1-9
 *   0x1B-0x1E  东 南 西 北  点 10
 *   0x1F-0x21  中 发 白    点 10
 *   0x22-0x29  花牌 8 种   点 10（梅/兰/菊/竹 + 春/夏/秋/冬）
 *
 * 花牌每种只有 1 张（共 8 张），不参与胡牌顺子判定。
 */

export const SUIT = {
  WAN: 0x00,
  TONG: 0x09,
  TIAO: 0x12,
  HONOR: 0x1b,
  FLOWER: 0x22,
};

/** 普通牌种类数：万/筒/条各 9 + 风 4 + 字 3 = 34 种，每种 4 张 */
export const TILE_KINDS = 34;

/** 花牌种类数：梅 兰 菊 竹 春 夏 秋 冬 = 8 种，每种 1 张 */
export const FLOWER_KINDS = 8;

/** 牌种类数总计：34 + 8 = 42 */
export const TOTAL_KINDS = TILE_KINDS + FLOWER_KINDS;

/** 完整牌墙张数：34 × 4 + 8 × 1 = 144 */
export const TILE_COUNT = TILE_KINDS * 4 + FLOWER_KINDS;

/** 牌的点数：万筒条 1-9，风字 10，花牌 10 */
export function tilePoints(t) {
  if (t >= SUIT.HONOR) return 10;
  return (t % 9) + 1;
}

/** 牌的花色分组：0=万 1=筒 2=条 3=风字 4=花牌 */
export function tileGroup(t) {
  if (t >= SUIT.FLOWER) return 4;
  if (t >= SUIT.HONOR) return 3;
  return Math.floor(t / 9);
}

/** 是否为花牌 */
export function isFlower(t) {
  return t >= SUIT.FLOWER;
}

/** 同一花色内的序号 0-8（仅对数牌有效） */
export function tileRank(t) {
  return t % 9;
}

/** 牌是否可组成顺子（风字牌不可吃/顺） */
export function isNumberTile(t) {
  return t < SUIT.HONOR;
}

/** 牌的花色代号，用于「清一色」判定 */
export function tileSuitName(t) {
  const g = tileGroup(t);
  return ['wan', 'tong', 'tiao', 'honor', 'flower'][g];
}

const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CN_SUIT = ['万', '筒', '条'];
const CN_HONOR = ['东', '南', '西', '北', '中', '发', '白'];
const CN_FLOWER = ['梅', '兰', '菊', '竹', '春', '夏', '秋', '冬'];

/** 牌的显示名，如 "五筒" / "东" / "梅" */
export function tileName(t) {
  if (t >= SUIT.FLOWER) return CN_FLOWER[t - SUIT.FLOWER];
  if (t >= SUIT.HONOR) return CN_HONOR[t - SUIT.HONOR];
  const g = Math.floor(t / 9);
  const r = t % 9;
  return CN_NUM[r] + CN_SUIT[g];
}

/** 牌的短代号，用于协议传输，如 "5m"（数字在前，花色在后） */
export function tileCode(t) {
  if (t >= SUIT.FLOWER) return ['p', 'l', 'j', 'v', 'c', 'u', 'q', 't'][t - SUIT.FLOWER];
  if (t >= SUIT.HONOR) return ['d', 'n', 'x', 'b', 'z', 'f', 'w'][t - SUIT.HONOR];
  const g = ['m', 'o', 's'][Math.floor(t / 9)];
  return String(t % 9 + 1) + g;
}

/** 短代号 → 牌（形如 "5m" / "d"） */
export function codeToTile(code) {
  const honors = { d: 0x1b, n: 0x1c, x: 0x1d, b: 0x1e, z: 0x1f, f: 0x20, w: 0x21 };
  const flowers = { p: 0x22, l: 0x23, j: 0x24, v: 0x25, c: 0x26, u: 0x27, q: 0x28, t: 0x29 };
  // 单字符：风牌 / 花牌
  if (code.length === 1) {
    if (code[0] in honors) return honors[code[0]];
    if (code[0] in flowers) return flowers[code[0]];
    return NaN;
  }
  // 两字符：数字 + 花色
  const suitMap = { m: 0x00, o: 0x09, s: 0x12 };
  const base = suitMap[code[1]];
  if (base === undefined) return NaN;
  return base + Number(code[0]) - 1;
}

/** 生成一副完整的 136 张牌 */
/**
 * 生成一副完整的牌墙。
 *
 * 标准麻将：34 种牌，每种 4 张，共 136 张；再加 8 张花牌（每种 1 张）→ 144 张。
 * 不带风时：去掉风字牌 7 种 → 27 种 × 4 = 108 张（花牌仍保留）。
 *
 * @param {Object} opts
 * @param {boolean} opts.withoutHonor 不带风（去掉东南西北中发白）
 * @param {boolean} opts.withFlower 是否加入花牌（默认 true）
 */
export function buildWall(opts = {}) {
  const { withoutHonor = false, withFlower = true } = opts;
  const wall = [];
  for (let t = 0; t < TILE_KINDS; t++) {
    if (withoutHonor && t >= SUIT.HONOR) continue;
    for (let copy = 0; copy < 4; copy++) wall.push(t);
  }
  if (withFlower) {
    for (let f = 0; f < FLOWER_KINDS; f++) wall.push(SUIT.FLOWER + f);
  }
  return wall;
}

/** 洗牌（Fisher-Yates），可注入随机源以便测试 */
export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
