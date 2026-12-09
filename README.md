# CONFLUENCE

A private browser strategy game for 2–8 players. Each round, factions spread Presence across nine floating facilities in the Shattered World, make public PACTs, choose one secret action, and then watch every action resolve at once. Control nodes to earn Influence, complete your secret mission for a bonus, and light the Confluence Beacon to win early.

- No accounts and no installs. One player creates a room and the others join with a 6-character code or link.
- Built to run entirely on the **Cloudflare Workers Free plan** (Workers, static assets and SQLite-backed Durable Objects) at **$0**.
- Matches run 5, 7 or 9 rounds and take about 6–10 minutes.

## Quick start

Requires Node 22.12+ (24 recommended).

```bash
npm install
npm run dev          # API on :8787 (wrangler) + web on :5173 (Vite), open http://localhost:5173
```

To try a match alone, open the room link in a second browser profile or a private window. Each tab holds its own seat.

## Commands

| Command              | What it does                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `npm run dev`        | Local Worker + Durable Objects (wrangler) and the Vite dev server with hot reload        |
| `npm run check`      | Typecheck (client, worker, tooling) + lint + unit/property tests + production build      |
| `npm test`           | 38 domain tests, including fast-check property tests (token conservation, caps, replay)  |
| `npm run simulate`   | Plays 8,400 bot matches and writes `docs/SIMULATION_REPORT.md`                           |
| `npm run e2e:server` | Starts a fast-clock Worker on :8788 (all phase timers ×0.08) for e2e                     |
| `npm run e2e`        | Full multiplayer matches over real WebSockets against :8788                              |
| `npm run qa:visual`  | Three Playwright browsers play a match against :5173 and screenshot each phase to `.qa/` |
| `npm run deploy`     | Builds and deploys to `*.workers.dev` (see `docs/DEPLOYMENT.md`)                         |

## Layout

```
src/domain/   pure, deterministic rules engine (no I/O): board, actions, resolution, scoring, match flow
src/shared/   wire protocol (versioned, validated) and per-player view types
src/server/   Cloudflare Worker routes, RoomObject (one Durable Object per room), RegistryObject (codes + capacity)
src/client/   React app: screens, isometric SVG board, game UI, synthesized sound
tests/        vitest + fast-check
scripts/      simulation, e2e, visual QA
docs/         decisions, architecture, test plan, deployment, simulation report
reference/    the source design specification and visual reference
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit, and the privacy model
- [docs/DECISIONS.md](docs/DECISIONS.md): every rule clarification that was approved during the build
- [docs/OPEN_DECISIONS.md](docs/OPEN_DECISIONS.md): items to watch in human playtests
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md): what is tested and how
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): $0 deployment on Cloudflare Workers Free
- [docs/SIMULATION_REPORT.md](docs/SIMULATION_REPORT.md): balance simulation results
