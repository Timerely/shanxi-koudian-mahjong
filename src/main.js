/**
 * 应用主入口 —— 串联 规则引擎 + 联机层 + UI + 积分存储
 *
 * 角色：
 *   - 房主（host）：跑完整 MahjongGame，校验动作，广播状态
 *   - 客户端（guest）：只发意图，渲染收到的状态
 */

import { MahjongGame, PHASE } from './core/game.js';
import { RobotBot, randomBotName } from './core/bot.js';
import { HostPeer, GuestPeer, MSG, ACT, makeRoomCode, saveSession, loadSession, clearSession } from './net/peer.js';
import { ScoreStore } from './data/store.js';
import { TableView, escapeHtml } from './ui/table.js';
import { DEFAULT_OPTIONS } from './core/score.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

class App {
  constructor() {
    this.role = null;          // 'host' | 'guest'
    this.roomCode = null;
    this.mySeat = null;
    this.game = null;          // host only
    this.host = null;          // HostPeer
    this.guest = null;         // GuestPeer
    this.view = null;
    this.store = new ScoreStore();
    this.bots = [];
    this.players = ['', '', '', ''];
    this.pendingBotTimer = null;
  }

  async init() {
    await this.store.init();
    this.bindLobby();
    this.bindRoom();

    const sess = loadSession();
    if (sess) {
      $('#rejoinInfo').hidden = false;
      $('#rejoinCode').textContent = sess.roomCode;
      $('#rejoinName').value = sess.name || '';
    }
    this.renderLobbyLeaderboard();
  }

  // ================= 大厅 =================

  bindLobby() {
    $('#btnCreate').addEventListener('click', () => this.createRoom());
    $('#btnJoin').addEventListener('click', () => this.joinRoom());
    $('#btnRejoin').addEventListener('click', () => {
      const sess = loadSession();
      if (sess) this.joinRoom(sess.roomCode, sess.name);
    });
    $('#lobbyName').value = this.store.user?.name || '';

    const codeInput = $('#joinCode');
    codeInput.addEventListener('input', () => {
      codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6);
    });
  }

  async createRoom() {
    const name = ($('#lobbyName').value || '').trim() || this.store.user.name;
    await this.store.rename(name);
    this.role = 'host';
    this.roomCode = makeRoomCode();
    this.players[0] = name;

    this.game = new MahjongGame({
      players: this.players,
      options: this.readOptionsFromLobby(),
    });

    try {
      this.host = new HostPeer(this.roomCode, {
        onState: (e) => this.onHostEvent(e),
        onPlayerJoin: (p) => this.onPlayerJoin(p),
        onPlayerLeave: (p) => this.onPlayerLeave(p),
        onError: (e) => this.toast(`联机错误：${e.message || e.type}`),
      });
      await this.host.init();
    } catch (e) {
      this.toast('信令服务连接失败，仍可单机试玩：' + (e.message || e));
    }

    this.mySeat = 0;
    this.enterRoom();
    this.broadcastState();
  }

  async joinRoom(code, nameOverride) {
    const codeIn = (code ?? $('#joinCode').value).replace(/\D/g, '').slice(0, 6);
    if (codeIn.length !== 6) { this.toast('请输入 6 位房间号'); return; }
    const name = (nameOverride ?? $('#lobbyName').value ?? '').trim() || this.store.user.name;
    await this.store.rename(name);

    this.role = 'guest';
    this.roomCode = codeIn;
    this.guest = new GuestPeer(codeIn, {
      onState: (s) => this.onGuestState(s),
      onWelcome: (msg) => {
        this.mySeat = msg.seat;
        this.players[msg.seat] = name;
        saveSession(codeIn, msg.playerId, name);
        this.toast(`已入座：座位 ${msg.seat + 1}`);
      },
      onError: (e) => this.toast('连接失败：' + (e.message || e)),
      onClosed: () => this.toast('与房主断开连接'),
    });

    try {
      await this.guest.connect(this.store.user.id, name);
    } catch (e) {
      this.toast('连接房主失败：' + (e.message || e));
      return;
    }
    this.enterRoom();
  }

  readOptionsFromLobby() {
    const base = { ...DEFAULT_OPTIONS };
    const v = Number($('#lobbyBase').value);
    if (v > 0) base.baseScore = v;
    return base;
  }

  renderLobbyLeaderboard() {
    const lb = this.store.globalLeaderboard();
    const box = $('#lobbyLeaderboard');
    if (!lb.length) { box.innerHTML = '<p class="muted">还没有战绩，玩一局就有啦</p>'; return; }
    box.innerHTML = lb.slice(0, 10).map((e, i) => `
      <div class="lb-row">
        <span class="lb-rank">${i + 1}</span>
        <span class="lb-name">${escapeHtml(e.playerId === this.store.user.id ? '我' : e.playerId.slice(0, 8))}</span>
        <span class="lb-score ${e.total > 0 ? 'pos' : e.total < 0 ? 'neg' : ''}">${e.total}</span>
        <span class="lb-rounds">${e.rounds} 局</span>
      </div>`).join('');
  }

  // ================= 房间 =================

  enterRoom() {
    $('#lobby').hidden = true;
    $('#room').hidden = false;
    $('#roomCodeLabel').textContent = this.roomCode;
    $('#roomLink').textContent = `${location.origin}${location.pathname}?room=${this.roomCode}`;

    if (!this.view) {
      this.view = new TableView($('#tableRoot'), {
        onAction: (action, payload) => this.onAction(action, payload),
      });
    }
    this.view.setSeat(this.mySeat ?? 0);
    this.renderRoomControls();
  }

  renderRoomControls() {
    const isHost = this.role === 'host';
    $('#hostControls').hidden = !isHost;
    $('#copyLink').hidden = !isHost;

    if (isHost) {
      this.view.renderOptions(this.game.options, true, (key, val) => {
        this.game.options[key] = val;
        this.broadcastState();
      });
    }
  }

  // ================= host 事件 =================

  onPlayerJoin(p) {
    this.players[p.seat] = p.name;
    this.game.players[p.seat] = p.name;
    this.toast(`${p.name} 入座（座位 ${p.seat + 1}）`);
    this.broadcastState();
  }

  onPlayerLeave(p) {
    this.toast(`${p.name} 离开了`);
    this.players[p.seat] = '';
    this.game.players[p.seat] = '';
    this.broadcastState();
  }

  onHostEvent(e) {
    if (e.type === 'sync') { this.broadcastState(); return; }
    if (e.type !== 'action') return;
    this.applyAction(e.seat, e.action, e.payload);
  }

  applyAction(seat, action, payload = {}) {
    const g = this.game;
    let res;

    switch (action) {
      case ACT.READY:
        res = { ok: true };
        this.players[seat] = this.players[seat] || `玩家${seat + 1}`;
        break;

      case ACT.START:
        if (!this.players.filter(Boolean).length) { res = { ok: false, reason: '还没有玩家' }; break; }
        g.startRound(g.state.dealer);
        res = { ok: true };
        break;

      case ACT.DRAW:
        res = g.draw(seat);
        break;

      case ACT.DISCARD:
        res = g.discard(seat, payload.tile);
        break;

      case ACT.PENG:
      case ACT.GANG:
      case ACT.HU:
      case ACT.PASS:
        res = g.respond(seat, action);
        break;

      case ACT.DECLARE_TING:
        res = g.declareTing(seat);
        break;

      case ACT.AN_GANG:
        res = g.declareAnGang(seat, payload.tile);
        break;

      case ACT.BU_GANG:
        res = g.declareBuGang(seat, payload.tile);
        break;

      case ACT.NEXT_ROUND: {
        const s = g.state;
        if (s.phase !== PHASE.SETTLED) { res = { ok: false, reason: '本局还没结束' }; break; }
        const next = s.settlements?.nextDealer ?? s.dealer;
        g.startRound(next);
        res = { ok: true };
        break;
      }

      case ACT.CALL_BOT:
        this.callBot();
        res = { ok: true };
        break;

      default:
        res = { ok: false, reason: '未知动作' };
    }

    if (!res.ok && res.reason) {
      this.toast(`${this.players[seat] || '玩家'}：${res.reason}`);
    }

    // 自摸胡（host 自己也需要处理）
    this.checkSelfWin(seat);

    this.broadcastState();
    this.maybeBotTurn();
    return res;
  }

  /** 结算后自动记录积分到存储 */
  async recordSettlement() {
    const s = this.game?.state;
    if (!s || s.phase !== PHASE.SETTLED || !s.settlements) return;
    if (this.settledRound === s.roundNo) return;
    this.settledRound = s.roundNo;
    const st = s.settlements;
    for (let i = 0; i < 4; i++) {
      const pid = this.playerIds?.[i];
      if (!pid) continue;
      await this.store.record(pid, this.roomCode, {
        delta: st.deltas?.[i] ?? 0,
        round: s.roundNo,
        at: Date.now(),
      });
    }
  }

  /**
   * 机器人补位 —— 只能「联系」（点击呼叫后机器人接受才入座）
   */
  callBot() {
    const used = new Set(this.bots.map((b) => b.seat));
    let seat = null;
    for (let i = 0; i < 4; i++) {
      if (!used.has(i) && !this.players[i]) { seat = i; break; }
    }
    if (seat === null) { this.toast('没有空座位了'); return; }
    const bot = new RobotBot(seat, randomBotName(this.players.filter(Boolean)));
    bot.accept();          // 接受邀请后入座
    this.bots.push(bot);
    this.players[seat] = bot.name;
    this.game.players[seat] = bot.name;
    this.toast(`机器人 ${bot.name} 已入座（座位 ${seat + 1}）`);
    this.broadcastState();
  }

  /** 机器人回合驱动 */
  maybeBotTurn() {
    if (this.pendingBotTimer) return;
    const g = this.game;
    if (!g || g.state.phase !== PHASE.PLAYING) return;
    const seat = g.state.turn;
    const bot = this.bots.find((b) => b.seat === seat);
    if (!bot) return;

    this.pendingBotTimer = setTimeout(() => {
      this.pendingBotTimer = null;
      const s = g.state;
      if (s.phase !== PHASE.PLAYING || s.turn !== seat) return;

      if (s.action === 'discard' || s.drawnTile[seat] != null) {
        const d = bot.decide({
          hand: s.hands[seat],
          drawnTile: s.drawnTile[seat],
          declaredTing: s.declaredTing[seat],
          options: g.options,
        });
        if (d.action === 'hu') { this.applyAction(seat, ACT.HU, {}); return; }
        if (d.action === 'declareTing') { this.applyAction(seat, ACT.DECLARE_TING, {}); return; }
        this.applyAction(seat, ACT.DISCARD, { tile: d.tile });
      } else {
        this.applyAction(seat, ACT.DRAW, {});
      }
    }, 800);
  }

  checkSelfWin(seat) {
    const g = this.game;
    if (!g) return;
    const s = g.state;
    if (s.phase === PHASE.CLAIM && s.claimOptions?.type === 'selfWin' && s.claimOptions.seat === seat) {
      const chk = g.checkSelfWin(seat);
      if (chk.canWin) {
        g.finishSelfWin(seat, chk.winTile, chk.winType);
        this.recordSettlement();
      }
    }
  }

  // ================= 广播 / 接收 =================

  broadcastState() {
    if (this.role !== 'host' || !this.host) return;
    const st = this.game.publicState(null);
    st.roomCode = this.roomCode;
    st.players = this.players.slice();
    st.ready = this.players.filter(Boolean).length;
    this.host.broadcastState(st);
    this.renderLocal(st);
    this.recordSettlement();
    this.renderLobbyLeaderboard();
  }

  onGuestState(s) {
    s.roomCode = s.roomCode || this.roomCode;
    s.players = s.players || this.players;
    this.renderLocal(s);
  }

  renderLocal(st) {
    if (!this.view) return;
    // 客户端只看到自己的手牌
    const mine = st.hands?.[this.mySeat];
    st.hands = st.hands.map((h, i) => (i === this.mySeat ? h : h));
    st.roomCode = this.roomCode;
    st.players = this.players.slice();
    this.view.render(st);
    this.renderRoomControls();
  }

  // ================= 动作分发 =================

  onAction(action, payload) {
    if (this.role === 'host') {
      this.applyAction(this.mySeat, action, payload);
    } else if (this.guest) {
      this.guest.sendAction(action, payload);
    }
  }

  toast(msg) {
    const box = $('#toastBox');
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    box.appendChild(div);
    setTimeout(() => div.remove(), 3200);
  }
}

const app = new App();
window.__app = app;
app.init();

// 复制房间链接
document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('copyLink');
  if (btn) btn.addEventListener('click', async () => {
    const link = `${location.origin}${location.pathname}?room=${app.roomCode}`;
    try { await navigator.clipboard.writeText(link); app.toast('链接已复制'); }
    catch { app.toast(link); }
  });

  const startBtn = document.getElementById('btnStart');
  if (startBtn) startBtn.addEventListener('click', () => app.onAction(ACT.START, {}));

  const botBtn = document.getElementById('btnCallBot');
  if (botBtn) botBtn.addEventListener('click', () => app.onAction(ACT.CALL_BOT, {}));

  // URL 带 room 参数 → 自动填入
  const params = new URLSearchParams(location.search);
  const r = params.get('room');
  if (r) {
    const inp = document.getElementById('joinCode');
    if (inp) inp.value = r.slice(0, 6);
  }
});
