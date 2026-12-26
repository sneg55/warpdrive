# Deploying warpdrive to a single box

warpdrive ships as a self-contained Docker Compose stack: the Next.js app, a WebSocket server, a
background worker, Postgres, Garage object storage, and a Caddy reverse proxy that terminates TLS
with automatic Let's Encrypt certificates. One `docker compose up -d --build` brings up the whole
thing. Design: `docs/superpowers/specs/2026-07-07-docker-single-box-deploy-design.md`.

## Prerequisites

- A Linux box with Docker and the Compose plugin.
- A domain name with an `A`/`AAAA` record pointing at the box's public IP (needed for TLS and
  because Google OAuth will not redirect to a bare IP).
- A second `A`/`AAAA` record for the `s3.` subdomain (e.g. `s3.crm.example.com`) also pointing at the
  box. The browser uploads files (CSV import, avatars, attachments) directly to Garage through this
  host, so it needs its own hostname, cert, and `S3_ENDPOINT` value.
- Ports 80 and 443 open to the internet (Caddy needs 80 for the ACME challenge).
- A sign-in provider: a Google OAuth client (Workspace), any OpenID Connect provider, or both.
  Google needs both redirect URIs registered: `https://<your-domain>/auth/callback`
  (sign-in, sent exactly as written) and
  `https://<your-domain>/api/gmail/oauth/callback` (mailbox connection)
  see [docs-site setup](../docs-site/docs/setup.md#2-set-up-sign-in).
- OIDC providers need the redirect URI `https://<your-domain>/auth/callback/oidc`, the
  `openid email profile groups` scopes, and a `groups` claim; see [Single sign-on](sso.md).

## 1. Configure `.env`

```sh
cp .env.example .env
```

Fill it in. The deployment-specific values:

| Var | Value on the box |
| --- | --- |
| `APP_DOMAIN` | `crm.example.com` (the public hostname) |
| `ACME_EMAIL` | an address for Let's Encrypt expiry notices |
| `BASE_URL` | `https://crm.example.com` |
| `NEXT_PUBLIC_WS_URL` | `wss://crm.example.com/_ws` |
| `WS_PUBLIC_URL` | `ws://ws:8080` (internal compose address) |
| `S3_ENDPOINT` | `https://s3.crm.example.com` (public: the browser uploads directly here) |
| `S3_SERVER_ENDPOINT` | leave empty (falls back to `S3_ENDPOINT`); set `http://garage:3900` only if the containers cannot reach the public URL |
| `DATABASE_URL` | `postgres://warpdrive:warpdrive@postgres:5432/warpdrive` |
| `OIDC_ISSUER_URL` | leave empty for Google-only sign-in, or the https issuer of your OIDC provider |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_ALLOWED_GROUPS` | required once the issuer is set; groups are fail-closed, so an empty list rejects all OIDC sign-ins |
| `SEED_ADMIN_EMAIL` | the first admin's email (required in production) |
| `ALLOW_FIRST_LOGIN_ADMIN` | `false` (the env boundary rejects `true` in production) |

Generate the secrets:

```sh
# 32-byte base64 key for token encryption
openssl rand -base64 32          # -> TOKEN_ENCRYPTION_KEY
# a long random string (>= 32 chars) for WS tickets
openssl rand -hex 32             # -> WS_TICKET_SECRET
# Garage credentials
openssl rand -hex 16             # -> S3_ACCESS_KEY / S3_SECRET_KEY
openssl rand -hex 32             # -> GARAGE_RPC_SECRET
```

Hardening: any of `DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`, `WS_TICKET_SECRET`,
`GOOGLE_OAUTH_CLIENT_SECRET`, `S3_SECRET_KEY` may instead be supplied as `<VAR>_FILE` pointing
at a file path (Docker secret), and the app reads the file contents at boot.

## 2. Bring it up

```sh
docker compose up -d --build
```

Order is handled automatically: Postgres becomes healthy, `migrate` applies the schema and
`storagecors` sets the bucket's CORS rule (Garage itself creates the bucket and key), then `app`, `ws`, and `worker` start. Caddy waits for
the app to report healthy, then fetches the TLS cert on first request to `https://<APP_DOMAIN>`.

Check status:

```sh
docker compose ps
curl -fsS https://<APP_DOMAIN>/api/health   # -> {"ok":true}
```

## 3. First admin login

`SEED_ADMIN_EMAIL` is bootstrapped as the initial admin. Sign in with that account through whichever
provider you configured; it is promoted on first login. `ALLOW_FIRST_LOGIN_ADMIN` stays `false` in
production (the env boundary enforces this).

On a new workspace the first admin lands on `/setup`, a checklist for the currency, the pipeline
stages, the team, the data import and the mailbox.

## Operating the box

- **Update to a new version:** `git pull && docker compose up -d --build`. Migrations run
  automatically via the one-shot `migrate` service before the app restarts.
- **Logs:** `docker compose logs -f app` (or `ws` / `worker` / `caddy`).
- **Backups:** the database lives in the `pgdata` volume. Take a dump on a schedule, e.g.
  `docker compose exec -T postgres pg_dump -U warpdrive warpdrive | gzip > backup-$(date +%F).sql.gz`.
  Uploaded files live in the `garagedata` and `garagemeta` volumes; back both up too.
- **Reaching Postgres:** it is intentionally not published to the host in production. Use
  `docker compose exec postgres psql -U warpdrive`. Garage's S3 API is reachable through Caddy at
  `https://s3.<APP_DOMAIN>` (the browser needs it for presigned uploads); administer Garage with
  `docker compose exec garage /garage status`.
- **Upgrading from MinIO:** see the "Upgrading from MinIO" steps in
  `docs-site/docs/operations/updating.md`.

## What protects the public surface

Everything below is on by default. It is written down because most of it is invisible until it
is missing, and because two items are load-bearing assumptions rather than settings.

- **Response headers.** `next.config.ts` sets `Content-Security-Policy: frame-ancestors 'none'`
  (plus `base-uri`, `form-action`, `object-src`), `X-Frame-Options`, `X-Content-Type-Options`,
  `Referrer-Policy` and `Permissions-Policy` on every route; Caddy adds HSTS, since only the TLS
  terminator knows the response really went out over HTTPS. Refusing to be framed is what stops
  the OAuth consent screen from being clickjacked into granting an attacker's client full CRM
  access. `script-src` is deliberately not set: it needs nonce injection from middleware, which
  this app does not have.
- **Rate limits.** The unauthenticated endpoints (`/oauth/register`, `/oauth/token`,
  `/auth/start`, `/api/health`, and the email tracking pixel and click redirect) are capped per
  client address; see `src/constants/rateLimits.ts`. The tracking endpoints never fail a request
  when over the limit, they only skip the recording, so a real recipient's click still reaches
  the real destination.
- **This depends on Caddy being the only way in.** The limiter identifies a caller from the last
  `X-Forwarded-For` entry, which is trustworthy only because Caddy appends the true peer address
  to whatever the client sent. Publish a host port for `app` and that header becomes entirely
  caller-written, at which point every request can claim a fresh identity and the limits enforce
  nothing. Keep Caddy as the sole public listener.
- **WebSocket bounds.** A socket that connects without authenticating is closed after 10s, frames
  are capped at 64 KB, and total connections at 1000 (`src/constants/wsLimits.ts`).
- **Postgres credentials.** `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` are overridable
  and fall back to `warpdrive`. Postgres applies the password at initdb only, so pick it on a
  fresh deploy and keep it identical to the password in `DATABASE_URL`; setting it against an
  existing `pgdata` volume does not rotate anything and only breaks the connection string.
- **MCP client registration.** Open by default so MCP clients can self-onboard. See
  [mcp-server.md](mcp-server.md) for why you may want `OAUTH_REGISTRATION=disabled` once your
  clients are connected.

### One-time effect when upgrading past the session-hashing change

Session cookies are now stored as a sha256 digest rather than in the clear, which means existing
session rows cannot be carried forward (the pre-image is by construction unrecoverable). The
migration deletes them. Everyone signed in is signed out once and logs back in through Google
SSO. Nothing else is affected.

## Local development against this stack

The base compose file is production-only (no host ports, TLS via Caddy, and a runtime image
without devDependencies). For a local run, merge the dev overrides, which expose host ports, drop
Caddy, and run the services from your working tree:

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

The override bind-mounts the source and config paths read by the dev commands into the `app`,
`ws`, `worker`, and `migrate` containers and runs `next dev` / `tsx watch`, so source edits reload
in place without an image rebuild. The image's `node_modules` stays visible, so the host's
dependencies are never mounted over it, and the mail seeder uses the same dev image. Re-run with
`--build` after changing `package.json`, `pnpm-lock.yaml`, the `Dockerfile`, or a top-level config
path that is not in the dev compose volume list.

Then the app is at `http://localhost:3000`, the Garage S3 API at `http://localhost:9000` (`S3_ENDPOINT`), and Postgres
at `localhost:5433`. Set `BASE_URL=http://localhost:3000`, `NEXT_PUBLIC_WS_URL=ws://localhost:8080` and
`S3_SERVER_ENDPOINT=http://garage:3900` in `.env` for this mode. The containers cannot reach the host-published `localhost:9000`, so the server side dials Garage by
its Compose service name.
