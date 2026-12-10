# Deployment ($0, Cloudflare Workers Free)

CONFLUENCE deploys as one Worker with static assets and two SQLite-backed Durable Object classes. All of these are available on the **Workers Free** plan, which is never billed. If a daily free limit is exceeded, requests fail until 00:00 UTC; nothing is charged.

## One-time setup

1. Create a free Cloudflare account. No payment method is needed.
2. Run `npx wrangler login`.

## Deploy

```bash
npm run check     # typecheck, lint, tests, build
npm run deploy    # vite build && wrangler deploy
```

Wrangler prints the URL, `https://confluence.<your-subdomain>.workers.dev`. The first deploy applies the Durable Object migration (`new_sqlite_classes`) automatically.

## What stays free, and why

- **SQLite-backed Durable Objects only.** These are the only kind the Free plan allows, and `wrangler.jsonc` declares them that way.
- **Hibernation WebSockets with a ping/pong auto-response.** Idle rooms sleep and don't use up duration.
- **One alarm per room.** It fires only at real deadlines.
- **A 12-seat global cap** keeps daily requests well inside the Free allowance.
- **Self-cleaning storage.** Rooms delete their storage when they close, and the registry purges stale entries.
- **No paid features.** There is no custom domain, KV, D1, R2, Queues or Analytics Engine.
- **Quota handling.** If Cloudflare reports a quota error, the API returns a friendly 503 saying new rooms will be available after the daily reset.

## Configuration

| Var          | Default | Purpose                                                                         |
| ------------ | ------- | ------------------------------------------------------------------------------- |
| `TIME_SCALE` | `1`     | Multiplies every phase timer. Only tests lower it; leave it at 1 in production. |

## Releasing the hex-conquest redesign

The live site (`https://confluence.<subdomain>.workers.dev`) runs `prototype-v1`. This branch uses the same Worker name (`confluence`), so **`npm run deploy` from this branch replaces the live game**. Do it only with the owner's explicit release permission.

1. **Check:** `npm run check`, then `npm run e2e:server` and `npm run e2e` in a second terminal. All must pass.
2. **Preview without replacing production** (optional, still $0): `npx vite build && npx wrangler deploy --name confluence-preview`. This creates a separate Worker at `https://confluence-preview.<subdomain>.workers.dev`, with its own rooms, seat cap and storage. The live `confluence` Worker keeps serving `prototype-v1`. Play a match there on a phone and a desktop. (`wrangler versions upload` is no use here: Cloudflare gives no preview URL to Workers that use Durable Objects.) Requests to the preview count towards the same account-wide daily free allowance. Remove the preview with `npx wrangler delete --name confluence-preview`.
3. **Release:** `npm run deploy`.
4. **After release:** open the live URL, create a room, join it from a second device, and play to turn 2.

Players with a `prototype-v1` tab still open speak an older protocol: the server answers their messages with "Invalid message." and their room is gone. Reloading the page loads the new game. Release when no match is in progress (known issue: there is no friendly "new version, reload" prompt).

## Rollback

- `npx wrangler rollback` returns production to the previous version (for example `prototype-v1`) in seconds. Room state is short-lived, so no data migration is needed.
- The `prototype-v1` git tag holds the old source. `git checkout prototype-v1 && npm ci && npm run deploy` rebuilds it from source if the version history is unavailable.
- Durable Object classes and their migration tag are the same on both versions, so either direction is safe.
