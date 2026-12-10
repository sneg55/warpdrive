# Deploying warpdrive on Floo

This is the managed-hosting alternative to the
[single-box Docker Compose deploy](deploy.md). [Floo](https://getfloo.com) runs
production web apps for agents, with managed Postgres, sign-in, scheduled jobs,
file storage, secrets, and logs, all managed through its MCP server and API
instead of a box you patch yourself. warpdrive needs no code changes: it is
already configured entirely through environment variables (`.env.example`), so
this guide only maps the Compose services onto Floo and fills in the same
variables with Floo values.

| Compose service | On Floo |
| --- | --- |
| `app` (`next start`, port 3000) | A Floo app built from this repo's `Dockerfile`, default command |
| `ws` (`node dist/ws.mjs`, port 8080) | A second Floo app from the same image, command `node dist/ws.mjs` |
| `worker` (`node dist/worker.mjs`) | A third Floo app from the same image, command `node dist/worker.mjs` |
| `migrate` (one-shot) | Run `node dist/migrate.mjs` once before first boot and after each update |
| `postgres` | Floo managed Postgres; use its connection string as `DATABASE_URL` |
| `garage` + `storagecors` | See "File storage" below: warpdrive speaks the S3 API, so this piece stays an S3-compatible store |
| `caddy` | Not needed; Floo terminates TLS and gives each app its own HTTPS URL |

## Prerequisites

- A Floo account and API key. Your agent manages the deploy through the Floo
  MCP server; add it to your agent's MCP config with the key in `FLOO_KEY`:

  ```json
  {
    "mcpServers": {
      "floo": {
        "url": "https://api.getfloo.com/mcp",
        "headers": { "Authorization": "Bearer ${FLOO_KEY}" }
      }
    }
  }
  ```

  See the [Floo MCP guide](https://getfloo.com/docs/guides/mcp) for the full
  tool list. Everything below (creating apps and the database, setting
  secrets, deploying, reading logs) is done through those tools or the Floo
  dashboard; there is no server to SSH into.
- A sign-in provider: a Google OAuth client (Workspace), any OpenID Connect
  provider, or both, exactly as in the single-box guide. Register the redirect
  URIs against the Floo app URL instead of your own domain:
  `https://<your-app-url>/auth/callback`,
  `https://<your-app-url>/api/gmail/oauth/callback` (Google mailbox
  connection), and `https://<your-app-url>/auth/callback/oidc` (OIDC, with the
  `openid email profile groups` scopes and a `groups` claim; see
  [Single sign-on](sso.md)).

## 1. Configure the environment

Set these as Floo secrets / environment variables on all three apps (`app`,
`ws`, `worker`), using `.env.example` as the checklist. The values that differ
from the single-box deploy:

| Var | Value on Floo |
| --- | --- |
| `BASE_URL` | `https://<your-app-url>` (the Floo URL of the `app` service) |
| `NEXT_PUBLIC_WS_URL` | `wss://<your-ws-url>` (the Floo URL of the `ws` service; the WS server does not route on path, so no `/_ws` suffix is needed) |
| `WS_PUBLIC_URL` | `wss://<your-ws-url>` (same public address; there is no internal Compose network) |
| `DATABASE_URL` | the connection string of the Floo managed Postgres database |
| `S3_ENDPOINT` | public HTTPS URL of your S3-compatible store (see below) |
| `S3_SERVER_ENDPOINT` | leave empty; it falls back to `S3_ENDPOINT` |
| `OIDC_ISSUER_URL` | leave empty for Google-only sign-in, or the https issuer of your OIDC provider |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_ALLOWED_GROUPS` | required once the issuer is set; groups are fail-closed, so an empty list rejects all OIDC sign-ins |
| `SEED_ADMIN_EMAIL` | the first admin's email (required in production) |
| `ALLOW_FIRST_LOGIN_ADMIN` | `false` (the env boundary rejects `true` in production) |

`APP_DOMAIN`, `ACME_EMAIL`, and `GARAGE_RPC_SECRET` are single-box only and are
not set here. Generate the remaining secrets the same way as on the box and
store them as Floo secrets, never in the repo:

```sh
# 32-byte base64 key for token encryption
openssl rand -base64 32          # -> TOKEN_ENCRYPTION_KEY
# a long random string (>= 32 chars) for WS tickets
openssl rand -hex 32             # -> WS_TICKET_SECRET
# S3 credentials, if you run your own Garage (see below)
openssl rand -hex 16             # -> S3_ACCESS_KEY / S3_SECRET_KEY
# OAuth signing key for the MCP surface
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"  # -> OAUTH_SIGNING_KEY
```

### File storage

warpdrive uploads and downloads through presigned S3 URLs: the browser talks
directly to `S3_ENDPOINT`, and the app and worker verify, copy, and delete
objects through the same API. Floo provides file storage for apps, but
warpdrive's storage layer is the S3 API specifically, so point `S3_ENDPOINT`,
`S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, and `S3_REGION` at an
S3-compatible store (a Garage instance, as in the Compose stack, or any hosted
S3-compatible bucket) rather than assuming Floo storage speaks S3. Two things
from the Compose stack must be reproduced on that store:

- A bucket CORS rule allowing `GET`, `HEAD`, and `POST` from your `BASE_URL`
  origin (this is what the one-shot `storagecors` service sets), or browser
  uploads fail.
- A public HTTPS endpoint on a different origin than the app, so uploaded
  bytes are not served from the app's own origin (the single-box guide uses
  the `s3.` subdomain for this).

## 2. Bring it up

Ask your agent, through the Floo MCP tools, to:

1. Create the managed Postgres database and set its connection string as
   `DATABASE_URL` on all three apps.
2. Deploy the three apps from this repo's `Dockerfile` with the commands in
   the table above and the environment from step 1.
3. Run the migration one-shot (`node dist/migrate.mjs`) before the `app` and
   `worker` first serve traffic. Migrations are forward-only Drizzle
   migrations, the same ones the Compose `migrate` service applies.
4. Check health:

   ```sh
   curl -fsS https://<your-app-url>/api/health   # -> {"ok":true}
   ```

Order matters the same way it does under Compose: schema first, then the
long-running tier. If realtime does not connect, check `NEXT_PUBLIC_WS_URL`
first; the app stays healthy without it, but the board, inbox, notifications,
and presence silently never update.

## 3. First admin login

`SEED_ADMIN_EMAIL` is bootstrapped as the initial admin. Sign in with that
account through whichever provider you configured; it is promoted on first
login. `ALLOW_FIRST_LOGIN_ADMIN` stays `false` in production (the env boundary
enforces this).

## Operating on Floo

- **Update to a new version:** redeploy the three apps from the new revision,
  then run `node dist/migrate.mjs` before they serve traffic, mirroring the
  Compose order.
- **Logs:** read them through the Floo MCP tools or dashboard per app (`app`,
  `ws`, `worker`); there is no `docker compose logs`.
- **Backups:** the database is Floo managed Postgres; use its backup and
  restore facilities instead of dumping the `pgdata` volume. Uploaded files
  live in your S3-compatible bucket; back that up on its own schedule.
- **Reaching Postgres:** use the managed database's connection details from
  Floo; do not publish the database publicly just to reach it.

## What protects the public surface

The app-level protections from the single-box guide carry over unchanged:
response headers from `next.config.ts`, per-address rate limits on the
unauthenticated endpoints, WebSocket bounds, and the MCP client registration
choice (`OAUTH_REGISTRATION=disabled` once your clients are connected; see
[mcp-server.md](mcp-server.md)). Two single-box assumptions change shape and
are worth verifying on your deploy:

- **HSTS and the sole public listener.** On the box, Caddy adds HSTS and is
  the only way in, which is what makes the last `X-Forwarded-For` entry
  trustworthy for rate limiting. On Floo, TLS termination and the public
  listener are the platform's; confirm the deployed app is only reachable
  through Floo's HTTPS URL and that forwarded client addresses still reach
  the app, or the per-address limits weaken.
- **Postgres credentials.** There is no `POSTGRES_PASSWORD` to keep in sync;
  the managed database owns its credentials and hands you `DATABASE_URL`.
  Treat that string as a secret and rotate it through Floo if it leaks.
