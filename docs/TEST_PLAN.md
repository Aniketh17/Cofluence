# Test plan

Every gameplay rule is tested on the engine and again over real WebSockets. The final results are in `docs/DELIVERY_REPORT.md`.

## Automated

| Layer           | Command                                  | Coverage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Static          | `npm run typecheck`, `npm run lint`      | Strict TypeScript (including `noUncheckedIndexedAccess`) across the client, worker and tooling projects; ESLint with react-hooks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Unit + property | `npm test`                               | **419 tests** in 11 files, listed below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Multiplayer e2e | `npm run e2e:server`, then `npm run e2e` | **285 checks.** Real WebSocket clients play a match for each of 2, 3, 4, 5 and 6 players against a fast-clock Worker: forged tokens rejected; start refused until all are ready; orders stored exactly and kept private; locking and early resolution; the deadline; exploits refused; reconnect within the grace period; leaving and timing out as a forfeit (the match continues with 2+ players, a sole survivor wins); missions and PACTs private; events shared, never sent ahead, and one cycle without repeats; a draw declined at turn 6 (proposer on cooldown) then, past turn 20, a unanimous draw that ends the match; results. |
| Simulation      | `npm run simulate` (about 10 minutes)    | Test-only (I-22, I-46). 600 matches (5 player counts × 120) of the real engine driven by scripted policies, stopped at turn 60, writing `docs/SIMULATION_REPORT.md`: CORE-win share and timing, undecided matches, seat and policy shares, missions, Pincers and events. Evidence for the owner, not a balance claim, and never part of the app.                                                                                                                                                                                                                                                                                           |

### Unit and property tests by file

| File                           | Tests | What it proves                                                                                                                                                                                                                                                                                                            |
| ------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/overtime.test.ts`       | 19    | Overtime (H-39): every turn's label (1–20 standard, then blocks of five); exactly 3 orders for every player on every turn to 40 for 2–6 players; a CORE taken on turn 19 wins in Overtime I; the turn 20 → 21 boundary changes no state; events and draws carry on unchanged.                                             |
| `tests/finallock.test.ts`      | 21    | The Final Lock: no turn limit (50 turns with no winner without a CORE); a CORE taken on turn 30 wins on turn 33; losing the route resets Hold; draws accepted, declined, expired at the end of planning and the proposer's 3-turn cooldown; a proposer leaving cancels the vote; forfeit and abandonment for 2–6 players. |
| `tests/campaign.test.ts`       | 35    | The CORE campaign end to end; closed before turn 5 on every board; earliest win turn 8; Hold resets; recovery growth; no turn limit to turn 40 for each player count.                                                                                                                                                     |
| `tests/gates.test.ts`          | 64    | Contested Gates: eligibility (own region's Gate never usable, Free Gates on 2P), routes, CORE attacks only from an eligible Gate, Pincer partners from the seating ring, atomic validation, the supporter's +1 troop capped at 8.                                                                                         |
| `tests/events.test.ts`         | 45    | The 19 events' exact effects; cycles of 19 with no repeat inside a cycle or across a boundary; Core Tremor and Sealed Bridges never before turn 5; deterministic decks; only the current and next event revealed; Hold untouched by every event.                                                                          |
| `tests/phase5.test.ts`         | 32    | Missions: dealt from two categories, chosen once, rewarded once (+3 troops, capped at 8), private; each completed on every board; PACT rules, privacy, Truce timing, Betrayal marker.                                                                                                                                     |
| `tests/conquest.test.ts`       | 60    | Every command and rejection, the SPEC combat examples, the turn state machine, and fast-check properties on every board (invariants, determinism, slot-order and submission-order independence, no elimination).                                                                                                          |
| `tests/hex.test.ts`            | 46    | Board geometry, symmetry and fairness for 2–6 players; all 12 orientations keep every neighbour.                                                                                                                                                                                                                          |
| `tests/tutorial.test.ts`       | 16    | Every tutorial lesson is legal and teaches what it says.                                                                                                                                                                                                                                                                  |
| `tests/gate-proto.test.ts`     | 60    | The Contested Gates prototype and board analysis kept as reference (`src/proto/gates/`).                                                                                                                                                                                                                                  |
| `tests/playtest-fixes.test.ts` | 21    | The 60-second window and early resolution; refused late orders; per-seat independence; turn-stamped commands; the round popup summary, its headline and its single cue; the narrator's lines; audio settings; 3D quality tiers.                                                                                           |

## Browser QA (local, not committed)

With `npm run dev` running, the Playwright scripts in `.qa/` screenshot real matches:

- `node .qa/hud-shots.mjs <out> 2,3,4,5,6 desktop,laptop,landscape,portrait` shows the HUD on every board at 1440×900, 1280×720, 844×390 (landscape phone) and 390×844 (portrait phone, with the rotate prompt and the portrait fallback).
- `node --experimental-strip-types .qa/results-run.ts <out> journey desktop|landscape` plays a whole 2-player match in the browser against a scripted test opponent: lobby, start, targets, preview, a draw vote, PACTs, the CORE panel, every turn report, a CORE victory, results and rematch. The modes `core`, `draw` and `forfeit` produce each kind of results screen.

- `node .qa/fit-check.mjs <out>` opens every screen (home, create, join, lobby, all 9 tutorial steps, How to Play, all rules pages, reconnect) at 844×340, 667×320, 640×360, 915×390, 932×430 and upright 390×844, and reports any page or inner scroll, anything off-screen or clipped, and touch targets under 44 px.
- `node .qa/overtime-shot.mjs <out>` (against `npm run e2e:server` and a fresh `vite build`) plays a 2-player match into overtime and screenshots the HUD, checking it still has three order slots.
- `node .qa/results-draw.mjs <out> 2,3,4,5,6` ends a match for each player count by a unanimous draw and screenshots the results on desktop and two phone sizes.

- `node --experimental-strip-types .qa/multi.ts plan <base> 2,3,4,5,6` (against a production build on `wrangler dev`) opens one browser context per player, so each has its own storage and session, and plans two turns through the HUD at the same time. It checks:
  - no draft is lost to another player's action;
  - slots advance after each order;
  - every screen keeps its own orders;
  - "review, then lock" appears;
  - the clocks agree and the window is 60 s;
  - a reload brings a player's orders back;
  - locks are independent and never restart the timer;
  - the turn resolves as soon as the last player locks;
  - each player gets their own round popup.

  With the old reset dependency put back, the turn-2 checks fail, so this test reproduces the original bug.

- `node --experimental-strip-types .qa/multi.ts core http://127.0.0.1:8788` (fast server) plays two browser players against a scripted seat that takes the CORE. It checks that both browsers show the same holder chip and Hold count each turn, and that both reach the results.
- `node .qa/load3d.mjs` times the 3D board in a real match on desktop and on an emulated phone (4× slower CPU, 12 Mbit/s). `QS=?quality=low` picks a tier.
- `bash .qa/rebuild.sh` rebuilds and restarts `wrangler dev` on 8787 (it does not notice a rebuilt `dist/` by itself).

## Manual checklist before a release

1. Use two real devices, one of them a phone: create a room, join by link, join by code. Both should show the 3D island within about 10–15 s on a first visit; the SVG map works meanwhile.
   1a. Plan at the same time on both: neither player's selection should ever clear when the other one acts. Confirm an order: the next slot should be selected. Lock on one device only: the other keeps planning, with the same countdown.
   1b. Open the sound settings: music, effects and voice each have a switch and a slider, and the master mute silences everything. Settings survive a reload. The narrator speaks on a capture or CORE change (device voices; some browsers have none).
2. On the phone, hold it in landscape and tap the fullscreen button. On Android, the screen should lock to landscape. Held upright, every screen shows only the rotate card; turning back to landscape returns to the same page, with a match still running. No screen should scroll in landscape.
3. Turn Wi-Fi off mid-turn, then back on within 2 minutes. You should rejoin the same seat, with the camera where you left it.
4. Leave in the middle of a match. A confirmation should explain that it is a forfeit. With 2+ players left, the match continues; with 1 left, that player wins by forfeit. The leaver cannot rejoin.
5. Propose a draw. A decline continues the match, and the proposer can't propose again for 3 turns. A vote nobody finishes expires at the end of planning. When every player accepts, the match ends as a draw.
6. Play past turn 20. Overtime I should begin at turn 21 (shown in the top bar, with an announcement), still with three orders; events keep coming, and no event appears on two turns in a row.
7. Win by the CORE: capture a rival's Gate, reach 9 territories, storm the CORE from turn 5, and hold it for 3 turn ends. The results should show your Gate, route, capture turn, Hold and the timeline.
8. Turn on reduced motion in the OS. Animations should calm down (waves, clouds and waterfalls stop) and the game stays playable.
9. Use the keyboard only:
   - arrows pan the map, +/− zoom and 0 fits;
   - C/A/F/R pick a command and 1–3 pick a slot;
   - Tab reaches the highlighted territories and Enter confirms;
   - Esc cancels an order or closes a panel; L locks.
10. Screen reader: each highlighted territory reads its name, owner and troops, and the panel tabs read their names and state.
11. Mute and unmute sound and music. The settings should persist across reloads.
12. Play the tutorial once on a phone in landscape and once with the keyboard.
13. In a 3-player match, propose a Pincer and a Truce. The third player should see neither proposal, and should see the Truce only once it is accepted.
14. Open `/lab` and `/gates` on the deployed build. Both should show the home screen.
