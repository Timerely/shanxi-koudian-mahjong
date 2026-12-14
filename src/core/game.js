/**
 * 牌局状态机 —— 山西扣点麻将（忻州地区）
 *
 * 房主权威（host-authoritative）：所有状态变更必须经由 host 计算并广播。
 * 客户端只发「意图」，host 校验后推进状态。
 */

import { buildWall, shuffle, tilePoints, SUIT } from './tiles.js?v=20261214-25';
import { countTiles, detectWinType, waitingTiles, canDeclareTing } from './win.js?v=20261214-25';
import { settleRound, kongScore, computeWinScore, isPointAllowed, DEFAULT_OPTIONS } from './score.js?v=20261214-25';

export const PHASE = {
  WAITING: 'waiting',   // 等人
  DEALING: 'dealing',
  PLAYING: 'playing',
  CLAIM: 'claim',       // 等待碰/杠/胡响应
  SETTLED: 'settled',   // 本局结束，等人确认下一局
};

export const TURN = {
  DRAW: 'draw',       // 摸牌
  DISCARD: 'discard', // 出牌
  CLAIM: 'claim',     // 响应他人出牌
};

export class MahjongGame {
  /**
   * @param {Object} cfg
   * @param {string[]} cfg.players 玩家 id 数组（长度 4）
   * @param {Object} cfg.options 规则开关
   * @param {Function} cfg.rng 随机源（测试用）
   */
  constructor(cfg) {
    this.players = cfg.players.slice(0, 4);
    this.options = { ...DEFAULT_OPTIONS, ...(cfg.options || {}) };
    this.rng = cfg.rng || Math.random;
    this.state = this.createInitialState();
  }

  createInitialState() {
    return {
      phase: PHASE.WAITING,
      turn: null,             // 当前行动座位
      dealer: 0,
      roundNo: 0,
      hands: [null, null, null, null],
      melds: [[], [], [], []],
      discardPiles: [[], [], [], []],
      drawnTile: [null, null, null, null], // 各家刚摸到的牌
      hasDrawn: [false, false, false, false], // 本回合是否已摸牌（不摸牌不能出牌）
      declaredTing: [false, false, false, false],
      hasPenged: [false, false, false, false],  // 碰/杠后只能自摸胡（忻州规则）
      passedOn: [],                               // 已过胡的牌
      tingWaits: [[], [], [], []],
      kongPoints: [0, 0, 0, 0],
      kongCount: [0, 0, 0, 0],  // 用于黄庄阈值
      wall: [],
      wallIndex: 0,
      lastDiscard: null,        // { seat, tile }
      pendingClaims: [],        // 待响应的玩家
      claimOptions: null,
      winners: [],
      settlements: null,
      scores: [0, 0, 0, 0],    // 累计积分
      mouseTiles: [],           // 耗子（万能牌）
      history: [],              // 每局结算记录
    };
  }

  // ---------- 牌墙 ----------

  get wallRemaining() {
    return this.state.wall.length - this.state.wallIndex;
  }

  /** 黄庄阈值：0 杠剩 6 垛，每 1 杠 +1 垛 */
  get drawThreshold() {
    let totalKong = 0;
    for (const k of this.state.kongCount) totalKong += k;
    return 6 + totalKong;
  }

  drawTile() {
    const s = this.state;
    if (s.wallIndex >= s.wall.length) return null;
    return s.wall[s.wallIndex++];
  }

  // ---------- 开局 ----------

  startRound(dealerSeat = this.state.dealer) {
    const s = this.state;
    const wall = shuffle(buildWall({ withoutHonor: this.options.withoutHonor }), this.rng);
    s.wall = wall;
    s.wallIndex = 0;
    s.dealer = dealerSeat;
    s.roundNo++;
    s.hands = [[], [], [], []];
    s.melds = [[], [], [], []];
    s.discardPiles = [[], [], [], []];
    s.drawnTile = [null, null, null, null];
    s.hasDrawn = [false, false, false, false];
    s.declaredTing = [false, false, false, false];
    s.hasPenged = [false, false, false, false];   // 碰/杠后只能自摸胡（忻州规则）
    s.passedOn = [];                                // 已过胡的牌
    s.tingWaits = [[], [], [], []];
    s.kongPoints = [0, 0, 0, 0];
    s.kongCount = [0, 0, 0, 0];
    s.lastDiscard = null;
    s.pendingClaims = [];
    s.claimOptions = null;
    s.winners = [];
    s.settlements = null;
    s.mouseTiles = [];

    // 耗子
    if (this.options.mouseMode !== 'none') {
      const pool = wall.slice();
      const n = this.options.mouseMode === 'doubleMouse' ? 2 : 1;
      const picked = new Set();
      while (picked.size < n && pool.length) {
        const idx = Math.floor(this.rng() * pool.length);
        picked.add(pool.splice(idx, 1)[0]);
      }
      s.mouseTiles = [...picked];
      // 耗子牌从牌墙中移除（避免摸到耗子本身）
      s.wall = wall.filter((t) => !s.mouseTiles.includes(t));
    }

    // 发牌：每人 13 张
    for (let r = 0; r < 13; r++) {
      for (let seat = 0; seat < 4; seat++) {
        const t = this.drawTile();
        if (t !== null) s.hands[seat].push(t);
      }
    }

    // 庄家多摸一张（庄家起手 14 张，其余 13 张）
    const dealerExtra = this.drawTile();
    if (dealerExtra !== null) s.hands[dealerSeat].push(dealerExtra);
    s.drawnTile[dealerSeat] = dealerExtra;
    s.hasDrawn[dealerSeat] = true;
    s.turn = dealerSeat;
    s.phase = PHASE.PLAYING;
    s.pendingClaims = [];
    s.claimOptions = null;
    return this.publicState();
  }

  // ---------- 行动 ----------

  /** 当前是否轮到该玩家行动 */
  canAct(seat) {
    return this.state.phase === PHASE.PLAYING && this.state.turn === seat;
  }

  /**
   * 摸牌（turn === DRAW）
   */
  draw(seat) {
    const s = this.state;
    if (!this.canAct(seat)) return { ok: false, reason: '还没轮到你' };
    if (s.wallRemaining <= 0) {
      this.endRoundDraw();
      return { ok: false, reason: '牌已摸完，流局' };
    }
    const t = this.drawTile();
    s.hands[seat].push(t);
    s.drawnTile[seat] = t;
    s.hasDrawn[seat] = true;
    s.turn = seat;
    s.phase = PHASE.PLAYING;
    s.action = TURN.DISCARD;
    return { ok: true, tile: t };
  }

  /**
   * 出牌（turn === DISCARD）
   *
   * 规则：必须先摸牌才能打牌。
   * 判定依据：s.hasDrawn[seat] —— 本回合是否已摸过牌。
   *   - 主动摸牌后 → true → 可以出牌
   *   - 碰/杠/补杠/暗杠后引擎补牌 → true → 可以出牌
   *   - 刚轮到自己、还没摸牌 → false → 拒绝出牌
   *
   * 注意：不能用 drawnTile 判定，因为出牌后 drawnTile 会被清空，
   * 而 hasDrawn 表达的是「本回合的摸牌权限」。
   */
  discard(seat, tile) {
    const s = this.state;
    if (!this.canAct(seat)) return { ok: false, reason: '还没轮到你' };

    // 未摸牌不能出牌
    if (!s.hasDrawn[seat]) {
      return { ok: false, reason: '必须先摸牌才能打牌' };
    }

    const hand = s.hands[seat];
    const idx = hand.indexOf(tile);
    if (idx < 0) return { ok: false, reason: '手里没有这张牌' };

    // 已报听：不允许换牌（只能打出刚摸的那张）
    if (s.declaredTing[seat]) {
      if (tile !== s.drawnTile[seat]) {
        return { ok: false, reason: '已报听，不能换牌' };
      }
    }

    hand.splice(idx, 1);
    s.drawnTile[seat] = null;
    s.hasDrawn[seat] = false;
    s.discardPiles[seat].push(tile);
    s.lastDiscard = { seat, tile };

    // 检查该玩家是否胡（自摸）
    const selfDrawCheck = this.checkSelfWin(seat);
    if (selfDrawCheck.canWin) {
      s.phase = PHASE.CLAIM;
      s.claimOptions = { type: 'selfWin', seat, tile };
      s.pendingClaims = [seat];
      return { ok: true, pendingClaim: true };
    }

    // 收集其他家的响应（碰/杠/胡）
    this.collectClaims(seat, tile);
    if (s.pendingClaims.length === 0) {
      this.advanceTurn(seat);
    } else {
      s.phase = PHASE.CLAIM;
      s.claimOptions = { type: 'claim', from: seat, tile, options: this.claimOptionsBySeat || {} };
    }
    return { ok: true };
  }

  /** 自摸胡判定（含点数门槛） */
  checkSelfWin(seat) {
    const s = this.state;
    const counts = countTiles(s.hands[seat]);
    const type = detectWinType(counts);
    if (!type) return { canWin: false };
    const winTile = s.drawnTile[seat] ?? s.hands[seat][s.hands[seat].length - 1];
    const points = tilePoints(winTile);
    if (!isPointAllowed(points, true, this.options)) {
      return { canWin: false, reason: `${points} 点不能自摸胡` };
    }
    return { canWin: true, winType: type.type, winTile, points };
  }

  /** 收集可响应的玩家 */
  collectClaims(fromSeat, tile) {
    const s = this.state;
    const claims = [];
    const points = tilePoints(tile);
    for (let seat = 0; seat < 4; seat++) {
      if (seat === fromSeat) continue;
      const hand = s.hands[seat];
      const n = hand.filter((t) => t === tile).length;
      const options = [];
      if (n >= 2) options.push('peng');
      if (n >= 3) options.push('gang');
      if (n >= 1) {
        // 点炮胡判定
        const test = hand.concat([tile]);
        const counts = countTiles(test);
        const type = detectWinType(counts);
        if (type && isPointAllowed(points, false, this.options)) {
          // 已报听且过胡的牌不能再被点炮胡
          const passedThis = (s.passedOn || []).includes(tile);
          // 忻州规则：碰牌/杠牌后只能自摸胡
          const claimedAlready = this.options.pengOnlySelfDraw && s.hasPenged[seat];
          if (!(s.declaredTing[seat] && passedThis) && !claimedAlready) {
            options.push('hu');
          }
        }
      }
      if (options.length) claims.push({ seat, options });
    }
    s.pendingClaims = claims.map((c) => c.seat);
    // 记录每家的可选项，供 respond() 校验与 UI 渲染
    this.claimOptionsBySeat = {};
    for (const c of claims) this.claimOptionsBySeat[c.seat] = c.options;
    s.claimOptions = s.pendingClaims.length
      ? { type: 'claim', from: fromSeat, tile, options: this.claimOptionsBySeat }
      : null;
  }

  /**
   * 响应：'peng' | 'gang' | 'hu' | 'pass'
   * @param {number} seat
   * @param {string} action
   */
  respond(seat, action) {
    const s = this.state;
    if (s.phase !== PHASE.CLAIM) return { ok: false, reason: '当前没有待响应的操作' };
    if (!s.pendingClaims.includes(seat)) return { ok: false, reason: '不需要你响应' };
    const { from, tile } = s.claimOptions;

    // 本家在该次响应中实际可用的选项
    const myOptions = (this.claimOptionsBySeat || {})[seat] || [];
    if (action !== 'pass' && !myOptions.includes(action)) {
      return { ok: false, reason: `当前不能${action === 'hu' ? '胡' : action === 'peng' ? '碰' : '杠'}` };
    }

    if (action === 'hu') {
      const hand = s.hands[seat];
      const counts = countTiles(hand.concat([tile]));
      const type = detectWinType(counts);
      if (!type) return { ok: false, reason: '不能胡' };
      const points = tilePoints(tile);
      if (!isPointAllowed(points, false, this.options)) {
        return { ok: false, reason: `${points} 点不能点炮胡` };
      }
      s.pendingClaims = s.pendingClaims.filter((x) => x !== seat);
      this.finishCannonWin(seat, from, tile, type.type);
      return { ok: true };
    }

    if (action === 'peng' || action === 'gang') {
      const hand = s.hands[seat];
      const n = hand.filter((t) => t === tile).length;
      if (action === 'peng' && n < 2) return { ok: false, reason: '不能碰' };
      if (action === 'gang' && n < 3) return { ok: false, reason: '不能杠' };

      // 若本家还能胡但选了碰/杠，视为过胡
      if (action !== 'hu') {
        const counts = countTiles(hand.concat([tile]));
        const type = detectWinType(counts);
        if (type && isPointAllowed(tilePoints(tile), false, this.options)) {
          s.passedOn = s.passedOn || [];
          s.passedOn.push(tile);
        }
      }

      s.pendingClaims = s.pendingClaims.filter((x) => x !== seat);
      // 移除该牌
      for (let i = 0; i < (action === 'peng' ? 2 : 3); i++) {
        const idx = hand.indexOf(tile);
        if (idx >= 0) hand.splice(idx, 1);
      }
      if (action === 'peng') {
        s.melds[seat].push({ type: 'peng', tile });
        // 忻州规则：碰牌后只能自摸胡
        if (this.options.pengOnlySelfDraw) s.hasPenged[seat] = true;
        s.turn = seat;
        s.phase = PHASE.PLAYING;
        s.action = TURN.DISCARD;
        s.lastDiscard = null;
      } else {
        // 点杠：从牌墙补一张
        const drawT = this.drawTile();
        s.melds[seat].push({ type: 'gang', tile, from });
        const isAn = false;
        const sc = kongScore(isAn ? 'an' : 'ming', this.options);
        s.kongPoints[seat] += sc;
        s.kongCount[seat] += 1;
        // 忻州规则：杠牌后同样只能自摸胡
        if (this.options.pengOnlySelfDraw) s.hasPenged[seat] = true;
        s.drawnTile[seat] = drawT;
        s.hasDrawn[seat] = true;
        if (drawT !== null) hand.push(drawT);
        s.turn = seat;
        s.phase = PHASE.PLAYING;
        s.action = TURN.DISCARD;
        s.lastDiscard = null;
      }
      return { ok: true };
    }

    // pass
    s.pendingClaims = s.pendingClaims.filter((x) => x !== seat);
    if (s.pendingClaims.length === 0) {
      this.advanceTurn(from);
    }
    return { ok: true };
  }

  /** 报听 */
  declareTing(seat) {
    const s = this.state;
    if (s.declaredTing[seat]) return { ok: false, reason: '已报听' };
    const hand = s.hands[seat];
    if (hand.length !== 13) return { ok: false, reason: '报听需要 13 张手牌' };
    const chk = canDeclareTing(hand, 6);
    if (!chk.ok) return { ok: false, reason: chk.reason };
    s.declaredTing[seat] = true;
    s.tingWaits[seat] = chk.waits;
    return { ok: true, waits: chk.waits };
  }

  /** 暗杠 */
  declareAnGang(seat, tile) {
    const s = this.state;
    if (!this.canAct(seat)) return { ok: false, reason: '还没轮到你' };
    const hand = s.hands[seat];
    const n = hand.filter((t) => t === tile).length;
    if (n < 4) return { ok: false, reason: '暗杠需要 4 张相同' };
    for (let i = 0; i < 4; i++) {
      const idx = hand.indexOf(tile);
      if (idx >= 0) hand.splice(idx, 1);
    }
    s.melds[seat].push({ type: 'anGang', tile });
    const sc = kongScore('an', this.options);
    s.kongPoints[seat] += sc;
    s.kongCount[seat] += 1;
    // 忻州规则：杠牌后只能自摸胡
    if (this.options.pengOnlySelfDraw) s.hasPenged[seat] = true;
    const drawT = this.drawTile();
    if (drawT !== null) hand.push(drawT);
    s.drawnTile[seat] = drawT;
    s.hasDrawn[seat] = true;
    s.action = TURN.DISCARD;
    return { ok: true, tile: drawT };
  }

  /** 补杠（碰后摸回第 4 张） */
  declareBuGang(seat, tile) {
    const s = this.state;
    if (!this.canAct(seat)) return { ok: false, reason: '还没轮到你' };
    const hand = s.hands[seat];
    const idx = hand.indexOf(tile);
    if (idx < 0) return { ok: false, reason: '手里没有这张牌' };
    const meld = s.melds[seat].find((m) => m.type === 'peng' && m.tile === tile);
    if (!meld) return { ok: false, reason: '没有可补杠的碰' };
    hand.splice(idx, 1);
    meld.type = 'buGang';
    s.kongPoints[seat] += kongScore('ming', this.options);
    s.kongCount[seat] += 1;
    // 忻州规则：杠牌后只能自摸胡
    if (this.options.pengOnlySelfDraw) s.hasPenged[seat] = true;
    const drawT = this.drawTile();
    if (drawT !== null) hand.push(drawT);
    s.drawnTile[seat] = drawT;
    s.hasDrawn[seat] = true;
    s.action = TURN.DISCARD;
    return { ok: true, tile: drawT };
  }

  // ---------- 结束 ----------

  advanceTurn(fromSeat) {
    const s = this.state;
    const next = (fromSeat + 1) % 4;
    s.lastDiscard = null;
    s.turn = next;
    s.action = TURN.DRAW;
    s.phase = PHASE.PLAYING;
    // 新回合：下一家还没摸牌，摸牌权清零
    s.hasDrawn[next] = false;
    // 检查流局
    if (this.wallRemaining <= 0) {
      this.endRoundDraw();
    }
  }

  /** 黄庄/流局 */
  endRoundDraw() {
    const s = this.state;
    s.phase = PHASE.SETTLED;
    s.winners = [];
    s.settlements = { type: 'draw', deltas: [0, 0, 0, 0], detail: [] };
    // 传庄：荒庄时若有杠则庄家下家坐庄，否则庄家连庄
    const hasKong = s.kongCount.some((k) => k > 0);
    s.nextDealer = hasKong ? (s.dealer + 1) % 4 : s.dealer;
    s.settlements.nextDealer = s.nextDealer;
    // 流局也要进历史（杠分照算，牌局记录完整）
    s.history.push({ round: s.roundNo, ...s.settlements });
    return s.settlements;
  }

  /** 点炮胡结算 */
  finishCannonWin(winnerSeat, cannonSeat, tile, winType) {
    const s = this.state;
    const res = settleRound({
      winners: [winnerSeat],
      winner: winnerSeat,
      cannonSeat,
      selfDraw: false,
      winTile: tile,
      winType,
      declaredTing: s.declaredTing,
      kongPoints: s.kongPoints,
      options: this.options,
      dealer: s.dealer,
    });
    s.phase = PHASE.SETTLED;
    s.winners = [winnerSeat];
    s.settlements = res;
    for (let i = 0; i < 4; i++) s.scores[i] += res.deltas[i];
    // 传庄
    if (winnerSeat === s.dealer) s.nextDealer = s.dealer;
    else s.nextDealer = (s.dealer + 1) % 4;
    s.settlements.nextDealer = s.nextDealer;
    s.history.push({ round: s.roundNo, ...res });
    return res;
  }

  /** 自摸胡结算 */
  finishSelfWin(winnerSeat, tile, winType) {
    const s = this.state;
    const res = settleRound({
      winners: [winnerSeat],
      winner: winnerSeat,
      cannonSeat: null,
      selfDraw: true,
      winTile: tile,
      winType,
      declaredTing: s.declaredTing,
      kongPoints: s.kongPoints,
      options: this.options,
      dealer: s.dealer,
    });
    s.phase = PHASE.SETTLED;
    s.winners = [winnerSeat];
    s.settlements = res;
    for (let i = 0; i < 4; i++) s.scores[i] += res.deltas[i];
    s.nextDealer = winnerSeat === s.dealer ? s.dealer : (s.dealer + 1) % 4;
    s.settlements.nextDealer = s.nextDealer;
    s.history.push({ round: s.roundNo, ...res });
    return res;
  }

  // ---------- 视图 ----------

  /** 给某个座位看的状态（隐藏其他人的手牌） */
  /**
   * 给某个座位看的状态（隐藏其他人的手牌）
   *
   * hands 的形状按查看者而异：
   *   - viewerSeat != null：本人是牌数组，其他人是**张数**（数字）
   *   - viewerSeat == null ：全部是牌数组（房主本地用），对外广播前必须脱敏
   */
  publicState(viewerSeat = null) {
    const s = this.state;
    const maskOthers = viewerSeat !== null;
    // 未开局时 hands 是 [null,null,null,null]，需要兜底
    const hands = s.hands.map((h) => (Array.isArray(h) ? h : []));
    return {
      phase: s.phase,
      action: s.action || null,
      turn: s.turn,
      dealer: s.dealer,
      roundNo: s.roundNo,
      wallRemaining: this.wallRemaining,
      drawThreshold: this.drawThreshold,
      hands: hands.map((h, i) => (maskOthers && i !== viewerSeat ? h.length : h.slice())),
      melds: s.melds.map((m) => m.slice()),
      discardPiles: s.discardPiles.map((p) => p.slice()),
      declaredTing: s.declaredTing.slice(),
      hasPenged: s.hasPenged.slice(),   // 碰/杠后只能自摸胡（UI 提示用）
      // 各家刚摸到的牌（本人可见，用于高亮"刚摸的牌"）
      drawnTile: maskOthers
        ? s.drawnTile.map((t, i) => (i === viewerSeat ? t : null))
        : s.drawnTile.slice(),
      hasDrawn: s.hasDrawn.slice(),
      passedOn: (s.passedOn || []).slice(),
      tingWaits: s.tingWaits.map((w) => w.slice()),
      kongPoints: s.kongPoints.slice(),
      kongCount: s.kongCount.slice(),
      lastDiscard: s.lastDiscard,
      pendingClaims: s.pendingClaims.slice(),
      claimOptions: s.claimOptions,
      winners: s.winners.slice(),
      settlements: s.settlements,
      scores: s.scores.slice(),
      mouseTiles: s.mouseTiles.slice(),
      options: this.options,
      players: this.players.slice(),
      history: s.history.slice(),
    };
  }
}
