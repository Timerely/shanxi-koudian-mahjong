/**
 * 联机层 —— 房主权威 + WebRTC 数据通道
 *
 * 架构（无自有服务器）：
 *   - 房主（host）浏览器 = 权威服务器：跑 MahjongGame，校验所有动作
 *   - 其他三人通过 WebRTC DataChannel 与房主直连
 *   - 房间号 → 信令：走 PeerJS 公共云（仅用于交换 SDP/ICE，不传牌局数据）
 *
 * 消息协议（JSON over DataChannel）：
 *   client → host: { t: 'hello'|'join'|'action'|'sync', ... }
 *   host  → client: { t: 'state'|'error'|'welcome'|'chat', ... }
 */

export const MSG = {
  HELLO: 'hello',
  JOIN: 'join',
  ACTION: 'action',
  SYNC: 'sync',
  STATE: 'state',
  ERROR: 'error',
  WELCOME: 'welcome',
  CHAT: 'chat',
};

/** 动作类型 */
export const ACT = {
  READY: 'ready',
  START: 'start',
  DRAW: 'draw',
  DISCARD: 'discard',
  PENG: 'peng',
  GANG: 'gang',
  HU: 'hu',
  PASS: 'pass',
  DECLARE_TING: 'declareTing',
  AN_GANG: 'anGang',
  BU_GANG: 'buGang',
  NEXT_ROUND: 'nextRound',
  SET_BASE_SCORE: 'setBaseScore',
  CALL_BOT: 'callBot',
  ROBOT_JOIN: 'robotJoin',
};

/** 房间号：6 位数字 */
export function makeRoomCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * WebRTC 房主端
 */
export class HostPeer {
  constructor(roomCode, opts = {}) {
    this.roomCode = roomCode;
    this.peers = new Map();      // peerId -> { conn, seat, playerId, name }
    this.onState = opts.onState || (() => {});
    this.onPlayerJoin = opts.onPlayerJoin || (() => {});
    this.onPlayerLeave = opts.onPlayerLeave || (() => {});
    this.onError = opts.onError || (() => {});
    this.peer = null;
    this.ready = false;
  }

  /** 初始化 PeerJS（仅用于信令） */
  async init() {
    if (typeof Peer === 'undefined') {
      throw new Error('PeerJS 未加载：请在 index.html 引入 peerjs.min.js');
    }
    this.peer = new Peer(`koudian-mj-${this.roomCode}`, {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' },
        ],
      },
    });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('PeerJS 初始化超时')), 15000);
      this.peer.on('open', () => { clearTimeout(timer); resolve(); });
      this.peer.on('error', (err) => {
        clearTimeout(timer);
        this.onError(err);
        reject(err);
      });
    });

    this.peer.on('connection', (conn) => this.handleConnection(conn));
    this.ready = true;
    return this.roomCode;
  }

  handleConnection(conn) {
    conn.on('open', () => {
      this.peers.set(conn.peer, { conn, seat: null, playerId: null, name: null });
    });
    conn.on('data', (data) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      this.handleMessage(conn.peer, msg);
    });
    conn.on('close', () => {
      const p = this.peers.get(conn.peer);
      if (p) {
        this.onPlayerLeave(p);
        this.peers.delete(conn.peer);
      }
    });
    conn.on('error', (e) => this.onError(e));
  }

  handleMessage(peerId, msg) {
    const p = this.peers.get(peerId);
    if (!p) return;

    if (msg.t === MSG.HELLO || msg.t === MSG.JOIN) {
      // 分配座位
      const usedSeats = new Set([...this.peers.values()].map((x) => x.seat));
      let seat = null;
      for (let i = 0; i < 4; i++) {
        if (!usedSeats.has(i)) { seat = i; break; }
      }
      if (seat === null) {
        this.sendTo(peerId, { t: MSG.ERROR, msg: '房间已满（4 人）' });
        p.conn.close();
        return;
      }
      p.seat = seat;
      p.playerId = msg.playerId || `p_${seat}_${Date.now()}`;
      p.name = msg.name || `玩家${seat + 1}`;
      this.sendTo(peerId, { t: MSG.WELCOME, seat, playerId: p.playerId, roomCode: this.roomCode });
      this.onPlayerJoin(p);
      return;
    }

    if (msg.t === MSG.ACTION) {
      this.onState({ type: 'action', seat: p.seat, action: msg.action, payload: msg.payload });
      return;
    }
    if (msg.t === MSG.SYNC) {
      this.onState({ type: 'sync', seat: p.seat });
    }
  }

  sendTo(peerId, msg) {
    const p = this.peers.get(peerId);
    if (p && p.conn && p.conn.open) {
      try { p.conn.send(JSON.stringify(msg)); } catch { /* ignore */ }
    }
  }

  /** 广播给所有客户端 */
  broadcast(msg) {
    const s = JSON.stringify(msg);
    for (const p of this.peers.values()) {
      if (p.conn && p.conn.open) {
        try { p.conn.send(s); } catch { /* ignore */ }
      }
    }
  }

  /**
   * 广播状态给所有客户端。
   *
   * ⚠️ 手牌必须按接收方脱敏：每个客户端只能看到自己的手牌，
   * 其他三家只能看到张数。所以这里逐个 peer 构造个性化状态。
   *
   * @param {Function} buildState (viewerSeat) => state 构造器
   */
  broadcastState(buildState) {
    for (const p of this.peers.values()) {
      if (!p.conn || !p.conn.open) continue;
      if (p.seat === null || p.seat === undefined) continue;
      const st = typeof buildState === 'function' ? buildState(p.seat) : buildState;
      if (!st) continue;
      try { p.conn.send(JSON.stringify({ t: MSG.STATE, state: st })); } catch { /* ignore */ }
    }
  }

  destroy() {
    if (this.peer) { try { this.peer.destroy(); } catch { /* ignore */ } }
    this.peers.clear();
  }
}

/**
 * WebRTC 客户端端
 */
export class GuestPeer {
  constructor(roomCode, opts = {}) {
    this.roomCode = roomCode;
    this.onState = opts.onState || (() => {});
    this.onWelcome = opts.onWelcome || (() => {});
    this.onError = opts.onError || (() => {});
    this.onClosed = opts.onClosed || (() => {});
    this.peer = null;
    this.conn = null;
    this.seat = null;
    this.playerId = null;
  }

  async connect(playerId, name) {
    if (typeof Peer === 'undefined') {
      throw new Error('PeerJS 未加载：请在 index.html 引入 peerjs.min.js');
    }
    this.playerId = playerId;
    this.peer = new Peer({ debug: 0 });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('连接房主超时')), 20000);
      this.peer.on('open', () => { clearTimeout(timer); resolve(); });
      this.peer.on('error', (err) => { clearTimeout(timer); this.onError(err); reject(err); });
    });

    this.conn = this.peer.connect(`koudian-mj-${this.roomCode}`, {
      reliable: true,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' },
        ],
      },
    });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('建立数据通道超时')), 20000);
      this.conn.on('open', () => { clearTimeout(timer); resolve(); });
      this.conn.on('error', (err) => { clearTimeout(timer); reject(err); });
    });

    this.conn.on('data', (data) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (msg.t === MSG.WELCOME) {
        this.seat = msg.seat;
        this.playerId = msg.playerId || playerId;
        this.onWelcome(msg);
      } else if (msg.t === MSG.STATE) {
        this.onState(msg.state);
      } else if (msg.t === MSG.ERROR) {
        this.onError(new Error(msg.msg));
      }
    });

    this.conn.on('close', () => this.onClosed());

    this.send({ t: MSG.HELLO, playerId, name });
    return true;
  }

  send(msg) {
    if (this.conn && this.conn.open) {
      try { this.conn.send(JSON.stringify(msg)); } catch { /* ignore */ }
    }
  }

  sendAction(action, payload) {
    this.send({ t: MSG.ACTION, action, payload });
  }

  destroy() {
    if (this.conn) { try { this.conn.close(); } catch { /* ignore */ } }
    if (this.peer) { try { this.peer.destroy(); } catch { /* ignore */ } }
  }
}

/**
 * 断线重连：客户端保存房间号，重连时向房主请求全量状态
 */
export function saveSession(roomCode, playerId, name) {
  try {
    localStorage.setItem('koudian_session', JSON.stringify({ roomCode, playerId, name, ts: Date.now() }));
  } catch { /* ignore */ }
}

export function loadSession() {
  try {
    const raw = localStorage.getItem('koudian_session');
    if (!raw) return null;
    const s = JSON.parse(raw);
    // 24 小时内有效
    if (Date.now() - s.ts > 24 * 3600 * 1000) return null;
    return s;
  } catch { return null; }
}

export function clearSession() {
  try { localStorage.removeItem('koudian_session'); } catch { /* ignore */ }
}
