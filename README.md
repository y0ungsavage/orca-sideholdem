<h1 align="center">SideHoldem for Orca</h1>

<p align="center">
  <b>100% offline, zero-token solo Texas Hold'em in your Orca sidebar while AI agents work.</b><br />
  Zero external network calls · Dynamic Island agent status pill · Adaptive Shark AI · Local Monte Carlo Math Coach.
</p>

<p align="center">
  <img src="./images/cover.jpg" alt="SideHoldem: zero-token Texas Hold'em in Orca's sidebar with a floating Agent Ready Dynamic Island status bar, pocket Aces, and deep emerald felt." width="760" />
</p>

> **Play-Money Only.** Every chip is a virtual point. There are no deposits, purchases, withdrawals, or real-money features of any kind.

---

## Screenshots

<table>
  <tr>
    <td align="center" width="33%">
      <img src="./images/screenshot-table.png" alt="Live SideHoldem poker table mid-hand with pocket cards, flop community cards, Shark AI opponents, and an amber Agent Working Dynamic Island pill." />
      <br />
      <sub><b>Live Table &amp; Dynamic Island Pill</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="./images/screenshot-coach.png" alt="SideHoldem Poker Academy sandbox with the local Monte Carlo Math Coach open, displaying live equity percentage, pot odds reasoning, and recommended action." />
      <br />
      <sub><b>Local Monte Carlo Math Coach</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="./images/screenshot-stats.png" alt="SideHoldem 3-tab Stats and Records sheet showing Net Profit, Hands Played while Agent working, Win Rate, and the emerald SVG bankroll profit curve." />
      <br />
      <sub><b>Career Curve, Ledger &amp; Hand Log</b></sub>
    </td>
  </tr>
</table>

---

## Install

Install directly in Orca from the plugin catalog (or from its Git repository):

```bash
orca plugin install sideholdem
```

For local development from a cloned checkout:

```bash
npm install
npm run build
orca plugin dev load /path/to/orca-sideholdem
```

Open the **SideHoldem** panel (stacked-cards icon) in Orca's right sidebar and deal in.

## Highlights

- **100% Offline, Zero-Token & Zero-Network** — Runs inside Orca's `sandboxed-ui` panel with no backend worker, no LLM API calls, and no external network requests. Deals and computes locally in milliseconds.
- **Dynamic Island Agent Status Pill** — A floating frosted-glass capsule above the felt tracks workspace agents in real time without crowding the table (priority: Red > Purple > Amber > Green):
  - 🟡 **Amber** (breathing pulse dot + 2px shimmer bar + live `MM:SS` timer): agent is actively working.
  - 🟣 **Purple**: agent is awaiting approval or user input (`waiting` / `blocked`).
  - 🔴 **Red**: error or interruption — needs human intervention (`failure` / `interruption` / `cancellation`).
  - 🟢 **Green**: agent completed (`done`).
  - **Multi-Agent Dots & Popover**: compact status dots show sibling agents at a glance; click the pill to inspect every agent's task, state, and elapsed time.
- **Adaptive Shark AI (Zero Cheating)** — Pure TypeScript poker engine using strictly public information (bots never peek at hidden hole cards):
  - **6 Distinct Seat Personas**: TAG, LAG, Calling Station, Nit, Balanced, and Aggressive.
  - **20-Hand Rolling Opponent Modeling**: tracks public VPIP, PFR, shoves, and overbets, adapting call-down and trap ranges dynamically.
  - **GTO MDF Floor & Line Reading**: defends blinds cleanly and evaluates multi-street bet coherence on dry vs. wet boards.
  - **Restrained AI Table Quips**: zero-token frosted micro-bubbles on notable moments (toggleable in Settings).
- **Toggleable Local Monte Carlo Math Coach** — Open Poker Academy's Practice Sandbox and tap **Ask Coach** on any turn for instant local Monte Carlo equity %, pot odds, drawing outs, and recommended lines — computed offline in pure TypeScript with zero tokens.
- **3-Tab Stats & Records Sheet** — One sleek Apple-style drawer (available from both the Lobby and the in-game header) featuring 2×2 metric cards (Net P/L, Hands Played with *"while Agent working"* counter, Win Rate, Best Pot & Hand), a pure-SVG bankroll curve with `All Hands` / `While Agent Working` filter, descending Session Ledger, and Hand Action Log.
- **Seamless Auto-Save (`storage:own`)** — Your active table, career stats (rolling 100-hand history), settings, and ledger persist automatically so jumping back to review an agent's work never loses your hand. No turn timer will ever auto-fold you.
- **Bilingual UI & Full Poker Formats** — Starts in English with an instant English / Chinese (`中文`) switcher in Settings, Standard Hold'em (52 cards) and Short Deck 6+ (36 cards), Tournament and Cash modes, Squid Game side mode, Rabbit Hunt, showdown 5-card highlights, and a built-in Poker Academy.

## Privacy & Permissions

SideHoldem is designed to be **100% offline and privacy-first**:

- **Execution profile: `sandboxed-ui`** — Runs strictly as a sandboxed UI panel with no Node worker, no filesystem access, no shell execution, no external network calls, no analytics, no telemetry, and **zero LLM tokens** ever used.
- **Minimal, read-only permissions** — SideHoldem requests only three scoped Orca capabilities:

| Permission | Access | Plain-English Purpose |
| --- | --- | --- |
| `storage:own` | Plugin-private local storage | Auto-saves your active table, career stats, session ledger, settings, and language preference locally on your machine. |
| `agent:read` | Read-only | Listens for agent status changes (`working`, `waiting`, `error`, `done`) solely to update the top Dynamic Island completion pill. Never reads prompts, transcripts, or code. |
| `workspace:read` | Read-only | Reads which workspace is active solely so the top pill tracks agents in your current workspace. Never reads or modifies workspace files. |

## Development

**Requirements:** Node.js 18+ and npm.

| Command | Description |
| --- | --- |
| `npm run dev` | Local Vite dev server (falls back to `localStorage`) |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Vitest unit & simulation test suite |
| `npm run build` | Build production panel assets into `dist/` |
| `orca plugin validate . --json` | Validate `orca-plugin.json` and bundle layout |
| `orca plugin check . --json` | Run Orca plugin static checks |
| `orca plugin release-entry . --json` | Generate the catalog release entry from committed `HEAD` |

> **Architecture rule:** Keep `src/engine/` 100% pure TypeScript with zero React, DOM, Orca, or network imports.

---

<p align="center"><sub>SideHoldem is a play-money game built for fun while waiting on AI agents.</sub></p>
