# CONFLUENCE — Hex Conquest Redesign Report

**Status:** historical proposal, approved on 2026-12-10 with the changes recorded in `docs/DECISIONS.md`. **The canonical rules now live in `docs/SPEC.md`**, which supersedes this report (including its player count: 2–6).
**Date:** 2026-12-09
**Player count:** 6 players per match, fixed. You set the maximum to 6 during the review, and the directive sets the minimum at 6.
**Supersedes, once approved:** the nine-node gameplay in GDD v2.2 and `docs/DECISIONS.md` D-01 to D-16, wherever they conflict.

How to read the labels:

- **[Approved]**: stated in your redesign directive. I will not change it.
- **[Recommended]**: my proposal. It is not a rule until you approve it.
- **[Open]**: you need to choose. Section D gives the options and my recommendation.

Every number below is a starting value for playtesting. None of it is proven balanced. Balance claims need simulation or playtest evidence (Phase 7), and this report has neither yet. The board measurements in B.2 are the exception: they come from a geometry script, not guesses.

---

## A. Audit of the existing prototype

### A.1 What the current application does

The current build is a complete, deployed game, but for the wrong design. In it:

- 2–8 players play on 9 fixed nodes: 8 outer nodes and 1 CORE.
- Each player has 12 Presence tokens, with at most 4 on a node.
- Each round, every player takes one action: EXPAND, SHIFT, DISRUPT or FORTIFY.
- Each round runs these phases: event, negotiation, actions, reveal, scoring.
- Rounds use PACT presence bonuses, six objectives, nine events and a Beacon win.
- Matches last 5, 7 or 9 rounds.

The infrastructure around the game is solid and tested:

- Private rooms, invitation codes and links.
- Anonymous guest identities. The session token is sent as the first message and stored only as a hash.
- A 12-seat cap across the whole application.
- Two-minute reconnection grace, timers and deletion of match data after it ends.
- Each player receives only their own private view of the state.
- Results, rematch, sound, a light visual theme, and deployment on Cloudflare Workers Free.

### A.2 What can be reused

| Area                                                                                          | Files                                                                                     | Verdict                                                                |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Room server: rooms, sessions, hibernating WebSockets, alarms, grace                           | `src/server/room.ts`, `worker.ts`, `env.ts`                                               | **Reuse.** Replace the game-phase handlers, keep the plumbing.         |
| Global seat cap and room-code registry                                                        | `src/server/registry.ts`                                                                  | **Reuse as is.**                                                       |
| Session and auth protocol                                                                     | `src/client/lib/session.ts`, `useRoom.ts`, `api.ts`, `clock.ts`, `src/shared/protocol.ts` | **Reuse.** Add new message types for orders.                           |
| Per-player private view pattern                                                               | `src/shared/view.ts`                                                                      | **Reuse the pattern.** Rewrite the contents for the hex state.         |
| Seeded random numbers                                                                         | `src/domain/rng.ts`                                                                       | **Reuse.**                                                             |
| Home, create, join, identity, lobby screens                                                   | `src/client/screens/*`, `IdentityForm`, `Avatar`, `Emblem`                                | **Reuse.** Set the player count to exactly 6.                          |
| Sky, UI kit, sound, sound toggle, base styles                                                 | `Sky.tsx`, `ui.tsx`, `sfx.ts`, `base.css`, `screens.css`                                  | **Reuse.**                                                             |
| Facility illustrations (SVG buildings)                                                        | `src/client/board/Facility.tsx`, `iso.tsx`                                                | **Reuse as tile art.** Shrink and extend to cover more facility types. |
| Mission pick and mission card, HUD timer pill, results layout, confetti                       | `Overlays.tsx`, `Hud.tsx`, `Results.tsx`                                                  | **Reuse the shells.** Rewrite their contents.                          |
| Testing setup: vitest, fast-check, WebSocket end-to-end tests, Playwright, simulation harness | `scripts/*`, tests                                                                        | **Reuse the harnesses.** Rewrite the scenarios.                        |

### A.3 What cannot be reused

- **Rules engine.** `board.ts`, `actions.ts`, `resolve.ts`, `scoring.ts`, `objectives.ts`, most of `constants.ts`, and the round flow in `match.ts`. All of it assumes 9 nodes, Presence tokens and one action per round. It will be replaced, not patched.
- **Board UI.** `Board.tsx`, `layout.ts`, `ActionPanel.tsx`, `actionDraft.ts`, `Diplomacy.tsx` and `describe.ts` are built around node circles and the single-action flow. They will be replaced.
- **Test bots and simulation.** `bots.ts` and `sim.ts` will be rewritten for hex orders. Bots remain test-only and never appear in the product.

### A.4 Can the architecture support the hex game?

Yes, with no new services. The game state fits easily in the room's storage:

- 91 tiles, each with an owner, a troop count and a type, plus about 24 orders a turn.
- A full board update is around 5–8 KB.
- Resolving a turn is a few thousand simple operations.

Over Workers Free, a 30-second turn sends a handful of messages per player, the same order of traffic as today. I will recheck the free-tier limits before deploying.

One structural change: the old separate "negotiation" and "actions" phases merge into a single **planning** phase. That is a simplification.

### A.5 Two things to note before any code changes

1. **The hex board reference image is not in the repository.** `reference/` holds only the floating-island image (`confluence_visual_reference.png`). Please add the hex board reference to `reference/`. Until then, the geometry below follows your written description.
2. **The project is not under version control.** I recommend initialising git and committing the current prototype as a baseline before Phase 1. That keeps the old game recoverable. The live site would stay on the old game until the new one passes Phase 7.

---

## B. New gameplay blueprint

### B.1 Terminology [Recommended]

| Term          | Meaning                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Territory** | One hexagon on the map.                                                                                                               |
| **Troops**    | The number standing on a territory: its garrison. Ownership and troops are separate. A territory you own always has at least 1 troop. |
| **Home Base** | Your starting territory. It cannot be captured (see B.16).                                                                            |
| **Gate**      | The one territory in each player's direction that connects to the CORE by a bridge.                                                   |
| **CORE**      | The central objective, on its own island.                                                                                             |
| **Orders**    | Your 3 instructions per turn.                                                                                                         |
| **Commands**  | The four order types: CONQUER, ATTACK, FORTIFY, REINFORCE.                                                                            |
| **Influence** | The fallback score, used only if nobody wins at the CORE.                                                                             |
| **Hold**      | Your CORE progress, 0/3 to 3/3.                                                                                                       |

"Presence" is retired. "Troops" is plainer for a first-time player, and the art can show them as small figures in faction colours, so it does not need to look militaristic.

### B.2 The hex board

**[Recommended] Structure**

- The board is a hexagon made of hexagonal territories.
- The CORE sits at the centre on its own island.
- The ring of six hexes around the CORE is water.
- Each player has one **bridge**. It joins their Gate (a territory two steps from the centre) to the CORE.
- Every territory touches its six neighbours. Edges of the board and the water ring have no neighbours.

**Why the CORE is an island:** with exactly 6 players, the CORE's six land neighbours would also be fair. Without the island, though, those six approach tiles touch each other, so every player's final step towards the CORE would be a brawl with both neighbours. With the island, the Gates sit two steps apart, which keeps the last push contested but readable. The bridges also match the elevated bridges in the floating-island reference. See OD-3.

**Board options for 6 players**

Measured with a geometry script:

- "Region" counts the tiles closer to a player's Home Base than to any rival's.
- "Journey" is the number of steps from Home Base to Gate, plus 1 for the bridge.
- "Nearest rival" is the distance from a Home Base to the closest other Home Base.

| Players | Option                                  | Land tiles | Per player | Region (min–max)  | Journey to CORE | Nearest rival | Verdict                               |
| ------- | --------------------------------------- | ---------- | ---------- | ----------------- | --------------- | ------------- | ------------------------------------- |
| 6       | A: radius 4                             | 54         | 9          | 9–9               | 2+1             | 3             | Too cramped; first contact on turn 2. |
| 6       | **B: radius 5, homes at the 6 corners** | **84**     | **14**     | **14–14 (exact)** | **3+1**         | **5**         | **Recommended.**                      |
| 6       | C: radius 6                             | 120        | 20         | 20–20             | 4+1             | 5             | Too slow; heavy on phones.            |

The land counts exclude the CORE and the six water hexes. Before your change I also measured 7- and 8-player boards. Hex grids have only six-way symmetry, so neither could be made exactly fair without hand-tuning. A fixed 6 removes that problem.

**Why these sizes:**

- Every player's position is **exactly identical**: the board looks the same from every corner.
- Each player has a **3-step walk plus a bridge** to the CORE, and **14 territories** of natural room.
- Rival Home Bases are 5 steps apart, so first contact comes around turn 3.
- Each player has 3 independent approach lines (left, straight, right) towards their Gate.
- **Bottlenecks:** the Gates are deliberate chokepoints. Neighbouring Gates are 2 steps apart, so players near the centre will clash. Elsewhere the open grid has no chokepoints.
- Each Home Base sits in a corner with 3 neighbouring territories, so the whole empire grows inward towards the CORE.

**Phone readability:** the board is 11 hexes across. That is too many to fit legibly on a 390 px screen, so the map uses pan and zoom (see E.3).

### B.3 Starting positions [Recommended]

1. **The layout is fixed, not random:** option B above, with Home Bases at the six corners.
2. **An automatic checker validates each layout** before it ships. It verifies:
   - Equal distance from every Home Base to its Gate.
   - Nearest-rival distances within ±1 of each other.
   - Region sizes within ±1 tile of each other.
   - At least 3 neighbouring tiles around each Home Base.

   The recommended layout passes every check exactly, because it is symmetric.

3. **The server randomises only what doesn't affect fairness:**
   - Which seat gets which Home Base.
   - Rotating or mirroring the whole map, for variety.
   - Decorative terrain.

### B.4 Territory states [Recommended]

| State                            | Shown as                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------- |
| Neutral                          | Natural terrain, no banner, no troops.                                           |
| Owned                            | Faction-coloured base rim, banner with the owner's emblem, troop badge.          |
| Home Base                        | Larger landmark building, double-height banner, "home" marker.                   |
| Gate                             | Bridge leading to the CORE, gate arch.                                           |
| Fortified (this turn)            | Translucent shield dome. Shown only after the reveal, because orders are secret. |
| Under attack (during the reveal) | Incoming arrows, a red pulse, then the battle result.                            |
| Captured this turn               | Colour wipe and banner swap, plus a "Captured" tag for that turn.                |
| CORE                             | Central landmark. Shows the guardian or holder and a hold ring (0/3–3/3).        |
| Valid target (while you plan)    | Highlight in the colour of the selected command. Invalid tiles are dimmed.       |
| Obstacle                         | Rock or lagoon. Cannot be entered.                                               |

### B.5 Troop economy [Recommended]

- **Start:** your Home Base has **4 troops**. You own nothing else.
- **Growth** happens at the end of every turn:
  - Every territory you own with fewer than 3 troops gains **+1**.
  - Your Home Base gains **+2**, up to 6.

  "Territories train troops up to 3; your Home Base trains up to 6."

- **Maximum on any territory: 8.** Only REINFORCE can push a territory above its growth limit.
- There is no troop bank and nothing to place by hand. Your three orders are your only decisions.

**Why this works:** a larger empire has more troops but spreads them thinly. To attack, you must concentrate troops with REINFORCE, and every player can see a stack forming. That visible build-up drives the prediction game: "Blue has 8 troops on my border. Do I fortify?"

### B.6 The three orders [Approved: 3 orders per turn, repeats allowed. Recommended: the specific rules below]

| Question                                                                   | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Must all three orders be used?                                             | **No.** An empty slot means "hold", with no effect.                                                                                                                                                                                                                                                                                                                                                                           |
| Can orders be chained? (CONQUER A, then CONQUER B from A in the same turn) | **No.** Every order is checked against the board as it stood at the start of the turn. Your frontier moves at most one ring per turn. This stops runaway expansion.                                                                                                                                                                                                                                                           |
| Can several orders target the same territory?                              | ATTACK: **yes**, and your attacks combine. FORTIFY: **no**, one per territory. REINFORCE: **yes**, up to the 8-troop maximum. CONQUER: **no**, one per territory.                                                                                                                                                                                                                                                             |
| Can one territory be the source of several orders?                         | **Yes**, as long as it keeps at least 1 troop. The planner shows "available to send" for each territory.                                                                                                                                                                                                                                                                                                                      |
| Can REINFORCE be repeated in one turn?                                     | **Yes**, all three orders if you like.                                                                                                                                                                                                                                                                                                                                                                                        |
| Can your own reinforcements feed your attack in the same turn?             | **Yes.** REINFORCE resolves before combat, and nobody else can interrupt your internal moves, so the planner can show an exact preview.                                                                                                                                                                                                                                                                                       |
| What if an order becomes invalid during resolution?                        | It cannot, by design. All orders are checked at the deadline against the start-of-turn board, and the resolution steps are arranged so a valid order stays valid. Two outcomes are not invalidity: a REINFORCE over the 8-troop maximum leaves the extra troops at the source, and an ATTACK can simply lose. Orders that fail the deadline check (for example after a disconnect) are dropped and listed in the turn report. |
| How does submitting work?                                                  | Each order goes privately to the server the moment you place it. At the deadline, whatever is placed counts, even if you never pressed **Lock**. Lock means "I'm done": when every connected player has locked, the turn resolves early.                                                                                                                                                                                      |

### B.7 CONQUER [Recommended]

- **Target:** a neutral, empty territory next to one you own. It cannot be the CORE or an obstacle.
- **Cost:** 1 order, and **1 troop** moves from an adjacent territory you own. That territory must keep at least 1.
- **Result:** you own the new territory with 1 troop. It grows next turn.
- **Contested:** if two or more players CONQUER the same territory, it is a **standoff**. Nobody gets it, and each player's troop returns to its source.
- **Connectivity:** only the source must touch the target. Your empire does not need to stay connected, except for the CORE route.

### B.8 ATTACK and combat [Recommended. Combat is deterministic: no dice]

- **Target:** an enemy territory next to the territory you attack from. Home Bases are never valid targets. The CORE is valid only for qualified players.
- **Strength:** you choose how many troops to send. The default is all but 1.
- **Multiple sources:** if you attack one target from several territories, your forces combine into one side.
- **Who can attack the same territory:** any number of players.

**Combat formula.** Every attacked territory is resolved independently, after all troops have left their sources.

1. Each attacking player is one **side**, with the total troops they sent. Partners in a Joint Strike PACT count as a single side.
2. The defender's strength is its **troops + 2 if fortified**.
3. **If one attacking side is strictly larger than every other side, the defender included**, it captures the territory:
   - Its survivors are its strength minus the next-largest side, and they move in.
   - All other troops there are lost, the previous owner's included.
4. **Otherwise the defender keeps the territory:**
   - All attacking troops are lost.
   - The defender loses troops equal to the largest attacking side minus their fortification bonus, but always keeps at least 1.
5. A failed attack costs the attacker exactly the troops they sent. Their source territory is not otherwise affected.

In one sentence: the biggest force wins and keeps the difference, a tie goes to the defender, and fortifying adds 2.

Two consequences, both intended:

- Rival attackers on the same territory hurt each other more than the defender. To overwhelm a strong territory together, players need a PACT.
- Moving troops out of a territory to attack weakens it, because departures happen before battles.

**Why deterministic:** with secret simultaneous orders, the uncertainty already comes from other players. Dice would add luck on top, and the directive does not want randomness deciding the winner.

### B.9 FORTIFY [Recommended: a +2 defence bonus]

I compared three mechanisms:

| Option                | Effect                                                            | Problem                                                                                        |
| --------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Block a single attack | Cancels one attack completely.                                    | All-or-nothing, and makes combining forces pointless.                                          |
| Double the defenders  | Garrison ×2.                                                      | Useless on 1-troop territories and overwhelming on full stacks.                                |
| **+2 defence**        | Adds 2 to the defender's strength and absorbs the first 2 losses. | **Recommended.** Simple, readable, and large enough to matter against typical 3-troop borders. |

Rules:

- One FORTIFY per territory.
- It lasts this turn only.
- It works on any territory you own, the CORE included.
- Bonuses never stack.
- Fortifying is invisible to others until the reveal.

### B.10 REINFORCE [Recommended]

- Move troops from one territory you own to another.
- The path must run **through your own territory, at most 3 steps**.
- You choose how many to send; the default is all but 1. The destination holds at most 8, and any overflow stays at the source.
- Moving troops onto the CORE (if you hold it) uses its bridge as a normal step.

### B.11 Resolution order [Recommended]

When the 30-second timer ends, the server takes these steps:

1. **Lock and check** every player's orders against the start-of-turn board. Drop invalid orders and log them for their owner.
2. **FORTIFY:** raise all shields.
3. **REINFORCE:** all moves happen at once, within each player's own territory.
4. **Departures:** every ATTACK and CONQUER force leaves its source at the same moment.
5. **Battles:** resolve each attacked territory with B.8, and each contested neutral territory with B.7. These do not depend on each other, so their order does not matter.
6. **Growth:** territories train troops (B.5).
7. **CORE:** check qualification and update holds (B.15). Check for a winner.
8. **Missions:** check them and award any that were completed this turn.
9. **Next turn:** expire shields, advance PACT timers, reveal the next event, start the next 30-second planning window.

Clicking first gives no advantage. No step depends on click order, seat number or who locked first. Every tie has a rule-based answer.

### B.12 PACTs [Recommended. A full redesign]

There are two PACT types. Either can be proposed during planning to any one player, who can accept or decline before the deadline.

**1. Joint Strike** (targets one enemy territory)

- Both partners must each place their own ATTACK order on that territory. Their forces combine into a single side.
- If the strike wins:
  - The **proposer** takes the territory, with the combined survivors.
  - The **partner** gains **+2 Influence**.
  - Both get credit towards PACT missions.
- If the partner accepts but doesn't attack, the forces don't combine. Everyone sees "partner didn't join" at the reveal. There is no other penalty: your trust was the risk.
- The target cannot be the CORE. The CORE must be won alone.

**2. Truce** (non-aggression for 2 turns)

- The server does not block attacks: "Trust is temporary."
- Attacking a truce partner is a **public Betrayal**:
  - −2 Influence.
  - A betrayal marker that everyone sees for 3 turns.

**Limits**

- At most one accepted Joint Strike and one Truce per player per turn.
- The same pair cannot make a Joint Strike in two consecutive turns. This stops two friends forming a permanent team.

PACTs never add orders and never move troops by themselves. They are agreements about how both players spend their own three orders.

### B.13 Secret missions [Approved: choose 1 of 2, +3 Influence once, hidden until results. Recommended: the pool below]

Each player is dealt two missions from different categories.

| Mission    | Category   | Completed when                                                           |
| ---------- | ---------- | ------------------------------------------------------------------------ |
| Pathfinder | Expansion  | You have conquered 5 neutral territories during the match.               |
| Heartland  | Expansion  | You own a connected group of 8 territories that includes your Home Base. |
| Raider     | Aggression | You have captured 2 territories from opponents.                          |
| Breaker    | Aggression | You win an attack against a fortified territory.                         |
| Bulwark    | Defence    | You have repelled 2 attacks.                                             |
| Avenger    | Defence    | You recapture a territory an opponent took from you.                     |
| Vanguard   | CORE       | You are qualified for a CORE assault at the end of any turn.             |
| Diplomat   | PACT       | You complete 2 successful Joint Strikes, as proposer or partner.         |

Reward: **+3 Influence**, once, at the end of the turn in which the mission is completed.

Influence only decides the fallback, so a mission does not affect a CORE victory. See OD-13 if you want missions to matter more.

### B.14 Events [Recommended: a fresh set of 8]

- One public event per turn from turn 2 onwards, shown at the **start** of planning so players can plan around it.
- Events are drawn from a shuffled deck without repeats.
- Core Tremor never appears before turn 5.

| Event             | Effect this turn                                                             |
| ----------------- | ---------------------------------------------------------------------------- |
| Bountiful Harvest | Growth is doubled: territories gain +2, up to 3; Home Base +4, up to 6.      |
| Iron Walls        | FORTIFY gives +3 instead of +2.                                              |
| Blitz             | Ties in battle go to the attacker.                                           |
| Open Roads        | REINFORCE reaches up to 5 steps.                                             |
| Land Rush         | CONQUER costs no troop; the new territory still starts with 1.               |
| Rally Call        | The player(s) with the fewest territories gain +3 troops at their Home Base. |
| Core Tremor       | An unheld CORE's guardian drops to 4. A held CORE cannot be fortified.       |
| Calm Waters       | No effect: a breather.                                                       |

The deck has 8 events. A 12-turn match uses 11 of them, so the deck reshuffles once. Each event bends one rule slightly, and none of them captures territory on its own.

### B.15 The CORE campaign [Approved: four stages, hold for 3 turns. Recommended: the numbers]

**Stage 1. Build an empire.** Expand towards your Gate.

**Stage 2. Qualify.** At the start of the turn you must have both:

- **At least 9 territories.** That is about two-thirds of the 14 a player can expect to hold naturally.
- **An unbroken chain of your own territories from your Home Base to a Gate.** It can be your own Gate or one you have captured.

**Stage 3. Assault.**

- A qualified player can ATTACK the CORE across a bridge, from a Gate they own.
- An unheld CORE is defended by a **guardian of 6** troops, which reset to 6 at the end of every turn while the CORE is unheld.
- Winning needs 7 or more troops in one strike, so an 8-stack built on your Gate with REINFORCE. That is a visible, telegraphed build-up.
- Several qualified attackers on the same turn: the normal combat rules apply.

**Stage 4. Defend.**

- At the end of each turn after the capture, the holder's Hold goes up by 1 if all three are true:
  - They still hold the CORE.
  - They still have at least 9 territories.
  - Their Home Base → Gate → CORE chain is still unbroken.
- If any of those fails, **Hold resets to 0**. The holder keeps the CORE if they still own it.
- **Hold 3/3 wins immediately.** Capturing on turn T means winning at the end of turn T+3 at the earliest.
- The CORE trains like a normal territory, up to 3, and can be reinforced and fortified.

**How others stop the holder:**

- Qualified rivals can assault the CORE through their own bridges.
- Unqualified rivals can attack any territory in the holder's chain, including the holder's Gate, to cut the route. This also resets the Hold.

That gives every player a way to interrupt, not only the strong ones.

**Public tracker**, always visible:

- Every player's progress towards qualifying: territories against Q, and whether their route is connected.
- The holder's ring, 0/3 to 3/3.

**Pacing check:** a player whom nobody opposes, with the fastest possible play:

- Qualifies on turn 3–4.
- Builds an 8-stack on their Gate on turns 4–5.
- Captures on turn 5.
- Could win at the end of turn 8.

Real opposition will slow this. Simulation will measure it.

### B.16 No elimination and recovery [Approved: no elimination. Recommended: a protected Home Base]

| Option                              | Simplicity                                | Fairness                                                  | Problem                                                                   |
| ----------------------------------- | ----------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Home Base can never be attacked** | Highest. Simply not a valid target.       | Good. You always keep a base that trains 2 troops a turn. | Some turtling, but home is never next to the CORE, so turtling can't win. |
| Last territory is protected         | Medium. It moves around and is confusing. | Good.                                                     | Players must track which territory is "last".                             |
| Respawn after losing everything     | Low.                                      | Weak. You lose turns.                                     | Feels like elimination with extra steps.                                  |

**Recommended: the protected Home Base**, plus the Rally Call event as a soft catch-up. With Home Base growth of +2 (up to 6), a player knocked back to only their Home Base can usually CONQUER or ATTACK again from it within 1–2 turns.

### B.17 Victory and match length [Recommended]

The old 5/7/9 rounds are far too short: the fastest possible CORE win takes 8 turns. Each turn is about 40 seconds: 30 for planning plus about 10 for the resolution animation.

| Mode     | Turns | Approximate length |
| -------- | ----- | ------------------ |
| Quick    | 12    | 9 minutes          |
| Standard | 16    | 12 minutes         |
| Extended | 20    | 15 minutes         |

**Primary win:** a CORE hold of 3/3.

**Fallback** if the turn limit arrives first: the highest **Influence** wins.

- +1 for each territory owned at the end.
- +5 if you hold the CORE at the end.
- +3 for your mission.
- +2 for each Joint Strike you joined as partner.
- −2 for each betrayal.

Ties are broken by more territories, then more total troops, then a shared win.

---

## C. Example turns with 6 players

The 6 players are Amber, Blue, Crimson, Dusk (purple), Emerald and Frost.

Territories are named by owner initial and number. "A0" is Amber's Home Base; "N" marks a neutral territory. "3f" means 3 troops, fortified. Only the territories involved are shown.

### C.1 Peaceful expansion (turn 1)

Amber's Home Base A0 has 4 troops and touches three neutral territories.

| Territory | Before  | Amber's orders                  | After the battle steps | After growth |
| --------- | ------- | ------------------------------- | ---------------------- | ------------ |
| A0        | Amber 4 | CONQUER N1, N2, N3 from A0 (−3) | Amber 1                | **Amber 3**  |
| N1        | neutral |                                 | Amber 1                | **Amber 2**  |
| N2        | neutral |                                 | Amber 1                | **Amber 2**  |
| N3        | neutral |                                 | Amber 1                | **Amber 2**  |

All six players do the same in their own corners. On turn 2, each of the three new territories can CONQUER one further territory (2 → 1) and A0 can fund one or two more, so empires grow by about 3 territories a turn until they meet. With Home Bases 5 steps apart, first contact comes around turn 3.

### C.2 Attack on an unfortified opponent (turn 4)

Crimson has built a stack on C5 (6 troops) next to Blue's B7 (3 troops). Blue spends its orders elsewhere.

| Territory | Before    | Orders                       | Battle                                                 | After growth  |
| --------- | --------- | ---------------------------- | ------------------------------------------------------ | ------------- |
| C5        | Crimson 6 | Crimson ATTACK B7, sending 5 | C5 left with 1                                         | Crimson 2     |
| B7        | Blue 3    | —                            | Crimson 5 vs Blue 3: **captured**, 5 − 3 = 2 survivors | **Crimson 3** |

### C.3 Attack on a fortified opponent (the same turn, but Blue read it)

Blue spent one order on FORTIFY B7.

| Territory | Before    | Orders           | Battle                                                                                                             | After growth |
| --------- | --------- | ---------------- | ------------------------------------------------------------------------------------------------------------------ | ------------ |
| C5        | Crimson 6 | ATTACK B7 with 5 | C5 left with 1                                                                                                     | Crimson 2    |
| B7        | Blue 3f   | FORTIFY          | Crimson 5 vs Blue 3 + 2 = 5: **tie, defender holds**. Crimson loses 5. Blue loses 5 − 2 = 3, but keeps at least 1. | **Blue 2**   |

**Crimson's better line** spends two orders: REINFORCE C4 → C5 (+2, giving 8), then ATTACK B7 with 7. That is 7 against 5, a capture with 2 survivors. Both orders cost something, and the 8-stack was visible to Blue the turn before.

### C.4 Several attackers on one territory (turn 6)

Emerald's E4 has 2 troops and is not fortified. Crimson attacks it with 4 and Dusk attacks it with 3.

| Side               | Strength | Result                                                   |
| ------------------ | -------- | -------------------------------------------------------- |
| Crimson            | 4        | Largest, strictly. **Captures** with 4 − 3 = 1 survivor. |
| Dusk               | 3        | Next largest. All 3 lost.                                |
| Emerald (defender) | 2        | All lost. Territory changes hands.                       |

**Variation:** if Dusk had also sent 4, the top would be a tie. Nobody captures, both attacks are lost, and Emerald keeps E4 with 1 troop (2 − 4 + 0, floored at 1).

### C.5 Defensive turn with several FORTIFY orders (turn 7)

Frost expects trouble and fortifies three borders: F3, F6 and F8, all at 3 troops.

| Territory | Attack | Defence   | Result                                                                     |
| --------- | ------ | --------- | -------------------------------------------------------------------------- |
| F3        | Blue 4 | 3 + 2 = 5 | Repelled. Blue loses 4. Frost loses 4 − 2 = 2, leaving 1, then grows to 2. |
| F6        | Dusk 3 | 3 + 2 = 5 | Repelled. Dusk loses 3. Frost loses 3 − 2 = 1, leaving 2, then grows to 3. |
| F8        | none   |           | Nothing happens. The order was a cheap insurance policy.                   |

Frost spent all three orders and gained no ground. Blue and Dusk lost 7 troops between them, and Frost has two of the "repelled" counts its Bulwark mission needs.

### C.6 A PACT-assisted conquest (turn 9)

Amber proposes a **Joint Strike** on Crimson's C9 (3 troops, fortified, so defence 5). Dusk accepts. Each places an ATTACK on C9: Amber sends 3 from A12 and Dusk sends 3 from D8.

| Side                 | Strength  | Result                                                                                          |
| -------------------- | --------- | ----------------------------------------------------------------------------------------------- |
| Amber + Dusk (joint) | 3 + 3 = 6 | Strictly larger than 5. **Captured**, 6 − 5 = 1 survivor. C9 goes to **Amber** as the proposer. |
| Crimson (defender)   | 3f = 5    | Lost.                                                                                           |

Dusk gains +2 Influence. Both get credit towards Diplomat. Alone, neither attack of 3 against 5 could have won.

### C.7 The CORE campaign, end to end (turns 9–13)

- **Turn 9.** Blue owns 10 territories (9 needed) and an unbroken chain from B0 to its Gate BG.
- **Turn 10.** Blue reinforces BG twice (4 → 8) and attacks the CORE with 7 against the guardian's 6. **Captured**, with 1 troop. Hold 0/3.
- **Turn 11.** Blue reinforces the CORE to 6 and fortifies it. Crimson, also qualified, attacks with 7 against 6 + 2 = 8 and is repelled. End of turn: **Hold 1/3**.
- **Turn 12.** Emerald is not qualified, but captures B5, a link in Blue's chain. Blue's route is cut. End of turn: **Hold resets to 0/3**, although Blue still holds the CORE.
- **Turn 13.** Blue retakes B5. The chain is whole again, so Hold goes to 1/3. Every other player can now see that Blue needs two more clean turns to win.

---

## D. Open decisions

Each entry gives the options, my recommendation, the consequences and the risks of abuse. The blocking items are marked ⛔: these must be decided before Phase 1 or 2 can start.

**OD-1 Players per match. Decided: 6.** You set the maximum to 6, and the directive sets the minimum at 6, so every match has exactly 6 players.

- With the 12-player cap across the whole app, **two matches can run at once**.
- One question remains: may a match start with fewer than 6, for example 4 or 5 when someone doesn't turn up? Allowing that would need extra board designs, or a rule for empty corners such as leaving them neutral, which would favour the players next to them. **Recommended: exactly 6**, with the lobby's start button disabled until 6 players are ready.
- You need 6 people to test any real match. Section F covers this with a test-only harness.

**OD-2 ⛔ Board size.** Recommendation: radius 5 (91 hexes, 84 land), with Home Bases at the corners and a 3+1 journey.

- Alternative: radius 6 (120 land), which gives a longer, more expansive game.
- Risk: very large boards are hard to read on phones.

**OD-3 ⛔ The CORE as an island with one bridge per player** (recommended), or the CORE touching six land hexes.

- With 6 players both versions are fair. The island keeps the six approach tiles apart; without it, all six approach tiles touch, and the last step becomes a free-for-all.
- With bridges, a captured rival Gate gives you a second bridge. That is intended, but it makes Gates high-value targets.

**OD-4 ⛔ Troop economy.**

- **(a)** Growth up to 3 on every territory, Home Base +2 up to 6, maximum 8 on any territory. **Recommended.**
- **(b)** All new troops land on the Home Base and must be marched outward. This makes REINFORCE a chore every turn.
- **(c)** Players place their new troops by hand. That is too many decisions in 30 seconds.

Abuse risk with (a): stacks of 8 sitting in the back of an empire. Harmless, because REINFORCE is limited to 3 steps.

**OD-5 ⛔ Combat formula.**

- **(a)** Deterministic: the biggest force wins and keeps the difference, ties go to the defender, the defender keeps at least 1. **Recommended.**
- **(b)** Dice in the style of Risk. Luck at the moment of decision; rejected.

Abuse risk: two "independent" friends attacking the same territory don't combine, which pushes them into a PACT, where everyone can see the Joint Strike at the reveal. That is intended.

**OD-6 ⛔ FORTIFY.**

- **(a)** +2 defence. **Recommended.**
- **(b)** Block one attack.
- **(c)** Double the troops.

Abuse risk: fortifying everything is impossible, because there are only 3 orders a turn.

**OD-7 ⛔ Order rules.** The B.6 table: no chaining, unused orders allowed, combined attacks, one FORTIFY per territory, a source keeps at least 1.

- Alternative: allow a CONQUER chain of up to 2 per turn. Faster, but snowballs.

**OD-8 Troop amounts.**

- **(a)** ATTACK and REINFORCE default to "all but 1", with a −/+ stepper. **Recommended.**
- **(b)** Always all but 1, with no stepper. Fastest, but blunt.

**OD-9 ⛔ No-elimination safeguard.**

- **(a)** Protected Home Base. **Recommended.**
- **(b)** Protected last territory.
- **(c)** Respawn.

Abuse risk with (a): attacking out of an untouchable Home Base. It's limited, because the Home Base only touches its own neighbours.

**OD-10 ⛔ CORE requirements.** 9 territories, plus a connected route, plus a guardian of 6 that needs an 8-stack strike.

- Alternatives: lower the guardian to 5 (faster games), or add a minimum troop total (an extra rule with little benefit).

Abuse risk: a player "Gate-camps" without qualifying. They can't assault the CORE without qualifying, and the Gate is attackable.

**OD-11 ⛔ Hold conditions.** Hold the CORE, at least 9 territories and a connected chain; a failure resets Hold to 0; a hold of 3 wins immediately.

- Alternative: a failed condition only pauses the Hold instead of resetting it. Kinder to the holder, but less dramatic.

**OD-12 ⛔ PACTs.** Joint Strike plus a Truce that isn't enforced and costs −2 when broken.

- Alternative: enforced Truces, meaning attacks on a partner are blocked. Clearer, but betrayal disappears, which goes against the tagline.
- Alternative: Joint Strike only.

Abuse risk: two friends partnering every turn. Prevented by the cooldown in B.12.

**OD-13 Mission reward.**

- **(a)** +3 Influence, which only matters in the fallback. Approved as provisional.
- **(b)** +3 Influence **and** +3 troops at the Home Base, so missions also help on the way to the CORE. I lean towards (b), but it is your call.

The mission pool in B.13 also needs simulation to check each mission can be completed in all three board sizes.

**OD-14 Events.** Approve, edit or cut the 8 events in B.14.

- Alternative: an event every other turn, for a calmer game.

**OD-15 ⛔ Match length and fallback.** 12, 16 or 20 turns and the Influence formula in B.17.

Abuse risk: grabbing territory on the last turn to win on Influence. It is visible and fair, but if it feels bad, score the **average of the last 3 turns** instead.

**OD-16 Facilities.** Should research, energy, residential and similar facility types have effects, or be purely visual?

- **Recommended:** purely visual in version 1. Every tile behaves the same except the Home Base, Gate and CORE. Add effects only if playtests feel flat, because each effect is one more rule to learn.

**OD-17 ⛔ Tutorial.** A slow practice mode needs pretend opponents, and last session you ruled out bots in the product.

- **(a)** A scripted tutorial: a small board, fixed opponent moves that are not AI, no timer, 7 short lessons, running entirely in the browser. **Recommended.**
- **(b)** A real first match with 60-second planning for the first 3 turns.
- **(c)** Both.

**OD-18 ⛔ Artwork source.** I can't paint raster artwork.

- **(a)** Detailed vector illustration drawn in code: crisp at any zoom, very small, in the bright island style. **Recommended**, and it is what I can build to a premium standard.
- **(b)** You supply raster art (commissioned or AI-generated, with your own licence) as high-resolution WebP or AVIF.

The tile component will accept either, so (b) can replace (a) later.

**OD-19 Terminology.** "Troops" (recommended) or "Presence", or another word.

**OD-20 Version control.** Initialise git and commit the old prototype as a baseline (recommended), and keep it live until the new game passes Phase 7.

---

## E. Visual redesign plan

### E.1 How the board is drawn

- One `<svg>` map.
- Each territory is a **raised hex island**: a terrain top with two visible side faces in earth and stone tones, giving a 2.5D miniature look.
- Tiles are drawn back to front so they overlap correctly.
- Turquoise water and soft clouds sit beneath, reusing `Sky`.
- Elevated white bridges link the Gates to the CORE island.
- Each tile shows:
  - Terrain: meadow, forest, sand or rock.
  - One facility from the set below, drawn in white and light grey with orange accents.
  - An owner rim and banner.
  - A troop badge, with small figures for 1–3 troops.
  - A shield dome when fortified.

**Facility set:**

- Research complex.
- Energy plant.
- Residential quarter.
- Comms tower.
- Industrial yard.
- Defence post.
- Transit hub.
- Resource depot.
- Home Base keep.
- Gate arch.
- The CORE spire.

These extend the existing `Facility.tsx` illustrations.

### E.2 Component architecture

```
domain/hex/        coords, grid, layouts, layout fairness checker      (pure, tested)
domain/conquest/   state, orders, validate, resolve, growth, core, pacts,
                   missions, events, influence                         (pure, deterministic)
server/room.ts     phases: lobby → mission pick → [planning 30s → resolution] × N → results
client/map/        HexMap (camera, pan and zoom) · HexTile · TileArt · Banner · TroopBadge
                   ShieldDome · Bridge · CoreSpire · OrderArrows · BattleFx · CaptureFx
client/game/       OrderTray (3 slots) · CommandPicker · OrderPreview · CoreTracker
                   PactPanel · MissionCard · TurnReport · Standings
client/tutorial/   scripted lesson runner (if OD-17 is approved)
```

### E.3 Responsive layout

**Phone (portrait):**

- The map fills the screen.
- It opens zoomed on your empire, at a zoom where every tile is at least 44 px wide.
- Pinch to zoom, drag to pan, and a "Fit board" button.
- A slim top bar shows the timer and the CORE tracker.
- The **3 order slots** sit pinned at the bottom.
- Command choice and previews open in a bottom sheet.
- Standings and PACTs open from tabs.

**Desktop:**

- The whole map is visible.
- Left column: standings and the CORE tracker.
- Right column: orders, PACTs and your mission.

### E.4 Choosing a territory

1. Tap a command (CONQUER, ATTACK, FORTIFY or REINFORCE).
2. Valid targets light up in that command's colour; everything else dims.
3. Tap a target. The source is picked automatically (the strongest valid neighbour). Tap a different source to change it.
4. A **preview card** shows the outcome in plain words. For example: "Send 5 from C5 → B7 (Blue, 3 troops). If B7 is not fortified you capture it with 2. If fortified, you are repelled." The amount stepper is here too.
5. **Confirm** fills the slot. Tap a filled slot to edit or clear it.

Hovering or long-pressing any tile shows its owner, troops and status, and why it is or isn't a valid target.

### E.5 Animations during resolution

The resolution plays in about 8–10 seconds, in the same order as B.11:

1. Shields rise.
2. Reinforcement columns march.
3. Attack arcs fly in faction colours.
4. A clash burst plays, with the numbers shown.
5. On a capture: the tile's colour wipes to the new owner, the banner drops and the new banner rises, a small chime plays, and the new owner's adjacent territories pulse.
6. Growth: "+1" pips appear.
7. The CORE ring fills or resets.

A turn report then lists every event in words. Reduced-motion mode shortens all of this to fades.

---

## F. Development plan

Each phase is built, tested and documented before the next one starts. The current deployment stays live until Phase 7.

| Phase                          | What gets built                                                                                                                                     | Acceptance criteria                                                                                                                                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0. Specification**           | git baseline. This report becomes `docs/SPEC.md`, the single specification. The old GDD is marked superseded for gameplay. Decision log reset.      | You approve every ⛔ item. `SPEC.md` has no **[Recommended]** labels left on blocking rules.                                                                                                                                                                               |
| **1. Hex map**                 | Coordinates, adjacency, the three layouts, the fairness checker, the static HexMap with tile art, pan and zoom, and every territory state from B.4. | The checker passes all three layouts. The map is legible at 390 px. A screenshot set is reviewed by you.                                                                                                                                                                   |
| **2. Conquest engine**         | Orders, validation, the B.11 resolution order, combat, growth. Pure functions only.                                                                 | Unit tests cover every rule in B.6–B.11, including all C.1–C.6 examples as tests. Property tests: troops are never negative, owned territories always have at least 1 troop, no territory exceeds 8 troops, identical inputs give identical results.                       |
| **3. Multiplayer**             | Planning phase, 3 private order slots, early resolve when everyone locks, deadline handling, reconnects, turn report.                               | End-to-end tests over real WebSockets with 6 clients. No player ever receives another player's orders before the reveal. Results are identical regardless of message order.                                                                                                |
| **4. CORE campaign**           | Qualification, bridges, guardian, Hold, win check, public tracker.                                                                                  | The C.7 example is a passing test. Bot simulation: wins happen, but not before turn 8.                                                                                                                                                                                     |
| **5. PACTs, missions, events** | B.12–B.14.                                                                                                                                          | Privacy tests for PACTs and missions. Simulation of thousands of bot matches: each mission completed in 20–60% of matches, every seat's win rate within ±3 percentage points of fair, no single strategy above 35%. Results go to you as evidence, not as a balance claim. |
| **6. Experience and polish**   | Tutorial, onboarding, full art set, resolution animations, sound, phone and desktop layouts.                                                        | A playtest with real people on phones. A first-time player can say what their three orders did.                                                                                                                                                                            |
| **7. Test and deploy**         | Full Playwright 6-player runs locally and in production, security pass, free-tier recheck, deploy.                                                  | All checks pass. No paid features enabled. The live URL works end to end.                                                                                                                                                                                                  |

You need 6 people for every real match. During development, testing uses a **test-only harness** that can add bot-controlled seats to a local room, so we can play-test alone. It is not part of the product build and is not shipped (or, if you prefer, it is limited to local development).

---

## Summary: what I need from you

1. Approve or amend each ⛔ item in section D. "Approve all recommendations" is a valid answer.
2. Answer OD-8, 13, 14, 16 and 19, or accept my recommendations.
3. Add the hex board reference image to `reference/`.
4. Confirm the git baseline (OD-20).

I will not start Phase 1 until you have approved these.
