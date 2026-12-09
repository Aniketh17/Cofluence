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

## Rollback

`npx wrangler rollback` returns to the previous version. Room state is short-lived, so no data migration is needed.
