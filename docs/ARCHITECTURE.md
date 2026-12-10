# Architecture

## Overview

```
Browser (React SPA)  ──HTTPS──▶  Worker (src/server/worker.ts)
     │                              ├─ static assets (dist/, SPA fallback)
     │                              ├─ POST /api/rooms, GET /api/rooms/:code, POST /api/rooms/:code/join
     └──WebSocket /api/rooms/:code/ws──▶ RoomObject (one Durable Object per room code)
                                    └─ RegistryObject "global" (room codes, 12-seat global cap, lookup rate limits)
```

Everything runs on Cloudflare Workers Free: a single Worker that serves the static assets and the API, plus two SQLite-backed Durable Object classes. Nothing else is involved: no database, KV, queue or paid add-on.

## Layers

- **`src/domain/`** is the rules engine. It is pure and deterministic: the same board and orders always give the same result, whatever order players placed or locked them in (`src/domain/conquest/`). All randomness comes from the server: the seat shuffle and the map orientation are picked before the engine runs, and the mission deal and the event deck use a random source the server passes to `createGame`. Only this turn's event, and the next one during the turn report, ever leave the server. The CORE campaign lives in `game.ts` (`updateCore`, `seatStats`) and `targets.ts` (`eligibleGates` and `routeWithin`, Contested Gates): Hold is counted at each turn end and a CORE win ends the match after that turn's report. There is no turn limit: `end()` is reached only by a CORE win, a forfeit, a unanimous draw (`proposeDraw`, `voteDraw`) or everyone leaving. `g.log` keeps the match's key moments for the results timeline (I-43). `orders.ts` exports `sourceBudget`, the same per-source troop budget the server enforces, which the client shows in the order preview. Events live in `events.ts`: the 19 definitions, the deck dealt in cycles of 19 and extended on demand from the match seed (`extendDeck`, `dealCycle`), and the few numbers each event changes, which `targets.ts`, `orders.ts` and `resolve.ts` read from the start-of-turn board's `event` (I-31). `fight()` in `resolve.ts` is the one battle calculation, shared with the planner's preview. Secret missions live in `missions.ts` (deal, progress from each turn report, the one-time reward) and PACTs in `pacts.ts` (proposals, Truces, the Betrayal marker, Pincer partners from the seating ring, and `settleTurn` at §8 step 9); `game.ts` calls both from `resolveNow`. `advance()` is idempotent, which makes duplicate or late Durable Object alarms harmless. The engine has no I/O, so the tests and the server run the same code.
- **`src/shared/`** holds the versioned wire protocol (`v: 4`; v4 added the draw vote). `parseClientMessage` validates every field of every incoming message, and anything malformed is dropped. `view.ts` defines the per-player view types.
- **`src/server/`**
  - `RoomObject` keeps the whole room state as one JSON row in SQLite. It uses the hibernation WebSocket API (`acceptWebSocket`, and an auto-response to `ping` so heartbeats don't wake it) and a single alarm set to the earliest pending deadline: phase end, grace expiry, rematch end or idle expiry.
  - `RegistryObject` issues unique room codes, enforces the global seat cap atomically (seats held in a reconnection grace period still count), and rate-limits code guessing to 25 failed lookups per IP per 10 minutes.
- **`src/client/`** is a React 19 + motion app.
  - The match screen (`src/client/play/HexGame.tsx`, `hud.css`) is a full-viewport map with a floating HUD: a top bar, a command bar, and tabbed panels that dock beside the map on wide screens and slide over it on phones. `useHudInsets` measures the HUD so the map's Fit avoids it and panels sit above the command bar. The overtime label (turn 21 onwards, blocks of five) comes from `matchStage` in `src/domain/conquest/stage.ts`, a pure function of the turn number that no rule reads (H-39).
  - **Phones are landscape-only (H-40).** `OrientationGate` covers every screen with a "turn your phone sideways" card while a phone is held upright, keeping the app mounted (inert) underneath. `src/client/styles/phone.css` holds every landscape-phone layout under `(orientation: landscape) and (max-height: 500px)`, and `useAutoFit` (`src/client/lib/`) steps a `--fit` font scale down until a text box stops overflowing, so no screen scrolls.
  - **Materials (H-42).** `src/client/styles/materials.css` gives panels, buttons, the HUD and flags their stone, bronze and linen finishes. The photo and baked textures are in `public/textures/` (credits in its README).
  - **Zodiac flags (H-41).** `src/domain/constants.ts` defines the 12 signs (`ColorId`, `COLORS`) and `faction()`, which falls back safely for an unknown id; the glyphs are SVG paths in `src/client/components/emblems.ts`. `room.ts` moves a stored room's old colour ids to free signs when it loads.
  - The board is a hand-built isometric hex map in SVG (`src/client/map/`): tiles, cliffs, buildings and flags are drawn in code (`HexMap.tsx`, `TileArt.tsx`) and filled with tiled texture patterns, and every animation stops under reduced motion. It opens on Fit and remembers the player's camera per room in sessionStorage (`cameraKey`, I-44).
  - The results screen (`src/client/screens/Results.tsx`) explains how the match ended from the engine's results and timeline (`describeTimeline`). Each match is drawn in one of 12 orientations chosen by the server (`orientLayout`, I-28); only the drawing changes.
  - The tutorial (`src/client/tutorial/`) runs fixed lessons through the same engine, entirely in the browser; it never talks to the server.
  - The Board Lab (`src/client/lab/`) is loaded only by the dev server.
  - Sound is synthesized with Web Audio, so there are no audio files.
  - `useRoom` owns the socket: it authenticates first, sends a heartbeat every 20 s, reconnects with backoff, and queues commands while offline.

## Privacy model

- **Tokens.** Joining returns a random 256-bit token. The server stores only its SHA-256 hash. The token travels in the first WebSocket message, never in a URL, so it never appears in logs or browser history. The client keeps it in `localStorage` for that room only.
- **Views.** The server builds a separate view for each player. A player's orders, secret mission, PACT proposals and accepted Pincers appear only in their own view (`match.me`); which mission a rival holds, and whether they completed it, is left out until the results. Everyone sees who has locked, but never what anyone ordered; after resolution everyone sees the same turn report. `scripts/e2e.ts` checks all of this against a live server.
- **Data lifetime.** There is no persistent match history. Results live in memory until the room moves on, a rematch deletes all match data, and a closing room runs `deleteAll()` on its storage. Nothing logs credentials or unrevealed orders.
- **Origin checks.** Every state-changing request is checked for same origin.

## Timing

The server owns the clock. Each phase has a deadline. Clients sync an offset from `serverNow` in each state message and draw countdowns locally. `TIME_SCALE` (a Worker var, default `1`) scales every phase, which lets the e2e test run whole matches in seconds.

Planning lasts 60 s (H-44). The server applies any deadline that has passed before it reads a message, and `order` and `lock` carry their turn number, so a late or stale order is refused (I-55).

## Client state during planning

Each browser keeps its own selection: the chosen command, source, target, troop count and active slot. This state lives only in the match screen's component state. It resets only when the turn number or phase changes, never because a broadcast arrived (I-54). The slots always show the player's orders as the server stored them (`view.match.me.orders`), and the server stores orders per seat. Nobody else's orders are ever sent to a client.

## Audio and the 3D board

Audio is synthesised in the browser; see `docs/AUDIO.md`. The 3D board, its quality tiers and how it loads are described in `docs/BOARD_3D.md`.

## Reconnection

If a socket drops, the seat is held for 2 minutes (`GRACE_MS`) and the player is shown as disconnected. If they reconnect with their stored token, the same seat is restored with full state. After the grace period, the player departs, using the same rules as Leave: it is a forfeit (SPEC §13.1). Their land turns neutral, their Home Base becomes an abandoned landmark, they rank last and cannot rejoin that match; if one active player is left, that player wins by forfeit. The grace period, like every timer, is multiplied by `TIME_SCALE` (1 in production, 0.08 on the e2e server).
