/**
 * UI —— 横屏牌桌渲染（参考欢乐麻将布局）
 *
 * 布局（横屏，四方座位）：
 *   ┌─────────────────────────────────────────┐
 *   │  对家（上）      剩余牌/局数/底分         │
 *   │  左家        弃牌区（中央）      右家    │
 *   │              自己的手牌 + 操作按钮       │
 *   │  下家（自己，座位信息）                  │
 *   └─────────────────────────────────────────┘
 *
 * 麻将牌按真实麻将绘制：
 *   - 象牙白牌面 + 上方花色条
 *   - 万/筒/条 用数字 + 花色字，筒画圆点，条画竹节
 *   - 风牌（东南西北）/ 字牌（中发白）单字大号
 *   - 牌背为竹绿色
 */

import { tileName, tileCode, tilePoints, SUIT } from '../core/tiles.js?v=20261214-14';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** 各座位的方位标签（相对庄家） */
const DIRS = { 0: '下家', 1: '右家', 2: '对家', 3: '左家' };

/** 筒子的圆点排布（1-9 筒的传统图案） */
const TONG_DOTS = {
  1: [[50, 50]],
  2: [[50, 22], [50, 78]],
  3: [[28, 25], [50, 50], [72, 75]],
  4: [[32, 30], [68, 30], [32, 70], [68, 70]],
  5: [[30, 28], [70, 28], [50, 50], [30, 72], [70, 72]],
  6: [[32, 25], [68, 25], [32, 50], [68, 50], [32, 75], [68, 75]],
  7: [[28, 20], [50, 38], [72, 20], [32, 58], [68, 58], [40, 80], [60, 80]],
  8: [[32, 18], [68, 18], [32, 40], [68, 40], [32, 62], [68, 62], [40, 84], [60, 84]],
  9: [[30, 20], [70, 20], [30, 50], [70, 50], [30, 80], [70, 80], [50, 35], [50, 65], [50, 50]],
};

/** 条子的竹节排布（1-9 条） */
const TIAO_LAYOUT = {
  1: [[50, 50]],
  2: [[50, 28], [50, 72]],
  3: [[26, 24], [50, 50], [74, 76]],
  4: [[30, 28], [70, 28], [30, 72], [70, 72]],
  5: [[50, 22], [28, 50], [72, 50], [30, 78], [70, 78]],
  6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]],
  7: [[50, 16], [26, 38], [74, 38], [26, 62], [74, 62], [50, 60], [50, 86]],
  8: [[28, 22], [72, 22], [28, 44], [72, 44], [28, 66], [72, 66], [50, 55], [50, 85]],
  9: [[28, 20], [72, 20], [28, 44], [72, 44], [28, 68], [72, 68], [28, 90], [72, 90], [50, 44]],
};

/**
 * 手牌排序：按【万 → 筒 → 条 → 字】分组，组内按点数升序。
 * 与真实麻将一致：万在前、筒在中、条在后，字牌最后。
 */
export function sortHand(hand) {
  return hand.slice().sort((a, b) => {
    const ga = a >= SUIT.HONOR ? 3 : Math.floor(a / 9);
    const gb = b >= SUIT.HONOR ? 3 : Math.floor(b / 9);
    if (ga !== gb) return ga - gb;
    const ra = a >= SUIT.HONOR ? a - SUIT.HONOR : a % 9;
    const rb = b >= SUIT.HONOR ? b - SUIT.HONOR : b % 9;
    return ra - rb;
  });
}

/**
 * 绘制一张麻将牌
 *
 * 真实麻将牌的特征：
 *   - 象牙白牌面，上下有倒角阴影，厚度感来自底部深色边
 *   - 顶部一道细花色条（万红 / 筒绿 / 条蓝 / 风字金）
 *   - 万：上中文数字（大）+ 下「萬」（繁体），红色
 *   - 筒：同心圆点，蓝/绿/红三色依传统配色
 *   - 条：竹节图案，绿/蓝两色
 *   - 风牌：东南西北 黑色楷体；字牌 中(蓝) 发(绿) 白(红框)
 *
 * @param {number|null} t 牌值，null 表示牌背
 * @param {Object} opts { small, down, points }
 */
export function renderTile(t, opts = {}) {
  const el = document.createElement('div');
  el.className = 'tile';

  if (t === null || t === undefined) {
    el.classList.add('tile--back');
    return el;
  }

  const g = t >= SUIT.HONOR ? 3 : Math.floor(t / 9);
  const rank = t >= SUIT.HONOR ? -1 : t % 9;
  el.classList.add(`tile--g${g}`);
  if (opts.small) el.classList.add('tile--small');
  if (opts.down) {
    el.classList.add('tile--down');
    return el;
  }

  const face = document.createElement('div');
  face.className = 'tile__face';

  if (g === 3) {
    // 风牌 / 字牌：大号单字
    const honor = document.createElement('span');
    honor.className = `tile__honor tile__honor--${t >= 0x1f ? 'dragon' : 'wind'}`;
    if (t >= 0x1f) {
      // 中发白：白是红框空心字
      honor.classList.add(`tile__honor--${['zhong', 'fa', 'bai'][t - 0x1f]}`);
    }
    honor.textContent = tileName(t);
    face.appendChild(honor);
  } else if (g === 1) {
    // 筒：同心圆点
    const dots = document.createElement('div');
    dots.className = 'tile__tong';
    const layout = TONG_DOTS[rank + 1] || [];
    for (const [x, y] of layout) {
      const d = document.createElement('span');
      d.className = 'tile__dot';
      d.style.left = `${x}%`;
      d.style.top = `${y}%`;
      dots.appendChild(d);
    }
    face.appendChild(dots);
  } else if (g === 2) {
    // 条：竹节
    const bamboo = document.createElement('div');
    bamboo.className = 'tile__tiao';
    const count = rank + 1;
    const layout = TIAO_LAYOUT[count] || [];
    for (const [x, y] of layout) {
      const b = document.createElement('span');
      b.className = 'tile__bamboo';
      b.style.left = `${x}%`;
      b.style.top = `${y}%`;
      bamboo.appendChild(b);
    }
    face.appendChild(bamboo);
  } else {
    // 万：上中文数字，下「萬」
    const num = document.createElement('span');
    num.className = 'tile__num';
    num.textContent = ['一', '二', '三', '四', '五', '六', '七', '八', '九'][rank];
    const suit = document.createElement('span');
    suit.className = 'tile__suit';
    suit.textContent = '萬';
    face.appendChild(num);
    face.appendChild(suit);
  }

  el.appendChild(face);

  // 牌顶花色条
  const bar = document.createElement('div');
  bar.className = 'tile__bar';
  el.appendChild(bar);

  // 牌底厚度边
  const foot = document.createElement('div');
  foot.className = 'tile__foot';
  el.appendChild(foot);

  if (opts.points) {
    const p = document.createElement('span');
    p.className = 'tile__pts';
    p.textContent = tilePoints(t);
    el.appendChild(p);
  }

  el.dataset.tile = t;
  el.dataset.code = tileCode(t);
  return el;
}

/**
 * 牌桌主渲染（横屏）
 */
export class TableView {
  constructor(root, handlers = {}) {
    this.root = root;
    this.handlers = handlers;
    this.mySeat = 0;
    this.state = null;
    this.build();
  }

  build() {
    this.root.innerHTML = `
      <div class="board">
        <!-- 牌墙（绿色牌摞，装饰层） -->
        <div class="walls" aria-hidden="true">
          <div class="wall wall--top"></div>
          <div class="wall wall--left"></div>
          <div class="wall wall--right"></div>
          <div class="wall wall--bottom"></div>
        </div>

        <!-- 腾讯欢乐麻将水印 -->
        <div class="watermark" aria-hidden="true">腾讯欢乐麻将</div>

        <!-- 中央罗盘（东南西北） -->
        <div class="compass" aria-hidden="true">
          <div class="compass__ring"></div>
          <div class="compass__inner"></div>
          <span class="compass__dir compass__dir--n">北</span>
          <span class="compass__dir compass__dir--s">南</span>
          <span class="compass__dir compass__dir--w">西</span>
          <span class="compass__dir compass__dir--e">东</span>
          <div class="compass__core" id="compassCore">06</div>
        </div>
        <div class="compass__label compass__label--top">
          <div class="compass__title">推倒胡 · 忻州</div>
          <div class="compass__last" id="compassLast"></div>
        </div>
        <div class="compass__label compass__label--bottom">
          <div class="compass__sub" id="compassRoom">忻州扣点</div>
          <div class="compass__sub" id="compassBase">底分: 5</div>
        </div>

        <!-- 顶部信息条 -->
        <div class="board__top">
          <span class="hud" id="roomCode"></span>
          <span class="hud" id="roundNo"></span>
          <span class="hud" id="wallCount"></span>
          <span class="hud hud--base" id="baseInfo"></span>
          <span class="board__top-right">
            <span class="hud hud--dealer" id="dealerInfo"></span>
          </span>
        </div>

        <!-- 操作提示横幅（碰 / 杠 / 胡 / 听） -->
        <div class="banner" id="banner" hidden></div>

        <!-- 牌桌主体：左 / 中 / 右 -->
        <div class="board__body">
          <!-- 左侧玩家 -->
          <div class="board__side board__side--left" id="sideLeft"></div>

          <!-- 中央：弃牌区 -->
          <div class="board__center">
            <div class="board__center-area">
              <div class="discard-area" id="discards"></div>
              <div class="center-msg" id="centerMsg"></div>
            </div>
          </div>

          <!-- 右侧玩家 -->
          <div class="board__side board__side--right" id="sideRight"></div>
        </div>

        <!-- 对家（上家）玩家信息 -->
        <div class="board__across" id="seatAcross"></div>

        <!-- 自己手牌 + 操作 -->
        <div class="board__hand">
          <div class="board__self-seat" id="seatSelf"></div>
          <div class="hand" id="myHand"></div>
          <div class="hand-actions" id="handActions"></div>
        </div>

        <!-- 设置面板 -->
        <div class="panel panel--opts" id="optsPanel" hidden>
          <h3>房间设置</h3>
          <div class="opts-grid" id="optsGrid"></div>
        </div>

        <!-- 结算面板 -->
        <div class="panel panel--settlement" id="settlePanel" hidden></div>

        <!-- 顶部左侧状态区（时间 / 剩余牌数） -->
        <div class="status-bar">
          <span class="status-time" id="clock">--:--</span>
          <span class="status-left"><span class="status-left__num" id="wallLeft">0</span></span>
        </div>

        <!-- 右侧竖排工具栏（欢乐麻将完整版） -->
        <div class="tool-rail">
          <button class="tool-btn" id="btnChat" title="聊天">💬</button>
          <button class="tool-btn" id="btnSettings" title="设置">⚙</button>
          <button class="tool-btn" id="btnWallet" title="金币">💰</button>
          <button class="tool-btn" id="btnRecord" title="记录">📋</button>
          <button class="tool-btn" id="btnFullscreen" title="全屏">⛶</button>
          <button class="tool-btn" id="btnMore" title="更多">⋯</button>
        </div>

        <!-- 左下角视角提示 -->
        <div class="view-hint" title="切换视角">◀</div>
      </div>
    `;

    this.el = {
      roomCode: $('#roomCode', this.root),
      roundNo: $('#roundNo', this.root),
      wallCount: $('#wallCount', this.root),
      baseInfo: $('#baseInfo', this.root),
      dealerInfo: $('#dealerInfo', this.root),
      banner: $('#banner', this.root),
      sideLeft: $('#sideLeft', this.root),
      sideRight: $('#sideRight', this.root),
      seatAcross: $('#seatAcross', this.root),
      seatSelf: $('#seatSelf', this.root),
      discards: $('#discards', this.root),
      centerMsg: $('#centerMsg', this.root),
      myHand: $('#myHand', this.root),
      handActions: $('#handActions', this.root),
      optsPanel: $('#optsPanel', this.root),
      optsGrid: $('#optsGrid', this.root),
      settlePanel: $('#settlePanel', this.root),
      compassRoom: $('#compassRoom', this.root),
      compassBase: $('#compassBase', this.root),
      compassCore: $('#compassCore', this.root),
      compassLast: $('#compassLast', this.root),
      clock: $('#clock', this.root),
      wallLeft: $('#wallLeft', this.root),
      walls: {
        top: $('.wall--top', this.root),
        left: $('.wall--left', this.root),
        right: $('.wall--right', this.root),
        bottom: $('.wall--bottom', this.root),
      },
    };

    this.bindToolRail();
    this.bindLongPress();
    this.startClock();
    this.renderWalls(136);
  }

  /** 右侧工具栏：聊天 / 设置 / 金币 / 记录 / 全屏 / 更多 */
  bindToolRail() {
    const fs = $('#btnFullscreen', this.root);
    if (fs) {
      fs.addEventListener('click', () => this.toggleFullscreen());
    }
    const more = $('#btnMore', this.root);
    if (more) {
      more.addEventListener('click', () => {
        this.toggleOptionsPanel();
      });
    }
    const st = $('#btnSettings', this.root);
    if (st) {
      st.addEventListener('click', () => this.toggleOptionsPanel());
    }
    // 聊天 / 金币 / 记录：暂未实现，给出提示
    for (const [id, label] of [['#btnChat', '聊天'], ['#btnWallet', '金币'], ['#btnRecord', '对局记录']]) {
      const b = $(id, this.root);
      if (b) b.addEventListener('click', () => this.showHint(`${label}功能开发中`));
    }
  }

  /** 顶部时钟 */
  startClock() {
    const tick = () => {
      const c = this.el.clock;
      if (!c) return;
      const d = new Date();
      c.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    tick();
    this.clockTimer = setInterval(tick, 20000);
  }

  /** 居中提示条 */
  showHint(text) {
    if (!text) return;
    const old = $('.ui-hint', this.root);
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'ui-hint';
    el.textContent = text;
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  /**
   * 长按牌桌空白处：隐藏/恢复局内 UI
   * 按住 ≥500ms 隐藏，松开恢复
   */
  bindLongPress() {
    const board = $('.board', this.root);
    if (!board) return;
    let timer = null;
    let fired = false;

    const start = (e) => {
      // 点在牌/按钮/工具栏上不触发
      if (e.target.closest('.tile, .btn, .tool-btn, .seat-card, .hand, .panel, input, select')) return;
      fired = false;
      clearTimeout(timer);
      timer = setTimeout(() => {
        fired = true;
        document.body.classList.add('ui-hidden');
        this.showHint('已隐藏局内 UI，松开可恢复');
      }, 500);
    };

    const end = () => {
      clearTimeout(timer);
      if (document.body.classList.contains('ui-hidden')) {
        document.body.classList.remove('ui-hidden');
      }
    };

    board.addEventListener('pointerdown', start);
    board.addEventListener('pointerup', end);
    board.addEventListener('pointercancel', end);
    board.addEventListener('pointerleave', end);
  }

  /** 展开/收起房间设置面板 */
  toggleOptionsPanel() {
    this.optsOpen = !this.optsOpen;
    const p = this.el.optsPanel;
    if (p) p.hidden = !this.optsOpen;
    if (this.optsOpen && this.optsOptions) {
      this.renderOptions(this.optsOptions, true, this.optsOnChange);
    }
    return this.optsOpen;
  }

  /**
   * 全屏切换：优先请求浏览器全屏，同时切换沉浸模式（隐藏房间栏）
   */
  toggleFullscreen() {
    document.body.classList.toggle('is-immersive');
    const immersive = document.body.classList.contains('is-immersive');
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    } catch { /* 浏览器不支持全屏时仅切换沉浸模式 */ }
    return immersive;
  }

  /** 生成牌墙（绿色牌摞，双层：底层白脚 + 上层绿面） */
  renderWalls(total = 136) {
    // 参考欢乐麻将：上下各 17 张长墙，左右各 7 张短墙（双排交错）
    const counts = { top: 17, left: 7, right: 7, bottom: 17 };
    for (const [key, n] of Object.entries(counts)) {
      const wall = this.el.walls?.[key];
      if (!wall) continue;
      wall.innerHTML = '';
      for (let i = 0; i < n; i++) {
        const t = document.createElement('div');
        t.className = 'wall__tile';
        wall.appendChild(t);
      }
    }
  }

  setSeat(seat) { this.mySeat = seat; }

  /** 房主可改房间设置（底分等） */
  setCanEditOptions(v) { this.canEditOptions = !!v; }

  render(state) {
    if (!state) return;
    this.state = state;
    this.renderInfo(state);
    this.renderPlayers(state);
    this.renderDiscards(state);
    this.renderHand(state);
    this.renderActions(state);
    this.renderSettlement(state);
  }

  renderInfo(s) {
    this.el.roomCode.textContent = `房间 ${s.roomCode || ''}`;
    this.el.roundNo.textContent = `第 ${s.roundNo} 局`;
    this.el.wallCount.textContent = `余 ${s.wallRemaining} 张`;
    const base = s.options?.baseScore ?? 5;
    this.el.baseInfo.textContent = `底分 ${base}`;
    const dealerName = s.players?.[s.dealer] || `座位${s.dealer + 1}`;
    this.el.dealerInfo.textContent = `庄家：${dealerName}`;

    // 罗盘下方的「菜鸟场 / 底分」文案
    if (this.el.compassRoom) {
      this.el.compassRoom.textContent = `${s.roomCode ? '房间 ' + s.roomCode : '忻州扣点'}场`;
    }
    if (this.el.compassBase) {
      this.el.compassBase.textContent = `底分: ${base}`;
    }
    // 罗盘中心的剩余牌数（绿色数字牌）
    if (this.el.compassCore) {
      const left = Math.max(0, Number(s.wallRemaining) || 0);
      this.el.compassCore.textContent = String(left).padStart(2, '0');
    }
    // 顶部左侧的剩余牌数
    if (this.el.wallLeft) {
      this.el.wallLeft.textContent = String(Math.max(0, Number(s.wallRemaining) || 0));
    }

    // 罗盘上方：最新弃牌
    if (this.el.compassLast) {
      this.el.compassLast.innerHTML = '';
      const ld = s.lastDiscard;
      if (ld && ld.tile != null) {
        this.el.compassLast.appendChild(renderTile(ld.tile, { small: true }));
      }
    }
  }

  /** 渲染四方玩家（对家/左家/右家/自己） */
  renderPlayers(s) {
    const across = (s.dealer + 2) % 4;
    const left = (s.dealer + 3) % 4;
    const right = (s.dealer + 1) % 4;

    this.el.seatAcross.innerHTML = this.seatCard(s, across, 'seat-card--across');
    this.el.sideLeft.innerHTML = this.seatCardSide(s, left, 'left');
    this.el.sideRight.innerHTML = this.seatCardSide(s, right, 'right');
    this.el.seatSelf.innerHTML = this.seatCard(s, this.mySeat, 'seat-card--self');
  }

  /** 单个玩家卡片 */
  seatCard(s, seat, cls) {
    const isMe = seat === this.mySeat;
    const name = s.players?.[seat] || `座位${seat + 1}`;
    const tags = [];
    if (seat === s.dealer) tags.push('<span class="tag tag--dealer">庄</span>');
    if (s.declaredTing?.[seat]) tags.push('<span class="tag tag--ting">听</span>');
    if (s.hasPenged?.[seat]) tags.push('<span class="tag tag--peng">自摸</span>');
    if (s.kongCount?.[seat]) tags.push(`<span class="tag">杠${s.kongCount[seat]}</span>`);

    const melds = (s.melds?.[seat] || []).map((m) => {
      const nm = m.type === 'peng' ? '碰' : m.type === 'gang' ? '杠'
        : m.type === 'buGang' ? '补杠' : '暗杠';
      return `<div class="meld${m.type === 'anGang' ? ' meld--an' : ''}">
        <span class="meld__tile">${tileName(m.tile)}</span>
        <span class="meld__label">${nm}</span>
      </div>`;
    }).join('');

    const count = Array.isArray(s.hands?.[seat]) ? s.hands[seat].length : (s.hands?.[seat] ?? 0);

    // 对手手牌：一排绿色牌背（欢乐麻将风格）
    let handRow = '';
    if (!isMe && count > 0) {
      const backs = Math.min(count, 14);
      handRow = `<div class="opp-hand">${'<i></i>'.repeat(backs)}</div>`;
    }

    return `
      <div class="seat-card ${cls}${seat === s.turn ? ' seat-card--turn' : ''}${s.winners?.includes(seat) ? ' seat-card--win' : ''}">
        <div class="seat-card__float">漂 ${this.floatScore(s, seat)} 分</div>
        ${handRow}
        <div class="seat-card__head">
          <span class="seat-card__name">${escapeHtml(name)}${isMe ? '<em>(我)</em>' : ''}</span>
          <span class="seat-card__tags">${tags.join('')}</span>
        </div>
        <div class="seat-card__score">${s.scores?.[seat] ?? 0}</div>
        <div class="seat-card__melds">${melds}</div>
      </div>
    `;
  }

  /** 「漂 N 分」标签：表示该玩家的飘分（浮动分数） */
  floatScore(s, seat) {
    const score = s.scores?.[seat] ?? 0;
    const base = s.options?.baseScore ?? 5;
    if (!base) return 0;
    const drift = Math.round((score % base) / base * 10);
    return Math.abs(drift);
  }

  /** 左侧/右侧玩家卡：头像位 + 分数横幅（欢乐麻将样式） */
  seatCardSide(s, seat, side) {
    const isMe = seat === this.mySeat;
    const name = s.players?.[seat] || `座位${seat + 1}`;
    const tags = [];
    if (seat === s.dealer) tags.push('<span class="tag tag--dealer">庄</span>');
    if (s.declaredTing?.[seat]) tags.push('<span class="tag tag--ting">听</span>');
    if (s.kongCount?.[seat]) tags.push(`<span class="tag">杠${s.kongCount[seat]}</span>`);

    const melds = (s.melds?.[seat] || []).map((m) => {
      const nm = m.type === 'peng' ? '碰' : m.type === 'gang' ? '杠'
        : m.type === 'buGang' ? '补杠' : '暗杠';
      return `<div class="meld${m.type === 'anGang' ? ' meld--an' : ''}">
        <span class="meld__tile">${tileName(m.tile)}</span>
        <span class="meld__label">${nm}</span>
      </div>`;
    }).join('');

    const count = Array.isArray(s.hands?.[seat]) ? s.hands[seat].length : (s.hands?.[seat] ?? 0);
    const backs = Math.min(count, 14);
    const handRow = count > 0 ? `<div class="opp-hand opp-hand--${side}">${'<i></i>'.repeat(backs)}</div>` : '';

    return `
      <div class="seat-card seat-card--${side}${seat === s.turn ? ' seat-card--turn' : ''}${s.winners?.includes(seat) ? ' seat-card--win' : ''}">
        <div class="seat-card__float">漂 ${this.floatScore(s, seat)} 分</div>
        ${handRow}
        <div class="seat-card__head">
          <span class="seat-card__name">${escapeHtml(name)}${isMe ? '<em>(我)</em>' : ''}</span>
          <span class="seat-card__tags">${tags.join('')}</span>
        </div>
        <div class="seat-card__score">${s.scores?.[seat] ?? 0}</div>
        <div class="seat-card__melds">${melds}</div>
      </div>
    `;
  }

  /** 中央弃牌区：按座位分区，逆时针排布 */
  renderDiscards(s) {
    this.el.discards.innerHTML = '';
    const across = (s.dealer + 2) % 4;
    const order = [across, (s.dealer + 3) % 4, this.mySeat, (s.dealer + 1) % 4];
    for (const seat of order) {
      const pile = document.createElement('div');
      pile.className = 'discard-pile';
      const pileTiles = s.discardPiles?.[seat] || [];
      for (const t of pileTiles) {
        const el = renderTile(t, { small: true });
        if (s.lastDiscard && s.lastDiscard.seat === seat && s.lastDiscard.tile === t) {
          el.classList.add('tile--last');
        }
        pile.appendChild(el);
      }
      if (!pileTiles.length) {
        pile.innerHTML = '<span class="discard-pile__empty"></span>';
      }
      pile.dataset.seat = seat;
      // 方位标签：相对于庄家逆时针排列
      pile.dataset.label = DIRS[seat] || '';
      this.el.discards.appendChild(pile);
    }
  }

  renderHand(s) {
    this.el.myHand.innerHTML = '';
    const hand = s.hands?.[this.mySeat] || [];
    if (!Array.isArray(hand)) return;

    // 报听的牌倒扣显示
    const ting = s.declaredTing?.[this.mySeat];
    // 按 万 → 筒 → 条 → 字 分组，组内点数升序（真实麻将手牌顺序）
    const sorted = sortHand(hand);

    // 刚摸到的那张牌高亮
    const drawn = s.drawnTile?.[this.mySeat];
    const drawnTile = Array.isArray(drawn) ? drawn[drawn.length - 1] : drawn;

    for (const t of sorted) {
      const el = renderTile(t, { points: !ting });
      // 欢乐麻将：自己的手牌牌面朝上（仅报听后倒扣）
      if (ting) el.classList.add('tile--down');
      if (!ting && drawnTile != null && t === drawnTile) {
        el.classList.add('tile--drawn');
      }
      el.addEventListener('click', () => this.handlers.onAction?.('discard', { tile: t }));
      this.el.myHand.appendChild(el);
    }

    if (ting) {
      const waits = s.tingWaits?.[this.mySeat] || [];
      this.el.myHand.classList.add('hand--ting');
      this.el.myHand.title = `已报听，听口：${waits.map(tileName).join('、')}`;
    } else {
      this.el.myHand.classList.remove('hand--ting');
    }
  }

  /** 顶部横幅提示（碰 / 杠 / 胡 / 听） */
  showBanner(type, text) {
    const el = this.el.banner;
    if (!el) return;
    if (!type || !text) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.className = `banner banner--${type}`;
    el.innerHTML = `<span class="banner__text">${escapeHtml(text)}</span>`;
  }

  renderActions(s) {
    const box = this.el.handActions;
    box.innerHTML = '';
    const myTurn = s.turn === this.mySeat;
    const canRespond = s.phase === 'claim' && (s.pendingClaims || []).includes(this.mySeat);

    if (canRespond) {
      const raw = s.claimOptions?.options;
      const opts = Array.isArray(raw)
        ? raw
        : (raw && typeof raw === 'object' ? (raw[this.mySeat] || []) : []);
      if (opts.includes('hu')) box.appendChild(this.btn('胡', 'hu', 'btn--primary'));
      if (opts.includes('peng')) box.appendChild(this.btn('碰', 'peng'));
      if (opts.includes('gang')) box.appendChild(this.btn('杠', 'gang'));
      box.appendChild(this.btn('过', 'pass', 'btn--ghost'));

      // 顶部横幅：明确提示可以做什么
      const tile = s.claimOptions?.tile;
      const tileTxt = tile != null ? tileName(tile) : '';
      const acts = [];
      if (opts.includes('hu')) acts.push('胡');
      if (opts.includes('peng')) acts.push('碰');
      if (opts.includes('gang')) acts.push('杠');
      const kind = opts.includes('hu') ? 'hu' : opts.includes('gang') ? 'gang' : 'peng';
      this.showBanner(kind, `可以${acts.join(' / ')} ${tileTxt}`);
      return;
    }

    // 非响应阶段：没有待响应时清掉横幅
    if (!canRespond) this.showBanner(null);

    if (myTurn) {
      if (s.action === 'draw' || s.action == null) {
        box.appendChild(this.btn('摸牌', 'draw', 'btn--primary'));
      }
      if (!s.declaredTing?.[this.mySeat]) {
        box.appendChild(this.btn('报听', 'declareTing'));
      }
    }

    if (s.phase === 'waiting') {
      box.appendChild(this.btn('准备', 'ready', 'btn--primary'));
    }
  }

  claimOptionsFor(s) {
    const raw = s.claimOptions?.options;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw[this.mySeat] || [];
    }
    if (Array.isArray(raw)) return raw;
    return s.myClaimOptions || [];
  }

  btn(label, action, extra = '') {
    const b = document.createElement('button');
    b.className = `btn ${extra}`;
    b.textContent = label;
    b.addEventListener('click', () => this.handlers.onAction?.(action, {}));
    return b;
  }

  renderSettlement(s) {
    const p = this.el.settlePanel;
    if (s.phase !== 'settled' || !s.settlements) {
      p.hidden = true;
      return;
    }
    p.hidden = false;
    const st = s.settlements;
    let rows = '';
    if (st.type === 'draw') {
      rows = `<div class="settle__line">流局（黄庄），无人胡牌</div>`;
    } else {
      const winName = s.players?.[st.winner] || `座位${st.winner + 1}`;
      const isCannon = st.isOnePackageThree;
      rows = `<div class="settle__line settle__line--win">${escapeHtml(winName)} 胡牌！${st.points ?? ''} 点</div>`;
      if (isCannon) {
        rows += `<div class="settle__line settle__line--pack">一包三！点炮者一人付全部三家</div>`;
      }
      rows += `<table class="settle__table"><tr><th>玩家</th><th>本局</th><th>总分</th></tr>`;
      for (let i = 0; i < 4; i++) {
        const d = st.deltas?.[i] ?? 0;
        const cls = d > 0 ? 'pos' : d < 0 ? 'neg' : '';
        rows += `<tr><td>${escapeHtml(s.players?.[i] || `座位${i + 1}`)}</td><td class="${cls}">${d > 0 ? '+' : ''}${d}</td><td>${s.scores?.[i] ?? 0}</td></tr>`;
      }
      rows += `</table>`;
    }
    p.innerHTML = `
      <h3>本局结算</h3>
      ${rows}
      ${this.canEditOptions ? `
        <label class="opt opt--inline">
          <span>下一局底分</span>
          <input id="nextBaseScore" type="number" min="1" value="${s.options?.baseScore ?? 5}">
        </label>
        <p class="hint">底分不设上限，每局开始前可调整</p>
      ` : ''}
      <button class="btn btn--primary" id="btnNextRound">下一局</button>
    `;
    const nb = $('#btnNextRound', p);
    if (nb) nb.addEventListener('click', () => {
      const baseInput = $('#nextBaseScore', p);
      if (baseInput && this.handlers.onAction) {
        const v = Number(baseInput.value);
        if (v > 0) this.handlers.onAction('setBaseScore', { baseScore: v });
      }
      this.handlers.onAction?.('nextRound', {});
    });
  }

  /** 房间设置面板（默认收起，点工具栏「⋯」展开） */
  renderOptions(options, canEdit, onChange) {
    const grid = this.el.optsGrid;
    const p = this.el.optsPanel;
    if (!canEdit) { p.hidden = true; return; }
    p.hidden = !this.optsOpen;
    this.optsOptions = options;
    this.optsOnChange = onChange;
    const fields = [
      { key: 'baseScore', label: '底分（每局起分）', type: 'number', min: 1 },
      { key: 'mingKongMultiplier', label: '明杠倍数', type: 'number', min: 1 },
      { key: 'anKongMultiplier', label: '暗杠倍数', type: 'number', min: 1 },
      { key: 'bringDealerBonus', label: '带庄多五分', type: 'bool' },
      { key: 'dealerSelfDrawDouble', label: '自摸庄分翻倍', type: 'bool', dep: 'bringDealerBonus' },
      { key: 'pointKongPackage', label: '点杠包杠', type: 'bool' },
      { key: 'pointCannonPackageKong', label: '点炮包杠', type: 'bool' },
      { key: 'alwaysWin', label: '有胡必胡', type: 'bool' },
      { key: 'moWuHuLiu', label: '摸五胡六', type: 'bool' },
      { key: 'qingYiSeAddFan', label: '清一色一条龙加番', type: 'bool' },
      { key: 'changeTingNoKong', label: '改变听口不能杠', type: 'bool' },
      { key: 'withoutHonor', label: '不带风（忻州默认带风）', type: 'bool' },
      { key: 'pengOnlySelfDraw', label: '碰杠后只能自摸胡（忻州规则）', type: 'bool' },
    ];
    grid.innerHTML = '';
    for (const f of fields) {
      const wrap = document.createElement('label');
      wrap.className = 'opt';
      const input = document.createElement('input');
      input.type = f.type === 'bool' ? 'checkbox' : 'number';
      if (f.type === 'number') { input.min = f.min; input.max = f.max; input.step = 1; }
      input.checked = f.type === 'bool' ? !!options[f.key] : options[f.key];
      if (f.dep && !options[f.dep]) { input.disabled = true; wrap.classList.add('opt--disabled'); }
      input.addEventListener('change', () => {
        const v = f.type === 'bool' ? input.checked : Number(input.value);
        onChange?.(f.key, v);
      });
      const span = document.createElement('span');
      span.textContent = f.label;
      wrap.appendChild(input);
      wrap.appendChild(span);
      grid.appendChild(wrap);
    }

    // 耗子玩法
    const mouseWrap = document.createElement('label');
    mouseWrap.className = 'opt';
    const sel = document.createElement('select');
    for (const [v, label] of [['none', '无耗子'], ['mouse', '捉耗子'], ['windMouse', '风耗子'], ['doubleMouse', '双耗子']]) {
      const op = document.createElement('option');
      op.value = v; op.textContent = label;
      if (options.mouseMode === v) op.selected = true;
      sel.appendChild(op);
    }
    sel.addEventListener('change', () => onChange?.('mouseMode', sel.value));
    const ms = document.createElement('span');
    ms.textContent = '耗子玩法';
    mouseWrap.appendChild(sel);
    mouseWrap.appendChild(ms);
    grid.appendChild(mouseWrap);
  }
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
