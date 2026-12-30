# BLOOD 2048

**[Play Live at blood-2048.cloud.run](https://blood-2048.cloud.run)**

A tactile 2048 web game powered by a **28 KB zero-import [Blood](https://blood-lang.org/) WebAssembly engine** (complete with a **0.22 ms** 2-ply expectimax AI hint solver), **Material 3 Expressive** spring physics, **Global + Country leaderboards**, and **9:16 Story Share Cards**.

> **Note:** This is a personal exploration project built to try out new tech — specifically [Anomaly's Blood programming language](https://github.com/anomalyco/blood), freestanding WebAssembly, Material 3 Expressive motion physics, [Impeccable](https://github.com/pbakaus/impeccable), and Firebase/Cloud Run.

---

## Why Blood? (Measured in This Repo)

[Blood](https://blood-lang.org/) ([`anomalyco/blood`](https://github.com/anomalyco/blood)) is a memory-safe, no-GC systems language that compiles to native binaries and compact WebAssembly. Every game rule, move preview, deterministic Daily seed, undo snapshot, and AI hint in Blood 2048 runs directly in compiled Blood WASM (`src/game.blood` → `web/game2048.wasm`):

- **Tiny, freestanding WebAssembly**: The entire 2048 engine + deterministic PRNG + 16-step undo ring buffer + move-preview engine + 2-ply expectimax AI solver compiles with `--emit cdylib --target wasm32-unknown-unknown --opt z` to **`28.3 KB` raw / `~10.1 KB` gzipped** with **`0` host imports** (no WASI, no libc, no runtime glue).
- **Sub-millisecond AI lookahead**: `game_hint` runs a pure `i64` integer 2-ply expectimax search directly in Blood WASM in **~0.22 ms average** (`p95 = 0.36 ms`), averaging `17,195` points and reaching `2048` in automated testing.
- **Zero `unsafe`, zero GC, zero lifetime annotations**: Persistent state crosses the WASM boundary via Blood's `std.hot` opaque `u64` handles (no mutable globals, no GC pauses).
- **Built-in verification & overflow safety**: **20/20** passing Blood unit & property tests (`blood test`), **`0`** `blood lint` findings, and default integer overflow trapping (`@overflow(wrap)` scoped explicitly to the PRNG mixer).
- **No JS game-logic fallback**: If `web/game2048.wasm` fails to load, the game refuses to fake it and displays a copyable diagnostic error screen.

---

## Features

### Gameplay & Modes
- **Classic & Daily Challenge**:
  - **Classic**: Fresh random board every run for chasing your all-time personal best.
  - **Daily**: Deterministic UTC-date seed (`YYYYMMDD`) inside Blood WASM so everyone worldwide plays the exact same starting board and tile sequence.
  - **Dual independent WASM handles**: Peeking at Daily never wipes an in-progress Classic board or mixes Best scores.
- **Blood WASM Smart Hint (`H`)**: Illuminates Blood WASM's recommended next move directly on the board with landing ghosts and a crimson merge badge.
- **16-Step Undo (`U` / `Ctrl+Z`)**: Restores exact board state, score, move count, RNG state, and streak history; play endlessly past `2048` (`4096+`).

### Anomaly Blood × Material 3 Expressive UI & Motion
- **Dark Blood & Light Blood Themes**: Styled after [blood-lang.org](https://blood-lang.org/) with self-hosted `Anton` + `IBM Plex Mono` fonts, the Blood droplet emblem, and WCAG AA contrast across every tile (`2`–`4096+`).
- **Material 3 Expressive Spring Physics**: Unified press-hold, mouse drag, touch swipe, and keyboard hold-to-preview — floating tile lift with directional neutral shadows, corner-radius morphing, velocity-coupled tilt, Blood-WASM landing targets, blocked-wall rubber-band resistance, tier-scaled shockwaves, neighbor tile jostle, and crimson droplet splashes (`prefers-reduced-motion` safe).
- **Procedural Web Audio & Haptics (`M`)**: Zero-asset synthesized D-major pentatonic merge chimes pitched to tile tier & combo streak, arterial sub-bass thump on `64+`, brass shimmer on `512+`, mechanical slide whoosh, and a built-in dynamics limiter.
- **Adaptive Material 3 Layout**: Zero-scroll two-pane layout on desktop (`Tiles | Ranks | Badges` supporting panel), centered hero layout on tablet, and thumb-zone mobile layout with a floating M3 pill toolbar.

### Social, Leaderboards & Sharing
- **Global + Country Leaderboards**: Optional Google Sign-In (zero login wall — play immediately without an account), **automatic best-score sync** when signed in, 43-country picker, **`PURE`** badge for 0-undo / 0-hint runs, and independently audited Firestore Security Rules (`firestore.rules`) enforcing 16-cell power-of-2 board, score, move, timestamp, and UTC date invariants.
- **9:16 Story Share Cards (`1080×1920` PNG)**: Spotify Wrapped-style poster rendered on HTML5 Canvas with Dark/Light Blood card toggle, playstyle archetype (*Arterial Sovereign*, *Blood Rush*, *Iron Nerve*, *Surgical Precision*, etc.), country/global rank pill, rendered 4×4 board, stats, badges, native mobile Share Sheet, and Wordle-style text copy.
- **6 Unlockable Achievements**, live **Combo Streak** stamps (`2×`, `3×`…), and non-blocking **Milestone Toasts**.

---

## Architecture

| Layer | Files | Role |
|---|---|---|
| **Blood WASM Engine** | `src/game.blood`, `package.blood`, `web/game2048.wasm` | 100% of 2048 rules, PRNG, 16-step undo, move previews, and 2-ply AI hint (`20` exported functions, `0` imports). |
| **WASM Bridge & UI** | `web/wasm-bridge.js`, `web/index.html`, `web/styles.css`, `web/app.js`, `web/motion.js`, `web/sound.js`, `web/story-card.js` | Material 3 Expressive adaptive UI, `rAF` spring physics, Web Audio synth, and 9:16 PNG Story Card renderer. |
| **Hosting & Social** | `server.mjs`, `web/firebase-social.js`, `firestore.rules`, `firebase-blueprint.json` | Zero-dependency Node.js static server for Cloud Run + optional Firebase Auth & Firestore Enterprise leaderboards. |

---

## Local Development

### Run Locally (Game Works Out of the Box)
Requires Node.js 22+ (no `npm install` needed):

```bash
node server.mjs
# Open http://localhost:8080
```

### Rebuild & Test the Blood WASM Engine
Install [Blood](https://blood-lang.org/) (`blood 0.0.26+`) and `wasm-ld` (`lld`), then run:

```bash
blood check
blood test
blood lint
blood build blood_2048.game_root \
  --emit cdylib \
  --target wasm32-unknown-unknown \
  --opt z \
  -o web/game2048.wasm
```

### Optional: Enable Your Own Firebase Leaderboards
The game, Daily mode, Smart Hint, Achievements, and Story Cards all work locally without Firebase. To wire up your own Google Sign-In & Firestore leaderboards:

1. Copy `web/firebase-config.example.json` to `web/firebase-config.json` and fill in your Firebase Web App config and Firestore database ID.
2. Deploy `firestore.rules` to your Firestore database and authorize your domain in Firebase Auth (Google Sign-In).

---

## Built With Google Antigravity

This project was built end-to-end using **[Google Antigravity (AGY)](https://antigravity.google)** in **Swarm mode (`/swarm`)**:

- **Workflow Mode**: **Swarm (`/swarm`)** — parallel multi-agent orchestration where a coordinator splits work across specialized workers collaborating over a shared message board (Blood WASM engine, procedural Web Audio, Material 3 Expressive motion research, UI design, Impeccable critique/redesign, adversarial security audit, and independent Playwright verification).
- **Models Used**:
  - **Coordinator**: **Gemini Neon (Medium)** (`gemini-4-neon-medium`)
  - **Swarm Workers**: **Gemini Helium (High)** (`gemini-helium-high`) — with **Gemini Neon (Medium)** temporarily stepping in during the security & UX hardening wave when Helium hit its quota limit, before returning to **Gemini Helium (High)** for the final Impeccable redesign and auto-sync pass.

---

## Links & Credits
- **Play Live**: [blood-2048.cloud.run](https://blood-2048.cloud.run)
- **Blood Programming Language**: [blood-lang.org](https://blood-lang.org/) · [github.com/anomalyco/blood](https://github.com/anomalyco/blood)
- **Built With**: [Google Antigravity (AGY)](https://antigravity.google)
- **License**: [MIT](./LICENSE)
