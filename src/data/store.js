/**
 * 跨设备积分持久化
 *
 * 需求：任总要求「积分跨设备存」。
 * 方案：Supabase（免费层）+ localStorage 兜底
 *   - 无 Supabase 配置 → 完全离线可用，积分存 localStorage
 *   - 配了 Supabase → 积分同步到云端，换设备登录同一账号即可恢复
 *
 * 设计成"存储适配器"，上层不关心底层是 local 还是 cloud。
 */

const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL || window.__SUPABASE_URL__ || '';
const SUPABASE_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || window.__SUPABASE_ANON_KEY__ || '';

/** 本地存储键 */
const LS_KEY = 'koudian_scores';
const LS_USER_KEY = 'koudian_user';

export class ScoreStore {
  constructor() {
    this.supabase = null;
    this.remoteEnabled = false;
    this.cache = new Map(); // playerId -> { total, rounds, history }
    this.user = null;
    this.pendingSync = [];
  }

  async init() {
    this.loadLocal();
    this.user = this.getLocalUser();
    if (SUPABASE_URL && SUPABASE_KEY) {
      await this.initSupabase();
    }
    return this;
  }

  async initSupabase() {
    try {
      if (typeof supabase === 'undefined') return false;
      this.supabase = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
      this.remoteEnabled = true;
      await this.ensureUser();
      await this.pullRemote();
      return true;
    } catch (e) {
      console.warn('[ScoreStore] Supabase 初始化失败，降级为纯本地存储:', e);
      this.remoteEnabled = false;
      return false;
    }
  }

  // ---------- 用户 ----------

  getLocalUser() {
    try {
      const raw = localStorage.getItem(LS_USER_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    const id = 'u_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const user = { id, name: '玩家' + id.slice(2, 6), createdAt: Date.now() };
    this.setLocalUser(user);
    return user;
  }

  setLocalUser(user) {
    this.user = user;
    try { localStorage.setItem(LS_USER_KEY, JSON.stringify(user)); } catch { /* ignore */ }
  }

  async ensureUser() {
    if (!this.remoteEnabled) return;
    const { error } = await this.supabase.from('players').upsert({
      id: this.user.id,
      name: this.user.name,
      updated_at: new Date().toISOString(),
    });
    if (error) console.warn('[ScoreStore] ensureUser:', error.message);
  }

  // ---------- 本地 ----------

  loadLocal() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const obj = JSON.parse(raw);
        for (const [k, v] of Object.entries(obj)) this.cache.set(k, v);
      }
    } catch { /* ignore */ }
  }

  saveLocal() {
    try {
      const obj = {};
      for (const [k, v] of this.cache.entries()) obj[k] = v;
      localStorage.setItem(LS_KEY, JSON.stringify(obj));
    } catch { /* ignore */ }
  }

  // ---------- 读写 ----------

  /**
   * 取某个玩家在某房间的积分
   */
  get(playerId, roomCode = 'default') {
    const key = `${roomCode}:${playerId}`;
    const e = this.cache.get(key);
    return e || { total: 0, rounds: 0, history: [] };
  }

  /**
   * 记录一局结算
   * @param {string} playerId
   * @param {string} roomCode
   * @param {Object} entry { delta, round, winTile, winType, at }
   */
  async record(playerId, roomCode, entry) {
    const key = `${roomCode}:${playerId}`;
    const cur = this.cache.get(key) || { total: 0, rounds: 0, history: [] };
    cur.total += entry.delta || 0;
    cur.rounds += 1;
    cur.history.push({ ...entry, at: entry.at || Date.now() });
    // 只保留最近 200 条
    if (cur.history.length > 200) cur.history = cur.history.slice(-200);
    this.cache.set(key, cur);
    this.saveLocal();

    if (this.remoteEnabled) {
      try {
        const { error } = await this.supabase.from('score_records').upsert({
          player_id: playerId,
          room_code: roomCode,
          delta: entry.delta || 0,
          round_no: entry.round || 0,
          detail: entry,
          updated_at: new Date().toISOString(),
        });
        if (error) {
          console.warn('[ScoreStore] record:', error.message);
          this.pendingSync.push({ playerId, roomCode, entry });
        }
      } catch (e) {
        this.pendingSync.push({ playerId, roomCode, entry });
      }
    }
    return cur;
  }

  /** 从云端拉取自己所有房间的积分并与本地合并 */
  async pullRemote() {
    if (!this.remoteEnabled) return;
    try {
      const { data, error } = await this.supabase
        .from('score_records')
        .select('*')
        .eq('player_id', this.user.id);
      if (error) { console.warn('[ScoreStore] pullRemote:', error.message); return; }
      for (const row of data || []) {
        const key = `${row.room_code}:${row.player_id}`;
        const cur = this.cache.get(key);
        if (!cur) {
          this.cache.set(key, {
            total: row.delta || 0,
            rounds: 1,
            history: [row.detail || { delta: row.delta, round: row.round_no }],
          });
        } else {
          // 云端与本地合并：取和后以较新时间戳为准
          cur.total = Math.max(cur.total, row.delta || 0);
        }
      }
      this.saveLocal();
    } catch (e) {
      console.warn('[ScoreStore] pullRemote:', e);
    }
  }

  /** 排行榜：某房间内所有玩家的积分 */
  leaderboard(roomCode = 'default') {
    const out = [];
    for (const [key, v] of this.cache.entries()) {
      if (key.startsWith(`${roomCode}:`)) {
        out.push({ playerId: key.split(':').slice(1).join(':'), ...v });
      }
    }
    return out.sort((a, b) => b.total - a.total);
  }

  /** 全房间总榜 */
  globalLeaderboard() {
    const agg = new Map();
    for (const [key, v] of this.cache.entries()) {
      const pid = key.split(':').slice(1).join(':');
      const cur = agg.get(pid) || { playerId: pid, total: 0, rounds: 0 };
      cur.total += v.total;
      cur.rounds += v.rounds;
      agg.set(pid, cur);
    }
    return [...agg.values()].sort((a, b) => b.total - a.total);
  }

  /** 玩家改名 */
  async rename(name) {
    this.user.name = name;
    this.setLocalUser(this.user);
    if (this.remoteEnabled) await this.ensureUser();
  }
}
