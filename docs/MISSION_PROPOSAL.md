# Revised missions (was OPEN-7)

**Status: approved by the owner on 2026-12-10 (H-28 to H-30) and implemented** in `src/domain/conquest/missions.ts`, with tests in `tests/phase5.test.ts`. The approved choices are Avenger Option A, Breaker Option A and Bulwark with the 3-troop guard. Missions are still chosen during turn 1 (I-23), with no pre-match briefing. This document is kept as the record of each condition's reasoning, difficulty and exploits. The scripted rates below were measured before approval, are indicative only, and are not used to retune missions (H-30).

Per the owner's direction (H-27), there is one secret secondary mission per player, the reward stays +3 Influence and +3 troops on the Home Base once, and missions stay secondary to territory and the CORE. Each mission below shows its exact condition, expected difficulty, player counts and potential exploits.

## How to read the difficulty column

- **Expected difficulty** is a judgement about human play, from the rules:
  - the earliest turn the mission can possibly be completed (all three orders used for it), and
  - what it needs from other players.
- **Scripted rate** is the share of seats whose scripted play would have met the condition by the end of the match, in 1,800 matches of `npm run simulate`. The table "Proposed mission conditions" in `docs/SIMULATION_REPORT.md` has each player count.
- **These rates are indicative only, not human-game evidence (H-27).** The scripted policies trade land far less than people do, so every aggressive or defensive mission is understated.

## The approved table

Unchanged throughout:

- Progress counts from turn 1 and the mission completes at most once, at the end of the turn its condition is met (§8 step 8).
- Joint Strike captures credit the proposer as captor (I-26), and Diplomat credits both partners.
- Changes from the current mission are in **bold**.

| Mission    | Category   | Exact completion condition                                                                                                                                                                              | Players                     | Earliest               | Expected difficulty                                                                                                                                                                       | Scripted rate (2P → 6P)                                   | Potential exploits                                                                                                                                                                                                       |
| ---------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pathfinder | Expansion  | Win **7** CONQUERs of neutral territory (a standoff doesn't count).                                                                                                                                     | 2–6                         | Turn 3                 | **Moderate.** Every seat has about 14 territories of natural room on every board, so 7 needs steady expansion through the first half, not a lucky start. Still the most reliable mission. | 97 / 96 / 91 / 87 / 89%                                   | None found: neutral land can't be created, and a player can't give up land to re-conquer it. Land neutralised by a departed player counts, as it does now.                                                               |
| Heartland  | Expansion  | Own a connected group of **10** territories, including your Home Base (the CORE doesn't count), at the end of a turn.                                                                                   | 2–6                         | Turn 3                 | **Moderate.** One more than CORE qualification, so it rewards a solid core of land. Overlaps with Vanguard: see note 1.                                                                   | 81 / 87 / 83 / 81 / 82%                                   | None found.                                                                                                                                                                                                              |
| Vanguard   | CORE       | Unchanged: be qualified for a CORE assault (9 territories and an unbroken Home → Gate chain) at the end of any turn.                                                                                    | 2–6                         | Turn 3                 | **Moderate.** Everyone who goes for the CORE meets it on the way.                                                                                                                         | 83 / 83 / 79 / 78 / 76%                                   | None found.                                                                                                                                                                                                              |
| Raider     | Aggression | Capture **1** territory from an opponent by ATTACK.                                                                                                                                                     | 2–6                         | Turn 3 (first contact) | **Easy to moderate.** Needs contact with a rival. In 2-player games contact comes later, as the Home Bases are farthest apart.                                                            | 8 / 21 / 36 / 44 / 51%                                    | **Gifted capture:** a friend leaves a weak territory for you to take. It costs them a territory (−1 Influence) and you gain +3; with a Truce in force it's a public Betrayal. Accepted as table talk, like any alliance. |
| Bulwark    | Defence    | Repel **1** attack on your territory in which the attacking side sent **at least 3 troops** (recommended; see note 2).                                                                                  | 2–6                         | Turn 3 (first contact) | **Moderate, and reactive:** someone must attack you. Holding a front line with FORTIFY makes it likely.                                                                                   | 2 / 8 / 15 / 19 / 22% (unguarded: 5 / 13 / 23 / 30 / 36%) | **Token attacks:** without the 3-troop guard, an ally can send 1 troop at you and hand you the mission for 1 troop. The guard makes that cost at least 3 troops.                                                         |
| Diplomat   | PACT       | Complete **1** Joint Strike that captures its target (proposer or partner).                                                                                                                             | 3–6 (not dealt in 2P, I-08) | Turn 3 (first contact) | **Moderate.** Needs a partner who shares a border with a third player's territory and is willing to accept. Easier with more players.                                                     | – / 10 / 23 / 39 / 45%                                    | **Arranged strikes** are the point of the mission. The partner rule (no Joint Strike by the same pair two turns in a row) and the third-player target rule stay.                                                         |
| Avenger    | Defence    | **Option A (recommended):** recapture a territory an opponent took from you, **or capture a territory from a player who owned more territories than you at the start of that turn.**                    | 2–6                         | Turn 3 (first contact) | **Moderate.** No longer needs a loss first: it rewards taking land from whoever is ahead of you, a natural catch-up aim that supports the leader-check balance.                           | 7 / 17 / 28 / 34 / 41%                                    | **Staying small on purpose:** owning fewer territories to qualify costs Influence and growth, so it's self-defeating. **Gifted capture:** as for Raider.                                                                 |
| Breaker    | Aggression | **Option A (recommended):** win an attack against a fortified territory, **or capture an opponent's territory that held at least 4 troops when the battle began.** The CORE doesn't count (see note 3). | 2–6                         | Turn 3 (first contact) | **Moderate.** Needs a deliberate, well-stacked attack (5+ troops, or 4 under War Drums or Blitz) rather than luck in guessing a FORTIFY.                                                  | 2 / 4 / 8 / 10 / 12%                                      | **Gifted stack:** a friend parks 4 troops and lets you take them. It costs them the territory and the troops, which is more than the mission gives.                                                                      |

### What the indicative rates say

- **Compared with the current missions** (2P → 6P, same 1,800 matches; see `docs/SIMULATION_REPORT.md`):

  |                            | Current      | Proposed              |
  | -------------------------- | ------------ | --------------------- |
  | Spread across all missions | about 0–100% | 2–97%                 |
  | Pathfinder                 | 98–100%      | 87–97%                |
  | Heartland                  | 91–97%       | 81–87%                |
  | Raider                     | 1–30%        | 8–51%                 |
  | Bulwark                    | 1–20%        | 2–22%, with the guard |
  | Diplomat                   | 5–23%        | 10–45%                |
  | Avenger                    | 0–17%        | 7–41%                 |
  | Breaker                    | 1–6%         | 2–12%                 |

- **Breaker stays the hardest** even with Option A, because scripted players rarely stack 5+ troops against a well-held territory. Human players stack deliberately, so it should be easier in real games. If playtests confirm it stays rare, the next step would be "at least 3 troops" instead of 4.
- **Correction after approval.** The pre-approval Breaker figure (2–12%) wrongly included captures of a CORE held by another player, which the approved condition excludes. Measured as implemented, Breaker is 1 / 3 / 5 / 6 / 7% (2P → 6P) in the same 1,800 matches (`docs/SIMULATION_REPORT.md`). As agreed (H-30), this does not reopen the condition; playtests decide.
- **2-player games remain the hardest for the contact missions** (Raider, Bulwark, Avenger, Breaker): the two Home Bases are farthest apart and the scripted 2-player games trade very little land.

## Alternatives offered (not chosen)

- **Avenger, Option B (defensive):** recapture a territory an opponent took from you, **or** end 3 turns in a row without losing a territory while owning at least 8.
  - It keeps the Defence flavour.
  - But it's easy in quiet games, especially 2-player ones, where nobody attacks.
- **Breaker, Option B:** the owner's suggested wording, "capture a fortified territory OR successfully defeat a territory defended by at least 4 troops".
  - Here "defended by" counts the defence (troops + FORTIFY bonus), so a 2-troop territory fortified with Iron Walls (2 + 3) would also qualify.
  - Option A counts the troops alone, which is simpler to read on the board.
- **Bulwark without the guard:** exactly "Repel 1 attack". It's the simplest, but has the token-attack exploit above.

## Notes

1. **Heartland and Vanguard overlap.** At 10 and 9 territories, a player heading for the CORE is likely to meet both. They are in different categories, so one player is never dealt both. If the owner wants a clearer split, Heartland could instead require 10 territories **without** a Gate. That's not recommended, because it's harder to read.
2. **Why the 3-troop guard on Bulwark.** At "repel 1", the cheapest way to complete it is a friend's 1-troop attack. 3 troops makes a staged repel cost the friend as much as a normal attack, without hurting a genuine defence: real attacks are almost always 3 or more.
3. **Why the CORE doesn't count for Breaker.** The unheld CORE has a guardian of 6, so every CORE capture would also complete Breaker. The CORE already gives +5 Influence and its own win, and missions should stay secondary to it.
4. **Events.** The approved events change some thresholds for one turn: War Drums, Blitz and Exhaustion change battle strength; Lull blocks attacks on ordinary land; Land Rush and Frontier Fever change CONQUER. A capture or repel under any event counts like any other.
5. **Dealing.** Unchanged: 2 missions from different categories, choose 1. The categories stay as shown, including Avenger in Defence, so Bulwark and Avenger are still never dealt together.

## Owner decisions (2026-12-10)

1. Avenger: Option A approved.
2. Breaker: Option A approved (fortified capture, or a garrison of at least 4; the CORE doesn't count).
3. Bulwark: the 3-troop guard approved.
4. Mission choice: keep I-23. Choose during turn 1; progress counts from turn 1; no pre-match briefing.
5. One secret mission per player; no easy-plus-hard pairing. Reward unchanged: +3 Influence and +3 troops.
6. Pathfinder, Heartland, Vanguard, Raider and Diplomat as in the table above.
7. No further scripted tuning: balance is judged in real playtests, and a mission changes only if it proves impossible, exploitable or genuinely unbalanced.

Implementation details are I-37 to I-40 in `docs/DECISIONS.md`.
