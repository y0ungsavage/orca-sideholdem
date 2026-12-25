<h1 align="center">SideHoldem for Orca</h1>

<p align="center">
  <b>Zero-token solo Texas Hold'em in your Orca sidebar while AI agents work.</b><br />
  Offline, zero network calls, adaptive Shark AI, and a live Dynamic Island agent status capsule.
</p>

<p align="center">
  <img src="./images/cover.jpg" alt="SideHoldem: zero-token Texas Hold'em in Orca's sidebar with a floating Agent Ready Dynamic Island status bar, pocket Aces, and deep emerald felt." width="760" />
</p>

> **Play-Money Only.** Every chip is a virtual point. There are no deposits, purchases, withdrawals, or real-money features of any kind.

---

## Install

Install directly in Orca once published to the catalog (or from its Git repository):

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

- **Zero-Token & Zero-Network** — Pure sandboxed UI panel (`sandboxed-ui`) with no backend, no Node worker, and no external network requests. Runs locally in milliseconds.
- **Dynamic Island Agent Status Capsule** — A floating frosted-glass capsule above the felt tracks workspace agents in real time without crowding the table (priority: Red > Purple > Yellow > Green):
  - 🟡 **Yellow** (breathing pulse dot + 2px shimmer bar + live `MM:SS` timer): agent is actively working.
  - 🟣 **Purple**: agent is awaiting approval or user input (`waiting` / `blocked`).
  - 🔴 **Red**: error or interruption — needs human intervention (`failure` / `interruption` / `cancellation`).
  - 🟢 **Green**: agent completed (`done`).
  - **Multi-Agent Dots & Popover**: compact colored dots show sibling agents at a glance; click the capsule to inspect every agent's task, status, and elapsed time.
- **Adaptive Shark AI (Zero Cheating)** — Local TypeScript poker engine with strictly public information (bots never inspect hidden hole cards):
  - **6 Distinct Seat Personas**: TAG, LAG, Calling Station, Nit, Balanced, and Aggressive.
  - **20-Hand Rolling Opponent Modeling**: tracks public VPIP, PFR, shoves, and overbets, automatically widening call-down and trap ranges against shove-spam while decaying back to baseline if you tighten up.
  - **GTO MDF Floor & Line Reading**: defends blinds at sound frequencies and reads multi-street bet coherence on dry vs. wet boards.
  - **Restrained AI Table Quips**: zero-token frosted micro-bubbles (max 1–2 per hand) triggered only on meaningful moments — anti-exploit shove catches, value traps, big pots, and forced folds (toggleable in Settings).
- **Unified Career Stats, Bankroll Curve, Ledger & Hand Log** — One clean Apple-style sheet (accessible from both the Lobby and the de-cluttered in-game header) featuring 2×2 metric cards (Net P/L, Hands Played with *"while Agent working"* counter, Win Rate, Best Pot & Hand), a pure-SVG Apple-Stocks bankroll curve with `All Hands` / `While Agent Working` filter, live session Ledger, and Hand Action Log.
- **Seamless Auto-Save (`storage:own`)** — Your table state, career stats (rolling 100-hand history), settings, and session ledger persist automatically via `window.orca.storage` (with `localStorage` fallback in browser preview), so switching back to review an agent's work never loses your hand. No turn timer will auto-fold you while you're away.
- **Bilingual UI (English Default)** — Starts in English with an instant English / Chinese (`中文`) switcher in Settings, persisted across sessions.
- **Full Solo Poker Formats** — Standard Hold'em (52 cards) and Short Deck 6+ (36 cards), Tournament (rising blinds) and Cash (rebuys), Squid Game side mode, Rabbit Hunt, showdown 5-card highlights, sound effects toggle, and a built-in Poker Academy tutorial.

## Capabilities & Privacy

SideHoldem requests only three minimal Orca capabilities:

| Capability | Purpose |
| --- | --- |
| `storage:own` | Auto-save your solo table, settings, and language preference locally |
| `workspace:read` | React to active workspace switches for the agent status capsule |
| `agent:read` | Display live agent working / waiting / done states in the capsule |

No network access, no filesystem access, no shell execution, no analytics, and no telemetry.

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
