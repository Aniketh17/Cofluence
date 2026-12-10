# CONFLUENCE: delivery report (Final Gameplay and Experience Lock)

Date: 2026-12-10. Branch: `redesign/hex-conquest`, committed locally only. **Nothing has been pushed or deployed.** The live site still runs `prototype-v1`.

## Amendment: overtime, landscape phones, zodiac flags and realistic graphics

### Root cause of the phone problems

- **The phone layouts were sized for 390 px tall screens**, but a phone in landscape with Safari's or Chrome's bars showing leaves only 320–360 px. Content that didn't fit fell back to scrolling, which is hard on a sideways phone.
- **The home map was sized from the window, not from its panel**, so on short screens its Fit button was half off-screen.
- **How to Play used long pages of text and a separate layout** from the tutorial, so most of each page needed scrolling.
- **Old, unused lobby styles** (`.slots`, `.slot` in `play.css`) were overriding the lobby once a match had been opened, collapsing the player list into one dashed column.

### What changed

- **Overtime (H-39, SPEC §14.1).** Turns 1–20 are the standard match; then Overtime I (21–25), II (26–30) and so on, without end. The top bar shows the block, and each block opens with an announcement. It is a label only: three orders a turn, CORE-only victory, draws and forfeits as before.
- **Landscape-only phones (H-40).**
  - Held upright, a phone shows only the rotate card. The app stays mounted underneath, so a match and its orders survive rotation.
  - Every screen fits a landscape phone with no vertical or horizontal scrolling: home (the map fits its panel, Fit fully visible), create and join, lobby, the tutorial, How to Play (now laid out like the tutorial: map on one side, a card on the other, with the relevant tiles lit), the rules (split into more pages), the match HUD and results.
  - Text that might not fit scales itself down a little (`useAutoFit`) instead of scrolling. Touch targets are at least 44 px.
- **Zodiac flags (H-41).** The six factions are replaced by the twelve zodiac signs, Aries to Pisces, each with its own colour and a gold-thread glyph drawn as an SVG path. One player per sign in a room; names are still chosen by the players. Old rooms are migrated to free signs on load.
- **Realistic graphics (H-42).**
  - The board is painted with real photographic materials: grass, meadow, cliffs, shore, marble, sandstone walls, clay roof tiles (CC0 photo textures from Poly Haven), and a sea and sky baked in-house.
  - Flags are dyed linen with gold-thread glyphs, bronze poles and finials, and they move in the wind. Troop counts are enamelled bronze discs, and the buildings have real shading and contact shadows.
  - Panels, buttons and the HUD are limestone, bronze and verdigris instead of flat colours.
  - Free assets only, all served by the game itself; credits are in `public/textures/README.md`.

### Evidence

Screenshots (landscape phone at 844 px wide unless noted) are in `docs/screenshots/`:

| Screen                                     | File                    |
| ------------------------------------------ | ----------------------- |
| Landing                                    | `01-landing.webp`       |
| Tutorial                                   | `02-tutorial.webp`      |
| How to Play                                | `03-how-to-play.webp`   |
| Lobby                                      | `04-lobby.webp`         |
| Gameplay, 6 players                        | `05-gameplay-6p.webp`   |
| Overtime IV, turn XXXVI, three order slots | `06-overtime.webp`      |
| Results, 5 players                         | `07-results-5p.webp`    |
| Portrait gate (390 × 844 upright)          | `08-portrait-gate.webp` |
| Zodiac flags                               | `09-zodiac-flags.webp`  |

- **No-scroll check.** `.qa/fit-check.mjs` opened every screen (home, create, join, lobby, 9 tutorial steps, 6 How to Play pages, 11 rules pages, reconnect) at 844×340, 667×320, 640×360, 915×390 and 932×430. Final run: **no page scroll, no inner scroll, nothing off-screen or clipped, no touch target under 44 px.** Upright at 390×844, every screen shows only the rotate card.
- **Overtime.** `tests/overtime.test.ts` (19 tests) checks every player has exactly 3 orders on every turn up to 40 for 2–6 players, and that a CORE win in overtime works. In the browser, a real match reached turn 38 (Overtime IV) with 3 order slots.
- **Results for 2–6 players.** A match for each player count ended in a unanimous draw, and the results screen was checked at 1440×900, 844×390 and 667×320, with no scrolling on the phones.

### Limits and devices not tested

- **iPhone Safari cannot lock the orientation or go fullscreen.** The rotate card is what keeps iPhones in landscape. Safari's bars take space, which is why the layouts are tested down to 320 px tall.
- **All phone testing was emulated** (Chromium with phone viewports, touch and device pixel ratio 2). **Not tested on real devices:** iPhone (Safari), Android (Chrome, Samsung Internet), iPad, foldables. Notches and home indicators are handled with safe-area insets but were not seen on real hardware.
- **Performance on low-end phones has not been measured.** The textures add about 0.5 MB, loaded once and cached. The animated sea and flags use CSS only and stop under reduced motion.
- **Draw results on the fast test server.** That server closes a finished room within seconds, so results there must be read at once; this is the test clock (`TIME_SCALE`), not the game.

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
| `npm test`                                    | **398 / 398 passed** in 10 files                                         |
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
2. **iPhone cannot lock orientation or go fullscreen** (Safari limits). The fullscreen button is hidden there, and holding the phone upright shows the rotate card (H-40).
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
