# CONFLUENCE: Contested Gates, Pincer PACTs and CORE Conquest

**Status: adopted (H-32).** These are the production rules, in `src/domain/conquest/`, with the recommended answers to G-2 to G-12. The Final Gameplay and Experience Lock changed two rewards described below: a Pincer's supporter now gains **+1 troop on their Home Base** (up to 8) instead of Influence, and a Truce betrayal costs only the Betrayal marker. Influence no longer exists (SPEC §14). The prototype in `src/proto/gates/` and the dev-only Gate Lab (`/gates`) remain as reference.

Starting point: branch `redesign/hex-conquest` at `b4d647b`, with a clean working tree (no uncommitted changes before this work).

Contents:

- A. Rules
- B. Boards for 2–6 players
- C. Strategic examples
- D. Fairness and technical validation
- E. Implementation plan
- F. Decisions for the product owner

---

## A. Rules

Everything not mentioned here stays as approved: three orders, simultaneous play, deterministic combat, the troop economy and recovery, no elimination, 30-second planning, the 19 events, the 8 missions, room capacity (2–6) and the 12-seat cap. The CORE Hold counter is untouched.

### A1. Gates

Every board has one Gate in each player's original region, on the inner rim. Each Gate has a stone bridge across the moat to the CORE island.

A Gate has two identities:

- **Original identity:** the region it was built in. It never changes. The Gate's stone plaque shows this faction's emblem.
- **Current controller:** whoever owns the Gate territory now. It changes whenever the Gate is captured. The banner flying above the arch shows this faction. A neutral Gate flies no banner.

At the start of a match they match: each player owns the Gate of their own region with 2 troops (decision G-3).

A Gate is an ordinary territory for everything else:

- it counts towards the 9-territory requirement;
- it can be attacked, reinforced, captured and recaptured with normal combat;
- events that affect territories affect it.

The CORE is not a territory and never counts.

### A2. Who can use a Gate

A player may use **any Gate except the one in their own original region**. There is no fixed assignment. A Gate is **eligible** for a player when all of these hold:

1. The player owns it.
2. It is not the Gate of their own region. This rule is about the Gate's original identity: recapturing your own Gate never makes it usable to you.
3. It is joined to the player's Home Base by an unbroken route of territories the player owns. The route may not pass through the CORE or another player's Home Base.

So your own Gate is for defence. You hold it so that your neighbours can't use it to enter the CORE. To attack the CORE, you capture a rival's Gate.

On the 2-player board, the two extra Gates are **Free Gates**: they belong to no region, start neutral, and either player may use them (decision G-2).

### A3. Attacking the CORE

A player may attack the CORE when **all** of the following are true:

1. It is turn 5 or later.
2. They own at least 9 territories (Gates count; the CORE does not).
3. They hold an eligible Gate (A2).
4. The attack starts **from that Gate** and crosses its bridge (decision G-10). An attack from any other tile, including your own region's Gate, is refused.

The Guardian, the combat rules, the 3-turn Hold and the CORE's effect on scoring are unchanged.

**Holding the CORE.** The holder keeps the Hold counter running while they still meet rule 2 and hold an eligible Gate (decision G-9). This is the same test as before, with "an eligible Gate" in place of "the chain to your own Gate". The counter itself, its length and its reset are unchanged.

**The refusal messages players see:**

- "You can't enter the CORE through the Gate of your own region: capture another Gate."
- "That Gate isn't joined to your Home Base by an unbroken route of your territory."
- The existing turn and territory-count messages.

### A4. REINFORCE across bridges

REINFORCE follows the existing rules: range 3, or 5 with Open Roads and 1 with Swift Currents; Sealed Bridges is respected.

One addition (decision G-4): a player's own region's bridge is closed to them. Troops can't move between your own Gate and the CORE. Without this rule, a player who already holds the CORE could feed it through their own Gate, and the "own Gate is for defence" rule would leak.

Message: "Your own region's bridge is closed to you: troops can't cross it."

### A5. Capture and recapture

- **Capturing a rival's Gate** makes it eligible for you as soon as it is joined to your Home Base by an unbroken route.
- **Losing it** (or losing a territory on its only route) makes it ineligible at once. If you hold the CORE and no other eligible Gate, your Hold stops counting (A3).
- **Recapturing your own Gate** denies it to your neighbours. It never opens the CORE to you.
- **The previous controller of a captured Gate** may recapture it like any territory.

### A6. Home Base protection

As now: a Home Base can't be attacked, joined in a Pincer, or used as a route by anyone but its owner.

### A7. Pincer PACT (replaces the Joint Strike)

A Pincer is a PACT between two players to strike one territory together.

**Who may form one.** The two partners must be the target owner's two neighbours in the seating ring (the player before them and the player after them). Players who have left the match are skipped when finding neighbours (decision G-5).

Pincers don't exist in a 2-player match. In a 3-player match, the two other players are always the target owner's neighbours.

**What may be targeted.**

- Allowed: ordinary land or a Gate owned by a third player.
- Not allowed: a Home Base, the CORE, neutral land, or either partner's own territory.

**Proposal.** Either partner proposes during planning and names:

- the partner;
- the target;
- the **lead**, who takes the territory if the strike wins. The default lead is the proposer (decision G-7). The lead is fixed when the PACT is accepted and can't change after lock.

The proposal is refused unless both players have a legal adjacent source: a territory they own, next to the target, with enough troops to send.

**Resolution.** Both partners submit their own ATTACK order on the target from their own source, using their own order slots and troops. At resolution:

- If both orders are present and legal, they fight as **one side**:
  - their troops are added together;
  - each event modifier (War Drums, Exhaustion, Blitz, Mud Season, …) applies once to the combined side, not once per partner;
  - if the side wins, the lead takes the territory with the surviving troops;
  - the supporter gains +1 troop on their Home Base, up to 8 (Final Lock; originally +2 Influence).
- **Validation is atomic.** If either order is missing, invalid, or refused when the turn resolves, there is no Pincer. The remaining order resolves as a normal lone attack, with no combined strength and no supporter reward (decision G-6). No combined attack is ever made from one side alone.

| Situation                                                 | Outcome                                                                 |
| --------------------------------------------------------- | ----------------------------------------------------------------------- |
| Partner never submits an order                            | Lone attack by the other partner, if they submitted one                 |
| Either partner cancels before lock                        | The PACT ends and no Pincer forms                                       |
| Partner disconnects                                       | Their orders are empty, so the same as "never submits"                  |
| An order turns out invalid (source lost or out of troops) | That order is dropped; the other resolves alone                         |
| Target changes hands before resolution                    | Orders resolve against the new owner as normal attacks; no Pincer bonus |

**Limits.**

- One Pincer per player per turn.
- The same pair may not form a Pincer in two consecutive turns.
- Truce rules are unchanged (A8).

**Display.** On every board, the UI shows each partner's actual source tile and the target, with coordinates. The Gate Lab shows them for any seat.

### A8. Truce

Unchanged:

- 2 turns;
- not enforced by the engine;
- betrayal shows a Betrayal marker for 3 turns (Final Lock: the −2 Influence penalty is gone).

A Truce grants no Gate rights: an ally's Gate is not usable by you, and an ally may still capture your Gate after the Truce. Players may negotiate with third parties during a Truce. No new PACT types are added.

### A9. Events and missions

- **Events.** All 19 stay. A Pincer side receives each event modifier once. No event touches the Hold counter.
- **Missions.** All 8 stay. Two have readings to confirm (decision G-12):
  - Vanguard ("first to qualify for the CORE") uses the new qualification (A3).
  - Diplomat counts a completed Pincer as a successful PACT, as it counts a Joint Strike now.

---

## B. Boards for 2–6 players

Each player count has its own board. None is made by removing seats from a bigger board. Diagrams (regions, Gate plaques, bridges, two of P1's separate routes to a Gate, the Pincer sources on P2's Gate) are generated from the real tile data:

| Players | Diagram                            | Island   | Land | Per player | Gates                |
| ------- | ---------------------------------- | -------- | ---- | ---------- | -------------------- |
| 2       | [board-2p.svg](gates/board-2p.svg) | radius 3 | 30   | 15         | 2 own + 2 Free Gates |
| 3       | [board-3p.svg](gates/board-3p.svg) | radius 4 | 54   | 18         | 3                    |
| 4       | [board-4p.svg](gates/board-4p.svg) | radius 4 | 54   | 13.5       | 4                    |
| 5       | [board-5p.svg](gates/board-5p.svg) | radius 5 | 76   | 14–16.5    | 5                    |
| 6       | [board-6p.svg](gates/board-6p.svg) | radius 5 | 84   | 14         | 6                    |

The full per-seat metrics and the Pincer coordinate tables for every Gate are in [gates/ANALYSIS.md](gates/ANALYSIS.md). That file is regenerated by `node --experimental-strip-types scripts/gate-analysis.ts`.

**Layout common to every board.** This follows the reference image:

- Home Bases are spread symmetrically on the outer rim.
- Ring 1 around the CORE is the turquoise moat.
- Gates sit on ring 2, each with one bridge to the CORE.
- There are several routes from every Home Base to the inner rim, and every player borders exactly their two ring neighbours.
- No player has a private corridor to a usable Gate: every Gate you may use lies in a rival's region or is a Free Gate.

**Reasoning per board.**

- **2P.** With only two own Gates, each player's sole usable Gate would be the opponent's, deep in the opponent's half: a pure race with no choice. Two Free Gates on the dividing line give each player two equally near options (4 steps, 3 routes each). The opponent's Gate remains a third, farther option (7). A small island keeps contact early.
- **3P.** Three seats on a radius-4 disc give 18 tiles each, roomier than the others (decision G-8). Each player has two rival Gates at 6 steps. The own-Gate lead is 4 steps (2 vs 6), so a defender can hold their Gate, but a Pincer by the other two reaches it in 5.
- **4P.** The Gates sit off-axis (ring-2 indices 11, 3, 5, 9) so that each player's two neighbours' Gates are equally near (5 steps). The tempting "straight across" Gate is farther (7).
- **5P.** Five-fold symmetry is impossible on a hex grid. The radius-5 disc has 8 water tiles placed by a search that equalises the key figures. All seats have two usable Gates at 5 steps with 3 routes each, own Gate 3 vs 5, and Pincer reach 4. The remaining differences are in natural room (14–16.5) and room within 3 steps (10–13). See D3.
- **6P.** Full six-fold symmetry: every figure is identical for every seat.

---

## C. Strategic examples

Each example is a scripted sequence that runs through the real engine (`resolveTurn`) with the prototype's Gate rules. Each is checked in the tests on every board where it applies, and can be stepped through in the Gate Lab ("Strategic examples").

| #   | Example                                      | Boards | What it shows                                                                                                                                                                                      |
| --- | -------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Take a rival Gate alone, then storm the CORE | 2–6P   | P1 expands to 9 territories, captures a neighbour's Gate, joins it to Home and attacks the CORE across that Gate's bridge on turn 5+. Before the capture, an attack from P1's own Gate is refused. |
| 2   | Pincer: two neighbours take a fortified Gate | 3–6P   | A Gate too strong for either neighbour alone falls to their combined side. Run twice, once with each partner as lead. The lead takes the Gate; the supporter gains +2 Influence.                   |
| 3   | The same attack without a PACT fails         | 3–6P   | The same two attacks without a PACT are separate sides: each fails, and the defender holds.                                                                                                        |
| 4–5 | Lose your Gate, take another to get back in  | 2–6P   | A player qualified through one Gate loses it, so their CORE attack is refused. They capture a different rival Gate and are eligible again.                                                         |
| 6   | A Truce while racing for separate Gates      | 4–6P   | Two players agree a Truce and head for different Gates. One breaks it and pays −2 Influence and the marker. The Truce gave no access to the other's Gate.                                          |

**Further cases covered by tests:**

- recapturing your own Gate never opens the CORE;
- a captured Gate that is cut from Home is ineligible;
- both Free Gates on 2P are usable by both players;
- the own-bridge REINFORCE rule;
- Pincer partner rules, including a departed seat;
- each Pincer refusal reason;
- a lone half of a Pincer resolving as a normal attack;
- event modifiers applied once to a Pincer: War Drums gives strength 7, Exhaustion 5, Blitz breaks the tie, and Mud Season sends 8.

---

## D. Fairness and technical validation

### D1. Method

All figures are computed on the actual tile adjacency of each board (`src/proto/gates/analysis.ts`), not on drawings:

- **Distances:** BFS that may not pass through the CORE or another player's Home Base.
- **Separate routes:** vertex-disjoint paths found by max-flow on split vertices, capped at 3.
- **Natural room:** Voronoi regions, with ties shared.
- **Borders:** computed with tie claims, so a tied tile still creates a border.
- **Pincer reach:** for each Gate, the fewest steps both ring neighbours need to stand on two different tiles next to it.

### D2. Results

| Board | Nearest / second usable Gate | Routes to each | Own Gate: own / nearest rival | Pincer on own Gate | Borders           |
| ----- | ---------------------------- | -------------- | ----------------------------- | ------------------ | ----------------- |
| 2P    | 4 / 4 (Free Gates)           | 3              | 1 / 7                         | n/a                | each other        |
| 3P    | 6 / 6                        | 3              | 2 / 6                         | 5                  | both others       |
| 4P    | 5 / 5                        | 3              | 3 / 5                         | 4                  | 2 ring neighbours |
| 5P    | 5 / 5                        | 3              | 3 / 5                         | 4                  | 2 ring neighbours |
| 6P    | 5 / 5                        | 3              | 3 / 5                         | 4                  | 2 ring neighbours |

On every board:

- every player has at least two equally near usable Gates, each with 3 separate routes (one lost territory never cuts you off);
- every player reaches their own Gate before any rival, and the margin is the same for every seat on the board;
- the Pincer reach to each player's own Gate is the same for every seat, so no player is uniquely exposed;
- there are no private corridors and no unreachable Gates.

### D3. Known limits

- **5P is not perfectly symmetric.** Gate distances, routes, own-Gate margin and Pincer reach are equal for all seats. Natural room differs (P1 15.0, P2/P5 16.5, P3/P4 14.0), and so does room within 3 steps (10–13). That is the closest the search found on a hex grid. Playtests should watch P3/P4.
- **No full-match simulation yet.** These figures describe the board, not win rates. The scripted policies in `scripts/simulate.ts` would need the new rules first (part of E, phase 5). No balance claim is made beyond what is measured here.
- **Human playtests are required** before final approval, especially for the 2P Free Gates and the 3P room.

### D4. Technical validation

- `tests/gate-proto.test.ts`: 60 tests, all passing:
  - board invariants for 2–6P;
  - Gate eligibility and the CORE attack source;
  - REINFORCE across bridges;
  - Pincer rules and atomic resolution;
  - event interactions;
  - every strategic example on every board where it applies.
- The prototype reuses the real `resolveTurn`, `checkOrders` and event code unmodified, so combat, budgets and events behave exactly as in production.
- `npm run check` (typecheck, lint, all tests) passes with the prototype included.

---

## E. Implementation plan

**Prerequisite:** the product owner approves sections A–D and the decisions in F. Until then the production engine is not modified.

### E1. Engine (`src/domain/`)

| File                   | Change                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hex/layout.ts`        | Add the five Gate boards (move `src/proto/gates/boards.ts` in), with `gateOrigin`, regions and Free Gates. Add a `boardVersion` to layouts.                                 |
| `conquest/targets.ts`  | Replace CORE qualification and attack sources with the eligible-Gate rules (`gateValidTargets`, `coreAttackSources`). Close the own bridge to REINFORCE.                    |
| `conquest/game.ts`     | `createGame` starts each player owning their own Gate with 2 troops. `holdsChain` becomes "holds an eligible Gate".                                                         |
| `conquest/orders.ts`   | Add the new refusal messages (`gateCheckSingle`).                                                                                                                           |
| `conquest/pacts.ts`    | Replace the Joint Strike partner rule with the ring-neighbour rule; check partner sources at proposal; add the `lead` field; keep the per-turn and consecutive-pair limits. |
| `conquest/resolve.ts`  | Use `lead` (today the proposer always leads). Atomic fallback to lone attacks (already the behaviour).                                                                      |
| `conquest/missions.ts` | Vanguard uses the new qualification; Diplomat counts Pincers.                                                                                                               |
| `hex/fairness.ts`      | Replace with the analysis from `src/proto/gates/analysis.ts`, so the fairness tests guard the new boards.                                                                   |

### E2. Server (`src/server/room.ts`, `src/shared/protocol.ts`)

- Send each Gate's original identity and current controller in the board view, plus the Pincer `lead`.
- Room capacity, the seat cap and the secrecy of orders and objectives are unchanged.
- New matches use the new boards. A match already in progress keeps its board until it ends (`boardVersion`).

### E3. Client

- **`map/HexMap.tsx`, `map/TileArt.tsx`, `map/geometry.ts`:** new 2.5D art from the Gate Lab renderer:
  - floating islands with raised sides over turquoise water;
  - marble Home Bases with standards;
  - Gate arches with a plaque (origin) and a banner (controller);
  - stone bridges and the CORE rotunda with its crystal.
- **Factions (decision G-11):** six fictional factions (Aquilae, Solaris, Serpentes, Tritones, Leones, Noctuae), each with its emblem. The lobby either assigns them by seat or lets players pick one in place of today's colour and emblem choice.
- **Play screen:**
  - a qualification checklist (turn, territories, eligible Gate);
  - Gate tooltips with origin, controller and "usable by you / not usable";
  - a Pincer proposal flow with a lead selector and source and target coordinates;
  - updated refusal texts.
- **Tutorial (`tutorial/lessons.ts`) and Board Lab (`lab/scenarios.ts`):** rewrite the lessons and scenarios that use `routeOf` or `layout.gates[seat]`, so they teach "capture a rival's Gate".

### E4. Tests and tooling

- Move the prototype tests into the domain test suites, and update existing tests that assume "own Gate opens the CORE".
- Add the new rules to `scripts/simulate.ts` and the e2e scripts, then rerun the simulation report for 2–6P (scripted test policies only, never in production).
- Update SPEC, DECISIONS, README, TEST_PLAN.

### E5. Phases

Each phase ends with a report covering:

- what was implemented;
- files changed;
- tests and results;
- remaining bugs;
- unresolved decisions.

1. **Rules engine:** layouts, eligibility, CORE attacks, Hold, REINFORCE, starting Gates. Domain tests.
2. **Pincer PACT:** ring-neighbour rule, lead, atomic resolution, limits. Domain tests.
3. **Server and protocol:** Gate identity and controller, lead, board version. Server tests.
4. **Visual redesign:** new map art, factions, Gate and Pincer UI, refusal texts. QA screenshots on all player counts, desktop and mobile.
5. **Tutorial, Board Lab, missions, simulation:** updated lessons and scenarios, simulation report, full e2e.
6. **Clean-up:** remove the old boards and the Gate Lab prototype only after the owner approves the finished game.

### E6. Risks

- **Rule complexity for new players.** "Your own Gate is for defence" is the key idea. It needs the tutorial and in-game tooltips from phase 4–5.
- **Hold becomes easier to break.** Cutting any route to the holder's eligible Gate stops the counter (G-9). This is intended, but needs playtest evidence.
- **Art performance on mobile.** The 2.5D renderer draws more shapes; it must be profiled on a mid-range phone.
- **2P pacing.** Free Gates are a new idea; to be checked in playtests.

---

## F. Decisions for the product owner

Each is implemented in the prototype as proposed, and can be changed before phase 1.

| Id   | Question                                                 | Proposed                                                                                            |
| ---- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| G-2  | 2P: how do players get a real choice of Gates?           | Two neutral Free Gates, usable by both, plus the rival's Gate                                       |
| G-3  | Do players start owning their own Gate?                  | Yes, with 2 troops (other Gates start owned by their region's player)                               |
| G-4  | May a player REINFORCE across their own region's bridge? | No: it is closed to them                                                                            |
| G-5  | Pincer neighbours when a player has left                 | Skip departed seats in the ring                                                                     |
| G-6  | One half of a Pincer is missing or invalid               | The other resolves as a normal lone attack, with no bonus                                           |
| G-7  | Who leads a Pincer?                                      | Chosen at proposal; default the proposer; fixed at lock                                             |
| G-8  | Board sizes                                              | Radius 3/4/4/5/5; 3P is roomier (18 per player)                                                     |
| G-9  | Hold condition                                           | ≥9 territories and an eligible Gate (any usable Gate, not one fixed Gate)                           |
| G-10 | Where may a CORE attack start?                           | Only from an eligible Gate, across its bridge                                                       |
| G-11 | Factions                                                 | Proposal: players pick a faction in the lobby (replacing colour + emblem); first come, first served |
| G-12 | Missions                                                 | Vanguard uses the new qualification; Diplomat counts Pincers                                        |

## How to try it

```sh
npm run dev
# then open http://localhost:5173/gates
```

In the Gate Lab you can:

- switch between the 2–6P boards and toggle region tints;
- step through the strategic examples;
- pick "View as" to see any seat's eligible Gates and qualification checklist;
- paint ownership to test routes;
- see Pincer options with real coordinates.
