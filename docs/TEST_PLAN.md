# Test plan

| Layer           | Command                                 | Coverage                                                                                                                                                                                                                                                                                                                                                      |
| --------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit + property | `npm test`                              | 38 tests covering topology, action legality, every event modifier, PACT all-or-nothing, scoring (Deadlock, Underdog), the starting layout, phase flow and the Beacon. fast-check properties check token conservation, the 4-per-node cap and no elimination over random games, plus deterministic replay, no repeated events and departure.                   |
| Static          | `npm run typecheck`, `npm run lint`     | Strict TypeScript (including `noUncheckedIndexedAccess`) across the client, worker and tooling projects, plus ESLint with react-hooks.                                                                                                                                                                                                                        |
| Simulation      | `npm run simulate`                      | 8,400 bot matches across every player count (2–8) and match length. It reports invariant violations (must be 0), seat fairness, strategy spread, objective completion and the action mix.                                                                                                                                                                     |
| Multiplayer e2e | `npm run e2e:server` then `npm run e2e` | Real WebSocket clients play full 3-, 4- and 2-player matches. Checks: forged tokens are rejected; start is refused until all are ready; private objectives; no token leakage; private PACT proposals; actions hidden before reveal; reconnect restores the seat; departure removes Presence; auto-picked objectives are revealed; rematch deletes match data. |
| Visual QA       | `npm run dev` then `npm run qa:visual`  | Three Playwright browsers (two at desktop 1440×900, one at mobile 390×844) play through the lobby, missions, briefing, event, negotiation, action drafting, reveal, scoring and results. Each phase is screenshot and page errors are reported.                                                                                                               |

## Manual checklist before a release

1. Two real devices (one phone): create, join by link, join by code.
2. Turn Wi-Fi off mid-round, then back on within 2 minutes. You should rejoin the same seat.
3. Leave in the middle of a match; the match continues for the rest of the table.
4. Turn on reduced motion in the OS. Animations should calm down and the game stays playable.
5. Use the keyboard only: Tab moves through the board nodes, and Enter/Space selects.
6. Mute and unmute sound and music. The settings persist across reloads.
