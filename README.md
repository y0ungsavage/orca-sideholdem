# SideHoldem

**零服务器、开源的 P2P 德州扑克浏览器侧边栏扩展（MV3 + WebRTC）**

`Manifest V3` · `React 18` · `TypeScript（Strict Mode）` · `Vite` · `Tailwind CSS` · `Zustand` · `WebRTC P2P` · `Vitest`

> ## 重要声明：纯积分娱乐，无金钱交易
>
> SideHoldem 是一款**纯娱乐性质的德州扑克游戏**，牌桌上的一切筹码均为**虚拟积分**。
> 本项目**不提供任何充值、提现、兑换、支付渠道**，积分不具备任何现实货币价值，也不得用于任何形式的赌博或金钱交易。
> 请仅将本项目用于技术学习、编程交流与休闲娱乐。

<table>
  <tr>
    <td align="center">
      <img src="./docs/demo-menu.gif" alt="主菜单 · 开局配置 · 新手教程" width="240" /><br />
      <sub><b>主菜单 · 开局配置 · 新手教程</b></sub>
    </td>
    <td align="center">
      <img src="./docs/demo-table.gif" alt="深绿牌桌 · 3D粘土筹码 · 日志账本 · 表情与All-in" width="240" /><br />
      <sub><b>深绿牌桌 · 3D粘土筹码 · 日志账本 · 表情与All-in</b></sub>
    </td>
    <td align="center">
      <img src="./docs/demo-champion.gif" alt="锦标赛夺冠 · 跳桌举杯美刀雨" width="240" /><br />
      <sub><b>锦标赛夺冠 · 跳桌举杯美刀雨</b></sub>
    </td>
  </tr>
</table>

---

## 核心特性

- **纯前端 Web Audio 拟真音效**
  零外部音频文件，实时合成发牌、敲桌过牌、粘土筹码碰撞、弃牌、All-in 重音与轮到你柔和提示音，配顶部 `🔊/🔇` 静音开关（`src/audio/soundEngine.ts`）。
- **手牌实时日志 & 净零积分账本**
  顶部 `📜` 一键展开苹果毛玻璃抽屉（`LogLedgerDrawer`），支持查看完整行动流、全桌盈亏账本及一键复制复盘。
- **预操作勾选 & P2P 25 秒行动倒计时**
  非你回合可预选 `自动过/弃` 或 `自动跟注`（遇加注自动取消防误跟）；P2P 好友联机自动启用 25 秒倒计时防卡桌（`useTurnCountdown`），单机 AI 局保持无倒计时。
- **赢牌亮牌（Show / Muck）& 猎兔（Rabbit Hunt）**
  弃牌赢池后可自主亮牌秀操作，并可只读窥探本手未发公共牌。
- **All-in 发两次（Run It Twice）**
  开局可选开关，全下跑牌发两套公共牌、奇偶底池精确拆半守恒结算。
- **快捷座位表情气泡**
  6 种白名单快捷短语/表情（`emotes.ts`），2 秒冷却防抖，单机与 P2P 均可用。
- **苹果极简 + 微像素风主菜单 & 2 步式实战教学**
  深绿同色系背景配合像素风扑克牌从上至下无缝循环滚动（`PixelCardRain`）、醒目的黄色主按钮「开始游戏」、好友 P2P 联机与内置 2 步实战教学（`TutorialView`：放大版原版扑克牌型速览 + 3 人手把手引导实战桌）。
- **经典 3D SVG 赌场粘土筹码 & 悬浮牌型透视**
  全套 3D SVG 赌场粘土筹码配合方向性推筹码动效（`ChipStack`）；左上角 `♠ 牌型大小` 悬停/点击以半透明毛玻璃展示放大版原版扑克牌型规则（`HandRankings`，自动切换长牌 / 短牌 6+），底下牌桌清晰可见；**没有任何“办公伪装 / 老板键 / 一键隐藏”功能**。
- **双 All-in 特效 & 🦑 鱿鱼游戏（Stand-Up）模式**
  悬停 All-in 按钮触发金红流光 + 像素火花 + 手牌金光，触发 All-in 时牌桌扩散金色像素冲击波与动态横幅（`AllInVfx`）；开启 🦑 鱿鱼游戏后，赢下主池获得 🦑 安全上岸，最后 1 名未获鱿鱼玩家向每位安全玩家赔付 `2×大盲`（短码按顺时针余数守恒分配）。
- **双模式（标准长牌 & 短牌 6+）& 深筹码锦标赛**
  支持标准 52 张长牌（5–9 人）与短牌 6+ 36 张去 2–5（3 人开局，`A-6-7-8-9` 成顺、`同花 > 葫芦`）；支持 `100BB` / `200BB` / `250BB` 深筹码锦标赛（每 10 手升盲，夺冠触发 `ChampionOverlay` 跳桌举杯美刀雨动画）与自由积分桌。
- **8 位传奇牌手鲨鱼 AI & 零服务器 WebRTC P2P 联机**
  内置 8 位传奇牌手 AI（169 起手牌强度 + 翻后轻量蒙特卡洛胜率 + 底池赔率 + C-Bet / 半诈唬），零偷看底牌；基于 `trystero/nostr` 提供 4 位房间号 WebRTC P2P 联机，房主权威发牌与逐客机视角脱敏（`sanitizeStateForPlayer`），MV3 仅申请 `sidePanel` 与 `storage` 两项最小权限。
- **纯 TypeScript 解耦引擎 & 完整测试验证**
  `src/engine/` 为零 React / DOM / Chrome / 网络依赖的纯 TypeScript 不可变状态机，Vitest 全部 **76/76** 用例通过（6 个测试文件）。

---

## 快速开始

### 环境要求

- **Node.js** 18 或更高版本（推荐使用当前 LTS 版本）
- **npm**（随 Node.js 安装）
- **Chrome** 或 **Edge** 浏览器（需支持 Manifest V3 与 Side Panel API）

### 1. 克隆仓库并构建

```bash
git clone https://github.com/y0ungsavage/side-holdem.git
cd side-holdem
npm install
npm run build
```

构建完成后，产物会输出到根目录下的 `dist/` 目录，其中包含：

- `manifest.json`
- `background.js`
- `index.html`
- `icons/`（16 / 48 / 128 像素图标）
- `assets/`（打包后的脚本与样式）

### 2. 安装到 Chrome / Edge（加载已解压的扩展程序）

1. 打开 `chrome://extensions`（Chrome）或 `edge://extensions`（Edge）。
2. 开启「开发者模式」。
3. 点击「加载已解压的扩展程序」（Edge 中为「加载解压缩的扩展」）。
4. 选择本项目根目录下的 `dist` 文件夹。
5. 点击浏览器工具栏中的 SideHoldem 图标，或从浏览器侧边栏列表中选择 SideHoldem，即可打开侧边栏牌桌。

> 提示：`dist/` 属于构建产物，已写入 `.gitignore`，每次拉取代码后请重新执行 `npm run build` 再加载或刷新扩展。

### 3. 玩法说明

进入大厅后，先填写昵称（最多 16 个字符），选择牌桌人数与盲注预设，然后选择以下任一模式：

| 模式 | 说明 |
| --- | --- |
| **单机开桌** | 本地离线对局，空位全部由 AI 补齐，不产生任何网络连接。 |
| **创建好友房** | 生成 4 位房间号，房主权威发牌与结算；可选择「空位由人机补齐」，好友加入时会替换对应 AI 座位。 |
| **加入好友房** | 输入 4 位房间号加入好友房；牌局进行中会先排队，并在下一手开始前自动入座。 |

**牌桌设置**

- **赛制模式**：**锦标赛**（深筹码 · 每 10 手升盲 · 淘汰决冠） / **自由积分桌**（不升盲 · 归零可补码）。
- **玩法模式**：**标准长牌**（52 张 · 5–9 人） / **短牌 6+**（36 张去 2–5 · 3–9 人 · `A-6-7-8-9` 成顺 · 同花 > 葫芦）。
- **盲注与深筹码初始积分预设**：
  - `10/20 · 5,000分`（250BB 深筹码，自由积分桌 Rebuy 5,000）
  - `25/50 · 10,000分`（200BB 深筹码，自由积分桌 Rebuy 10,000）
  - `50/100 · 25,000分`（250BB 深筹码，自由积分桌 Rebuy 25,000）

**房间号规则**

- 房间号为 4 位大写字母与数字组合，字符集为 `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`（排除易混淆的 `0`、`O`、`1`、`I`）。
- 内部会映射为 `side-holdem-v1-<房间号>` 命名空间加入 P2P 房间；输入框会自动转为大写并校验合法性。

**对局操作**

- 支持弃牌、过牌、跟注、下注、加注、All-in。
- 下注 / 加注提供「最小」「1/2 池」「底池」「All-in」快捷档位与金额滑块，金额按小盲取整并限制在合法区间内。
- 积分耗尽后可在局间点击「补充积分」进行 Rebuy；至少需要 2 位有积分的玩家才能开始下一手。
- 房主或单机模式下由本地权威推进牌局，访客只能向房主发送操作请求。

---

## 架构与目录结构

### 目录树

```text
side-holdem/
├── docs/
│   ├── demo-menu.gif          # 360x720 主菜单、开局配置与 2 步实战教学演示动图
│   ├── demo-table.gif         # 360x720 深绿牌桌、微像素筹码、悬浮牌型与 All-in 特效演示动图
│   └── demo-champion.gif      # 360x720 锦标赛夺冠跳桌举杯与美刀雨演示动图
├── public/
│   ├── manifest.json          # MV3 扩展清单（仅 sidePanel + storage 权限）
│   ├── background.js          # 极简 Service Worker：点击图标即打开侧边栏
│   └── icons/
│       ├── icon16.png
│       ├── icon48.png
│       └── icon128.png
├── src/
│   ├── audio/
│   │   └── soundEngine.ts     # 纯前端 Web Audio 拟真音效合成引擎（零外部音频文件）
│   ├── engine/                # 纯 TypeScript 牌局引擎（零 UI / DOM / Chrome / 网络依赖）
│   │   ├── __tests__/
│   │   │   ├── bot.test.ts
│   │   │   └── game.test.ts
│   │   ├── bot.ts             # 8 位传奇牌手与鲨鱼级 AI 决策（蒙特卡洛胜率 + 赔率 + C-Bet/半诈唬）
│   │   ├── deck.ts            # 标准 52 张 / 短牌 6+ 36 张牌组与洗牌
│   │   ├── evaluator.ts       # 纯 TypeScript 牌型评估（标准长牌 & 短牌 6+）与胜率估算
│   │   ├── game.ts            # 不可变状态机：开局、行动、街、摊牌、每 10 手升盲、Rebuy
│   │   ├── index.ts           # 引擎统一导出入口
│   │   ├── pokersolver.d.ts   # pokersolver 类型声明
│   │   ├── pots.ts            # 主池与多人边池计算及派彩
│   │   └── types.ts           # 引擎类型定义
│   ├── network/               # P2P 传输与协议层
│   │   ├── __tests__/
│   │   │   ├── p2p.test.ts
│   │   │   └── protocol.test.ts
│   │   ├── index.ts
│   │   ├── p2p.ts             # trystero/nostr 房间封装与 4 位房间号
│   │   └── protocol.ts        # 消息协议、线格式校验与视角脱敏
│   ├── store/
│   │   ├── __tests__/
│   │   │   └── useTableStore.test.ts
│   │   └── useTableStore.ts   # Zustand 状态仓库：赛制/玩法切换、P2P 房间、AI 调度
│   ├── components/
│   │   ├── __tests__/
│   │   │   └── tutorialScript.test.ts
│   │   ├── ActionBar.tsx      # 底部操作栏：手牌、预操作勾选、快捷表情、下注滑块、亮牌/猎兔与 All-in 充能
│   │   ├── AllInVfx.tsx       # 双 All-in 特效：悬停火花、金色像素冲击波与动态横幅
│   │   ├── CardView.tsx       # 扑克牌与牌背渲染
│   │   ├── ChampionOverlay.tsx # 锦标赛夺冠全屏结算动画（跳桌举杯 + 浅绿美刀彩带雨）
│   │   ├── ChipStack.tsx      # 3D SVG 赌场粘土筹码与底池/方向性推筹码堆渲染
│   │   ├── emotes.ts          # 6 种白名单快捷表情/短语配置
│   │   ├── HandRankings.tsx   # 放大版原版扑克牌型图鉴（标准长牌 / 短牌 6+ 自动切换）
│   │   ├── Lobby.tsx          # 主菜单、单人开局配置（含 Run It Twice 开关）与 P2P 好友房入口
│   │   ├── LogLedgerDrawer.tsx # 苹果毛玻璃抽屉：本局实时日志与净零积分账本
│   │   ├── PixelCardRain.tsx  # 主菜单深绿像素风扑克牌瀑布流背景
│   │   ├── PlayerList.tsx     # 深绿绒面椭圆牌桌、环绕座位、表情气泡与双牌面展示
│   │   ├── TableHeader.tsx    # 顶部栏：♠ 牌型大小悬浮透视、📜 日志抽屉、🔊/🔇 静音、盲注与鱿鱼计数
│   │   ├── TutorialView.tsx   # 2 步式实战教学（原版扑克牌型速览 + 3 人手把手引导实战桌）
│   │   └── useTurnCountdown.ts # P2P 25 秒行动倒计时 Hook
│   ├── App.tsx                # 应用外壳：大厅 / 牌桌切换、冠军结算与全局提示
│   ├── index.css
│   └── main.tsx
├── index.html                 # 侧边栏入口页面（仅加载打包后的 ES Module）
├── package.json
├── package-lock.json
├── tsconfig.json              # TypeScript 严格模式配置
├── vite.config.ts             # Vite 构建配置（base './'，输出 dist/）
├── vitest.config.ts
├── tailwind.config.js
├── postcss.config.js
├── .gitignore
└── README.md
```

### 纯 TypeScript 引擎解耦（`src/engine/`）

引擎层只导入同目录的引擎模块与 `pokersolver`，**不导入 React、DOM、Chrome API、Zustand、trystero 或任何网络代码**，因此可以在 Node、浏览器或测试环境中独立运行与复用：

- **不可变状态机**：所有操作通过 `applyAction`、`startHand`、`rebuyPlayer`、`addPlayer` 等纯函数返回新状态，不修改入参。
- **牌型评估**：`evaluator.ts` 封装 `pokersolver` 进行七张牌最佳五张评估，并基于牌力估算为 AI 提供翻前 / 翻后强度。
- **多人边池**：`pots.ts` 根据每位玩家 `totalCommitted` 计算主池与多个边池；弃牌玩家的投入作为死钱进入底池但不具备获奖资格，支持多人 All-in 分池派彩。
- **下注规则**：`getLegalActions` 产出当前玩家的合法动作、跟注额、最小 / 最大下注与加注额；实现 TDA Rule 47/49 思想下的短码 All-in 规则——不足一个完整加注幅度的 All-in 不会为已行动玩家重新开放加注权（`canReopenBetting`），只有完整加注才会抬升最小加注增量。
- **积分安全**：所有积分均为非负安全整数（`Number.isSafeInteger`），下注、加注、Rebuy 与派彩过程全程校验，确保桌面总积分不超过 `Number.MAX_SAFE_INTEGER` 且守恒。
- **AI 风格**：`tight-aggressive`、`loose-passive`、`balanced` 三种风格结合牌力强度、底池赔率与诈唬概率做出合法决策，并附带 600–1400ms 的思考延时范围。
- **Rebuy**：仅在局间允许积分耗尽的玩家补充积分，并受安全整数上限约束。

### 房主权威 P2P 与防透视流程

1. **信令与房间**
   - 使用 `trystero/nostr`：应用标识为 `side-holdem-p2p-v1`，动作命名空间为 `sh-msg-v1`，房间命名空间为 `side-holdem-v1-<房间号>`。
   - 该方案为纯浏览器 ESM（`@noble/secp256k1` + 原生 WebSocket + WebCrypto），无需 Node.js polyfill 或 `eval`，可干净打包进 MV3 侧边栏并满足 CSP 要求。
   - 扩展不连接任何自建后端服务器；建立 WebRTC 连接时通过公共 Nostr 中继交换信令，握手完成后牌局数据经 WebRTC DataChannel 点对点传输。

2. **房主权威状态机**
   - 仅有房主（或单机模式）持有包含剩余牌堆 `deck` 的完整 `GameState`。
   - 访客的所有动作以 `PLAYER_ACTION`、`REBUY_REQUEST`、`START_HAND`、`JOIN_REQUEST` 消息发送给房主，由房主在权威状态上校验并应用。
   - 每次状态变更后，房主针对每个已绑定连接调用一次 `sanitizeStateForPlayer(state, playerId)`，通过 `STATE_SNAPSHOT` 单独下发对应视角的快照。

3. **防透视脱敏（`sanitizeStateForPlayer`）**
   - 始终剥离剩余牌堆 `deck`，避免未来公共牌被提前窥探；线格式校验也会拒绝任何携带 `deck` 字段的快照。
   - 始终保留查看者自己的底牌。
   - 未到摊牌、或本手因弃牌结束时，其余玩家底牌一律脱敏为 `null`（仅保留 `holeCardCount` 用于渲染牌背）。
   - 仅在真正的摊牌（非因弃牌结束）时，向所有视角公开未弃牌参与者的底牌与最佳五张，弃牌玩家的摊牌记录会被移除。

4. **访客侧校验与房主锁定**
   - 访客收到第一条合法快照后锁定房主 `peerId`，此后拒绝来自其他节点的快照与提示消息。
   - 访客校验快照中的 `viewerPlayerId` 必须等于自己的玩家标识，且快照的玩家列表中必须包含自己。
   - 传输层在派发前通过 `isProtocolMessage` 对消息的完整线格式与字段范围做运行时校验，非法消息直接丢弃。

5. **严格的 1 对 1 身份绑定**
   - 房主维护 `peerId -> playerId` 与 `playerId -> peerId` 双向映射，同一个连接与玩家标识一一对应。
   - 重复的玩家标识、连接与标识不匹配、座位号非法、未入座即操作、手牌编号过期（`STALE_HAND`）等情况都会被拒绝并返回 `ROOM_NOTICE` 提示。
   - 访客的 `PLAYER_ACTION` 与 `REBUY_REQUEST` 必须与房主绑定的玩家标识一致。

6. **断线处理与局间座位回收**
   - 牌局进行中断线：该座位立即转换为 `balanced` 风格的 AI 托管，若正轮到其行动则自动过牌 / 弃牌，保证牌局不会死锁。
   - 等待阶段或摊牌阶段断线：直接回收该座位，释放给新玩家或 AI 补齐。
   - 牌局进行中提交的加入请求会进入排队，在本手结束后的等待 / 摊牌阶段自动入座；房间满员时优先替换 AI 座位，否则返回房间已满提示。
   - 房主离线时访客会收到「房主已离线，牌局结束」提示并结束牌局。

---

## 技术栈与权限说明

### 依赖一览

**运行时依赖**

| 依赖 | 版本范围 | 用途 |
| --- | --- | --- |
| `react` | `^18.3.1` | 侧边栏 UI 渲染 |
| `react-dom` | `^18.3.1` | React DOM 渲染器 |
| `zustand` | `^5.0.3` | 轻量全局状态仓库与房间运行时编排 |
| `lucide-react` | `^0.475.0` | 界面线性图标 |
| `pokersolver` | `^2.1.4` | 德州扑克牌型评估与比牌 |
| `trystero` | `^0.21.0` | 基于 `trystero/nostr` 的无服务器 WebRTC P2P 通信 |

**开发与构建依赖**

| 依赖 | 版本范围 | 用途 |
| --- | --- | --- |
| `typescript` | `^5.7.3` | 严格模式类型检查（`strict`、`noUnusedLocals`、`noUnusedParameters` 等） |
| `vite`（构建工具） | 通过 npm scripts 调用 | 开发服务器与生产构建，目标 `es2022`，`base: './'`，输出 `dist/` |
| `@vitejs/plugin-react` | `^4.3.4` | React JSX 转换插件 |
| `tailwindcss` | `^3.4.17` | 原子化样式与深色极简主题 |
| `postcss` | `^8.4.49` | CSS 处理管线 |
| `autoprefixer` | `^10.4.20` | 浏览器前缀自动补全 |
| `vitest` | `^3.0.5` | 单元测试运行器 |
| `@types/react` | `^18.3.18` | React 类型声明 |
| `@types/react-dom` | `^18.3.5` | React DOM 类型声明 |

### MV3 权限与隐私说明

`public/manifest.json` 声明的权限**严格限定为**：

```json
"permissions": ["sidePanel", "storage"]
```

| 权限 | 用途说明 |
| --- | --- |
| `sidePanel` | 在 Chrome / Edge 侧边栏中展示牌桌界面；`background.js` 仅配置“点击扩展图标打开侧边栏”。 |
| `storage` | 通过 `chrome.storage.local` 持久化大厅设置（昵称、牌桌人数、盲注预设、是否由人机补齐）；在无扩展 API 的普通网页预览环境中自动回退到 `localStorage`。 |

**明确不申请、不使用的权限与能力：**

- 不申请 `tabs`、`activeTab`、`all_urls`、`host_permissions`、`webRequest`、`cookies`、`history`、`bookmarks` 等任何敏感权限。
- 不注入任何内容脚本（无 `content_scripts` 字段），不读取或修改用户访问的网页内容。
- 无任何统计、埋点、广告、账号体系或自建后端服务；扩展不会主动向任何服务器上传牌局或个人信息。
- 无远程 JS、无内联脚本、无 `eval`：`index.html` 仅加载本地打包后的 ES Module，`background.js` 为本地静态脚本，符合 MV3 默认 CSP。
- P2P 模式下，建立 WebRTC 连接需要经由 `trystero/nostr` 使用的公共 Nostr 中继交换信令；连接建立后的牌局消息经浏览器间数据通道直接传输。单机模式完全本地运行，不产生任何网络请求。

**使用提醒**：牌局仅处理昵称与公开房间号，请勿在昵称中填写真实姓名、联系方式等个人敏感信息。

---

## 开发与测试

```bash
npm run dev        # 启动 Vite 开发服务器，预览侧边栏 UI
npm run typecheck  # 执行 tsc --noEmit 严格类型检查
npm test           # 运行全部 Vitest 单元测试
npm run test:watch # 以监听模式运行 Vitest
npm run build      # 构建生产扩展到 dist/
npm run preview    # 本地预览生产构建结果
```

- **说明**
  - 开发调试完整扩展能力（`chrome.sidePanel`、`chrome.storage.local` 等）时，请先执行 `npm run build`，再在 `chrome://extensions` 或 `edge://extensions` 中加载 `dist/` 并刷新扩展；直接运行 `npm run dev` 时浏览器扩展 API 不可用，设置存储会自动回退到 `localStorage`。
  - **测试与验证**：当前 `npm test` 全部 **76/76 Vitest 用例通过（6 个测试文件）**（覆盖 Poker TDA Rule 47/49 短码 All-in 重新开放下注规则、短牌 6+ 规则、鱿鱼游戏赏金结算与余数守恒、All-in 发两次双牌面结算、锦标赛每 10 手升盲与夺冠结算、鲨鱼 AI 决策、2 步式实战教学脚本以及防透视协议校验与脱敏）：
    - `src/engine/__tests__/game.test.ts`（38 tests）、`src/engine/__tests__/bot.test.ts`（8 tests）：引擎规则、边池、短码 All-in、短牌 6+、鱿鱼游戏、Run It Twice、每 10 手升盲、积分守恒、AI 决策。
    - `src/network/__tests__/protocol.test.ts`（8 tests）、`src/network/__tests__/p2p.test.ts`（2 tests）：协议校验、视角脱敏、房间号、表情与传输封装。
    - `src/store/__tests__/useTableStore.test.ts`（19 tests）：状态仓库、日志账本、亮牌/猎兔与房间流程。
    - `src/components/__tests__/tutorialScript.test.ts`（1 test）：2 步式实战教学脚本流程校验。
  - 提交代码前请至少通过 `npm run typecheck` 与 `npm test`，并确认 `git diff --name-only` 中不包含构建产物。

---

## 免责声明与开源协议

### 免责声明

- **纯积分娱乐，无金钱交易。** SideHoldem 的全部积分均为虚拟游戏数据，不能兑换为任何法定货币、虚拟货币或实物，也不存在任何充值、提现或交易功能。
- 本项目仅供编程学习、技术研究与朋友间的休闲娱乐使用；请勿将本项目用于任何形式的赌博、赌资结算或违法用途。
- 项目按“现状”提供，不附带任何明示或暗示的担保；因使用或滥用本项目产生的任何损失或法律责任，均由使用者自行承担。

### 开源与贡献

- 本项目以开源方式分享，欢迎通过 GitHub Issue 与 Pull Request 参与改进，包括规则边界测试补充、UI 细节打磨、文档完善与兼容性修复。
- 当前仓库**尚未附带独立的 LICENSE 文件**，在维护者补充正式许可协议前，请先通过仓库 Issue 与维护者确认授权范围后再进行二次分发或商业使用。
- 贡献约定：
  1. Fork 仓库并创建功能分支；
  2. 保持 `src/engine/` 的零 UI / DOM / Chrome / 网络依赖；
  3. 保持 MV3 最小权限原则，不新增非必要权限、远程脚本或追踪代码；
  4. 确保 `npm run typecheck` 与 `npm test` 全部通过；
  5. 提交清晰的变更说明并发起 Pull Request。
- 请始终维护本项目「纯积分娱乐，无金钱交易」的定位。
