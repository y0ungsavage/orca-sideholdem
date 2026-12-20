# SideHoldem

**Zero-server, open-source P2P Texas Hold'em that lives right in your browser's side panel.**

`Manifest V3` · `React 18` · `TypeScript (Strict Mode)` · `Vite` · `Tailwind CSS` · `Zustand` · `WebRTC P2P` · `Vitest`

> ### Play-money points only — purely for fun, zero real money involved.
>
> Every chip on the table is a virtual point. SideHoldem has **no deposits, withdrawals, purchases, or cash-out** of any kind, and the points you win are worth exactly nothing in the real world. Think of it as a cozy card table for learning, tinkering, and friendly games.

<p align="center">
  <img src="./docs/showcase.gif" alt="SideHoldem v0.6.5 live side-panel gameplay showcase — all-in Run It Twice negotiation, best-5 winning hand highlights, and 3D chip flights" width="760" /><br />
  <sub><b>Live side-panel gameplay — all-in Run It Twice negotiation, best-5 winning hand highlights, and 3D chip flights</b></sub>
</p>

---

## Highlights

### Zero-Server Side-Panel Poker
Runs right in the **Chrome & Edge Side Panel** at a tidy `360px–420px`, so your poker table sits beside whatever else you're doing. No backend, no tracking, no ads — just you, the felt, and a few friends if you feel like it.

### Classic Felt & Tactile Polish
Apple-minimalist meets micro-pixel in the main menu, complete with a looping pixel-card waterfall. On the table you get a deep-emerald oval felt, classic **3D SVG casino clay chips** with directional push-out animation, **All-in hover sparks** and a table shockwave VFX, a **zero-spoiler all-in runout reveal mask** (keeping payouts and bust-outs hidden until the River finishes flipping), **best-5 winning card golden highlights** (dimming non-participating cards, with full multi-winner split/side-pot union), winning **hand-rank badges** across both single and dual boards, **3D pot-award chip flights** soaring to the winners, crisp **elimination VFX**, and a champion **trophy jump with green confetti** when you take down a tournament.

### Standard & Short Deck 6+
- **Standard Hold'em** — full 52-card deck, 5–9 players.
- **Short Deck 6+** — 36-card deck with 2–5 removed, 3–9 players, `A-6-7-8-9` counts as a straight, and `Flush > Full House`.

### Deep-Stack Tournament, Cash & Squid Game
- **Tournaments** — 100BB / 200BB / 250BB deep stacks with blind escalation every 10 hands and freezeout-style elimination until one champion remains.
- **Cash tables** — no blind increases, and Rebuy lets broke players top up between hands.
- **Squid Game (Stand-Up)** — optional mode where winning the main pot earns a safety spot; the last player without one pays `2×BB` to each safe player.
- **Run It Twice** — live all-in popup negotiation whenever players are all-in before the River (unanimous agreement required; 10s countdown in P2P defaulting to once; background AI negotiation in solo/mixed tables), a dimmed shared prefix on Board 2, and staged per-board winner reveals that settle cleanly to the last point.

### 8 Legendary Shark AI Pros
Pick a table and you might run into **Phil Ivey**, **Tom Dwan**, **Daniel Negreanu**, **Phil Hellmuth**, **Doyle Brunson**, **Patrik Antonius**, **Fedor Holz**, or **Stu Ungar**. They play position-aware poker with Monte Carlo equity, pot odds, C-Bets, and semi-bluffs — all decided in **under 1.5ms**, with zero card peeking.

### PokerNow-Grade Table Comforts
- **Pure Web Audio sounds** — deal, check knock, chip clink, and turn chime, all synthesized on the fly with a mute toggle.
- **Hand Log & net-zero Session Ledger** — a crisp glass drawer with the full action history, table-wide net-zero accounting, and one-click copy.
- **Pre-Action** — queue `Auto Check/Fold` or `Auto Call` when it isn't your turn.
- **Manual `Next Hand` progression** — review every showdown, best-5 highlight, and hand log at your own pace before dealing the next hand.
- **P2P-only 25s turn countdown** — keeps online games moving; single-player stays relaxed with no timer.
- **Show / Muck & Rabbit Hunt** — `Show Cards` is P2P-only so you can flash a bluff to friends while keeping solo tables clean, and `Rabbit Hunt` lets you peek at the runout you never got to see.
- **Quick seat emote bubbles (P2P)** — six friendly one-tap emotes with a short cooldown for online rooms, keeping solo tables distraction-free.
- **Hover-peek Hand Rankings** — a translucent cheat sheet that flips automatically for Short Deck 6+.

### 3-Stage Interactive Poker Academy (V6.1)
Learn without leaving the lobby: a clean **hand-rankings refresher**, a **4-question lightning quiz** with golden best-five highlights, and **3 progressive practice lessons** featuring a live hand-strength badge and gentle, error-correcting coaching.

### Peer-to-Peer Multiplayer
Powered by **`trystero/nostr`** over WebRTC. Share a **4-character room code**, let the host-authoritative engine deal and settle everything, and rest easy thanks to per-peer anti-peek hole-card redaction. The MV3 extension asks for only two permissions: `sidePanel` and `storage`.

---

## Quick Start

### Option 1 (Recommended): 30-Second Install — No Node.js Needed!

1. Download the latest `side-holdem-v*.zip` from [GitHub Releases](https://github.com/y0ungsavage/side-holdem/releases/latest) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode** (top right).
3. Click **Load unpacked**, select the unzipped folder, and click the **SideHoldem** icon in your toolbar to deal!

### Option 2: Build from Source (For Developers)

**You'll need:** Node.js 18+ (current LTS recommended), npm, and Chrome or Edge with Side Panel support.

```bash
git clone https://github.com/y0ungsavage/side-holdem.git
cd side-holdem
npm install
npm run build
```

Then load the extension:

1. Open `chrome://extensions` or `edge://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder in the project root.
4. Click the SideHoldem icon in the toolbar (or pick it from the side-panel list) and the table slides right in.

> `dist/` is a build artifact and is gitignored, so run `npm run build` again after pulling changes, then refresh the extension.

### Your First Hand
Enter a nickname, choose your table size and blind preset, then pick how you want to play:

| Mode | What it does |
| --- | --- |
| **Play vs AI** | Fully offline table — empty seats are filled by the shark roster, with zero network traffic. |
| **Create Room** | Generates a 4-character room code; the host runs the authoritative game and can fill empty seats with AI until friends join. |
| **Join Room** | Enter a 4-character room code. If a hand is in progress, you'll queue up and take a seat before the next one starts. |

**Stakes & formats**

- **Format** — Tournament (deep stacks, blinds up every 10 hands, last one standing) or Cash Table (no blind increases, Rebuy between hands).
- **Deck** — Standard (52 cards, 5–9 players) or Short Deck 6+ (36 cards, 3–9 players).
- **Blind presets** — `10/20` with 5,000 points (250BB), `25/50` with 10,000 points (200BB), or `50/100` with 25,000 points (250BB).
- **Bets** — Fold, Check, Call, Bet, Raise, and All-in, with quick sizing to min, half-pot, pot, or all-in, plus a slider that snaps to the small blind.
- **Room codes** — 4 characters drawn from uppercase letters and digits, with easily confused symbols left out, and always entered in uppercase for you.

---

## Architecture & Directory Structure

```text
side-holdem/
├── docs/                      # Cinematic showcase GIF (showcase.gif)
├── public/
│   ├── manifest.json          # MV3 manifest — sidePanel + storage only
│   ├── background.js          # Tiny service worker: toolbar click opens the side panel
│   └── icons/                 # 16, 48, 128 px extension icons
├── src/
│   ├── engine/                # Pure TypeScript poker engine (no UI / DOM / Chrome / network)
│   │   ├── bot.ts             # 8 shark personas: equity, pot odds, C-Bets, semi-bluffs
│   │   ├── botProfiles.ts     # Legendary shark AI roster and play-style parameters
│   │   ├── deck.ts            # Standard 52-card and Short Deck 6+ 36-card decks
│   │   ├── evaluator.ts       # Hand evaluation, best-5 card extraction, and equity estimation
│   │   ├── game.ts            # Immutable state machine: hands, streets, RIT, showdowns, blinds, rebuys
│   │   ├── pots.ts            # Main pot, side pots, and payout distribution
│   │   ├── types.ts           # Engine types
│   │   └── __tests__/         # 5 suites: game, bot, all-in-actions, bestFiveHighlight, heads-up-blinds
│   ├── lib/                   # Shared UI helpers and persistence
│   │   ├── handRankLabels.ts  # Unified Chinese hand-rank labels and compact winner summaries
│   │   ├── phaseLabels.ts     # Street and phase display labels
│   │   └── storage.ts         # chrome.storage.local wrapper with localStorage fallback
│   ├── network/               # P2P transport and protocol
│   │   ├── p2p.ts             # trystero/nostr rooms and 4-character room codes
│   │   ├── protocol.ts        # Wire-format validation and per-viewer state redaction
│   │   └── __tests__/         # 2 suites: p2p, protocol
│   ├── store/
│   │   ├── useTableStore.ts   # Zustand store: formats, rooms, RIT timers, AI scheduling
│   │   └── __tests__/         # 2 suites: useTableStore, autoNextHand
│   ├── audio/
│   │   ├── soundEngine.ts     # Pure Web Audio synthesis, zero audio files
│   │   └── __tests__/         # 1 suite: soundEngine
│   ├── components/            # Lobby, table, chips, cards, VFX, choreography, academy, drawers, emotes
│   │   └── __tests__/         # 10 suites: ActionBar, choreography, dealing, elimination, RIT, showdown, tutorial
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html                 # Side-panel entry (loads only the bundled ES module)
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
└── README.md
```

### Pure TypeScript Engine
`src/engine/` is deliberately decoupled: it imports only sibling engine modules — never React, DOM, Chrome APIs, Zustand, or network code. That keeps it runnable in Node, the browser, and tests alike.

- **Immutable state machine** — actions return fresh state, never mutate inputs, and treat all points as safe non-negative integers with conservation checks.
- **Side pots & short-stack all-ins** — main and side pots are computed from each player's total commitment, with TDA Rule 47/49-style handling so an incomplete all-in doesn't reopen betting unless a full raise occurred.
- **Short Deck 6+ rules** — the evaluator switches straight and hand-ranking rules to match the 36-card game.

### Host-Authoritative P2P
The host (or local single-player engine) is the only peer holding the full game state, including the deck. Guests send action requests; the host validates and applies them, then sends each peer a tailored snapshot via `sanitizeStateForPlayer`. The deck is always stripped, opponents' hole cards stay hidden until a genuine showdown, and guests lock onto the host's peer ID. If a player disconnects mid-hand, an AI takes over the seat so the game never stalls.

---

## Development & Testing

```bash
npm run dev        # Vite dev server for previewing the side-panel UI
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm test           # Run all Vitest unit tests
npm run build      # Build the production extension into dist/
```

- **202/202 Vitest tests passing across 20 files**, covering engine rules, side pots, short-stack all-ins, Short Deck 6+, Squid Game settlement, Run It Twice negotiation & countdowns, best-5 winning card highlights, Chinese hand-rank labels, zero-spoiler runout choreography, 3D pot-award chip flights, elimination VFX, blind escalation, AI decisions, the academy script, protocol validation, state redaction, rooms, audio, and store flows.
- `npm run test:watch` keeps Vitest in watch mode, and `npm run preview` serves the production build locally.
- Browser-extension APIs like `chrome.sidePanel` and `chrome.storage.local` need a real extension context: build and refresh `dist/` in `chrome://extensions` or `edge://extensions` when testing those. In plain `npm run dev`, storage gracefully falls back to `localStorage`.
- Before opening a PR, please run `npm run typecheck` and `npm test`, and make sure `git diff --name-only` contains no build artifacts.

---

## Disclaimer & Contributing

### Friendly Disclaimer
SideHoldem is a **play-money card game built for fun and learning**. Points are virtual, cannot be exchanged for money or goods, and there is no way to buy or cash out. Please don't use it for real-money gambling or anything unlawful. The project is provided "as is", without warranties of any kind, and you use it at your own risk.

A quick privacy note: the game only handles your nickname and public room code, so please don't put real names or contact details in your nickname.

### Permissions & Privacy
The extension asks for just `sidePanel` and `storage` — no tabs, host permissions, cookies, content scripts, analytics, ads, or remote code. Single-player is completely local. In P2P mode, public Nostr relays are used only to exchange WebRTC signaling; handshakes finish over peer-to-peer data channels and no game data touches our own server (because there isn't one).

### Contributing
Friends of the felt are welcome! Issues and pull requests are encouraged, whether it's a rules edge case, a UI polish pass, or a docs fix.

1. Fork the repo and create a feature branch.
2. Keep `src/engine/` free of UI, DOM, Chrome, and network dependencies.
3. Keep the MV3 permission list minimal — no new permissions, remote scripts, or tracking.
4. Make sure `npm run typecheck` and `npm test` pass.
5. Describe your change clearly and open a pull request.

There is no standalone LICENSE file in the repository yet, so please check with the maintainers via an issue before redistributing or using the project commercially. Above all, let's keep SideHoldem a friendly, play-money-only project. Have fun at the tables!
