# CONFLUENCE

A private browser strategy game for 2–6 players on an island of hexes. Each turn every player has 30 seconds to place up to three orders (CONQUER, ATTACK, FORTIFY, REINFORCE) in secret; then all orders resolve at the same moment on the server. Home Bases can never be attacked, so nobody is eliminated.

> **Branch status (`redesign/hex-conquest`):** feature-complete under the Final Gameplay and Experience Lock (2026-12-10). The CORE is the only way to win: capture a rival's Gate, qualify with 9 territories and an unbroken route from your Home Base, storm the CORE from turn 5 and hold it for 3 turn-ends. There is no turn limit and no Influence; a match otherwise ends by forfeit, a unanimous draw, or everyone leaving. Secret missions (+3 troops), Pincer and Truce PACTs, 19 events in cycles, a guided tutorial and a full-screen, landscape-first HUD are complete. The live site still runs the original prototype (`prototype-v1`); nothing on this branch is pushed or deployed.

- No accounts and no installs. One player creates a room and the others join with a 6-character code or link.
- Built to run entirely on the **Cloudflare Workers Free plan** (Workers, static assets and SQLite-backed Durable Objects) at **$0**.
- No turn limit: a match lasts until someone wins the CORE, everyone else forfeits, or every player agrees a draw.
- Plays on desktop and on phones (landscape-first, with a fullscreen button).

## Quick start

Requires Node 22.12+ (24 recommended).

```bash
npm install
npm run dev          # API on :8787 (wrangler) + web on :5173 (Vite), open http://localhost:5173
```

To try a match alone, open the room link in a second browser profile or a private window. Each tab holds its own seat. New players can start with the guided tutorial (`/tutorial`, or **Tutorial** on the home screen).

## Commands

| Command              | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`        | Local Worker + Durable Objects (wrangler) and the Vite dev server with hot reload                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run check`      | Typecheck (client, worker, tooling) + lint + unit/property tests + production build                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `npm test`           | 379 tests: the CORE-only victory with no turn limit (no winner after 50 turns without a CORE; a CORE taken on turn 30 wins on turn 33), unanimous draws (accept, decline, expiry, cooldown), forfeit and abandonment for 2–6 players, the Contested Gates and Pincer rules, event cycles (no repeats within a cycle or across a boundary, deterministic), mission and Pincer troop caps, missions on every board, the tutorial, board geometry and fairness, combat, and fast-check properties (invariants, determinism, slot-order independence, no elimination) |
| `npm run e2e:server` | Starts a fast-clock Worker on :8788 (all phase timers ×0.08) for e2e                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `npm run simulate`   | Test-only: 600 scripted matches of the real engine (no bots in the game), stopped at turn 60, written to docs/SIMULATION_REPORT.md (evidence, not a balance claim)                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run e2e`        | 285 checks over real WebSockets against :8788, a match for each of 2–6 players: privacy, locking, early resolution, deadline, exploits, reconnect, departure and forfeit, draw votes (rejected with cooldown, then unanimous past turn 20), missions and PACTs, event cycles (shared, deck never sent), results                                                                                                                                                                                                                                                   |
| `npm run qa:lab`     | Playwright screenshots of the Board Lab (`/lab`, dev server only) against :5173                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `npm run deploy`     | Builds and deploys to `*.workers.dev` (see `docs/DEPLOYMENT.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Layout

```
src/domain/   pure, deterministic rules engine (no I/O): hex board and layouts (hex/), orders, resolution, turn flow (conquest/)
src/shared/   wire protocol (versioned, validated) and per-player view types
src/server/   Cloudflare Worker routes, RoomObject (one Durable Object per room), RegistryObject (codes + capacity)
src/client/   React app: screens, isometric hex map (map/), match screen (play/), tutorial (tutorial/), Board Lab (lab/, dev only), Gate Lab (gatelab/, dev only, `/gates`), synthesized sound
src/proto/    Contested Gates prototype (docs/GATE_REDESIGN.md); the rules now live in src/domain/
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
- [docs/GATE_REDESIGN.md](docs/GATE_REDESIGN.md): the Contested Gates and Pincer rules, boards and examples
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): $0 deployment on Cloudflare Workers Free, release and rollback
- [docs/DELIVERY_REPORT.md](docs/DELIVERY_REPORT.md): what was delivered, test results and known issues
