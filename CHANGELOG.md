# Changelog

## 1.0.0 — 2026-12-09

First complete release.

- **Rules:** a deterministic rules engine covering the full v2.2 rules for 2–8 players: four actions, PACTs, eight events, six secret missions, Underdog, the Confluence Beacon, both no-elimination safeguards and rotating priority.
- **Rooms:** private rooms with 6-character codes and invite links, identity choice (name, colour, emblem), Ready check, three match lengths, host handover and rematch voting.
- **Server:** authoritative Cloudflare Worker + SQLite Durable Objects with hibernating WebSockets, per-player private views, a 2-minute reconnect grace, a 15-minute idle expiry and a 12-seat global cap.
- **Presentation:**
  - Isometric floating-island board with animated reveal playback (token flights, disrupt zaps, shields, captures, score floats).
  - Phase banners, event card flip, mission cards and a results screen with highlights and a round chart.
- **Sound:** synthesized effects and an optional ambient pad.
- **Accessibility:** responsive from 360 px phones to desktops, keyboard navigation, reduced-motion support.
- **Tooling:** unit and property tests, an 8,400-match balance simulator, a live multiplayer e2e test and Playwright visual QA.
