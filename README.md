# 山西扣点麻将 · 忻州（Shanxi Koudian Mahjong · Xinzhou）

四人同时在线的 **山西扣点麻将**（忻州地区规则）H5 游戏。
纯前端 + WebRTC，部署在 GitHub Pages，**不需要自有服务器**。

---

## 🎯 特性

| | |
|---|---|
| **玩法** | 山西扣点麻将（忻州规则）· 可碰可杠不可吃 · 必须报听才能胡 |
| **联机** | WebRTC 点对点，**房主浏览器即权威服务器**，4 人实时对战 |
| **形态** | 纯 H5，手机浏览器直接打开即玩，无需下载 |
| **积分** | 纯积分，自动记分；底分房主可设；**跨设备云端持久化**（Supabase，可选） |
| **机器人** | 补位用，**只能「联系」**——玩家手动呼叫，机器人接受后入座 |
| **部署** | GitHub Pages / Vercel 等纯静态托管 |

---

## 📖 规则要点

完整规则规格见 [`docs/RULES-xinzhou-koudian.md`](docs/RULES-xinzhou-koudian.md)。

### 牌与点数
- 136 张（万/筒/条各 36 + 风 16 + 字 12），无花牌
- **一条～九条 = 1～9 点，风字牌 = 10 点**
- 牌点数即分值 → 这就是「**扣点**」：胡牌按所胡那张牌的点数扣分

### 核心机制：报听
- **必须报听才能胡牌**（倒扣听牌）
- 听口须含 **6 点及以上**的牌才可报听
- 报听后：不能换牌、不能碰牌；仍可杠牌
- **过胡后只能自摸**（该牌不能再被点炮胡）

### 点数门槛
- 默认：**1、2 点完全不能胡**；**3、4、5 点只能自摸**；**6 点及以上自摸/点炮皆可**
- 可选「摸五胡六」：≤4 点完全不能胡，5 点只能自摸

### 计分
```
胡牌分 = 牌的点数 × 底分 × 牌型番数 × (自摸 ? 2 : 1)
暗杠 = 10 × 底分 × 2 = 20 分
明杠/点杠 = 10 × 底分 = 10 分
```

| 牌型 | 点炮 | 自摸 |
|---|---|---|
| 平胡 / 清一色 / 七小对 / 十三幺 | ×1 | ×2 |
| 一条龙 | ×2 | ×4 |
| 黄金七小对 | ×4 | ×8 |
| 豪华七小对 | ×8 | ×16 |
| 豪华黄金七小对 | ×16 | ×32 |

> 同时命中多个牌型 → **取最大倍数，不叠加**。

### 赔付结构（最容易搞错的地方）

| 场景 | 未报听 | 已报听 |
|---|---|---|
| **点炮** | 点炮者**一包三**（独付全部胡分） | **三家均摊** |
| **点杠** | 三家均摊；勾选「点杠包杠」→ 谁点杠谁包 | 三家均摊 |

> 「一包三」改变的是**谁来付**，不是**付多少**——胡牌者依然只赢一份胡分。

### 庄家与流局
- 庄家胡牌 → **连庄**；闲家胡牌 → 庄家下家坐庄
- **荒庄**：有杠则下家坐庄，四家无杠则庄家连庄
- **黄庄阈值**：0 杠剩 6 垛流局，每 1 杠 +1 垛（1杠7垛、2杠8垛…）

### 房主可调开关
底分 · 带庄多五分 · 自摸庄分翻倍 · 点杠包杠 · 点炮包杠 · 有胡必胡 · 摸五胡六 ·
清一色一条龙加番 · 改变听口不能杠 · 不带风 · 风嘴子 · 耗子玩法（捉/风/双）

---

## 🏗 架构

```
浏览器 A（房主）                          浏览器 B/C/D（客户端）
┌──────────────────────────┐             ┌────────────────────┐
│  MahjongGame (权威)       │             │  只发「意图」       │
│  ├─ tiles.js   牌/点数    │  WebRTC     │  只渲染收到的状态   │
│  ├─ win.js     胡牌判定   │ ◄─DataCh─► │                    │
│  ├─ score.js   计分赔付   │             └────────────────────┘
│  ├─ game.js    状态机     │
│  └─ bot.js     机器人     │
└──────────────────────────┘
             ▲
             │ PeerJS 公共云（仅交换 SDP/ICE，不传牌局数据）
```

**关键设计**
- **房主权威**：所有状态变更由房主计算并广播，客户端只发 `action` 意图 → 防作弊到合理程度
- **零自有服务器**：GitHub Pages 只托管静态文件；PeerJS 公共云仅作信令
- **断线重连**：客户端保存房间号 + playerId，重连后向房主请求全量状态同步

### 目录
```
src/
├── core/
│   ├── tiles.js     牌定义、点数、编码、洗牌
│   ├── win.js       胡牌判定（平胡/七小对系/一条龙/十三幺）、听口计算
│   ├── score.js     计分与赔付矩阵、点数门槛
│   ├── game.js      牌局状态机（发牌/回合/碰杠胡/报听/流局/传庄）
│   └── bot.js       机器人决策
├── net/peer.js      WebRTC 房主端/客户端端、消息协议、会话持久化
├── data/store.js    积分存储适配器（localStorage + Supabase 双写）
├── ui/table.js      牌桌渲染（纯 DOM，无框架）
├── main.js          应用主入口
└── style.css        样式
```

---

## 🚀 部署

### 方式一：GitHub Pages（推荐）

```bash
# 1. 在 GitHub 新建仓库（Public）
git remote add origin https://github.com/<你的账号>/shanxi-koudian-mahjong.git
git push -u origin main

# 2. 仓库 Settings → Pages → Source 选 "Deploy from a branch"
#    Branch: main / Folder: / (root)
#    等待 1-2 分钟，得到 https://<你的账号>.github.io/shanxi-koudian-mahjong/
```

**注意**：项目用的是原生 ES Module（`<script type="module">`），**必须走 HTTP(S)**。
直接双击 `index.html` 用 `file://` 打开会被浏览器的模块跨域策略拦截。

### 方式二：Vercel / Netlify

直接导入仓库即可，无需构建命令，输出目录为根目录。

---

## 🔐 跨设备积分（可选但推荐）

不配置也能玩（积分存 `localStorage`，换设备会丢）。要跨设备就配 Supabase：

### 1. 建项目
在 [supabase.com](https://supabase.com) 新建项目 → SQL Editor 执行：

```sql
create table if not exists players (
  id text primary key,
  name text,
  updated_at timestamptz default now()
);

create table if not exists score_records (
  player_id text,
  room_code text,
  delta integer default 0,
  round_no integer default 0,
  detail jsonb,
  updated_at timestamptz default now(),
  primary key (player_id, room_code)
);

alter table score_records enable row level security;
create policy "read all" on score_records for select using (true);
create policy "write all" on score_records for insert with check (true);
create policy "update all" on score_records for update using (true);
```

### 2. 填配置
在 `index.html` 的 `<head>` 里加（放在 supabase script 之后）：

```html
<script>
  window.__SUPABASE_URL = 'https://xxxx.supabase.co';
  window.__SUPABASE_ANON_KEY = 'eyJ...';
</script>
```

或者用构建变量：`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`。

配好后积分自动同步云端，换手机登录同名即恢复。

---

## 🧪 测试

```bash
node test/rules.test.mjs        # 61 项单元测试
node test/integration.test.mjs   # 52 项集成测试
```

覆盖：牌/点数编码 · 全部 8 种胡牌型判定 · 听口计算 · 报听门槛 ·
点数门槛 · 计分赔付矩阵（一包三 vs 三家均摊）· 牌型番数 · 杠分 ·
回合流转 · 碰/杠/报听/自摸/点炮链路 · 传庄规则 · 黄庄阈值 · 机器人决策 · 完整对局模拟。

---

## ⚠️ 待确认事项

规则基于**山西省级通用规则**（晋徕山西麻将 + 百度问一问专业答主，两个独立来源逐条一致）
与**临县/吕梁变体**整理。**忻州本地是否有微调尚未找到权威文档**，以下项做成了房间开关，
建议找本地牌友实测校准：

1. 点数门槛默认用「摸五胡六」还是「1/3/6」
2. 黄庄杠数阈值是否同临县（1杠7垛…）
3. 「带庄多五分」是否默认开启
4. 是否允许「不带风」
5. 底分默认值与上限

---

## 📄 许可

MIT
