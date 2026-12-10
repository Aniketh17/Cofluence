# CONFLUENCE: delivery report (Final Gameplay and Experience Lock)

Date: 2026-12-10. Branch: `redesign/hex-conquest`, committed locally only. **Nothing has been pushed or deployed.** The live site still runs `prototype-v1`.

## What was delivered

### Part A: victory

- **No turn limit.** The Quick, Standard and Extended lengths and Influence are gone.
- **Four ways a match ends:**
  - **a CORE win**, which needs 9+ territories, an eligible Gate (a captured rival's Gate, or a Free Gate on 2P) and an unbroken route from Home. The CORE is attacked from that Gate from turn 5 and held for 3 turn ends;
  - **a forfeit**, when one active player remains;
  - **a unanimous draw**;
  - **abandonment**, when everyone leaves.
- **Draw votes.**
  - One decline, or the end of planning, keeps play going.
  - The proposer of a rejected vote waits 3 turns before proposing again.
- **Results screen** shows:
  - the victor, their faction and Gate;
  - the qualification step by step;
  - the capture turn and the Hold ring;
  - the final board with the winning route;
  - a timeline, with a plain explanation of how the match ended.
  - Player statistics are information only.

### Part B: systems

- Missions give +3 troops on the Home Base, capped at 8.
- A successful Pincer gives the supporter +1 troop on the Home Base, capped at 8.
- A Truce betrayal costs only the Betrayal marker.
- Events come in cycles of 19 without replacement, and never repeat across a cycle boundary.

### Part C: experience

- **Full-viewport map with a floating Roman HUD:**
  - a top bar showing the turn in Roman numerals, the timer ring, the event, the locks, Draw, fullscreen, sound and Leave;
  - a command bar with slots I–III, the four commands and Lock;
  - six tabbed panels: Report, Event, PACTs, CORE, Mission and Players.
- **Desktop** (1100 × 560 and up): panels dock beside the map.
- **Phones are landscape-first:**
  - panels slide over the map and close with ✕ or Esc;
  - a fullscreen button that also locks landscape on Android. It is hidden where the browser has no fullscreen, such as iPhone Safari.
- **Portrait phones** get a rotate card with a working portrait fallback.
- **Camera:** the map opens on Fit and remembers the camera per room for the browser session. Fit avoids the HUD.
- **Board art:**
  - a living sea with crests and glints, drifting clouds and hazy hills;
  - cliff strata and waterfalls with mist;
  - grass texture, vineyards, ruins, cypresses, Mediterranean trees and flowers;
  - gilded standards.
  - Every animation stops under reduced motion.
- **Other screens:**
  - the Home title overlap is fixed;
  - Home and the tutorial have landscape-phone layouts;
  - the Results layout is redone.

### Part D: quality

- **Accessibility:**
  - keyboard play throughout (C/A/F/R, 1–3, Enter, Esc, L, arrows, +/−, 0);
  - Esc also closes an overlay panel;
  - panel tabs carry `aria-pressed` and `aria-controls`;
  - the rotate card is a labelled dialog;
  - touch targets are at least 44 px on phones.
- **Tests:** see the results below.

### Part E: documentation

- SPEC: §9, §10, §11, §12, §14, and a new §17 Layout.
- DECISIONS: H-31 to H-38 and I-41 to I-46; superseded entries are marked.
- Also updated: ARCHITECTURE, TEST_PLAN, README, EVENT_POOL, GATE_REDESIGN (now adopted), DEPLOYMENT (preview, release and rollback), and SIMULATION_REPORT (with limitations).

## Commits (newest first)

| Commit    | Summary                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------- |
| `6d93361` | Docs: Final Lock rules, layout, release and rollback, test plan                                   |
| `6eb2f99` | Experience: full-screen HUD, landscape-first phones, Roman 2.5D board                             |
| `ae53f1f` | Final lock: CORE-only victory, no turn limit, unanimous draws, event cycles                       |
| `6d372a0` | Simulation: Contested Gates rules, ring-neighbour Pincers, growth measured from the engine report |
| `22a8fff` | Phase 5: resolution replay and results breakdown                                                  |
| `4c3553f` | Phase 5: tutorial, rules and wording for Contested Gates and the Pincer                           |
| `f5740c3` | Phase 4: Roman theme across the app                                                               |
| `a93ab20` | Phase 4: Roman art direction for the real game map                                                |
| `64a2c47` | Phase 3: server and protocol for Contested Gates, Pincers and factions                            |
| `67cace3` | Phases 1-2: Contested Gates and Pincer PACT in the engine                                         |
| `74c2aa5` | Contested Gates redesign: specification and playable prototype                                    |

## Test results (final run)

| Check                                         | Result                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `npm run typecheck` (client, worker, tooling) | clean                                                                    |
| `npm run lint`                                | clean                                                                    |
| `npm test`                                    | **379 / 379 passed** in 9 files                                          |
| `npm run e2e` (real WebSockets, 2–6 players)  | **285 / 285 checks passed**                                              |
| `npm run simulate`                            | 600 matches, 261 CORE wins, earliest turn 8, 0 turns with no legal order |

**Multiplayer.**

- Each player count from 2 to 6 plays a real match over WebSockets.
- The e2e checks cover:
  - privacy of orders, missions and PACTs;
  - early resolution and the deadline;
  - reconnect within the grace period;
  - leave and timeout forfeits;
  - a draw declined at turn 6 with the cooldown enforced, then a unanimous draw past turn 20;
  - the event cycle;
  - results.
- In the browser, a full 2-player match was also played to a CORE victory on desktop and on a landscape phone, through results and rematch.

## Visual QA

Screenshots are in `.qa/p6/` and `.qa/p7/` (local, gitignored, about 95 images). Every screen was reviewed, and the layout problems found were fixed:

- **Home:** 1440, 1280 and landscape phone.
- **Lobby, and the tutorial** on desktop and landscape phone.
- **HUD on every board** (2–6 players):
  - 1440×900 desktop;
  - 1280×720 laptop;
  - 844×390 landscape phone;
  - 390×844 portrait phone, with the rotate card and the fallback.
- **A complete match journey** on desktop and on a landscape phone: lobby, targets, order preview, draw vote, PACTs, CORE panel, every turn report (I–X), results and rematch.
- **Results** for a CORE win, a draw and a forfeit, on desktop and landscape phone.

Fixed during QA:

| Problem                                                                       | Fix                                                         |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------- |
| The panel covered the Lock button on phones                                   | Panels now sit above the measured command bar (`--hud-cmd`) |
| The portrait panel hid the order slots                                        | Same fix as above                                           |
| The Lock button spilled out of the command bar at 1280 px with a docked panel | Order slots shrink to fit                                   |
| The crown overlapped the "CORE VICTORY" label on short screens                | Header spacing adjusted                                     |
| The second sound button overflowed the top bar                                | Selector fixed                                              |
| Hills drew as blocks and waterfalls as ladders                                | Both redrawn                                                |

## Known issues and limitations

1. **Stalemate risk.** There is no turn limit. In scripted simulations, 84% of 3-player and 74% of 4-player matches were still undecided at turn 60. Real players can agree a draw. Whether that is enough is a playtest question, recorded as open in DECISIONS.
2. **iPhone cannot lock orientation or go fullscreen** (Safari limits). The fullscreen button is hidden there, and holding the phone upright shows the rotate card with a usable portrait fallback.
3. **Old tabs after a release.** A player with a `prototype-v1` tab open gets "Invalid message." until they reload. There is no friendly "new version" prompt. Release when no match is in progress.
4. **Simulation evidence is scripted.** The policies are not human play, and 120 matches per player count is a small sample (see SIMULATION_REPORT, Limitations).
5. **Mobile performance.** The animated sea, clouds and waterfalls use CSS transforms and opacity only. They have not been profiled on a low-end Android phone. Reduced motion turns all of them off.
6. **The local global seat cap is 12.** Running the QA scripts back to back can fill it on the dev server for a few minutes. In production this cap is intentional.

## Release (needs the owner's explicit permission)

`docs/DEPLOYMENT.md` gives the full steps:

1. Run `npm run check` and the e2e suite.
2. Preview on a separate Worker with `npx wrangler deploy --name confluence-preview` (done on 2026-12-10). It has its own URL and storage and leaves the live `prototype-v1` running.
3. Release with `npm run deploy`.
4. To undo, run `npx wrangler rollback`. The `prototype-v1` tag holds the old source.

Pushing to GitHub needs the repository's visibility confirmed as private first.
