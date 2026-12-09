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

- **`src/domain/`** is the rules engine. It is pure and deterministic: the same board and orders always give the same result, whatever order players placed or locked them in (`src/domain/conquest/`). The only randomness, the seat shuffle at match start, happens in the server before the engine runs. The CORE campaign lives in `game.ts` (`updateCore`, `holdsChain`, `standings`): Hold is counted at each turn end and a CORE win ends the match after that turn's report. `orders.ts` exports `sourceBudget`, the same per-source troop budget the server enforces, which the client shows in the order preview. `advance()` is idempotent, which makes duplicate or late Durable Object alarms harmless. The engine has no I/O, so the tests and the server run the same code.
- **`src/shared/`** holds the versioned wire protocol (`v: 2`). `parseClientMessage` validates every field of every incoming message, and anything malformed is dropped. `view.ts` defines the per-player view types.
- **`src/server/`**
  - `RoomObject` keeps the whole room state as one JSON row in SQLite. It uses the hibernation WebSocket API (`acceptWebSocket`, and an auto-response to `ping` so heartbeats don't wake it) and a single alarm set to the earliest pending deadline: phase end, grace expiry, rematch end or idle expiry.
  - `RegistryObject` issues unique room codes, enforces the global seat cap atomically (seats held in a reconnection grace period still count), and rate-limits code guessing to 25 failed lookups per IP per 10 minutes.
- **`src/client/`** is a React 19 + motion app.
  - The board is a hand-built isometric hex map in SVG (`src/client/map/`).
  - Sound is synthesized with Web Audio, so there are no audio files.
  - `useRoom` owns the socket: it authenticates first, sends a heartbeat every 20 s, reconnects with backoff, and queues commands while offline.

## Privacy model

- **Tokens.** Joining returns a random 256-bit token. The server stores only its SHA-256 hash. The token travels in the first WebSocket message, never in a URL, so it never appears in logs or browser history. The client keeps it in `localStorage` for that room only.
- **Views.** The server builds a separate view for each player. A player's orders appear only in their own view (`match.me`). Everyone sees who has locked, but never what anyone ordered; after resolution everyone sees the same turn report. `scripts/e2e.ts` checks all of this against a live server.
- **Data lifetime.** There is no persistent match history. Results live in memory until the room moves on, a rematch deletes all match data, and a closing room runs `deleteAll()` on its storage. Nothing logs credentials or unrevealed orders.
- **Origin checks.** Every state-changing request is checked for same origin.

## Timing

The server owns the clock. Each phase has a deadline. Clients sync an offset from `serverNow` in each state message and draw countdowns locally. `TIME_SCALE` (a Worker var, default `1`) scales every phase, which lets the e2e test run whole matches in seconds.

## Reconnection

If a socket drops, the seat is held for 2 minutes (`GRACE_MS`) and the player is shown as disconnected. If they reconnect with their stored token, the same seat is restored with full state. After the grace period, the player departs, using the same rules as Leave: it is a forfeit (SPEC §13.1). Their land turns neutral, their Home Base becomes an abandoned landmark, they rank last and cannot rejoin that match; if one active player is left, that player wins by forfeit. The grace period, like every timer, is multiplied by `TIME_SCALE` (1 in production, 0.08 on the e2e server).
