---
title: "CONFLUENCE"
subtitle: "Game Design & Technical Specification — Consolidated Design Baseline v2.2"
author: "CONFLUENCE Project Team"
date: "9 December 2026"
---

> **Document status:** Consolidated design baseline. The main product direction and core design decisions are approved. A focused register of blocking rules and operational details remains open before the Claude master development prompt is frozen.

**Decision labels used in this document**

- **Approved:** Explicitly selected or confirmed by the user.
- **Open / blocking:** A necessary rule or operational detail has not yet been decided; implementation must not guess.
- **Proposed:** A recommendation that may be useful but has not been approved.
- **Simulation required:** A rule is defined, but its balance or fairness has not been demonstrated.
- **External fact:** A provider limit or product detail that must be rechecked before deployment.

![User-provided visual reference for the bright Shattered World environment, detailed facilities and light visual palette](confluence_assets/confluence_visual_reference.webp)

**Contents**

**01** — Executive Summary

**02** — Scope and Product Boundaries

**03** — World, Visual Identity and Art Direction

**04** — Game Concepts and Terminology

**05** — Board Layout and Territory Rules

**06** — Primary Actions

**07** — Temporary Alliances: PACTS

**08** — Round Structure and Timers

**09** — Influence Scoring and Victory Conditions

**10** — Round Events

**11** — Secret Objectives

**12** — User Experience and Screen Flows

**13** — Multiplayer and Player Lifecycle

**14** — Technical Architecture

**15** — Security, Privacy and Fairness Controls

**16** — Cloudflare Free-Tier and $0 Budget Constraint

**17** — Blocking Clarifications and Validation Register

**18** — Simulation and Playtesting Plan

**19** — Development Strategy and Acceptance Criteria

**20** — Claude Development Instructions

**21** — Decision History and Change Control

**22** — Current Readiness Assessment

**A** — Appendix A. Official Cloudflare References

**B** — Appendix B. Quick Reference — Core Match Rules


# Executive Summary

CONFLUENCE is a private, browser-based multiplayer strategy game in which six to eight players compete over a shared network of nine interconnected facilities. Players accumulate Influence by controlling valuable locations, disrupt opponents, reposition their Presence, form temporary PACTS, complete private objectives, and respond to round events.

The game should be easy to understand quickly but difficult to master. Its social appeal comes from negotiation, temporary cooperation, prediction, territorial pressure and individual competition. Players may cooperate for a round, but there are no permanent teams and every player competes for individual victory.

The game is intended primarily for one family and invited friends, not as a public live-service platform. The technical design must therefore favour simplicity, reliability, privacy and a strict **$0 mandatory paid-service budget** rather than large-scale growth. The current target is one full room of six to eight players, with no more than 12 active or temporarily reserved player seats across the application.

## Product promise

**Every round changes the network. Every decision changes the balance of power. Every alliance has an expiration date.**

## Core product principles

1. **Easy to enter:** Browser-based; no installation and no mandatory player account.
2. **Social strategy:** Negotiation and temporary cooperation matter, but victory is individual.
3. **Meaningful territory:** Facilities are recognisable strategic places, not plain dots or abstract score counters.
4. **Clear public agenda:** Players can see the Confluence Beacon victory condition and understand who is progressing toward it.
5. **Private information:** Secret objectives and unsubmitted actions are never exposed to opponents.
6. **Server authority:** The server, not the browser, validates actions and determines outcomes.
7. **Lightweight delivery:** A high-quality 2D experience, not a 3D-engine project.
8. **No mandatory paid infrastructure:** Use free-tier services only; do not auto-upgrade or introduce paid dependencies.
9. **No permanent game records:** Active match data is temporary and is deleted when the match ends. Minimal room-session state may remain only while a room stays open for a rematch.

# Scope and Product Boundaries

## Initial-release scope

The initial release includes:

- Private room creation and joining by a six-character room code or invitation link.
- Six to eight players per match.
- A maximum of 12 active or temporarily reserved player seats across all rooms.
- Guest sessions with no mandatory account registration.
- A flexible lobby and host-selected match length.
- One core ruleset with Quick, Standard and Extended match configurations.
- The nine-node Shattered World board.
- Four primary actions: EXPAND, SHIFT, DISRUPT and FORTIFY.
- Temporary PACTS.
- Six private secret objectives.
- Nine round events.
- The public Confluence Beacon victory objective.
- Influence-based victory at the selected round limit.
- Guided onboarding and a private mission briefing before Round 1.
- Detailed match results and rematch voting.
- Mobile-first responsive UI with a polished desktop layout.
- Server-authoritative multiplayer and automated tests.
- Cloudflare Free deployment, subject to current limits.

## Explicitly out of scope for the initial release

- Public matchmaking or a public room directory.
- Mandatory registration, email/password accounts or social sign-in.
- Persistent player profiles, levels, XP, unlocks or long-term progression.
- Persistent match history or a permanent game-results database.
- Free-text chat and voice chat.
- SALVAGE or territory-selling mechanics.
- Multiple alternate rulesets or special game modes.
- 3D rendering or a 3D game engine.
- Paid APIs, paid hosting, paid databases, paid analytics or paid subscriptions.
- A commercial scaling programme for thousands of concurrent users.

## Match configurations

- **Configuration:** Quick · **Rounds:** 5 · **Approximate round time:** 5 minutes
- **Configuration:** Standard · **Rounds:** 7 · **Approximate round time:** 7 minutes
- **Configuration:** Extended · **Rounds:** 9 · **Approximate round time:** 9 minutes


Each round targets 60 seconds. The separate 30-second mission briefing occurs before Round 1.

The host chooses one configuration in the lobby. The configurations use the same rules; only the round limit changes. The 30-second private mission briefing occurs before Round 1 and is outside the round timer.

# World, Visual Identity and Art Direction

## World setting: The Shattered World

The game takes place across floating islands or broken land platforms connected by bridges, elevated transit routes and energy pathways. Facilities are distributed across the network. The CORE is the central strategic facility.

This world choice supersedes the earlier open exploration of the Megastructure, Shattered World and Orbital Network concepts. The nine-node gameplay topology remains unchanged.

## Board perspective

The approved direction is a **hybrid board**: the map remains clear and strategically readable from a top-down perspective, while individual facilities have dimensional, detailed artwork. It should feel like a miniature strategic world rather than a collection of circles.

## Visual personality

The quality target remains premium, but the interface and environment should be light, colourful and inviting rather than dark or militaristic.

The user-provided reference image is the primary reference for the environment mood, light palette and detailed facility treatment. It is not a decision to replace the approved hybrid board perspective with an isometric camera. Its visual language includes:

- Bright blue and cyan atmosphere.
- Turquoise water and energy routes.
- Green terrain and landscaping.
- White and light-grey modern facilities.
- Warm orange construction and architectural accents.
- Detailed miniature infrastructure, bridges, rail lines and facilities.
- Clean separation between the environment and interface controls.

Exact colour tokens, typography, icon family, spacing scale and component radii remain design-system implementation details to be defined from this reference. Do not invent a dark tactical theme.

## Facility presentation

Possible facility identities include energy facilities, research complexes, communications hubs, industrial sectors, transit exchanges, resource facilities, data archives and defence stations. These are illustrative categories; final names and assignment to the nine nodes are still to be designed.

When a player captures a facility:

- Its ownership lighting changes to the player's faction colour.
- The player's insignia or banner becomes visible.
- Ownership is immediately understandable.
- Neighbouring connections may be highlighted.
- A short, satisfying capture animation plays.

Contested and neutral facilities must be visually distinguishable. Facility activation is a visual ownership response, not a building-upgrade mechanic.

## Rendering and visual quality

Approved rendering direction: **SVG + HTML/CSS with high-resolution raster artwork where appropriate.**

- Use SVG for network lines, node boundaries, faction insignia, selection indicators and scalable UI graphics.
- Use high-resolution WebP/AVIF or equivalent artwork for detailed facility illustrations.
- Avoid low-resolution assets stretched beyond their intended size.
- Avoid pixel-art styling.
- Use CSS/SVG animations for lightweight transitions.
- Do not add a 3D engine to the initial release.
- Prioritise clarity and legibility at mobile and desktop display densities.

## Animation level

Balanced animation is approved. Important feedback includes capture, disruption, PACT acceptance, event activation, round transition and scoring. Animations must remain brief and must not obscure the board or delay decisions.

# Game Concepts and Terminology

- **Term:** Presence · **Definition:** A player's units or strength placed on a node. Presence is not the victory score.
- **Term:** Reserve · **Definition:** The player's unused Presence tokens.
- **Term:** Influence · **Definition:** Accumulated victory score.
- **Term:** Node / facility · **Definition:** One of the nine locations on the board.
- **Term:** Controlled node · **Definition:** A node where one player has strictly more Presence than every other individual player.
- **Term:** Contested node · **Definition:** A node where two or more players tie for highest Presence. It normally awards no Influence.
- **Term:** Neutral node · **Definition:** A node with no Presence.
- **Term:** CORE · **Definition:** The central node; normally worth 2 Influence per scoring round.
- **Term:** PACT · **Definition:** A one-round cooperative agreement between two players targeting one node.
- **Term:** Secret objective · **Definition:** A private mission selected by each player; completion awards bonus Influence.
- **Term:** Event · **Definition:** A public round modifier drawn from the event deck.
- **Term:** Confluence Beacon · **Definition:** The public three-consecutive-scoring-phase territorial victory condition.
- **Term:** Departed player · **Definition:** A player who does not reconnect within the approved grace period; they lose victory eligibility.
- **Term:** Mission briefing · **Definition:** The private 30-second explanation of a player's selected secret objective before Round 1.


# Board Layout and Territory Rules

## Board topology

The board contains nine nodes:

- Eight outer nodes arranged in a ring.
- One central node named the CORE.
- Each outer node connects to its two neighbouring outer nodes and directly to the CORE.

This topology is fixed for the initial release. The Shattered World artwork must communicate these connections clearly.

## Base scoring values

- **Node:** Each outer node · **Base Influence per scoring round:** 1
- **Node:** CORE · **Base Influence per scoring round:** 2


Round events may modify these values as specified in Section 10.

## Starting allocation

Each player begins with:

- One randomly assigned outer node.
- Two Presence tokens placed on that node.
- Ten Presence tokens in reserve.

The total Presence supply is 12 per player.

Starting player positions are to be balanced and randomised. For six-player matches, two outer nodes remain empty; for seven-player matches, one remains empty; for eight-player matches, all outer nodes are occupied. The CORE starts unoccupied.

**Simulation-required detail:** The exact balancing algorithm for empty-node placement and player assignment is not yet fixed. It must be tested across rotations and permutations to avoid giving some starting seats a consistently superior expansion opportunity.

## Presence limits and economy

- Each player has 12 Presence tokens in total.
- Each player may have at most four Presence tokens at any individual node.
- There is no approved shared four-token cap across all players at a node.
- EXPAND uses tokens from reserve.
- PACT bonuses use tokens from reserve.
- SHIFT relocates existing tokens and does not consume reserve.
- Presence removed by DISRUPT returns to its owner's reserve.
- No SALVAGE action exists in the initial release.

All-or-nothing rule: an action that requires a specific number of tokens or capacity fails in full if that exact amount cannot be placed or moved. It never partially resolves.

## Control and contest

A player controls a node when their Presence is strictly greater than every individual opponent's Presence at that node.

- A unique highest Presence count means the node is controlled by that player.
- A tie for highest means the node is contested.
- A contested node normally awards no Influence.
- A node with no Presence is neutral.

Control is recalculated after action resolution and before scoring.

# Primary Actions

Every active player selects exactly one primary action per round. Actions are selected privately and revealed together. The server validates each action at resolution time.

## EXPAND

**Purpose:** Extend a player's territory.

- Add two Presence from reserve to one adjacent destination node.
- The source must be a node the player controls when EXPAND resolves.
- The destination may be neutral, contested or controlled by an opponent.
- The destination must not cause that player's Presence at that node to exceed four.
- The player must have two reserve tokens.
- If any requirement fails, the entire action fails.

The user's approved interpretation is expansion *from controlled territory*: if a player controls several nodes, they may target any node adjacent to at least one of those controlled source nodes.

## SHIFT

**Purpose:** Reposition existing Presence.

- Move one or two Presence from a node the player controls when SHIFT resolves.
- At least one Presence must remain at the source node.
- The destination must be adjacent.
- The player's Presence at the destination must not exceed four.
- The entire move succeeds or fails; no partial move.

**Open recovery rule:** If a player has Presence on the board but controls no node, the normal source-control requirement may prevent them from recovering. A recovery-state exception has been proposed but not explicitly approved. See Section 17.

## DISRUPT

**Purpose:** Remove an opponent's Presence.

- Select a node and an opponent who has Presence there.
- The acting player must also have Presence at that node.
- Remove one Presence token from the selected opponent.
- The removed token returns to the opponent's reserve.
- DISRUPT may remove an opponent's last Presence at that particular node.
- DISRUPT is resolved before EXPAND and SHIFT.

**No-elimination invariant:** The later decision to remove gameplay elimination means DISRUPT must not reduce a player's total Presence across the entire board to zero. A global final-Presence safeguard is proposed and must be explicitly locked before implementation. This does not protect a player's original starting node; it protects their final remaining Presence anywhere on the board.

## FORTIFY

**Purpose:** Defend a selected node.

- Select one node where the player has at least one Presence.
- The first otherwise-valid DISRUPT against that player's Presence at that node during the round is blocked.
- The shield protects only the acting player's Presence, not other players at the node.
- Further valid DISRUPT actions can succeed after the first attack is blocked.
- FORTIFY can be used on a contested node.

The Reinforced Grid event may modify the number of attacks blocked; its exact interaction is listed as open in Section 10.

# Temporary Alliances: PACTS

## Purpose

PACTS create short-term cooperation without permanent teams or shared Influence. Players still compete individually and may attack a former or current PACT partner.

## Approved PACT protocol

- During the 25-second negotiation phase, a player may send one PACT proposal.
- A proposal identifies one partner and one target node.
- The recipient may accept or reject the proposal.
- A player may participate in at most one accepted PACT per round.
- An accepted PACT is visible to all players.
- Both partners must independently select a valid EXPAND or SHIFT into the agreed target node.
- Both base actions must successfully resolve into that node.
- If either base action fails, neither partner receives the PACT bonus.
- If both base actions succeed, each receives one additional Presence from reserve, provided both have one reserve token available and each can accept one more Presence at the target without exceeding the four-token per-player cap.
- If either partner cannot receive the bonus, neither receives the bonus; the independently valid base actions still stand.
- PACTs do not award bonus Influence.
- PACTs expire after the round.

The objective Diplomat counts two successfully completed PACTs in two distinct rounds.

# Round Structure and Timers

Each round targets 60 seconds and follows the five approved phases.

- **Phase:** Event reveal · **Duration:** 5 seconds · **Activity:** Reveal the round modifier.
- **Phase:** Negotiation · **Duration:** 25 seconds · **Activity:** Form PACTS and use predefined quick messages.
- **Phase:** Secret actions · **Duration:** 15 seconds · **Activity:** Privately select, review and lock one action.
- **Phase:** Action reveal · **Duration:** 10 seconds · **Activity:** Reveal and animate submitted actions; resolve them in the specified order.
- **Phase:** Scoring · **Duration:** 5 seconds · **Activity:** Recalculate control and award Influence.


## Secret objective selection and pre-match briefing

Before Round 1:

1. Each player privately receives two different secret objective options.
2. Each player selects one objective.
3. The selected objective is shown in a private mission briefing.
4. The briefing explains the objective in simple language, its completion condition and the +3 Influence reward.
5. The briefing is visible for a shared 30-second pre-match period.
6. Each player has a Close button and may dismiss their own briefing early.
7. Closing the card early does not start the round before the shared 30-second period ends.
8. Players can reopen their own mission card during the match.

The briefing is not a round and does not alter the 5/7/9-round configuration.

**Open detail:** The fallback if a player does not select an objective before the briefing countdown begins must be defined before implementation.

## Timers and authority

The server is authoritative for phase deadlines and transitions. Browser countdowns are display-only. The final implementation should persist the current phase and deadline and use Cloudflare Durable Object Alarms or an equivalent supported scheduling mechanism rather than relying only on in-memory browser timers or long-running intervals.

# Influence Scoring and Victory Conditions

## Normal scoring

At each scoring phase:

- A player who uniquely controls an outer node receives 1 Influence.
- A player who uniquely controls the CORE receives 2 Influence.
- A contested node normally gives no Influence.
- Influence accumulates throughout the match.

Event modifiers are applied according to Section 10.

## Public victory route: The Confluence Beacon

A player wins immediately by meeting all of the following conditions at **three consecutive scoring phases**:

1. Solely control the CORE.
2. Solely control at least two outer nodes.
3. Maintain both requirements at every one of the three consecutive scoring phases.

The two outer nodes do not need to be the same pair at every scoring phase; the requirement is to control at least two outer nodes at each check. The CORE must be solely controlled at each check.

The public Beacon progress indicator is visible to all players. If the player fails either requirement at a scoring phase, their streak resets to zero. On reaching the third consecutive successful scoring phase, the match ends immediately after that phase's scoring and final objective checks are completed.

## Influence victory route

If no player completes the Confluence Beacon before the selected round limit:

- The match ends after the final scoring phase of round 5, 7 or 9.
- Secret objective rewards are included in final Influence.
- The highest-scoring eligible player wins.
- If two or more eligible players tie for the highest Influence, they share the victory.

Departed players retain their recorded score for display but are not eligible to win.

## No gameplay elimination

The final Meeting 10 decision explicitly removes gameplay elimination, superseding the temporary Meeting 09 direction that allowed player elimination. Players remain active until the match ends, regardless of how many facilities they control. A player may lose control of individual facilities and may temporarily have no controlled node, but cannot be eliminated as a gameplay outcome.

This design intent requires two operational safeguards before implementation:

- **Final-Presence protection:** no valid DISRUPT resolution may reduce a player's total Presence across all nine nodes to zero. The proposed global safeguard is listed in Section 17 and still requires explicit confirmation.
- **Recovery from no controlled nodes:** if a player has Presence on the board but controls no node, the rules must give them a valid path to resume territorial play. The proposed recovery-state exception is listed in Section 17 and still requires explicit confirmation.

DISRUPT may still remove the last Presence a player has at an individual node. No specific starting node is permanently protected.

# Round Events

Nine events are in the initial event deck. The deck is shuffled at the beginning of each match and drawn without replacement. No event repeats during a match.

- **Event:** Surge · **Approved description:** EXPAND adds three Presence during the round. · **Exact implementation detail / issue:** Treat as three total Presence instead of the normal two; consumes three reserve tokens and remains subject to the individual four-token cap. Confirm through testing.
- **Event:** Transit · **Approved description:** SHIFT can move three Presence during the round. · **Exact implementation detail / issue:** Move up to three, while still leaving at least one at the source and respecting destination cap.
- **Event:** Treaty · **Approved description:** Successful PACTS provide an additional Presence bonus. · **Exact implementation detail / issue:** Exact amount and whether this is added to the standard +1 per partner are not specified. Blocking clarification.
- **Event:** Core Pulse · **Approved description:** CORE is worth 3 Influence this round. · **Exact implementation detail / issue:** Replaces its normal value of 2 for that round.
- **Event:** Outer Pulse · **Approved description:** Outer nodes are worth 2 Influence this round. · **Exact implementation detail / issue:** Replaces their normal value of 1 for that round.
- **Event:** Reinforced Grid · **Approved description:** FORTIFY blocks two DISRUPT actions. · **Exact implementation detail / issue:** Define whether the two blocked attacks are against the acting player's Presence at the selected node; define interaction with multiple attackers.
- **Event:** Open Network · **Approved description:** EXPAND can reach a node up to two connections away. · **Exact implementation detail / issue:** Define shortest-path distance, whether the source must be controlled, and whether intermediate node control is irrelevant.
- **Event:** Deadlock · **Approved description:** Tied highest players receive 1 Influence from a contested node instead of zero. · **Exact implementation detail / issue:** Each tied highest player receives +1. The normal node value is not additionally awarded. This can create scoring inflation and must be simulated.
- **Event:** Underdog Signal · **Approved description:** Lowest-scoring player receives a bonus if they score at least one node. · **Exact implementation detail / issue:** All players tied for lowest Influence at the start of the round qualify; each gets +1 if they score at least one node during that round. Define whether DEADLOCK scoring counts as scoring a node.


## Event application rules

- Events are public and revealed at the start of each round.
- Events last for that round only unless explicitly stated otherwise.
- The event deck is shuffled for each new match.
- Quick draws five of the nine events; Standard draws seven; Extended uses all nine.
- No event repeats in a single match.
- The server determines and enforces every event effect.

# Secret Objectives

Each player privately receives two different options and selects one. The same objective may be selected by multiple players. Each completed objective awards +3 Influence once.

- **Objective:** Diplomat · **Exact condition:** Successfully complete two PACTS in two distinct rounds. The same partner may be used.
- **Objective:** Disruptor · **Exact condition:** Successfully remove a total of two opponent Presence tokens through DISRUPT.
- **Objective:** Networker · **Exact condition:** Have at least one Presence token on four different nodes at final scoring. Control is not required.
- **Objective:** Centralist · **Exact condition:** Solely control the CORE during two separate scoring phases. The phases need not be consecutive.
- **Objective:** Stronghold · **Exact condition:** Solely control two adjacent nodes simultaneously at final scoring.
- **Objective:** Conqueror · **Exact condition:** Solely control at least three different nodes simultaneously during at least one scoring phase.


## Objective tracking

- Diplomat, Disruptor, Centralist and Conqueror are cumulative / achievement conditions; record completion when the condition is satisfied.
- Networker and Stronghold are final-board-state conditions; evaluate them at the match's final scoring, whether the match ends through Beacon victory or the round limit.
- A completed objective is worth +3 Influence once.
- All objective choices and progress remain private until the results screen.
- The results screen reveals each player's selected objective and whether it was completed.

# User Experience and Screen Flows

## Home screen and onboarding

First-time visitors receive guided, visual onboarding explaining the game and how to navigate it. Returning players can skip onboarding. The home screen provides:

- Create Room.
- Join Room.
- How to Play.

The experience should avoid lengthy instruction walls.

## Room creation and invitation

- Host creates a private room.
- The system generates a unique six-character room code.
- Host can copy the code or an invitation link.
- Players join using either method.
- No public room directory or public matchmaking.

## Lobby

- Flexible room for 6–8 players.
- Player slots and readiness indicators are visible.
- Host is clearly identified.
- Host selects Quick, Standard or Extended.
- Host starts the match when the room has 6–8 players.
- Once the match begins, the lobby is locked for that match.

**Open detail:** Whether every connected player must be marked Ready before the host can start has not been explicitly decided.

## Player identity

Each guest chooses:

- Display name.
- Faction colour.
- Faction emblem.

Identity is cosmetic only. The UI must not rely on colour alone to distinguish players; emblems and labels should also be visible.

## Main gameplay interface

Approved direction: adaptive, board-first interface.

**Desktop**

- Large central board.
- Visible player / Influence panel.
- Event and round information.
- Action controls and contextual panels.

**Mobile:** The board remains the focal point, supported by compact information panels, expandable bottom sheets, and touch-friendly controls with sufficient tap targets.

## Action selection

1. Player selects one of the four actions.
2. Server/client rule data identifies possible valid targets for UI guidance.
3. Board highlights valid locations.
4. Player selects the relevant source, target and opponent where applicable.
5. UI previews the action.
6. Player confirms and locks it.
7. Player may change their choice before locking.
8. Locked actions remain hidden until reveal.

The client may provide helpful previews, but the server must revalidate every action at resolution.

## Diplomacy interface

An integrated player/diplomacy panel provides:

- Player roster.
- PACT proposal target selection.
- Facility target selection.
- Accept / reject controls.
- Accepted PACT visibility on the board.
- Predefined quick messages.

Free-text and voice chat are excluded from the MVP.

## Results and rematch

Detailed results include:

- Winner and rankings.
- Final Influence totals and breakdown.
- Final territory ownership.
- Public Beacon progress / outcome.
- Secret objective revelations.
- Individual performance statistics.
- Selected round highlights.
- Rematch voting.

The room remains available for a rematch. A majority vote approves another match; the host selects the next match configuration. Exact majority threshold, timeout and treatment of disconnected / non-voting participants remain to be defined.

# Multiplayer and Player Lifecycle

## Player capacity

- Six to eight players are required for a match.
- The application-wide cap is 12 active or temporarily reserved seats across all rooms.
- A seat in its two-minute reconnection grace period remains reserved against the global limit.
- A room cannot exceed eight players.
- The room registry must enforce the global cap atomically.

## Guest sessions

- No mandatory accounts.
- The server issues an unpredictable session credential.
- The session identifies the player within the room and supports reconnection.
- Do not trust a player ID or role supplied only by the browser.
- Session credentials must not be exposed to other players.

## Disconnection and reconnection

- A detected disconnection starts a two-minute grace period.
- The match continues for other players.
- The disconnected player's Presence remains in place during the grace period.
- If the player reconnects in time with a valid session credential, they resume their seat and current game state.
- If they do not return before expiry, they become DEPARTED.
- Their Presence is removed; affected nodes are recalculated.
- Their recorded Influence and already completed objectives remain visible in results.
- They are not eligible to win, as explicitly selected in Meeting 10.
- Departed seats are not replaced mid-match.
- Departure is not gameplay elimination; it is a voluntary or involuntary loss of participation after the grace period.

**Open detail:** Host transfer timing and exact successor selection must be specified. The working recommendation is to transfer host privileges after the host's grace period expires, using a deterministic lobby order among remaining connected players.

## No player elimination

A player is never removed from the match as a gameplay outcome. The game must preserve a path for a player with very low Presence to continue making meaningful moves. The precise final-Presence and recovery-state mechanics are listed in Section 17.

# Technical Architecture

## Approved technology direction

- **Layer:** Frontend · **Technology direction:** React + TypeScript + Vite
- **Layer:** Main board rendering · **Technology direction:** SVG + HTML/CSS
- **Layer:** Detailed visual assets · **Technology direction:** High-resolution WebP/AVIF or equivalent
- **Layer:** Backend · **Technology direction:** Cloudflare Workers
- **Layer:** Room coordination · **Technology direction:** SQLite-backed Cloudflare Durable Objects
- **Layer:** Real-time transport · **Technology direction:** WebSockets using the Hibernation WebSocket API
- **Layer:** Active game storage · **Technology direction:** SQLite attached to each room Durable Object
- **Layer:** Hosting · **Technology direction:** Cloudflare Workers Static Assets / Workers Free
- **Layer:** Domain · **Technology direction:** Cloudflare-provided `workers.dev` subdomain
- **Layer:** External database · **Technology direction:** None for MVP


## Logical architecture

**Browser client**  
React app, UI state, SVG board, local presentation and WebSocket connection.

**Cloudflare Worker**  
Serves application assets, routes requests, validates room/session entry and forwards WebSocket upgrades to the correct room object.

**Room Registry Durable Object (recommended design pattern)**  
Maintains active room code mapping and enforces the 12-seat global concurrency/reservation cap. Its data is ephemeral and is removed as rooms expire.

**One Room Durable Object per room**  
Owns the authoritative game state, connected sessions, lobby, timers, actions, PACTS, event deck, scoring, objectives, Beacon progress and rematch state.

**SQLite-backed Durable Object storage**  
Stores the minimum active room and match state needed to survive hibernation and runtime reinitialisation. It is not a permanent match-history database.

## Server-authoritative game engine

The browser submits commands / intentions, not outcomes. The server validates:

- Player identity and room membership.
- Current phase and deadline.
- Whether the player may submit or change an action.
- Reserve and Presence counts.
- Source-node control.
- Destination adjacency and individual node cap.
- DISRUPT target validity.
- FORTIFY target validity.
- PACT acceptance and participation limits.
- Event modifiers.
- Objective completion.
- Influence calculations.
- Beacon progress and victory.

The server sends only the information each player is allowed to see. In particular, unsubmitted actions and secret objectives must remain private.

## Real-time messages

WebSockets carry room events, for example:

- Player joined / left / reconnected.
- Ready-state changes.
- Match configuration changes.
- Phase and countdown updates.
- Event reveal.
- PACT proposal / acceptance / rejection.
- Action lock confirmation (private to the relevant player, as appropriate).
- Public action reveal and resolution.
- Board ownership and Presence changes.
- Influence changes.
- Beacon progress.
- Results and rematch votes.

Use versioned message envelopes and validate all incoming message types. Avoid broadcasting secret objectives or unrevealed actions to all clients.

## Hibernation and timers

Use Cloudflare's Hibernation WebSocket API so an idle Durable Object can hibernate without disconnecting its WebSocket clients. Important state must be persisted because in-memory state is discarded during hibernation and the object is reinitialised when an event arrives. The final implementation should use Durable Object Alarms or another hibernation-compatible scheduling design for phase transitions, rather than relying only on `setInterval` / in-memory timers.

## Temporary data lifecycle

- At match end, send the detailed results to connected clients, then delete match-specific data from server storage. The browser may retain the displayed results in local page memory while the results screen remains open.
- The room may retain only the minimum transient room membership, connection and rematch-vote state needed to keep the room open for another match. This is room-session state, not a completed-match history.
- When the room closes or its expiry period is reached, delete all remaining room data and release global player seats.
- Do not write completed-match results into a permanent database.
- Do not retain player statistics after the room is closed.
- Explicitly delete SQLite rows and Durable Object storage metadata as appropriate; Cloudflare documents that storage remains counted until removed (the `deleteAll()` lifecycle operation may be relevant for a fully retired room object).

**Open detail:** Exact room expiry / cleanup duration must be set in the implementation specification. Cloudflare storage is not automatically equivalent to temporary storage: data must be explicitly deleted when no longer required.

# Security, Privacy and Fairness Controls

1. Server-authoritative game state; the client is never trusted to calculate final results.
2. Secure random room codes and session credentials.
3. Rate-limit room-code attempts and invitation joins to reduce guessing.
4. Validate room membership before accepting game messages.
5. Validate action, phase, player, node and token state on every command.
6. Keep each room's state isolated from every other room.
7. Keep secret objectives private to their owner until final results.
8. Keep unsubmitted actions private.
9. Use server-controlled phase deadlines and action locking.
10. Prevent replayed or duplicate commands from applying twice; use command identifiers or sequence checks.
11. Keep operational logs minimal and avoid logging private objective contents or session credentials.
12. Enforce the 12-seat application-wide limit at the server / registry, not only in the UI.
13. No public room browser or open matchmaking endpoint.
14. Do not automatically move the account to a paid Cloudflare plan.

# Cloudflare Free-Tier and $0 Budget Constraint

The project has a strict requirement: no mandatory paid infrastructure or subscriptions. Cloudflare is the approved provider direction, but quotas and product terms can change. Current documentation was checked on 9 December 2026.

- **Current Free-plan item:** Workers requests · **Published allowance / behaviour:** 100,000 requests per day
- **Current Free-plan item:** Workers CPU · **Published allowance / behaviour:** 10 ms CPU time per invocation
- **Current Free-plan item:** Durable Objects requests · **Published allowance / behaviour:** 100,000 per day
- **Current Free-plan item:** Durable Objects duration · **Published allowance / behaviour:** 13,000 GB-seconds per day
- **Current Free-plan item:** SQLite rows read · **Published allowance / behaviour:** 5 million per day
- **Current Free-plan item:** SQLite rows written · **Published allowance / behaviour:** 100,000 per day
- **Current Free-plan item:** SQLite stored data · **Published allowance / behaviour:** 5 GB total
- **Current Free-plan item:** Static asset requests · **Published allowance / behaviour:** Free and unlimited
- **Current Free-plan item:** Free-plan storage backend · **Published allowance / behaviour:** SQLite-backed Durable Objects


Additional documented behaviours:

- Incoming WebSocket messages use a 20:1 billing request ratio for Durable Objects request billing.
- Outgoing WebSocket messages and protocol pings are not charged as additional Durable Object requests.
- Hibernating Durable Objects do not accrue duration charges while hibernating.
- On Workers Free, exceeding a free-tier limit causes further operations of that type to fail; it does not silently switch the project to a paid plan.
- SQLite rows and stored data remain billable until removed under the provider's storage rules.

**Project policy:** stay on Workers Free; use the provider subdomain; do not enable paid features; do not add a paid database; do not upgrade to solve quota issues. If limits are exceeded, the application may temporarily stop accepting new rooms or operations until the limit resets or the software is optimised. Test within the free limits before family use.

Current official sources:

- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
- Durable Objects pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Durable Objects WebSockets and hibernation: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- SQLite-backed Durable Object storage: https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- Workers Static Assets billing: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/

# Blocking Clarifications and Validation Register

This section is intentionally explicit. Claude and future developers must not guess or quietly choose defaults for these items. The design direction is approved, but these details need to be locked before the master implementation prompt is considered final.

## No-elimination safeguards — blocking gameplay clarification

The project has removed gameplay elimination. The rules engine must therefore guarantee that a player cannot be left with zero Presence by normal DISRUPT actions.

**Proposed global last-Presence rule:** DISRUPT is invalid if removing the selected token would reduce the target player's total Presence across all nine nodes to zero. This does not protect any particular starting facility.

**Proposed recovery-state rule:** If a player has Presence but controls no node at the beginning of the action-selection phase, they may use a recovery exception. The proposed minimum exception is to allow EXPAND from any node containing their Presence into an adjacent node, subject to reserve and the normal individual cap. A recovery SHIFT exception may also be needed if EXPAND alone cannot restore viable control.

These safeguards are recommended to satisfy the no-elimination decision but have not yet received a separate explicit selection. They must be confirmed before the rules engine is finalised.

## Event definitions — blocking implementation clarifications

- **Treaty:** Exact additional Presence bonus and stacking with the normal +1 PACT bonus.
- **Reinforced Grid:** Exact scope of the two blocked DISRUPT actions and how FORTIFY's normal one-block rule is modified.
- **Open Network:** Exact shortest-path distance rule and whether intermediate node ownership matters.
- **Surge:** Confirm that three Presence replaces the normal two and costs three reserve tokens.
- **Transit:** Confirm that SHIFT may move up to three while leaving at least one at the source.
- **Underdog:** Confirm whether Influence awarded through DEADLOCK counts as scoring a node for UNDERDOG qualification.

## Lobby and session lifecycle

- Does the host require every player to be Ready before starting?
- What happens if a player fails to choose a secret objective before the pre-match briefing begins?
- What is the exact majority threshold for rematch voting?
- How are non-voters, departed players and disconnected players treated in the rematch vote?
- What is the room inactivity expiry period?
- What is the exact host-transfer successor rule after the two-minute grace period?
- Does a voluntary Leave action trigger immediate departure, or use the same grace process?

## Rules and technical definitions

- Exact balanced starting-position algorithm and verified fairness.
- Exact resolution tie-break sequence when multiple actions conflict beyond the already-approved rotating priority.
- The exact recovery action available when a player has no controlled node.
- Exact rules for action selection timeout or no submitted action.
- Exact objective-selection timeout.
- Exact mission-briefing behaviour if a player closes early or disconnects.
- Exact handling of a Beacon win in the same scoring phase as objective completion and event scoring; recommended order is complete all scoring for the phase, evaluate final-state objectives, update Beacon streak and declare Beacon victory if the streak reaches three.

## Visual and browser implementation details

- Final named facility roster and mapping to node positions.
- Exact palette tokens, font, icon set and component design system.
- Asset dimensions, density targets and image compression guidelines.
- Supported browser versions and minimum mobile viewport.
- Reduced-motion preference and accessibility requirements.

# Simulation and Playtesting Plan

The simulation phase is required before claiming the game is balanced. It should model 6-, 7- and 8-player matches, all three match lengths and a variety of player strategies.

## Player strategy profiles

Simulate at minimum:

- Aggressive: prioritises DISRUPT and territorial denial.
- Expansion-focused: spreads Presence and seeks outer-node control.
- CORE-rush: prioritises early CORE control.
- Defensive: uses FORTIFY and protects high-value locations.
- Diplomatic: seeks PACTs and coordinated expansion.
- Objective-focused: pursues the selected secret objective.
- Balanced: adapts to board state and score.

## Required simulations

1. Six-player, seven-player and eight-player starting configurations.
2. All Quick, Standard and Extended match lengths.
3. Rotation and reflection of starting layouts.
4. CORE rush versus distributed outer-node strategy.
5. Repeated DISRUPT concentration against one player.
6. PACT success rate and pact-bonus frequency.
7. DEADLOCK scoring inflation, especially with three or more tied players.
8. UNDERDOG frequency and score impact.
9. Objective completion rates by objective and match length.
10. Beacon completion rate and average completion round.
11. Player recovery when they have no controlled node.
12. Presence reserve depletion and availability of valid actions.
13. Reconnection and departure scenarios.
14. Repeated action collisions and priority fairness.

## Metrics to record

- Win-rate distribution by player seat and starting layout.
- Beacon victories versus Influence victories.
- Average and median match length.
- Objective completion rates by objective and mode.
- Average Influence generated by each event.
- Frequency and score impact of DEADLOCK.
- Frequency of players with no controlled nodes.
- Frequency of players with only one Presence on the board.
- Number of failed actions per match and why they failed.
- PACT participation and success rates.
- Control share of the CORE and outer nodes.
- Whether a strategy produces a repeatable dominant advantage.

## Playtest exit criteria

Do not declare the rules balanced until:

- No seat or starting layout shows a persistent unexplained advantage.
- No action is clearly dominant across strategy profiles.
- CORE rush and distributed expansion are both viable.
- Players who lose control can still make meaningful decisions.
- The Beacon is achievable but not trivial.
- Secret objectives are reasonably achievable across the three match lengths.
- Event modifiers do not overwhelm strategic decisions.
- DEADLOCK does not distort the entire scoring economy.
- Reconnection and departure do not create exploitable strategic incentives.
- All actions resolve deterministically and consistently on the server.

# Development Strategy and Acceptance Criteria

Development has not started. The eventual Claude master prompt must direct Claude to implement in controlled, testable phases. It must not ask for the entire application to be generated in one pass.

## Proposed implementation phases

- **Phase:** 0 · **Workstream:** Repository, tooling, environment and project structure · **Completion evidence:** Clean build, lint and test commands; documented architecture.
- **Phase:** 1 · **Workstream:** Visual system and static UI shell · **Completion evidence:** Responsive home, onboarding, lobby, board shell and light design system.
- **Phase:** 2 · **Workstream:** Room registry, private rooms and guest sessions · **Completion evidence:** Create/join by code/link; enforce 6–8 per room and global 12-seat cap.
- **Phase:** 3 · **Workstream:** Authoritative room engine and state model · **Completion evidence:** Room state persisted in SQLite-backed Durable Object; hibernation restore works.
- **Phase:** 4 · **Workstream:** Core board and four actions · **Completion evidence:** All four actions validated and unit-tested against the approved rules.
- **Phase:** 5 · **Workstream:** PACTS, events and secret objectives · **Completion evidence:** Private objective data, event deck and PACT constraints work correctly.
- **Phase:** 6 · **Workstream:** Timers, resolution, scoring and victory · **Completion evidence:** Server-controlled 60-second rounds; Beacon and Influence victory tested.
- **Phase:** 7 · **Workstream:** Reconnection, departure and cleanup · **Completion evidence:** Two-minute grace, presence cleanup, departed status and data deletion.
- **Phase:** 8 · **Workstream:** Full UX integration and visual polish · **Completion evidence:** Mobile/desktop flows, mission briefing, diplomacy, results and rematch.
- **Phase:** 9 · **Workstream:** Automated simulations, security and deployment · **Completion evidence:** Test suite passes; free-tier deployment verified; no paid services enabled.


The exact phase boundaries may be refined during prompt construction, but the implementation must remain incremental and deployable.

## MVP acceptance criteria

The MVP is not complete until all of the following are demonstrated:

1. A host creates a private room and shares a code/link.
2. Six to eight players can join without accounts.
3. The system enforces the 12-seat global limit.
4. Every player has a distinct visual identity.
5. The host selects Quick, Standard or Extended.
6. Players privately select one of two secret objectives.
7. The 30-second mission briefing works as specified.
8. All five round phases use server-controlled timing.
9. All four actions validate and resolve on the server.
10. PACT proposals, acceptance, expiry and bonus conditions work.
11. The nine-event deck is shuffled without replacement.
12. Secret objectives remain private until results.
13. The Beacon progress and victory condition work correctly.
14. Influence scoring and shared ties work correctly.
15. No gameplay elimination occurs.
16. No DISRUPT can remove a player's final Presence once the no-elimination safeguard is confirmed.
17. Players who lose control can still recover through the recovery rule once it is explicitly approved and tested.
18. Reconnection and departure follow the two-minute process.
19. Detailed results and rematch voting work.
20. Match-specific data is deleted after the match; no persistent match history is created.
21. Multiple rooms do not share private state.
22. The game is usable on a supported mobile browser and desktop browser.
23. Automated tests cover rules, race conditions, security and core player journeys.
24. Deployment uses Cloudflare Free only and does not enable paid services.

# Claude Development Instructions

The eventual master prompt must include the following rules for Claude:

- Read the entire project specification before implementing anything.
- Treat this document as the source of truth.
- Do not invent new mechanics or silently alter approved rules.
- Treat items marked **Open** or **Proposed** as requiring clarification, not as permission to guess.
- Keep the game engine separate from UI components.
- Keep the server authoritative for every outcome.
- Maintain a single canonical type/schema definition for game state and messages.
- Implement one phase at a time.
- Test each phase before proceeding.
- Maintain architecture, setup, deployment, testing and decision documentation.
- Avoid unnecessary dependencies and paid services.
- Do not introduce public matchmaking, accounts, progression, chat or additional game modes into the MVP.
- Keep the project deployable at each major phase.
- Do not proceed past a blocked rule clarification by inventing a default.
- Do not claim that game balance is established until simulations and family playtests have been completed.

# Decision History and Change Control

- **Meeting / update:** Original brief / GDD v1.0 · **Subject:** Concept and initial mechanics · **Consolidated outcome:** Established CONFLUENCE, nine-node board, four actions, PACTS, events, objectives and phased build plan.
- **Meeting / update:** Meeting 04 · **Subject:** Visual identity · **Consolidated outcome:** Shattered World, hybrid board, premium visual quality, facility activation and balanced animation. Later visual update changed the UI mood to light, bright and colourful based on the user-provided reference image.
- **Meeting / update:** Meeting 05 · **Subject:** Gameplay deep dive · **Consolidated outcome:** 12-token Presence economy, territory-based EXPAND, defensive SHIFT, all-or-nothing actions, first-attack FORTIFY, tactical PACTS, strict control scoring and ordered resolution.
- **Meeting / update:** Meeting 06 · **Subject:** Replayability · **Consolidated outcome:** +3 objective reward, private objectives, duplicate objectives allowed, shuffled no-repeat event deck, tactical events, one core ruleset, no persistent progression and majority rematch vote.
- **Meeting / update:** Meeting 07 · **Subject:** Player experience · **Consolidated outcome:** Guided onboarding, private room code/link, flexible lobby, custom identity, adaptive board-first UI, guided actions, integrated diplomacy, timeline and detailed results. Added private 30-second mission briefing before Round 1.
- **Meeting / update:** Meeting 08 · **Subject:** Technical architecture · **Consolidated outcome:** React/TypeScript/Vite, SVG and high-resolution assets, Cloudflare Workers and Durable Objects, WebSockets, SQLite room storage, guest sessions, authoritative game engine, two-minute reconnection grace, Cloudflare Free and automated testing.
- **Meeting / update:** Meeting 09 · **Subject:** Fairness and exploits · **Consolidated outcome:** Balanced starts, no SALVAGE, one accepted PACT/player/round, DISRUPT may remove last Presence at a node, rotating priority, FORTIFY on any owned Presence node, DEADLOCK and UNDERDOG rules, common objectives and departure scoring.
- **Meeting / update:** Meeting 10 · **Subject:** Final review · **Consolidated outcome:** Confluence Beacon victory added; final PACT/action/event/objective details selected; strict MVP; gameplay elimination explicitly removed.


## Change authority

1. Explicit later user decisions supersede earlier decisions.
2. The original brief remains authoritative where it has not been amended by later decisions.
3. Assistant recommendations are not binding unless selected or explicitly approved by the user.
4. Open rules must be resolved before being placed into the final Claude master prompt.
5. Any later change must be recorded with the affected sections and impact on rules, UI, architecture and tests.

# Current Readiness Assessment

**Design direction:** Approved.  
**Product scope:** Approved.  
**Visual identity:** Approved.  
**Core gameplay:** Main rules defined. The final-Presence safeguard and recovery-state action remain blocking clarifications, as do several exact event effects. Gameplay elimination is explicitly removed.  
**Victory model:** Defined as Confluence Beacon or Influence victory.  
**UX flow:** Defined, with lobby readiness, timeouts and rematch-vote edge cases still to lock.  
**Technical direction:** Approved for the intended scale and budget, subject to pre-deployment free-tier verification.  
**Balance:** Not yet validated; simulations and family playtesting required. The Beacon objective and no-elimination recovery path require particular attention.  
**Development:** Not started.  
**Claude master prompt:** Not yet created.

**Next project activity:** Resolve the blocking clarifications in Section 17, complete the simulation plan in Section 18, then prepare the single comprehensive Claude master development prompt.

---

# Appendix A. Official Cloudflare References {.unnumbered}

These provider details were checked on 9 December 2026. Recheck before deployment because service limits and pricing can change.

1. **Workers pricing:** https://developers.cloudflare.com/workers/platform/pricing/ — current Free plan request and CPU allowances; static asset billing notes.
2. **Durable Objects pricing:** https://developers.cloudflare.com/durable-objects/platform/pricing/ — Free-plan Durable Objects availability, request and duration limits, SQLite row and storage quotas, and over-limit behaviour.
3. **Use WebSockets with Durable Objects:** https://developers.cloudflare.com/durable-objects/best-practices/websockets/ — hibernation WebSocket API, connection continuity and hibernation behaviour.
4. **SQLite-backed Durable Object storage:** https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/ — transactional storage, per-object privacy and explicit storage lifecycle.
5. **Workers Static Assets billing and limitations:** https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ — static asset request and storage treatment.

# Appendix B. Quick Reference — Core Match Rules {.unnumbered}

- 6–8 players per match; maximum 12 active/reserved players across the application.
- 9 nodes: 8 outer + CORE.
- Outer node = 1 Influence; CORE = 2 Influence.
- 12 Presence tokens/player; 2 start on an outer node; 10 in reserve.
- Maximum 4 Presence per player per node.
- One primary action/player/round.
- EXPAND: +2 from reserve to a node adjacent to a node the player controls.
- SHIFT: move 1–2 from a controlled source, leave at least 1.
- DISRUPT: remove 1 opponent Presence where both players have Presence.
- FORTIFY: block first valid DISRUPT against your Presence at one selected node.
- PACT: one partner and one target; both base moves must succeed; +1 Presence each if both can receive it; no Influence; expires after the round.
- Round: 5 + 25 + 15 + 10 + 5 = 60 seconds.
- Secret briefing: 30 seconds before Round 1.
- Secret objective reward: +3 Influence once.
- Events: 9-card deck, shuffled, no repeats in one match.
- Match lengths: 5, 7 or 9 rounds.
- Public Beacon: CORE + at least two outer nodes for three consecutive scoring phases.
- Otherwise, highest eligible Influence wins at the round limit; ties share victory.
- No gameplay elimination.
- Disconnection: two-minute grace; if not reconnected, Presence removed, score retained, victory eligibility lost.
- Cloudflare Free only; no mandatory paid services.
