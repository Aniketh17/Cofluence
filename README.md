# CONFLUENCE

A private browser strategy game for 2–6 players on an island of hexes. Each turn every player has 30 seconds to place up to three orders (CONQUER, ATTACK, FORTIFY, REINFORCE) in secret; then all orders resolve at the same moment on the server. Home Bases can never be attacked, so nobody is eliminated.

> **Branch status (`redesign/hex-conquest`):** the game engine, multiplayer, the CORE campaign (the CORE opens to attack on turn 5, Hold 3 victory, Influence at the turn limit, recovery growth, leaving as a forfeit), secret missions, PACTs (Truce and Joint Strike), the 19 public events, a guided tutorial and a random map orientation per match are complete. The secret missions use the conditions approved on 2026-12-10 (H-28, [docs/MISSION_PROPOSAL.md](docs/MISSION_PROPOSAL.md)); no decisions are open. The live site still runs the original prototype (`prototype-v1`); nothing on this branch is deployed.

- No accounts and no installs. One player creates a room and the others join with a 6-character code or link.
- Built to run entirely on the **Cloudflare Workers Free plan** (Workers, static assets and SQLite-backed Durable Objects) at **$0**.
- Matches run 12, 16 or 20 turns, chosen by the host.

## Quick start

Requires Node 22.12+ (24 recommended).

```bash
npm install
npm run dev          # API on :8787 (wrangler) + web on :5173 (Vite), open http://localhost:5173
```

To try a match alone, open the room link in a second browser profile or a private window. Each tab holds its own seat. New players can start with the guided tutorial (`/tutorial`, or **Tutorial** on the home screen).

## Commands

| Command              | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`        | Local Worker + Durable Objects (wrangler) and the Vite dev server with hot reload                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run check`      | Typecheck (client, worker, tooling) + lint + unit/property tests + production build                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npm test`           | 215 tests: the 19 events (each effect, the deck, Blitz ties, Hold untouched by every event, random play under random events), the CORE campaign (closed before turn 5, earliest win turn 8 on every board and length), recovery, forfeit and troop budgets; secret missions (each one completed on every board, plus every approved condition and each "doesn't count" case) and PACTs; the tutorial lessons; map orientation; board geometry and fairness for every player count, every command and rejection, combat examples, joint strikes, the turn state machine, and fast-check properties (invariants, determinism, slot-order independence, no elimination) |
| `npm run e2e:server` | Starts a fast-clock Worker on :8788 (all phase timers ×0.08) for e2e                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run simulate`   | Test-only: 1800 scripted matches of the real engine (no bots in the game), written to docs/SIMULATION_REPORT.md (evidence, not a balance claim)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run e2e`        | 246 checks over real WebSockets against :8788, 2- to 6-player matches: privacy, locking, early resolution, deadline, exploits, reconnect, departure and forfeit, missions and PACTs, events (shared, never repeated, deck never sent), map orientation, results                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run qa:lab`     | Playwright screenshots of the Board Lab (`/lab`, dev server only) against :5173                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run deploy`     | Builds and deploys to `*.workers.dev` (see `docs/DEPLOYMENT.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

## Layout

```
src/domain/   pure, deterministic rules engine (no I/O): hex board and layouts (hex/), orders, resolution, turn flow (conquest/)
src/shared/   wire protocol (versioned, validated) and per-player view types
src/server/   Cloudflare Worker routes, RoomObject (one Durable Object per room), RegistryObject (codes + capacity)
src/client/   React app: screens, isometric hex map (map/), match screen (play/), tutorial (tutorial/), Board Lab (lab/, dev only), Gate Lab (gatelab/, dev only, `/gates`), synthesized sound
src/proto/    Contested Gates prototype (docs/GATE_REDESIGN.md); not used by the game
tests/        vitest + fast-check
scripts/      e2e, Board Lab screenshots
docs/         spec, decisions, architecture, test plan, deployment (prototype docs in docs/archive/)
reference/    the source design specification and visual reference
```

## Documentation

- [docs/SPEC.md](docs/SPEC.md): the canonical game rules
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit, and the privacy model
- [docs/DECISIONS.md](docs/DECISIONS.md): approved decisions, implementation choices and open questions
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md): what is tested and how
- [docs/EVENT_POOL.md](docs/EVENT_POOL.md): the 19 approved events, their exact effects and balance notes
- [docs/MISSION_PROPOSAL.md](docs/MISSION_PROPOSAL.md): the approved mission conditions, with each one's reasoning, difficulty and exploits
- [docs/SIMULATION_REPORT.md](docs/SIMULATION_REPORT.md): scripted-match evidence (not a balance claim)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): $0 deployment on Cloudflare Workers Free
