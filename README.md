# CONFLUENCE

A private browser strategy game for 2–6 players on an island of hexes. Each turn every player has 30 seconds to place up to three orders (CONQUER, ATTACK, FORTIFY, REINFORCE) in secret; then all orders resolve at the same moment on the server. Home Bases can never be attacked, so nobody is eliminated.

> **Branch status (`redesign/hex-conquest`):** the game engine, multiplayer and the CORE campaign (qualification, Gate assault, Hold 3 victory, Influence at the turn limit, recovery growth, leaving as a forfeit) are complete. PACTs, secret missions and events are specified in [docs/SPEC.md](docs/SPEC.md) and wait on the open decisions in [docs/DECISIONS.md](docs/DECISIONS.md). The live site still runs the original prototype (`prototype-v1`); nothing on this branch is deployed.

- No accounts and no installs. One player creates a room and the others join with a 6-character code or link.
- Built to run entirely on the **Cloudflare Workers Free plan** (Workers, static assets and SQLite-backed Durable Objects) at **$0**.
- Matches run 12, 16 or 20 turns, chosen by the host.

## Quick start

Requires Node 22.12+ (24 recommended).

```bash
npm install
npm run dev          # API on :8787 (wrangler) + web on :5173 (Vite), open http://localhost:5173
```

To try a match alone, open the room link in a second browser profile or a private window. Each tab holds its own seat.

## Commands

| Command              | What it does                                                                                                                                                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`        | Local Worker + Durable Objects (wrangler) and the Vite dev server with hot reload                                                                                                                                                                                                                             |
| `npm run check`      | Typecheck (client, worker, tooling) + lint + unit/property tests + production build                                                                                                                                                                                                                           |
| `npm test`           | 119 tests: the CORE campaign, recovery, forfeit and troop budgets, plus board geometry and fairness for every player count, every command and rejection, combat examples, joint strikes, the turn state machine, and fast-check properties (invariants, determinism, slot-order independence, no elimination) |
| `npm run e2e:server` | Starts a fast-clock Worker on :8788 (all phase timers ×0.08) for e2e                                                                                                                                                                                                                                          |
| `npm run simulate`   | Test-only: 600 scripted matches of the real engine, written to docs/SIMULATION_REPORT.md (evidence, not a balance claim)                                                                                                                                                                                      |
| `npm run e2e`        | Full 2- to 6-player matches over real WebSockets against :8788: privacy, locking, early resolution, deadline, exploits, reconnect, departure, results                                                                                                                                                         |
| `npm run qa:lab`     | Playwright screenshots of the Board Lab (`/lab`) against :5173                                                                                                                                                                                                                                                |
| `npm run deploy`     | Builds and deploys to `*.workers.dev` (see `docs/DEPLOYMENT.md`)                                                                                                                                                                                                                                              |

## Layout

```
src/domain/   pure, deterministic rules engine (no I/O): hex board and layouts (hex/), orders, resolution, turn flow (conquest/)
src/shared/   wire protocol (versioned, validated) and per-player view types
src/server/   Cloudflare Worker routes, RoomObject (one Durable Object per room), RegistryObject (codes + capacity)
src/client/   React app: screens, isometric hex map (map/), match screen (play/), Board Lab (lab/), synthesized sound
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
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): $0 deployment on Cloudflare Workers Free
