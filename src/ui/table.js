/**
 * UI —— 牌桌渲染 + 事件绑定
 *
 * 纯 DOM，无框架依赖（GitHub Pages 静态托管友好）
 */

import { tileName, tileCode, tilePoints, SUIT } from '../core/tiles.js?v=20261213-3';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** 创建一张牌的 DOM */
export function renderTile(t, opts = {}) {
  const el = document.createElement('div');
  el.className = 'tile';
  if (t === null || t === undefined) {
    el.classList.add('tile--back');
    return el;
  }
  const g = t >= SUIT.HONOR ? 3 : Math.floor(t / 9);
  el.classList.add(`tile--g${g}`);
  if (opts.small) el.classList.add('tile--small');
  if (opts.down) {
    el.classList.add('tile--down');
    return el;
  }
  const name = tileName(t);
  el.innerHTML = `<span class="tile__top">${name[0]}</span><span class="tile__bot">${name.slice(1)}</span>`;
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
 * 牌桌主渲染
 */
export class TableView {
  /**
   * @param {HTMLElement} root
   * @param {Object} handlers { onAction, onReady, onStart, onCallBot, onOptionChange }
   */
  constructor(root, handlers = {}) {
    this.root = root;
    this.handlers = handlers;
    this.mySeat = 0;
    this.state = null;
    this.build();
  }

  build() {
    this.root.innerHTML = `
      <div class="table">
        <div class="table__top">
          <div class="table__info">
            <span id="roomCode" class="pill"></span>
            <span id="roundNo" class="pill"></span>
            <span id="wallCount" class="pill"></span>
          </div>
          <div class="table__scores" id="scoreBar"></div>
        </div>

        <div class="table__seats" id="seats"></div>

        <div class="table__center">
          <div class="discards" id="discards"></div>
          <div class="center-msg" id="centerMsg"></div>
        </div>

        <div class="table__bottom">
          <div class="hand" id="myHand"></div>
          <div class="hand-actions" id="handActions"></div>
        </div>

        <div class="panel panel--opts" id="optsPanel" hidden>
          <h3>房间设置</h3>
          <div class="opts-grid" id="optsGrid"></div>
        </div>

        <div class="panel panel--settlement" id="settlePanel" hidden></div>
      </div>
    `;

    this.el = {
      roomCode: $('#roomCode', this.root),
      roundNo: $('#roundNo', this.root),
      wallCount: $('#wallCount', this.root),
      scoreBar: $('#scoreBar', this.root),
      seats: $('#seats', this.root),
      discards: $('#discards', this.root),
      centerMsg: $('#centerMsg', this.root),
      myHand: $('#myHand', this.root),
      handActions: $('#handActions', this.root),
      optsPanel: $('#optsPanel', this.root),
      optsGrid: $('#optsGrid', this.root),
      settlePanel: $('#settlePanel', this.root),
    };
  }

  setSeat(seat) { this.mySeat = seat; }

  /** 房主可改房间设置（底分等） */
  setCanEditOptions(v) { this.canEditOptions = !!v; }

  /** 渲染整个状态 */
  render(state) {
    if (!state) return;
    this.state = state;
    this.renderInfo(state);
    this.renderSeats(state);
    this.renderDiscards(state);
    this.renderHand(state);
    this.renderActions(state);
    this.renderSettlement(state);
  }

  renderInfo(s) {
    this.el.roomCode.textContent = `房间 ${s.roomCode || ''}`;
    this.el.roundNo.textContent = `第 ${s.roundNo} 局`;
    this.el.wallCount.textContent = `余 ${s.wallRemaining} 张`;
  }

  renderSeats(s) {
    this.el.seats.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const isMe = i === this.mySeat;
      const div = document.createElement('div');
      div.className = 'seat';
      if (i === s.dealer) div.classList.add('seat--dealer');
      if (i === s.turn) div.classList.add('seat--turn');
      if (s.winners.includes(i)) div.classList.add('seat--winner');

      const name = s.players?.[i] || (isMe ? '我' : `座位${i + 1}`);
      const tags = [];
      if (i === s.dealer) tags.push('<span class="tag tag--dealer">庄</span>');
      if (s.declaredTing[i]) tags.push('<span class="tag tag--ting">听</span>');
      if (s.kongCount[i]) tags.push(`<span class="tag">杠${s.kongCount[i]}</span>`);

      const melds = (s.melds[i] || []).map((m) => {
        const cls = m.type === 'anGang' ? 'meld meld--an' : 'meld';
        const nm = m.type === 'peng' ? '碰' : m.type === 'gang' ? '杠' : m.type === 'buGang' ? '补杠' : '暗杠';
        return `<div class="${cls}"><span class="meld__label">${nm}</span><span class="meld__tile">${tileName(m.tile)}</span></div>`;
      }).join('');

      div.innerHTML = `
        <div class="seat__head">
          <span class="seat__name">${escapeHtml(name)}${isMe ? ' (我)' : ''}</span>
          <span class="seat__tags">${tags.join('')}</span>
        </div>
        <div class="seat__score">${s.scores?.[i] ?? 0} 分</div>
        <div class="seat__melds">${melds}</div>
        <div class="seat__hand-count">${
          Array.isArray(s.hands?.[i])
            ? `${s.hands[i].length} 张`
            : `${s.hands?.[i] ?? 0} 张`
        }</div>
      `;
      this.el.seats.appendChild(div);
    }
  }

  renderDiscards(s) {
    this.el.discards.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const pile = document.createElement('div');
      pile.className = 'discard-pile';
      const label = document.createElement('div');
      label.className = 'discard-pile__label';
      label.textContent = `座位${i + 1}`;
      pile.appendChild(label);
      for (const t of (s.discardPiles?.[i] || [])) {
        const el = renderTile(t, { small: true });
        if (s.lastDiscard && s.lastDiscard.seat === i && s.lastDiscard.tile === t) {
          el.classList.add('tile--last');
        }
        pile.appendChild(el);
      }
      this.el.discards.appendChild(pile);
    }
  }

  renderHand(s) {
    this.el.myHand.innerHTML = '';
    const hand = s.hands?.[this.mySeat] || [];
    // 手牌排序：按点数从大到小，便于看听口
    const sorted = hand.slice().sort((a, b) => tilePoints(b) - tilePoints(a));
    for (const t of sorted) {
      const el = renderTile(t, { points: true });
      el.addEventListener('click', () => this.handlers.onAction?.('discard', { tile: t }));
      this.el.myHand.appendChild(el);
    }
    if (s.declaredTing?.[this.mySeat]) {
      this.el.myHand.classList.add('hand--ting');
      const waits = s.tingWaits?.[this.mySeat] || [];
      this.el.myHand.title = `已报听，听口：${waits.map(tileName).join('、')}`;
    } else {
      this.el.myHand.classList.remove('hand--ting');
    }
  }

  renderActions(s) {
    const box = this.el.handActions;
    box.innerHTML = '';
    const myTurn = s.turn === this.mySeat;
    const canRespond = s.phase === 'claim' && (s.pendingClaims || []).includes(this.mySeat);

    if (canRespond) {
      // claimOptions.options 是 { seat: ['peng','hu',...] } 映射
      const raw = s.claimOptions?.options;
      const opts = Array.isArray(raw)
        ? raw
        : (raw && typeof raw === 'object' ? (raw[this.mySeat] || []) : []);
      if (opts.includes('hu')) box.appendChild(this.btn('胡', 'hu', 'btn--primary'));
      if (opts.includes('peng')) box.appendChild(this.btn('碰', 'peng'));
      if (opts.includes('gang')) box.appendChild(this.btn('杠', 'gang'));
      box.appendChild(this.btn('过', 'pass', 'btn--ghost'));
      return;
    }

    if (myTurn) {
      if (s.action === 'draw' || s.action == null) {
        box.appendChild(this.btn('摸牌', 'draw', 'btn--primary'));
      }
      // 报听
      if (!s.declaredTing?.[this.mySeat]) {
        box.appendChild(this.btn('报听', 'declareTing'));
      }
    }

    if (s.phase === 'waiting') {
      box.appendChild(this.btn('准备', 'ready', 'btn--primary'));
    }
  }

  claimOptionsFor(s) {
    // 兜底：优先用 claimOptions.options[mySeat]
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
      rows = `<div class="settle__line settle__line--win">${escapeHtml(winName)} 胡牌！${st.points ?? ''} 点</div>`;
      rows += `<table class="settle__table"><tr><th>玩家</th><th>本局</th><th>总分</th></tr>`;
      for (let i = 0; i < 4; i++) {
        const d = st.deltas?.[i] ?? 0;
        const cls = d > 0 ? 'pos' : d < 0 ? 'neg' : '';
        rows += `<tr><td>${escapeHtml(s.players?.[i] || `座位${i+1}`)}</td><td class="${cls}">${d > 0 ? '+' : ''}${d}</td><td>${s.scores?.[i] ?? 0}</td></tr>`;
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
      // 房主可在开下一局前改底分
      const baseInput = $('#nextBaseScore', p);
      if (baseInput && this.handlers.onAction) {
        const v = Number(baseInput.value);
        if (v > 0) this.handlers.onAction('setBaseScore', { baseScore: v });
      }
      this.handlers.onAction?.('nextRound', {});
    });
  }

  /** 房间设置面板 */
  renderOptions(options, canEdit, onChange) {
    const grid = this.el.optsGrid;
    const p = this.el.optsPanel;
    if (!canEdit) { p.hidden = true; return; }
    p.hidden = false;
    const fields = [
      { key: 'baseScore', label: '底分（每局起分）', type: 'number', min: 1 },
      { key: 'mingKongMultiplier', label: '明杠倍数', type: 'number', min: 1 },
      { key: 'anKongMultiplier', label: '暗杠倍数', type: 'number', min: 1 },
      { key: 'bringDealerBonus', label: '带庄多五分', type: 'bool' },
      { key: 'dealerSelfDrawDouble', label: '自摸庄分翻倍', type: 'bool', dep: 'bringDealerBonus' },
      { key: 'pointKongPackage', label: '点杠包杠', type: 'bool' },
      {key: 'pointCannonPackageKong', label: '点炮包杠', type: 'bool' },
      { key: 'alwaysWin', label: '有胡必胡', type: 'bool' },
      { key: 'moWuHuLiu', label: '摸五胡六', type: 'bool' },
      { key: 'qingYiSeAddFan', label: '清一色一条龙加番', type: 'bool' },
      { key: 'changeTingNoKong', label: '改变听口不能杠', type: 'bool' },
      { key: 'withoutHonor', label: '不带风（忻州默认带风）', type: 'bool' },
      { key: 'pengOnlySelfDraw', label: '碰杠后只能自摸胡（忻州规则）', type: 'bool' },
      { key: 'quanZuiZi', label: '风嘴子', type: 'bool' },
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
