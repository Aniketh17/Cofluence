# CONFLUENCE — Game Specification (Hex Conquest)

**This is the single canonical specification.** Where it conflicts with GDD v2.2, the old nine-node rules, or `docs/archive/`, this document wins.

**Final Gameplay and Experience Lock (2026-12-10, H-31 to H-38).** There is no turn limit and no Influence: a match ends only by a CORE victory, a forfeit, a unanimous draw, or everyone leaving (§14). Turns 1–20 are the standard match, then overtime runs in labelled blocks of five turns with the same rules (§14.1, H-39). The CORE is entered through a captured Gate (Contested Gates, §9), the Joint Strike is now the Pincer (§10), and events run in cycles (§12).

- **Tagline:** Trust is temporary. Territory is power.
- **Promise:** Build your territory. Defend your empire. Conquer the CORE.
- **Status labels:**
  - **LOCKED**: approved by the product owner. Change only if the owner reopens it.
  - **IMPL**: an implementation detail chosen to carry out a locked rule. It can be adjusted without changing the rule, and every change is logged in `DECISIONS.md`.
  - **OPEN**: unresolved. Listed in `DECISIONS.md` § Open.

Every number in this document is a starting value. Nothing here is claimed to be balanced until simulation and playtests show it (Phase 5).

---

## 1. Product constraints — LOCKED

| Constraint                    | Value                                                                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Players per room              | **2–6**. Six is the preferred full experience. The host can start once at least 2 players are ready. A seventh player is never admitted.                                                                                        |
| Concurrent players, whole app | 12 seats, so two full six-player matches can run at once                                                                                                                                                                        |
| Rooms                         | Private, joined by invitation code or link. No public matchmaking.                                                                                                                                                              |
| Identity                      | Anonymous guest sessions. No accounts, profiles or progression.                                                                                                                                                                 |
| Communication                 | No free-text chat and no voice                                                                                                                                                                                                  |
| Bots                          | **None**: no AI opponents, no simulated players, no filling empty seats. This includes the tutorial. Bot strategies may exist only in offline test and simulation scripts that are never shipped or reachable from the product. |
| Authority                     | The server owns all state, validation, combat, timers, CORE status, missions and victory. The browser only displays.                                                                                                            |
| Data                          | Match data is temporary and deleted after the match.                                                                                                                                                                            |
| Hosting                       | Cloudflare Workers Free and Durable Objects (SQLite). $0 spend, no paid add-ons.                                                                                                                                                |
| Live site                     | The current prototype stays live and unchanged until the owner approves a release.                                                                                                                                              |

## 2. Board

### 2.1 Geometry — LOCKED direction, IMPL details verified by tests

- **Base grid:**
  - A radius-5 hexagon of flat-top hexes: 91 hexes in total (3·5·6 + 1).
  - Hexes use axial coordinates, and every tile has an explicit adjacency list.
- **Six-player breakdown:**
  - 1 CORE.
  - 6 water hexes: the ring around the CORE, which makes it an island.
  - 84 territories: 6 Home Bases, 6 Gates and 72 ordinary land tiles.

  These counts are verified in `tests/hex.test.ts`.

- **Home Bases** sit on the outer ring (5 steps from the centre).
- **Gates** sit on ring 2. Each seat has one Gate, joined to the CORE by one bridge. The CORE is adjacent only to the Gates.
- **Journey:** every seat is exactly 3 walking steps from its Home Base to its Gate, plus the bridge, in every layout.
- **Facilities** (residential, energy, research and others) are **visual only** — LOCKED.

### 2.2 Layouts per player count — IMPL, validated

| Players | Territories | Home Base slots (outer ring, 30 positions) | How it was made fair                                                                                                                                                                       |
| ------- | ----------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 6       | 84          | all 6 corners                              | 60° symmetry: every seat is identical                                                                                                                                                      |
| 5       | 70          | evenly spaced (0, 6, 12, 18, 24)           | No exact symmetry exists for 5 seats on a hex grid. The water layout was hand-authored by a scored offline search, then frozen. **This is the layout to watch most closely in playtests.** |
| 4       | 56          | two facing pairs                           | 180° rotation and mirror symmetry                                                                                                                                                          |
| 3       | 45          | alternate corners                          | 120° symmetry                                                                                                                                                                              |
| 2       | 30          | opposite corners                           | 180° symmetry                                                                                                                                                                              |

Smaller games remove ("submerge") the land farthest from every Home Base. Each player then keeps about the same natural room as in the six-player game, roughly 14 territories, so a small game is not a sparse big map. Ring 2, which holds all Gates and their neighbours, is never submerged.

**Fairness gate** (`src/domain/hex/fairness.ts`): a player count is enabled only if its layout passes every check below. All five layouts pass.

| Metric                                         | Allowed spread between seats |
| ---------------------------------------------- | ---------------------------- |
| Journey to the CORE                            | 0                            |
| Natural region (tiles nearest your Home Base)  | ±1                           |
| Nearest rival Home Base                        | ±1                           |
| Neighbours of the Home Base                    | 0                            |
| Own territories within 2 steps                 | ±1                           |
| Own territories within 3 steps                 | ±1                           |
| Distance from Gate to nearest rival Gate       | ±1                           |
| Minimum natural region                         | ≥ 12                         |
| Every territory reachable from every Home Base | required                     |

The server randomises only what doesn't affect fairness: which seat gets which Home Base, and (IMPL, Phase 6, I-28) the rotation or mirroring of the map, which changes only how it is drawn.

### 2.3 Territory states — IMPL

| State                     | Meaning                                                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Neutral                   | No owner                                                                                                             |
| Owned                     | An owner and 1–8 troops                                                                                              |
| Home Base                 | The player's starting territory                                                                                      |
| Gate                      | The bridge head                                                                                                      |
| CORE                      | Unheld (a guardian) or held                                                                                          |
| Fortified                 | This turn only, revealed when orders are revealed                                                                    |
| Under attack and captured | Shown only during the reveal                                                                                         |
| Valid target              | A per-player highlight computed by the same functions the server uses to validate (`src/domain/conquest/targets.ts`) |

## 3. Troops — LOCKED

- The term is **Troops**. "Presence" is retired.
- **Start:** each Home Base has 4 troops. Players own nothing else.
- **Growth** at the end of every turn:
  - Each owned territory below 3 troops gains +1.
  - Each Home Base gains +2, up to 6.
  - **Recovery (H-17):** a player who owns 3 or fewer territories (Home Base included, CORE not counted) gets +3 on their Home Base, up to 8, instead. Counted after battles and conquests, just before growth.
  - The CORE grows like a normal territory (§9).
- **Maximum on any territory: 8.** Only REINFORCE (and mission rewards, §11) can raise a territory above its growth limit.
- An owned territory always has at least 1 troop. A source must keep 1, so it can send at most `troops − 1`.

## 4. Turn structure — LOCKED

1. **Planning (60 s, server clock; H-44):**
   - Every player places up to **3 orders**. Orders are optional, and an unused slot does nothing.
   - Players can change their orders until they lock.
   - Each order goes privately to the server as it is placed.
   - At the deadline, whatever has been placed counts, whether or not the player locked (IMPL).
   - If every connected player has locked, the turn resolves early (IMPL). A lock never moves the deadline for anyone else.
   - Orders and locks are stamped with their turn; the server refuses any that arrive after the deadline or for an earlier turn (I-55).
2. **Resolution:** the server resolves all orders at the same moment (§8). Each player then sees their own outcome in a popup at the top of the screen (H-46); the full turn report is one tap away.
3. The next turn's event is revealed and planning restarts.

No player ever sees another player's orders before they are revealed. Click order, lock order and seat number never affect any outcome.

## 5. Order rules — LOCKED

| Rule                                             | Value                                                                                                                                                                                                                              |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orders per turn                                  | 3, any mix, repeats allowed                                                                                                                                                                                                        |
| Validation                                       | Every order is checked against the **start-of-turn** board, so new territory can't be chained in one turn                                                                                                                          |
| Several ATTACKs on one target by the same player | Allowed; the forces combine                                                                                                                                                                                                        |
| FORTIFY                                          | Once per territory                                                                                                                                                                                                                 |
| CONQUER                                          | Once per target                                                                                                                                                                                                                    |
| REINFORCE                                        | May repeat. Destinations are capped at 8 troops; any overflow stays at the source.                                                                                                                                                 |
| One source used by several orders                | Allowed, but the total sent never exceeds `troops − 1`. Troops reinforced in this turn may attack or conquer this turn, but not be reinforced onward (IMPL: I-10). A set that would overspend is refused when placed (IMPL: I-06). |
| Troop amounts                                    | ATTACK and REINFORCE default to "all but 1", with a stepper to change it (IMPL)                                                                                                                                                    |
| Overspending (H-14)                              | Refused when placed, never silently reduced. The planner shows the troops free at the source, those already committed to the player's other orders, and the reason an order is refused. The server checks again at resolution.     |
| Orders that fail validation at the deadline      | Dropped and listed in that player's turn report                                                                                                                                                                                    |

## 6. Commands — LOCKED

- **CONQUER:**
  - Target: an empty neutral territory next to one you own. Never the CORE.
  - Moves 1 troop from an adjacent territory you own.
  - The new territory starts with 1 troop.
  - If two or more players CONQUER the same tile, it is a **standoff**: nobody takes it, and each troop returns to its source if the player still owns it (IMPL: I-11).
- **ATTACK:**
  - Target: an enemy territory next to one you own that has troops to spare.
  - **Home Bases can never be attacked.**
  - The CORE can be attacked only by a qualified player, and only from their eligible Gate (§9).
- **FORTIFY:**
  - Target: one of your territories. Gives +2 defence this turn.
  - Never stacks.
  - Home Bases are not offered as targets (IMPL), because they cannot be attacked.
- **REINFORCE:**
  - Moves troops from one of your territories to another, along a path of at most **3 steps through your own territory**.
  - Bridges count as steps when you hold the CORE.
  - Arrives before any battle in the same turn.

## 7. Combat — LOCKED formula

Combat is deterministic: there are no dice. Each attacked territory is resolved on its own, after all departures.

1. **Sides:**
   - Each attacking player is one side, with the total troops they sent.
   - Pincer partners count as one side (§10).
   - Independent rival attacks never combine.
2. **Defence** = troops + 2 if fortified.
3. **Capture:** if exactly one attacking side is **strictly larger than every other side, including the defence**, it captures the territory:
   - Its survivors = its strength − the next-largest side (the defence or a rival attacker).
   - The survivors move in.
   - Every other troop on that territory is lost.
4. **Otherwise the defender holds:**
   - Every attacking side loses everything it sent.
   - The defender loses (largest attacking side − 2 if fortified, else − 0), but keeps at least 1.
5. A failed attack costs exactly the troops that were sent.

**Worked examples** (these become unit tests in Phase 2):

| #   | Situation                                                         | Calculation                                | Result                                                           |
| --- | ----------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------- |
| 1   | 5 attack 3                                                        | 5 > 3                                      | Captured, 2 move in                                              |
| 2   | 5 attack 3, fortified                                             | defence 3 + 2 = 5; tie                     | Holds. Attacker loses 5. Defender loses 5 − 2 = 3, floored to 1. |
| 3   | 7 attack 3, fortified                                             | 7 > 5                                      | Captured, 2 move in                                              |
| 4   | 4 attack 6                                                        | 4 ≤ 6                                      | Holds. Attacker loses 4. Defender loses 4, leaving 2.            |
| 5   | 3 attack 1, fortified                                             | 3 ≤ 3                                      | Holds. Defender loses 3 − 2 = 1, floored to 1.                   |
| 6   | Rivals: A sends 4, B sends 3, against 2                           | A is the strict maximum; next largest is 3 | A captures with 4 − 3 = 1. B and the defender lose everything.   |
| 7   | Rivals: A sends 4, B sends 4, against 2                           | Tie at the top                             | Holds. A and B lose everything. Defender loses 4, floored to 1.  |
| 8   | Rivals: A sends 6, B sends 2, against 3 fortified (5)             | A is the strict maximum; next largest is 5 | A captures with 6 − 5 = 1                                        |
| 9   | Simultaneous: A attacks X from P with 5, while B attacks P with 3 | Departures happen first, so P keeps 1      | X is resolved on its own. P: 3 > 1, so B captures P with 2.      |
| 10  | Pincer: A 3 + D 3 = 6, against 3 fortified (5)                    | 6 > 5                                      | Captured with 1. The lead takes the territory.                   |

### 7.1 CORE attack threshold — derivation

- An unheld CORE has a guardian of **6**.
- Capturing it needs a side **strictly larger than 6**, so **at least 7** attacking troops.
- The CORE touches only Gates, so an attack must come from an eligible Gate the attacker owns (§9). A source always keeps 1 troop, so the Gate must hold **8** troops to send 7.
- 8 is also the maximum on any territory, so a lone Gate at full stack wins by exactly 1: **7 vs 6, captured with 1 survivor**.
- The guardian is never fortified.
- The CORE opens to attack on turn 5 (H-20); a Gate can be stacked before then.
- Gates grow only to 3 on their own, so the stack must be built with REINFORCE. That build-up is visible to everyone. Reinforcements arrive before battles, so a Gate at 4 plus a REINFORCE of 4 (the same turn) can then send 7.
- A player who holds two eligible Gates (both captured from rivals) can combine 4 + 3 = 7 from both.

## 8. Resolution order — LOCKED principle, IMPL steps

1. Validate every order against the start-of-turn board.
2. Raise FORTIFY shields.
3. All REINFORCE moves happen at once.
4. All ATTACK and CONQUER forces leave their sources at once.
5. Resolve battles (§7) and CONQUER standoffs (§6). These are independent of each other, so their order does not matter.
6. Growth (§3).
7. CORE: qualification, hold progress, victory check (§9).
8. Missions: completion and rewards (§11).
9. Expire shields and advance PACT timers. Reveal the next event.

IMPL: the turn's event (§12) is part of the start-of-turn board, so validation in step 1 and every later step use the same event.

## 9. The CORE campaign — LOCKED

- **Qualify** (checked against the start-of-turn board). The player needs both:
  - At least **9 territories**. Gates count; the CORE does not.
  - An **eligible Gate** (Contested Gates, H-32): a Gate they own that is **not the Gate of their own region**, joined to their Home Base by an unbroken route of their own territories. The route may not pass through the CORE or another Home Base. Your own region's Gate is for defence: recapturing it never makes it usable to you. On the 2-player board the two **Free Gates** belong to no region and either player may use them.
- **Assault:**
  - Only a qualified player may attack the CORE, and only **from that eligible Gate**, across its bridge. An attack from any other tile, including the player's own region's Gate, is refused.
  - **The CORE cannot be attacked before turn 5 (H-20).** Before then players may expand, reinforce, stack their Gates and prepare. The earliest possible capture is therefore turn 5, and the earliest possible CORE victory is turn 8 (Hold 1, 2, 3 at the ends of turns 6, 7, 8).
  - The guardian has 6 troops and resets to 6 at the end of every turn while the CORE is unheld (§7.1).
- **Hold:**
  - At the end of each turn after the capture, Hold goes up by 1 if the holder:
    - still holds the CORE,
    - still has at least 9 territories, and
    - still has an unbroken route from their Home Base to an eligible Gate.
  - If any condition fails, Hold resets to 0. The holder keeps the CORE if they still own it.
  - **Hold 3/3 wins** at that turn end; the match ends after that turn's report. A CORE taken on turn 30 wins on turn 33: there is no deadline.
  - No event pauses, freezes or changes the Hold counter (H-21).
  - The CORE grows up to 3 and can be reinforced and fortified.
- **Interruption:**
  - Qualified rivals can storm the CORE across the bridge of their own eligible Gate.
  - Any rival can break the holder's chain, including by taking the holder's Gate.
- **Public tracker:**
  - Every player's territories against the 9 required, whether they hold an eligible Gate, and whether its route is connected.
  - The CORE holder's ring, 0/3 to 3/3.

## 10. PACTs — LOCKED baseline

- **Pincer** (replaces the Joint Strike; GATE_REDESIGN.md §A7, H-32):
  - Only the target owner's **two neighbours in the seating ring** can form a Pincer against it (departed seats are skipped; 3+ players). The target is ordinary land or a Gate. Never the CORE, a Home Base or neutral land.
  - Proposed during planning, naming the partner, the target and the **lead**. Both partners need an own territory next to the target that can attack it.
  - If accepted, both partners place their own ATTACK on the target; their troops fight as **one side**, and each event modifier applies once to that side.
  - On a capture the **lead** takes the territory and the **supporter gains +1 troop on their Home Base**, up to 8 (H-34). Both get credit towards the Diplomat mission.
  - Validation is atomic: if either order is missing or refused, there is no Pincer and the other order resolves as a normal lone attack.
  - The same pair cannot form a Pincer two turns in a row.
- **Truce:**
  - No aggression between the two players for 2 turns. Not enforced by the server.
  - Attacking a truce partner is a public **Betrayal**: a visible Betrayal marker for 3 turns. There is no other penalty (H-35).
  - A Truce grants no Gate rights.
- **Limits:**
  - At most one accepted Pincer and one Truce per player per turn.
  - A PACT never adds orders and never moves troops by itself.
- IMPL (I-25, I-27): proposals and accepted Pincers are private to the two players until the reveal; an accepted Truce is public and covers the turn it is accepted and the next; both partners must be able to attack the Pincer target.

## 11. Secret missions — LOCKED (H-28, H-29; approved 2026-12-10)

- Each player is dealt 2 missions from different categories and chooses 1, privately. One mission per player.
- The chosen mission can be reopened at any time during play.
- It stays hidden from opponents until the results screen.
- IMPL (I-23, I-24, I-26, H-29): the choice is made during turn 1 (whoever has not chosen keeps the first card), and progress counts from turn 1; there is no pre-match briefing phase. Rivals see the troops arrive on the Home Base, but not why, until the results. How each mission is counted is in I-26 and I-37 to I-39.
- **Reward** (once, at the end of the turn it is completed): **+3 troops on the player's Home Base**, capped at the 8-troop maximum; any excess is lost (H-34). Missions never decide the winner.
- Missions are secondary objectives. Their balance is judged in real multiplayer playtests, and a mission is changed only if it proves impossible, exploitable or genuinely unbalanced (H-30).

| Mission    | Category   | Completed when                                                                                                                                          |
| ---------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pathfinder | Expansion  | You have conquered 7 neutral territories (a standoff doesn't count)                                                                                     |
| Heartland  | Expansion  | You own a connected group of 10 territories that includes your Home Base, at the end of a turn (the CORE doesn't count)                                 |
| Raider     | Aggression | You capture a territory from an opponent                                                                                                                |
| Breaker    | Aggression | You capture a fortified territory, or a territory holding at least 4 troops when the battle began. The CORE doesn't count                               |
| Bulwark    | Defence    | You repel an attack in which the attacking side sent at least 3 troops                                                                                  |
| Avenger    | Defence    | You recapture a territory an opponent took from you, or capture a territory from a player who owned more territories than you at the start of that turn |
| Vanguard   | CORE       | You are qualified for a CORE assault (9 territories and the Home → Gate chain) at the end of any turn                                                   |
| Diplomat   | PACT       | You complete a successful Pincer, as lead or supporter                                                                                                  |

Every mission can be completed at every player count; tests prove each one on all five boards. In a 2-player game, Diplomat cannot be completed, because a Pincer needs a third player as the target, so it is not dealt in 2-player games (I-08). The reasoning, difficulty and known exploits for each condition are in `docs/MISSION_PROPOSAL.md`.

## 12. Events — LOCKED (H-16, H-21, H-24; pool approved 2026-12-10)

- One public event per turn from turn 2, shown at the start of planning and lasting that turn only. The next turn's event is revealed with the turn report (§8 step 9).
- **Events run in cycles of 19** (H-36): each cycle deals all 19 events once, without replacement, in a fresh order. A new cycle never opens with the event that closed the previous one, so no event appears on two turns in a row. The deck is extended one cycle at a time from the match's seed, so it never runs out however long the match lasts.
- **Core Tremor and Sealed Bridges are only dealt from turn 5.** Every other event may appear from turn 2. Only the current event and, on the turn report, the next one ever leave the server.
- **No event pauses, freezes or otherwise changes the CORE Hold counter** (H-21). The CORE cannot be attacked before turn 5, whatever the event (H-20).
- Events never add orders, never move troops on their own, and never compromise Home Base protection.
- The exact effects, balance notes and reasons are in `docs/EVENT_POOL.md`. IMPL details are I-31 to I-36.

| Event             | Effect this turn                                                                                                                                                         | Earliest |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| Bountiful Harvest | Growth doubled: territories +2 up to 3; Home Base +4 up to 6; a recovering Home Base **+6 up to 8**, instead of its +3 (Q1); a held CORE +2 up to 3                      | 2        |
| Iron Walls        | FORTIFY gives +3                                                                                                                                                         | 2        |
| Blitz             | A tie between the strongest attacking side and the defence goes to the attacker, which moves in with **1 troop** (Q2). A tie between attacking sides is still a standoff | 2        |
| Open Roads        | REINFORCE reaches up to 5 steps                                                                                                                                          | 2        |
| Land Rush         | CONQUER costs no troop; the new territory still starts with 1                                                                                                            | 2        |
| Rally Call        | The player or players with the fewest territories gain +3 troops on their Home Base, up to 8                                                                             | 2        |
| Core Tremor       | An unheld CORE's guardian is 4. A held CORE cannot be fortified                                                                                                          | 5        |
| Calm Waters       | No effect                                                                                                                                                                | 2        |
| Supply Lines      | Every REINFORCE delivers 1 extra troop; the source loses only the chosen amount; the destination is still capped at 8 and any excess is lost                             | 2        |
| Scorched Earth    | Territories, Gates and a held CORE do not grow; Home Bases grow as usual (recovery included); an unheld guardian still resets to 6                                       | 2        |
| Mud Season        | ATTACKs can send at most 4 troops from any one territory; attacks on the CORE are exempt                                                                                 | 2        |
| Frontier Fever    | A successful CONQUER leaves 2 troops instead of 1; it still costs 1                                                                                                      | 2        |
| Hard Ground       | A defender that holds loses at most 1 troop                                                                                                                              | 2        |
| War Drums         | Every attacking side gets +1 strength                                                                                                                                    | 2        |
| Exhaustion        | Every attacking side gets −1 strength (the troops still leave); attacks on the CORE are exempt                                                                           | 2        |
| Lull              | No ATTACK on ordinary territories; Gates and the CORE can still be attacked; CONQUER, FORTIFY and REINFORCE as usual                                                     | 2        |
| Swift Currents    | REINFORCE reaches only 1 step                                                                                                                                            | 2        |
| Sealed Bridges    | No REINFORCE across a Gate–CORE bridge, in either direction; attacks across bridges work as usual                                                                        | 5        |
| Prosperity        | Territories and Gates grow +1 up to 4 instead of 3; Home Bases and the CORE as usual                                                                                     | 2        |

## 13. No elimination, recovery and leaving — LOCKED (H-13, H-17)

- Home Bases can never be attacked or captured, and never stop growing (+2 a turn, up to 6).
- A player therefore always owns at least one territory and can always issue a legal order: REINFORCE or ATTACK from home, or CONQUER next to home.
- Rally Call gives occasional catch-up.
- **Recovery growth** (§3): with 3 or fewer territories, the Home Base grows +3 up to 8 instead of +2 up to 6. It stops automatically at 4 territories. Testing must show that no player can become permanently unable to act, and that recovery can't be farmed.

### 13.1 Leaving a match (forfeit)

- Leaving voluntarily is an immediate **forfeit**. The game asks for a clear confirmation first.
- A disconnected player keeps their seat for 2 minutes. If they don't reconnect in time, they depart and forfeit.
- A departed player's ordinary territories become neutral with 0 troops; a CORE they held returns to its guardian.
- Their Home Base becomes an **abandoned landmark**: no growth, no orders, and it counts for nothing (territories, CORE qualification, scoring). It still can't be attacked or conquered.
- A departed player cannot rejoin that match and ranks last.
- If exactly one active player remains, they **win by forfeit**. With two or more, the match continues.
- This is a forfeit rule only. Normal play can never eliminate a player.

## 14. Victory, draws and the end of a match — LOCKED (Final Lock, H-31, H-33)

- **There is no turn limit** and no match length to choose. Quick, Standard and Extended are removed, and so is Influence.
- A match ends only in one of four ways:
  1. **CORE victory:** a player reaches Hold 3/3 (§9). They win alone.
  2. **Forfeit:** only one active player remains (§13.1). They win alone.
  3. **Unanimous draw:** every active player accepts a draw proposal. Nobody wins.
  4. **Abandoned:** every player has left. Nobody wins.
- **Draw proposals:**
  - Any active player may propose a draw during planning, from turn 1. Their own vote counts as yes.
  - Every other active player must accept. One decline ends the vote and the match continues.
  - A vote nobody finishes expires when the planning phase ends, and the match continues.
  - After a declined or expired proposal, the proposer may not propose again for 3 turns (`DRAW_COOLDOWN_TURNS`). Other players may.
  - Only one vote is open at a time. If the proposer leaves, the vote is cancelled; if someone else leaves, the remaining players' votes decide.

### 14.1 Match duration and overtime (H-39)

- **Turns 1–20 are the standard match.** The top bar shows "I / XX" to "XX / XX".
- **If nobody has won by the end of turn 20, overtime begins**, in blocks of five turns: Overtime I is turns 21–25, Overtime II turns 26–30, and so on, without end. The top bar shows the turn, the block and its range, and each block opens with a short announcement.
- **Overtime is a label only.** Every rule is unchanged: three orders a turn, the same commands, events, PACTs, growth, missions and the CORE Hold. The only win is still the CORE (or a forfeit); draws and leaving work as before. Nothing about overtime is stored; it is worked out from the turn number (`src/domain/conquest/stage.ts`).

- **Results** show: how the match ended; for a CORE win, the victor, their faction and Gate, how they qualified (territories, Gate, route), the capture turn and the Hold ring; the final board with the winning route; every player's statistics (for information only, never a ranking that decides anything); and a timeline of the match's key moments.

## 15. Tutorial — LOCKED

- A guided, interactive tutorial built on **fixed example boards**. No opponents act.
- It highlights legal moves and walks through:
  - CONQUER, ATTACK, FORTIFY and REINFORCE.
  - Attacking and defending.
  - A PACT.
  - The connected route and the CORE victory.
- It has no time pressure.

## 16. Visual direction — LOCKED

- **Style:** bright and premium. Turquoise water, lush green floating islands in a 2.5D view, white and light-grey modern facilities, and restrained orange accents. Never dark or militaristic.
- **Artwork:** the board and buildings are drawn in code and painted with real photographic materials (H-42): CC0 photo textures for grass, meadow, cliffs, shore, marble, sandstone walls, clay roof tiles and linen, plus a sea, sky and limestone baked in-house. Faction colours are kept as dyes on these materials. Textures live in `public/textures/` (credits in its README).
- **Flags (H-41):** every player flies one of the **twelve zodiac signs** (Aries to Pisces), each with its own colour and a gold-thread glyph. A sign can be taken by one player per room. Flags are cosmetic only. Player names are free text as before.
- **References:**
  - The floating-island reference (in the repository) sets the environment.
  - The hex-board reference will be added by the owner.
- **Roman theme** (Phase 4): marble panels, Greek-key trim, Roman numerals for turns and order slots, gilded standards, cypresses, vineyards, ruins, aqueduct-style waterfalls, drifting clouds and a living sea. Every animation respects reduced motion.

## 17. Layout — LOCKED (Final Lock, H-37)

- **The map is the screen.** It fills the viewport on every device; the interface floats over it as a HUD: a top bar (turn, timer, event, locks, draw, fullscreen, sound, leave), a command bar (three Roman-numbered slots, the four commands, Lock), and tabbed panels (Report, Event, PACTs, CORE, Mission, Players).
- **Desktop** (at least 1100 × 560): panels dock beside the map, which fits into the space left.
- **Phones are landscape-only (H-40):** every screen (home, create and join, lobby, tutorial, How to Play, rules, match and results) is laid out for a phone held sideways and fits the screen with **no vertical or horizontal scrolling**; long texts are split into pages and scale down to fit. Touch targets are at least 44 px. Panels slide over the map and close with ✕ or Esc; a fullscreen button also locks the orientation to landscape on Android.
- **Held upright, a phone shows only a "turn your phone sideways" card** (`OrientationGate`). The app stays mounted underneath, so a match, its orders and the connection survive rotation. iPhone Safari cannot lock the orientation, so the card is what keeps the layout landscape there. Tablets and desktop windows are never blocked.
- **Camera:** the map opens on Fit (the whole board), and the player's zoom and pan are remembered for that room in the browser session. The Fit button always returns to the whole board.
