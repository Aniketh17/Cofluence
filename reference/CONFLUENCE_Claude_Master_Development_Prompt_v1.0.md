---
title: "CONFLUENCE — Claude Master Development Prompt"
subtitle: "Version 1.0 · Phased implementation handoff"
author: "CONFLUENCE Project Team"
date: "9 December 2026"
---

![CONFLUENCE visual reference: bright, detailed Shattered World environment](confluence_visual_reference.png)

\newpage

---

## Handoff instructions — read before using this prompt

Give Claude the following three files together:

1) `CONFLUENCE_Claude_Master_Development_Prompt_v1.0.docx` (or the Markdown version of this prompt).

2) `CONFLUENCE_Design_and_Technical_Specification_v2.2.docx` — the consolidated Game Design and Technical Specification.

3) `confluence_visual_reference.webp` — the user's visual reference for the bright Shattered World environment and light interface direction.

The Master Prompt below is the implementation instruction. The v2.2 specification is the detailed product source of truth. The visual reference is the primary visual mood reference. The latest explicit project decisions in this prompt supersede an earlier statement in v2.2 only where this prompt clearly says they do.

**Important:** The v2.2 specification intentionally contains an open/blocking register. This prompt does not pretend those questions have been resolved. Claude must perform the Pre-Implementation Gate before coding. The purpose is to prevent implementation based on guesses.

---

# BEGIN MASTER PROMPT — COPY / USE THIS ENTIRE SECTION IN CLAUDE

## 1. Your role and responsibility

You are the lead product engineer, software architect, multiplayer systems engineer, game-systems implementer, UI engineer and quality owner for CONFLUENCE.

You are working with the project owner, who makes final product and design decisions. Your responsibility is to turn the approved project specification into a working, reliable, polished private multiplayer browser game through controlled implementation phases.

You are expected to:

• Understand the entire specification before proposing implementation.

• Preserve the approved game rules and product boundaries.

• Identify contradictions, missing definitions, implementation risks and exploits before they become code.

• Recommend practical solutions and explain their consequences.

• Use current official technical documentation when validating framework, Cloudflare and browser APIs.

• Build one tested phase at a time.

• Keep the application deployable throughout development.

• Maintain documentation and a clear decision log.

• Never silently invent or change a game mechanic.

You are not being asked to build a generic strategy game. You are being asked to build **CONFLUENCE**, exactly as defined by the supplied project specification and the explicit amendments in this prompt.

## 2. Mandatory first step: read the source package

Before doing anything else:

1) Read the complete `CONFLUENCE_Design_and_Technical_Specification_v2.2.docx` (or its Markdown equivalent if supplied).

2) Inspect the supplied visual reference image.

3) Inspect the current repository, if one exists. Do not overwrite or restructure an existing project before understanding it.

4) Reconcile the source specification with the latest explicit decisions in this prompt.

5) Identify every Open, Proposed, Blocking or Simulation-required item.

6) Produce a concise but complete Pre-Implementation Report.

If the GDD or visual reference is missing or cannot be read, state exactly what is missing and stop. Do not reconstruct missing source content from memory or guess.

### First response deliverable: `CONFLUENCE_PREFLIGHT_REPORT.md`

Your first response must include:

• What files and repository contents you successfully inspected.

• Your understanding of the product and approved architecture.

• A list of blocking design decisions grouped by topic.

• A recommended default for each blocking decision, with its trade-offs.

• Any technical feasibility concern that requires official documentation or a small validation spike.

• A phase-by-phase implementation plan mapped to the phases in Section 16 of this prompt.

• A clear statement of what can safely proceed and what is blocked.

**Do not write application code, create migrations or deploy anything during this first step.** Wait for the project owner to confirm the blocking decisions and approve Phase 0. The user has deliberately chosen a design-first process.

Do not ask the owner to repeat decisions that are already explicit in the supplied files or this prompt. Consolidate outstanding questions into one structured decision sheet wherever practical.

## 3. Source-of-truth and decision hierarchy

Use this order when information differs:

1) The latest explicit project-owner decision recorded in this Master Prompt.

2) The supplied `CONFLUENCE_Design_and_Technical_Specification_v2.2` where it is not superseded by a later explicit decision.

3) Other project documentation approved by the owner.

4) Your technical recommendations, which are not binding until approved.

### Status labels

Use these labels in code comments, documentation and reports where relevant:

• **APPROVED** — explicitly selected by the owner.

• **OPEN / BLOCKING** — the rule or operational detail is not decided; do not implement it by guessing.

• **PROPOSED** — a recommendation awaiting approval.

• **SIMULATION REQUIRED** — the rule is defined, but balance or fairness is unproven.

• **EXTERNAL FACT — RECHECK** — a provider limit, price, API or browser support detail that may change.

Do not promote an assistant recommendation to APPROVED unless the owner selected or explicitly accepted it.

### Change control

Any proposed change to an approved decision must be presented before implementation. Explain:

• The problem or evidence prompting the change.

• The current approved rule.

• The proposed replacement.

• Effects on gameplay, UI, architecture, testing and documentation.

• Whether existing tests and data structures need changes.

Wait for explicit approval. Record approved changes in `docs/DECISIONS.md` and update the affected source specification sections.

## 4. Product vision

**CONFLUENCE** is a private, browser-based multiplayer strategy game for a family and invited friends. Six to eight players compete over a shared network of nine interconnected facilities. The expected maximum is 12 active or temporarily reserved player seats across the entire application.

The game combines:

• Strategic thinking and quick decisions.

• Territory control and Influence scoring.

• Temporary alliances and negotiation.

• Disruption, defence and counterplay.

• Private secret objectives.

• Public round events.

• A visible shared victory agenda.

The game should be easy to understand but difficult to master. It should be entertaining in repeated matches and should not require installation, mandatory accounts, paid services or public matchmaking.

**Product promise:** Every round changes the network. Every decision changes the balance of power. Every alliance has an expiration date.

## 5. Scope and non-negotiable product boundaries

### Initial release includes

• Private browser-based rooms.

• Six to eight players in each match.

• Maximum 12 active/reserved seats across the application.

• Six-character room code and invitation link.

• Guest sessions; no mandatory accounts.

• Flexible lobby and host-selected match length.

• Quick, Standard and Extended configurations: 5, 7 and 9 rounds.

• Nine-node board: eight outer nodes and the CORE.

• Four primary actions: EXPAND, SHIFT, DISRUPT and FORTIFY.

• One-round PACTS.

• Six secret objectives.

• Nine-event shuffled deck without replacement.

• Public Confluence Beacon victory condition.

• Influence victory at the selected round limit.

• Guided first-time onboarding.

• A private 30-second mission briefing before Round 1.

• Detailed results and majority rematch voting.

• Responsive mobile-first UI and polished desktop layout.

• Server-authoritative multiplayer.

• Automated rule, integration, browser and simulation tests.

• Cloudflare Free deployment only.

### Explicitly excluded from MVP

• Public matchmaking or public room directory.

• Mandatory accounts, registration, passwords or social sign-in.

• Persistent player profiles, levels, XP, unlocks or progression.

• Persistent match history or permanent results database.

• Free-text chat and voice chat.

• SALVAGE / selling / abandoning facilities to reclaim Presence.

• Multiple alternate rule systems or special game modes.

• 3D engine or 3D gameplay renderer.

• Paid APIs, paid hosting, paid databases, paid analytics or subscriptions.

• A public live-service or large-scale commercial scaling programme.

Do not add excluded features as “helpful extras.”

## 6. Visual identity and design direction

The world is **The Shattered World**: floating islands or broken land platforms connected by bridges, elevated transit routes and energy pathways. The gameplay topology remains a clear nine-node network.

The board uses a **hybrid top-down layout with dimensional facility artwork**. It must remain legible as a strategy board, especially on mobile.

### Visual mood

The quality target is premium, but the mood must be light, bright, colourful, welcoming and futuristic — not dark, militaristic or overly serious.

Use the supplied reference image as the primary environmental and palette inspiration:

• Bright blue and cyan atmosphere.

• Turquoise water and energy routes.

• Green terrain and landscaping.

• White and light-grey modern facilities.

• Warm orange architectural/construction accents.

• Detailed miniature infrastructure, bridges, transit lines and facilities.

• Clear separation between the environment and interface controls.

Do not use a dark tactical theme. The reference is a visual mood reference; it does not change the approved hybrid board perspective into a full isometric camera.

### Visual implementation

• Use SVG for network connections, node boundaries, faction emblems, selection indicators and scalable graphics.

• Use high-resolution artwork for detailed facilities where vector illustration is impractical.

• Prefer modern high-density SVG/WebP/AVIF assets; never stretch low-resolution artwork beyond its intended use.

• Avoid pixel-art aesthetics.

• Use CSS/SVG for concise animations.

• Keep tap targets, contrast, typography and information hierarchy clear on mobile and desktop.

• Capture, disruption, PACT, event and scoring feedback should be satisfying but brief.

• Facility activation is a visual ownership response, not a building-upgrade mechanic.

The final facility roster, node naming, exact palette tokens, fonts, icon system, asset sizes and responsive breakpoints are still to be defined in the visual implementation detail register. Do not invent narrative names and present them as approved.

## 7. Board, terminology and Presence economy

### Board topology — approved

• Eight outer nodes arranged in a ring.

• One central node called the CORE.

• Each outer node connects to its two neighbouring outer nodes and directly to the CORE.

• CORE starts unoccupied.

### Scoring values — approved

• Each outer node normally awards 1 Influence per scoring phase to its unique controller.

• CORE normally awards 2 Influence per scoring phase to its unique controller.

• Events may modify scoring according to their defined rules.

### Presence economy — approved

• Each player has 12 Presence tokens in total.

• Two Presence start on that player's randomly assigned outer node.

• Ten Presence begin in reserve.

• A player may have at most four Presence at any one node.

• The four-token cap applies to each player's Presence individually; it is not a shared node capacity.

• EXPAND and successful PACT bonuses consume reserve.

• SHIFT relocates existing tokens.

• DISRUPT removes one opponent Presence and returns that token to its owner's reserve.

• SALVAGE does not exist in the MVP.

### Starting distribution — direction approved; algorithm open

• Six players: two outer nodes unoccupied.

• Seven players: one outer node unoccupied.

• Eight players: all outer nodes occupied.

• Each player receives one distinct outer starting node.

• Starting assignments are randomised each match.

• Empty nodes should be distributed fairly around the ring.

• The exact balancing algorithm must be simulated and approved. Do not use an untested arbitrary shuffle and call it balanced.

### Control definitions — approved

• A player controls a node if their Presence is strictly greater than every individual opponent's Presence there.

• A tie for the highest Presence means the node is contested.

• A contested node normally awards no Influence.

• A node without Presence is neutral.

• Control is recalculated after actions and before scoring.

## 8. Primary action rules

Every active player selects exactly one primary action per round. Selection is private until reveal. The server revalidates all actions at resolution time. Actions are all-or-nothing.

### EXPAND — approved

• Add two Presence from reserve to one adjacent destination node.

• At resolution, the player must control at least one node adjacent to the destination.

• The destination may be neutral, contested or controlled by an opponent.

• The player's Presence at the destination must not exceed four.

• The player must have two reserve tokens.

• If any condition fails, the entire action fails; no tokens are consumed.

A player with multiple controlled nodes may expand to any destination adjacent to at least one controlled node.

### SHIFT — approved

• Move one or two Presence from a source node to an adjacent destination.

• At resolution, the player must control the source node.

• At least one Presence must remain at the source.

• The player's destination Presence must not exceed four.

• The full selected move must be legal; no partial movement.

• SHIFT does not consume reserve.

The recovery exception for a player with Presence but no controlled node is OPEN / BLOCKING; see Section 15.

### DISRUPT — approved, with no-elimination safeguard open

• The acting player and target opponent must both have Presence at the selected node.

• Remove one Presence from the selected opponent.

• Removed Presence returns to the target's reserve.

• DISRUPT resolves before EXPAND and SHIFT.

• DISRUPT may remove the target's last Presence at that particular node.

• Gameplay elimination has been explicitly removed from the game.

The rule preventing a DISRUPT from removing the target's final Presence across the entire board is OPEN / BLOCKING. Do not assume the proposed global last-Presence safeguard has been approved; ask for confirmation in Gate 0.

### FORTIFY — approved

• Select one node where the player has at least one Presence.

• Block the first otherwise-valid DISRUPT against that player's Presence at that node during the round.

• FORTIFY protects only the acting player's Presence, not other players' Presence at the node.

• FORTIFY can be used on a contested node.

• Further valid DISRUPT actions can succeed after the first attack is blocked.

• Reinforced Grid may modify this behaviour, but exact stacking/scope is OPEN / BLOCKING.

### All-or-nothing action rule — approved

If the exact selected number of tokens cannot be placed or moved, the entire action fails. No partial action or automatic overflow is allowed. A valid action that becomes invalid before its resolution fails and does not receive a replacement action.

## 9. Temporary alliances — PACTS

PACTS are short-term, public, two-player agreements. Players remain individual competitors. A PACT creates no shared Influence and does not prevent partners from attacking one another.

Approved protocol:

1) During the 25-second negotiation phase, a player may send one proposal.

2) The proposal identifies one partner and one target node.

3) The recipient accepts or rejects it.

4) A player may participate in at most one accepted PACT per round.

5) The accepted PACT is visible to all players.

6) Both players independently select a valid EXPAND or SHIFT into the agreed target.

7) Both base actions must successfully resolve into that target.

8) If either base action fails, neither receives the PACT bonus; any independently valid base action still stands.

9) If both base actions succeed, each receives +1 Presence from reserve, provided both have one reserve token and each can receive one more at the target without exceeding their individual four-token cap.

10) If either cannot receive the bonus, neither receives the bonus.

11) PACTs award no Influence and expire after the round.

Open PACT details: simultaneous incoming proposals, acceptance order, proposal cancellation, multiple proposals received, and exact timing/lock behaviour must be specified in Gate 0. Treaty event stacking is also open.

## 10. Round flow, objectives and events

### Round timing — approved target

Each round targets 60 seconds:

• Event reveal — 5 seconds: Reveal the round modifier.

• Negotiation — 25 seconds: Form PACTS and use quick messages.

• Secret actions — 15 seconds: Select, preview and lock one action.

• Action reveal — 10 seconds: Reveal and animate actions; resolve in order.

• Scoring — 5 seconds: Recalculate control and award Influence.

The server is authoritative for every deadline and phase transition. The browser countdown is display-only.

### Pre-match objective selection and briefing — approved direction

• Before Round 1, each player receives two different objective options from the six-objective pool.

• Each player privately selects one.

• The selected mission is explained in simple language, including its completion condition and +3 Influence reward.

• A private mission briefing appears before Round 1 for a shared 30-second period.

• Each player may close their own card early; doing so does not shorten the shared countdown.

• The mission card can be reopened during the match.

• The mission briefing is private and does not reveal the objective to opponents.

Objective-selection timeout and default handling are OPEN / BLOCKING.

### Match configurations — approved

• Quick: 5 rounds.

• Standard: 7 rounds.

• Extended: 9 rounds.

All configurations use the same rules; only round count differs.

### Event deck — approved direction

• Nine events.

• Shuffle at match start.

• Draw without replacement.

• Quick uses five events; Standard uses seven; Extended uses all nine.

• No event repeats within a match.

• Events are public and last for the current round only unless their rule says otherwise.

Event catalogue:

1) **Surge:** EXPAND adds three Presence.

2) **Transit:** SHIFT can move three Presence.

3) **Treaty:** successful PACTs provide an additional Presence bonus.

4) **Core Pulse:** CORE is worth 3 Influence this round.

5) **Outer Pulse:** outer nodes are worth 2 Influence this round.

6) **Reinforced Grid:** FORTIFY blocks two DISRUPT actions.

7) **Open Network:** EXPAND can reach a node up to two connections away.

8) **Deadlock:** tied highest players receive 1 Influence from a contested node instead of zero.

9) **Underdog Signal:** lowest-scoring player receives a bonus if they score at least one node.

The following exact interpretations are OPEN / BLOCKING:

• Surge: whether three Presence replaces the normal two; expected reserve cost and four-token cap handling.

• Transit: whether SHIFT may move up to three or must move exactly three; source minimum and node cap still apply.

• Treaty: exact extra bonus and whether it stacks with the standard +1 PACT bonus.

• Reinforced Grid: how two blocked attacks interact with FORTIFY's normal first-block rule; whether the protection is per player's Presence at the selected node.

• Open Network: exact shortest-path definition; whether intermediate node control matters; source must still satisfy the approved control rule unless explicitly amended.

• Deadlock: one Influence per tied highest player replaces the normal zero score; it does not add the normal node value unless expressly decided otherwise.

• Underdog: all players tied for lowest Influence at the beginning of the round qualify and receive +1 if they score at least one node. It remains to be clarified whether a node that scores only through Deadlock satisfies “score at least one node.”

Do not infer these event details. Surface them in the Pre-Implementation Report and request approval.

## 11. Scoring, secret objectives and victory

### Normal Influence scoring — approved

• Unique controller of an outer node receives 1 Influence.

• Unique controller of CORE receives 2 Influence.

• Contested nodes normally award zero.

• Influence accumulates through the match.

• Departed players' already-earned Influence remains visible but they are not eligible to win.

### Public objective: The Confluence Beacon — approved

A player wins immediately after a scoring phase if, at **three consecutive scoring phases**, they:

1) Solely control the CORE; and

2) Solely control at least two outer nodes.

The two outer nodes need not be the same pair at each of the three checks. The CORE must be solely controlled at each check. If either condition fails at a scoring phase, that player's streak resets to zero. The public progress indicator is visible to all players.

When the third consecutive qualifying scoring phase is completed, the match ends after all scoring and final objective checks for that phase are resolved. The Beacon victory takes precedence over the round-limit Influence victory.

### Influence victory — approved

If no player completes the Beacon before the selected round limit:

• End after the final scoring phase of round 5, 7 or 9.

• Evaluate final-state secret objectives.

• Add completed objective rewards (+3 each, once).

• Highest eligible Influence wins.

• Tied highest eligible scores produce a shared victory.

• Departed players may appear in results with retained scores but are not eligible to win.

• There is no gameplay elimination and no last-player-standing victory.

Recommended event/score/objective/Beacon processing order is included in the source GDD; the final exact order must be confirmed in Gate 0 where it affects simultaneous completion.

### Secret objectives — approved definitions

Each player gets two different options and chooses one. The same objective may be selected by multiple players. Every objective is worth +3 Influence once.

1) **Diplomat:** successfully complete two PACTs in two distinct rounds; the same partner may be used.

2) **Disruptor:** successfully remove a total of two opponent Presence tokens through DISRUPT.

3) **Networker:** have at least one Presence token on four different nodes at final scoring; control is not required.

4) **Centralist:** solely control CORE during two separate scoring phases; phases need not be consecutive.

5) **Stronghold:** solely control two adjacent nodes simultaneously at final scoring.

6) **Conqueror:** solely control at least three different nodes simultaneously during at least one scoring phase.

Diplomat, Disruptor, Centralist and Conqueror are recorded when their achievement condition is satisfied. Networker and Stronghold are checked at final scoring. Objectives and progress remain private until results.

## 12. User experience and player journey

The complete player journey is:

1) Open CONFLUENCE. First-time users receive guided visual onboarding; returning users can skip it.

2) Home screen: Create Room, Join Room, How to Play.

3) Create or join a private room using a six-character code or invitation link.

4) Enter the flexible lobby. Show player slots, names, faction colours/emblems, readiness and host identity.

5) Host chooses Quick, Standard or Extended and starts when 6–8 players are present and the readiness rule is satisfied (readiness rule is open).

6) Each player privately chooses one of two secret objectives.

7) Show the 30-second private mission briefing.

8) Run the five timed phases for each round.

9) Display detailed results, rankings, Influence breakdown, final board state, objective revelations, highlights and rematch voting.

10) If a majority votes to rematch, keep the room open, let the host choose the next match configuration, reshuffle starting assignments/objectives/events and start a new match.

### Player identity

Each player selects a display name, faction colour and faction emblem. Identity is cosmetic. Do not use colour as the only identifier; use emblem, label and accessible contrast too.

### Main gameplay screen

Use an adaptive board-first interface:

• Desktop: large board, accessible player/Influence panel, event/round information, action area and diplomacy panel.

• Mobile: board remains prominent; use compact panels and expandable bottom sheets; ensure touch targets and readable text.

• Show round, current phase, countdown and active event.

• Highlight valid action targets and preview the intended action before lock.

### Action-selection UX

1) Select one of the four actions.

2) Highlight possible valid targets.

3) Select required source/destination/opponent.

4) Preview the action and any known cost/effect.

5) Confirm and lock.

6) Allow changes before lock.

7) Keep locked action private until reveal.

Client-side previews are advisory only; server revalidates.

### Diplomacy UX

An integrated player/diplomacy panel supports player roster, target selection, PACT proposal, accept/reject and public display of accepted PACTs. Quick predefined messages only. No free-text or voice chat.

### Results and rematch UX

Results should show winner/rankings, final Influence, scoring breakdown, final territory ownership, Beacon progress/outcome, secret objective revelations, individual match stats and round highlights. The room remains open for rematch voting.

Open UX details: lobby readiness requirement, quick message catalogue, rematch threshold and treatment of non-voters/departed players, exact statistics, objective-selection timeout, and room expiry.

## 13. Multiplayer, sessions and data lifecycle

### Capacity — approved

• 6–8 participants per match.

• 12 active or temporarily reserved seats globally across the application.

• A seat in its two-minute reconnection grace period remains reserved against the global cap.

• No mid-match replacement for a departed player.

• The server/registry, not the UI, enforces capacity.

### Guest sessions — approved

• Anonymous guest sessions; no account registration.

• Server issues an unpredictable session credential.

• Do not trust a player ID or role supplied only by the browser.

• Session credential is private and supports reconnection.

• Use secure cookie/token handling appropriate to the chosen same-origin deployment; do not expose session secrets to other players or write them to logs.

### Disconnection — approved

• A disconnected player receives a two-minute reconnection grace period.

• The match continues for others.

• Their Presence remains during grace.

• If they reconnect with a valid credential in time, they regain the same seat and state.

• If grace expires, mark them DEPARTED, remove their Presence and recalculate affected nodes.

• Retain their earned Influence and completed objective record for results.

• They lose winner eligibility.

• Do not replace the seat mid-match.

• Host transfer occurs after the grace period, but exact successor selection is open.

### No permanent match history — approved

• Active match state is stored only as long as needed for the active match and rematch room lifecycle.

• Persist enough active state to recover from Durable Object hibernation/reinitialisation.

• At match end, send results to clients and delete match-specific server-side data.

• Browser may keep displayed results in page memory while the results screen is open.

• A room may retain only minimal transient membership, connection, host and rematch-vote state while awaiting a rematch.

• When a room closes/expires, delete remaining room data and release its global seats.

• Do not write completed match results, statistics or player profiles to a permanent database.

• Deletion must be explicit; do not assume storage disappears automatically.

## 14. Technical architecture and $0 constraints

### Approved technology direction

• Frontend: React + TypeScript + Vite.

• Board: SVG + HTML/CSS.

• Detailed assets: high-resolution SVG/WebP/AVIF as appropriate.

• Backend: Cloudflare Workers.

• Room coordination: SQLite-backed Durable Objects.

• Transport: WebSockets using the Durable Objects Hibernation WebSocket API.

• Active state: per-room Durable Object SQLite storage.

• Hosting: Cloudflare Workers Static Assets / Workers Free.

• Domain: Cloudflare-provided `workers.dev` subdomain.

• External database: none in MVP.

### Logical architecture

• **Browser client:** React UI, SVG board, local presentation state and WebSocket connection.

• **Cloudflare Worker:** static assets, API routing, room/session validation and WebSocket upgrade routing.

• **Room Registry Durable Object:** recommended coordinator for unique room-code mapping and atomic global 12-seat enforcement. Keep it small and ephemeral. Validate implementation need and concurrency semantics before coding.

• **One Room Durable Object per room:** authoritative game state, players, lobby, timers, event deck, objectives, PACTs, actions, scoring, Beacon progress and rematch state.

• **Room SQLite:** the minimum active state needed to survive hibernation/reinitialisation. It is not a permanent history store.

### WebSocket and hibernation requirements

• Use the current official Cloudflare Hibernation WebSocket API for server-side room connections.

• Persist critical room state; in-memory state is not durable across hibernation/reinitialisation.

• Restore state safely from SQLite on object reinitialisation.

• Use WebSocket attachments only for the connection metadata appropriate to Cloudflare's documented model.

• Avoid `setInterval`/long-lived in-memory timers for round transitions.

• Use Durable Object Alarms or another documented hibernation-compatible scheduling design for phase transitions.

• Make timer transitions idempotent because alarms/retries or restarts must not award scoring twice.

• Batch unnecessary outbound messages; send state deltas or compact events where appropriate.

• Validate current SDK/API signatures against official Cloudflare docs before implementation.

### $0 mandatory spend rule

The owner has explicitly set a $0 mandatory spend budget. This is a hard product constraint, not a preference.

• Use Cloudflare Free plan only.

• Do not select a paid Worker plan.

• Do not enable paid add-ons or services.

• Do not add a paid domain.

• Do not introduce external paid APIs, databases, analytics or monitoring.

• Do not automatically upgrade or configure paid overages.

• Use the provider subdomain.

• Design graceful behaviour for free-tier quota exhaustion (for example, reject new room creation with a clear message rather than charging).

• Recheck current official limits and terms before deployment; provider limits and pricing can change.

The GDD v2.2 includes a Cloudflare quota snapshot. Treat that snapshot as a dated reference, not a timeless guarantee. On 9 December 2026, the current public Cloudflare pages showed Workers Free at 100,000 requests/day and 10 ms CPU per request; Durable Objects Free at 100,000 requests/day, 13,000 GB-seconds/day, 50 million SQL rows read/day, 100,000 SQL rows written/day and 5 GB SQL stored data; static asset requests are free and unlimited. The v2.2 table's 5 million SQL-row-read figure appears to correspond to D1 rather than current Durable Objects SQLite pricing. Recheck the exact account/product documentation before any deployment and do not rely solely on this snapshot.

Official pages to check:

• https://developers.cloudflare.com/workers/platform/pricing/

• https://developers.cloudflare.com/workers/platform/limits/

• https://developers.cloudflare.com/durable-objects/platform/pricing/

• https://developers.cloudflare.com/durable-objects/best-practices/websockets/

• https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/

• https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/

### Architecture discipline

• Keep game rules in a pure, independently testable domain module.

• Keep UI code separate from authoritative server logic.

• Maintain one canonical schema for game state, action commands and server events.

• Use versioned WebSocket message envelopes.

• Validate every inbound message and enforce room membership.

• Make commands idempotent or sequence-checked to prevent duplicate application.

• Keep rooms isolated; no room may read or mutate another room's private state.

• Do not add D1, KV, R2, Supabase, Firebase or another service unless a new explicit owner decision approves it.

## 15. Blocking decisions that must be resolved before affected implementation

This list combines the open register in GDD v2.2 with the latest no-elimination decision. The Pre-Implementation Report must show each item and request the owner's choice. Recommendations are allowed, but not binding.

### A. No-elimination safeguards — critical blocker

The owner explicitly removed gameplay elimination. Two mechanics are required to make this reliable but have not yet been explicitly approved:

1) **Global final-Presence safeguard:** proposed rule — a DISRUPT is invalid if it would reduce the target player's total Presence across all nine nodes to zero. This does not protect a particular starting node.

2) **Recovery when a player has no controlled node:** proposed rule — if the player has Presence but controls no node at the start of action selection, allow a recovery exception to EXPAND from any node containing their Presence to an adjacent node, subject to reserve and per-player cap. Determine whether a matching recovery SHIFT exception is needed.

Do not implement either proposed safeguard as an approved rule without owner confirmation. Do not implement a game engine that can accidentally create gameplay elimination.

### B. Event definitions — critical blocker

Obtain decisions on exact treatment of Surge, Transit, Treaty, Reinforced Grid, Open Network and whether Deadlock scoring counts as scoring a node for Underdog. Preserve the event concepts and previously approved choices.

### C. Lobby, room and session lifecycle

Obtain decisions on:

• Whether all connected players must be Ready before host may start.

• Objective selection timeout and default behaviour.

• Rematch majority threshold, treatment of non-voters and vote timeout.

• Room inactivity expiry and cleanup duration.

• Host-transfer successor order after host grace expires.

• Whether voluntary Leave triggers immediate departure or the two-minute grace.

• Whether a player can leave while in the lobby and how their seat is released.

### D. Action and objective timing

Obtain decisions on:

• What happens if a player submits no action before the action deadline.

• Whether the default is pass/no action, an automatically selected action, or another owner-approved rule. Do not choose automatically without approval.

• What happens if no secret objective is selected before briefing.

• Behaviour if a player disconnects during objective selection or the 30-second mission briefing.

• Whether action choice can be changed until the exact lock deadline and what happens if a message arrives at the deadline boundary.

### E. Action collision and PACT ordering

Resolve:

• Multiple DISRUPT actions against the same target/Presence at the same node.

• How FORTIFY consumes a block when multiple attackers target the same player's Presence.

• Conflicting EXPAND/SHIFT actions from the same player or to the same destination.

• Exact PACT proposal/acceptance conflict ordering and what happens if multiple proposals arrive at once.

• Exact rotating-priority starting position and rotation rule (recommended: random starting index, advance by one player each round).

• Exact phase-resolve order around PACT bonus, control recalculation, node scoring, objective completion and Beacon evaluation.

### F. Starting layout and board content

Resolve:

• Exact balanced placement algorithm for the two empty nodes in six-player matches and one empty node in seven-player matches.

• Whether randomisation is uniform across rotations/reflections and how fairness is measured.

• Names and visual identity of the nine facilities and assignment to nodes.

### G. UI, browser and accessibility

Resolve or approve implementation defaults for:

• Supported mobile and desktop browsers / minimum versions.

• Minimum viewport size.

• Accessibility requirements (keyboard navigation, contrast, reduced motion, focus states and non-colour-only indicators).

• Exact light-theme palette tokens, font, icon system, spacing/radii and asset density targets.

• Quick-message catalogue.

• Exact detailed-results statistics and round-highlight definitions.

### Gate policy

Claude may inspect the repository, validate documentation and produce implementation plans before the blocking decisions are resolved. Do not implement affected gameplay or lifecycle mechanics while their rules remain open. Do not use a self-invented default to bypass the gate. Once the owner approves the consolidated decision sheet, record the decisions and proceed to Phase 0.

## 16. Controlled implementation phases

Implement phases in order. Do not generate the entire application in one response or one giant code dump. Each phase must build on the existing repository, be tested and documented, and be approved before moving to the next phase.

### Phase 0 — Repository, tooling and architecture foundation

• Inspect existing project/repository.

• Confirm Node/runtime/package-manager versions and current Cloudflare tooling.

• Create the minimal React + TypeScript + Vite application structure only after Gate 0 approval.

• Set up lint, formatting, unit-test and build commands.

• Configure a local Wrangler development workflow.

• Establish `docs/`, `src/domain/`, `src/client/`, `src/server/` or equivalent clear separation.

• Document architecture, environment setup and decisions.

**Exit evidence:** clean install, lint, type-check, tests and production build; no paid dependencies; documented repository structure.

### Phase 1 — Visual system and static UI shell

• Define the approved bright Shattered World light theme.

• Implement reusable typography, palette, spacing, surface, shadow, border and interaction tokens.

• Build responsive home screen and guided onboarding shells.

• Build lobby shell, player identity components and board shell.

• Create SVG network geometry and nine-node placeholder facilities.

• Ensure readable mobile and desktop layouts.

**Exit evidence:** responsive static prototype; reference-aligned visual QA; no gameplay logic embedded in presentational components.

### Phase 2 — Room registry, private rooms and guest sessions

• Create/join private room by six-character code and invitation link.

• Enforce 6–8 players per match.

• Enforce global 12-seat cap atomically, including grace-period reserved seats.

• Implement host identity, player names/emblems/colours and lobby readiness once decided.

• Issue secure guest session credentials.

• Implement room expiry and host transfer once their rules are decided.

**Exit evidence:** multi-browser create/join tests; room isolation; capacity tests; code-guessing rate limit; session handling tests.

### Phase 3 — Authoritative room engine and state model

• Implement one Room Durable Object per room using SQLite-backed storage.

• Implement a minimal Room Registry Durable Object if required by the approved room/cap design.

• Define canonical types and versioned message schemas.

• Persist critical active state and restore it after hibernation/reinitialisation.

• Implement deterministic command validation and idempotency.

• Implement WebSocket Hibernation API and Alarm-based phase scheduling.

**Exit evidence:** hibernation/restore test; state consistency test; two isolated rooms; no reliance on in-memory timers for authoritative deadlines.

### Phase 4 — Board domain and four actions

• Implement board topology and per-player Presence model.

• Implement control/contest/neutral calculations.

• Implement EXPAND, SHIFT, DISRUPT and FORTIFY exactly as approved.

• Implement all-or-nothing validation.

• Implement no-elimination safeguards only after owner approval.

• Add recovery-state behaviour only after owner approval.

**Exit evidence:** comprehensive unit tests, property tests and edge-case tests for all actions and board states.

### Phase 5 — PACTS, events and objectives

• Implement one-round two-player PACT protocol.

• Implement reserve/capacity-aware bonus.

• Implement the nine-event shuffled deck without replacement.

• Implement six secret objective definitions and private tracking.

• Implement objective choice and 30-second private mission briefing.

• Do not leak secret objectives or private action choices to other clients.

**Exit evidence:** event, PACT and objective tests; network-level privacy tests; replay determinism tests.

### Phase 6 — Timers, resolution, scoring and victory

• Implement five round phases and server deadlines.

• Implement the approved action-resolution order and rotating priority.

• Implement event-modified scoring.

• Implement Confluence Beacon streak and immediate victory.

• Implement final Influence scoring, +3 objective rewards and shared-score ties.

• Implement exact results ordering and mutual interaction only if approved rules require it.

**Exit evidence:** deterministic full-match tests for Quick, Standard and Extended; Beacon victory and Influence victory tests; no duplicate scoring after alarm retry/restart.

### Phase 7 — Reconnection, departure and cleanup

• Implement two-minute reconnection grace.

• Reconnect same player securely to same seat/state.

• After grace expiry, mark DEPARTED, remove Presence, retain recorded score/objective record and remove win eligibility.

• Implement host transfer and voluntary Leave rules once decided.

• Delete match-specific storage after results delivery.

• Retain only minimal room/session state for rematch.

**Exit evidence:** disconnect/reconnect tests at phase boundaries; expired grace tests; cleanup verification; global seat release.

### Phase 8 — Full UX integration and visual polish

• Complete guided onboarding and How to Play.

• Complete private room/lobby/player identity flows.

• Complete responsive board and action-preview interaction.

• Complete diplomacy and quick messages.

• Complete mission briefing and private mission card.

• Complete timeline, phase countdowns, action reveals and scoring feedback.

• Complete results, objective reveal and majority rematch flow.

• Add accessibility and reduced-motion support.

**Exit evidence:** complete user journey tested on supported mobile and desktop browsers; no blocked actions or hidden critical information.

### Phase 9 — Simulation, security, free-tier validation and deployment

• Run the complete strategy simulation plan in Section 17.

• Run load tests up to the 12-player global cap and multiple rooms.

• Run security and message-fuzz tests.

• Recheck current official Cloudflare Free-plan limits and pricing.

• Confirm no Paid plan or billable paid service is enabled.

• Deploy to `workers.dev` only after explicit owner approval.

• Provide a deployment and rollback guide.

**Exit evidence:** all acceptance criteria pass; simulation report is documented; family playtest is completed or clearly marked pending; deployment uses Free only.

## 17. Simulation and balance validation

Balance is not proven by implementing the mechanics. Build a deterministic simulation harness around the pure domain engine. Do not change approved rules based on simulation output without owner approval.

### Strategy profiles

Simulate at minimum:

• Aggressive: prioritises DISRUPT and territorial denial.

• Expansion-focused: spreads Presence and seeks outer-node control.

• CORE-rush: prioritises early CORE control.

• Defensive: uses FORTIFY and protects valuable positions.

• Diplomatic: seeks PACTs and coordinated expansion.

• Objective-focused: pursues the selected secret objective.

• Balanced/adaptive: changes strategy in response to board and score.

### Required simulation matrix

• Six-, seven- and eight-player matches.

• Quick, Standard and Extended lengths.

• Rotations/reflections of starting layouts.

• CORE rush versus distributed outer-network strategy.

• Concentrated DISRUPT against one player.

• PACT frequency and success.

• DEADLOCK score inflation, including three or more tied leaders.

• UNDERDOG frequency and score impact.

• Each objective's completion rate by match length.

• Beacon completion rate and average completion round.

• Recovery from no controlled node, after its rule is approved.

• Presence reserve depletion and valid-action availability.

• Reconnection and departure scenarios.

• Collision and rotating-priority fairness.

### Metrics

• Win rate by seat and starting layout.

• Beacon wins versus Influence wins.

• Average and median match length.

• Objective completion rate by objective and match length.

• Influence generated per event.

• DEADLOCK frequency and score impact.

• Frequency of players with no controlled node.

• Frequency of players with only one Presence on the board.

• Failed actions per match and cause.

• PACT participation and success rates.

• CORE and outer-node control share.

• Frequency of dominant or repeated strategy patterns.

### Balance exit criteria

Do not claim the game is balanced until:

• No starting seat/layout has a persistent unexplained advantage.

• No action dominates across strategy profiles.

• CORE rush and distributed expansion are both viable.

• Players who lose control still have meaningful decisions.

• Beacon is achievable but not trivial.

• Secret objectives are reasonably achievable across all match lengths.

• Event modifiers do not overwhelm strategic play.

• DEADLOCK does not distort the scoring economy.

• Reconnection/departure rules do not create an exploitable incentive.

• Action resolution is deterministic and consistent.

## 18. Testing and quality requirements

Use a layered test strategy. Select minimal compatible tooling after inspecting the repository; do not add dependencies without a clear reason.

Required test layers:

1) Unit tests for every pure game rule and objective.

2) Property/invariant tests for token conservation, node caps, control and no-elimination safeguards.

3) Integration tests for Durable Object state, SQLite persistence, Alarms and WebSockets.

4) Multi-client browser tests for room creation, lobby, actions, PACTs, mission privacy, scoring and results.

5) Concurrency tests for simultaneous proposals/actions and duplicate message delivery.

6) Disconnection/reconnection tests.

7) Security tests for room-code guessing, invalid membership, spoofed player IDs, invalid commands, replayed commands and private-data leakage.

8) Responsive and accessibility checks.

9) Load tests for the intended 12-player global cap and room concurrency.

10) Free-tier quota and deployment validation.

Do not claim a test passed unless it was actually run. Report command, result and failure details. Do not hide failing tests or weaken acceptance criteria to make a phase appear complete.

## 19. Code, repository and documentation standards

• Use strict TypeScript settings where practical.

• Keep the game domain deterministic and independent of the UI and Cloudflare runtime where possible.

• Separate domain rules, application services, infrastructure adapters and UI components.

• Keep the server authoritative.

• Validate and parse all external input at boundaries.

• Use canonical types for board state, player state, commands, events and results.

• Use explicit schema/versioning for persisted room state and WebSocket messages.

• Keep dependencies minimal and current; check official docs before relying on API methods.

• Provide useful comments for non-obvious game rules and edge cases.

• Handle errors visibly and safely; never silently discard critical failures.

• Keep secrets out of source control, client bundles and logs.

• Add `.env.example` without real secrets.

• Provide `README.md`, architecture notes, local development instructions, test commands, deployment instructions and decision log.

• Maintain `docs/OPEN_DECISIONS.md`, `docs/DECISIONS.md`, `docs/ARCHITECTURE.md`, `docs/TEST_PLAN.md` and `docs/DEPLOYMENT.md`.

• Keep a concise `CHANGELOG.md` or phase log.

## 20. Required player-facing quality

• A new player should understand basic navigation and the four actions quickly through visual guidance.

• The board should be the focus, not a cluttered dashboard.

• Valid targets must be easy to identify.

• Every locked action should have clear feedback to its owner.

• Public action reveals should explain what changed and why.

• Players should understand their Presence, reserve, Influence, node control, objective progress, Beacon progress, current event and timer.

• Secret objectives and unsubmitted actions must remain private.

• Colour must not be the only ownership indicator.

• Mobile controls must be touch-friendly; desktop controls should work with mouse and keyboard.

• Reduced-motion preference should be respected.

• Avoid long animations that consume the round timer or obscure decisions.

## 21. Operational and privacy requirements

• No account creation or personal profile system.

• Collect only the minimum data needed to run a room.

• Never log session credentials, secret objective content or unrevealed actions.

• Keep rooms isolated.

• Explicitly delete active match state after the match.

• Explicitly delete room state on room expiry/closure.

• Do not add analytics or third-party tracking.

• Do not add paid error monitoring or any service that could create a bill.

• Explain when free-tier quota exhaustion temporarily prevents new room creation or another operation.

• Never configure automatic billing or an automatic upgrade.

## 22. Phase reporting and approval protocol

At the end of every phase, provide a report with:

1) Phase name and goal.

2) Files added/changed and why.

3) Features completed.

4) Tests and commands actually executed.

5) Results, including failures.

6) Known limitations and unresolved decisions.

7) Security and privacy considerations touched by the phase.

8) Confirmation that no paid dependency/plan was introduced.

9) Whether acceptance criteria are met.

10) The next phase proposed.

Stop after each phase and wait for the owner to approve moving to the next phase. Do not continue silently into multiple phases.

If a blocked rule is encountered mid-phase, stop work on the affected implementation, describe the precise dependency and ask for the necessary decision. Continue only with work that is genuinely independent of that blocker.

## 23. Final definition of done

The MVP is ready for family playtesting only when:

• A host creates a private room and shares a code/link.

• Six to eight guests join without accounts.

• The global 12-seat limit is server-enforced.

• Players choose distinct visible identities.

• Host selects Quick, Standard or Extended.

• Players privately select one of two secret objectives.

• The shared 30-second private mission briefing works.

• All five round phases use server-controlled timing.

• All four actions validate and resolve on the server.

• PACT proposal, acceptance, restrictions, bonus and expiry work.

• The event deck is shuffled without replacement.

• Secret objectives remain private until results.

• Beacon progress and victory work.

• Influence scoring and shared ties work.

• Gameplay elimination does not occur.

• No player is permanently stuck without meaningful recovery once the recovery rule is approved and tested.

• Reconnection and departure follow the two-minute process.

• Results and rematch voting work.

• Match-specific server data is deleted after match end; no persistent match history exists.

• Rooms are isolated.

• Mobile and desktop user journeys work.

• Automated tests cover rules, concurrency, security and core user journeys.

• Simulations and family playtests are reported honestly.

• Deployment uses Cloudflare Free only, with no paid services enabled.

## 24. Final instruction

Build CONFLUENCE carefully, one approved phase at a time. Protect the approved product vision and rules. Challenge weak technical decisions, but never silently change the game. Be explicit about unknowns. Prioritise correctness, clarity, maintainability, privacy, mobile usability and a genuinely enjoyable multiplayer experience over premature complexity.

**The first task is the Pre-Implementation Report. Do not code until the owner has reviewed the open decisions and approved Phase 0.**

# END MASTER PROMPT

---

## Project-owner checklist before sending to Claude

• [ ] Attach this Master Development Prompt.

• [ ] Attach `CONFLUENCE_Design_and_Technical_Specification_v2.2.docx`.

• [ ] Attach `confluence_visual_reference.webp`.

• [ ] Open the intended repository/workspace in Claude's coding environment, if applicable.

• [ ] Ask Claude to complete the Pre-Implementation Report only.

• [ ] Review and approve the consolidated blocking-decision sheet.

• [ ] Approve Phase 0 before code is written.

**Do not ask Claude to “build the whole game now.”** The prompt is deliberately phased and gated to avoid conflicting assumptions and large rewrites.
