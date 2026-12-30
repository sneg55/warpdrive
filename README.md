<h1 align="center">warpdrive</h1>

<p align="center">
  An open-source, self-hosted <b>Pipedrive alternative</b> for business-development teams.<br/>
  Pipeline management, a deal workspace, contacts, and two-way Gmail, running entirely on your own infrastructure.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/self--hosted-single--tenant-2ea44f" alt="Self-hosted">
  <img src="https://img.shields.io/badge/Next.js-000?logo=next.js&logoColor=fff" alt="Next.js">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=fff" alt="TypeScript">
  <img src="https://img.shields.io/badge/Postgres-4169E1?logo=postgresql&logoColor=fff" alt="Postgres">
</p>

<p align="center">
  <img src="docs/screenshots/pipeline.png" alt="warpdrive pipeline board" width="100%">
</p>

warpdrive reimplements the core business-development workflow of Pipedrive as software you
run yourself. It is **single-tenant and self-hosted**: your own box, your own Postgres and
object storage, signing users in through your own Google Workspace or any OpenID Connect
provider. Your customer data never leaves your infrastructure, and there is no per-seat
bill.

The information architecture and workflows follow the tools BD teams already know, but all
code, styling, and assets are original, and the interface ships its own visual layer built
on [shadcn/ui](https://ui.shadcn.com). warpdrive is not affiliated with or endorsed by
Pipedrive.

## Deploy

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/BUcYI3)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sneg55/warpdrive)

Or deploy to [Fly.io](https://docs.warpdrivecrm.com/cloud/#flyio) with a few commands. You need a
Google Workspace OAuth client or any OpenID Connect provider for sign-in. The
[cloud guide](https://docs.warpdrivecrm.com/cloud/) covers setup, prices and updates, and
[Self-hosting](#self-hosting) covers your own server.

## Contents

- [Deploy](#deploy)
- [Features](#features)
- [Screenshots](#screenshots)
- [warpdrive vs Pipedrive](#warpdrive-vs-pipedrive)
- [Tech stack](#tech-stack)
- [Quickstart (local development)](#quickstart-local-development)
- [Self-hosting](#self-hosting)
- [Integrations](#integrations)
- [Tests](#tests)
- [Project status](#project-status)
- [Contributing](#contributing)
- [License](#license)

## Features

**Pipeline**
- Kanban board with drag-and-drop stages, multiple pipelines, and custom stages
- Per-stage weighted totals, rotting-deal indicators, and saved filters
- Board / list / archive views

**Deals**
- Deal workspace with a unified timeline: activities, notes, files, email, and full change history
- Participants, followers, labels, lost reasons, and close dates
- Won / lost handling with a stage-progress bar

**Contacts**
- People and organizations with custom fields (JSONB)
- Organization firmographics and org-to-org relationships
- Leads inbox and CSV import with an undo step

**Email (two-way Gmail)**
- Send and receive over the Gmail API, with thread linking to deals and people
- Open and click tracking, templates, signatures, merge fields, and scheduled send
- Personal inbox plus shared, deal- and contact-linked threads

**Team and platform**
- Role-based permissions, teams, and user management
- Notifications and basic pipeline stats (funnel, deal and activity performance)
- Realtime updates across the board, inbox, notifications, and presence over WebSocket

## Screenshots

**Deal workspace:** activities, notes, files, and the full history timeline in one view.

![Deal workspace](docs/screenshots/deal-workspace.png)

**Inbox:** two-way Gmail with thread linking, follow-up labels, and unread state.

![Email inbox](docs/screenshots/inbox.png)

**Contacts:** people and organizations with custom fields.

![Contacts](docs/screenshots/contacts.png)

## warpdrive vs Pipedrive

warpdrive covers Pipedrive's core BD loop and deliberately leaves the rest out of scope. The
goal is a focused, self-hosted CRM, not a feature-for-feature clone.

|  | warpdrive | Pipedrive |
|---|:---:|:---:|
| License | MIT, open source | Proprietary |
| Hosting | Self-hosted, single-tenant | Vendor cloud |
| Pricing | Free (your infrastructure only) | Paid, per seat |
| Your data | Stays on your infrastructure | Vendor servers |
| Kanban pipeline + custom stages | ✅ | ✅ |
| Multiple pipelines | ✅ | ✅ |
| Deal workspace (activities, notes, files, history) | ✅ | ✅ |
| Contacts and organizations + custom fields | ✅ | ✅ |
| Leads inbox + CSV import (with undo) | ✅ | ✅ |
| Two-way Gmail (send/receive, threads, open/click tracking) | ✅ | ✅ |
| Email templates, signatures, scheduled send | ✅ | ✅ |
| Permissions, teams, user management | ✅ | ✅ |
| Saved filters | ✅ | ✅ |
| Realtime board / inbox / presence | ✅ | ✅ |
| Notifications | ✅ | ✅ |
| Pipeline stats (funnel, performance) | ✅ Basic | ✅ Advanced |
| Products, Projects, Invoicing, Forecast | ➖ Out of scope | ✅ |
| Multi-currency | ➖ One currency per instance (`BASE_CURRENCY`) | ✅ |
| Workflow automation | ➖ Email scheduling only | ✅ |
| Web forms / chatbot / marketplace | ➖ Out of scope | ✅ |
| Native mobile apps | ➖ Web app | ✅ |

✅ supported · ➖ intentionally out of scope

## Tech stack

Next.js (App Router) and React with TypeScript, Drizzle ORM on Postgres, tRPC with TanStack
Query, Next server actions, shadcn/ui with Tailwind, dnd-kit for the board, Zustand for
board-local state, a self-hosted WebSocket server backed by Postgres LISTEN/NOTIFY, Garage
(or any S3-compatible store) for files, and the Gmail API via Google OAuth. Package manager:
pnpm.

## Quickstart (local development)

Requires Node, pnpm, and Docker.

```bash
pnpm install
cp .env.example .env
# bring up Postgres and Garage with host ports and no TLS:
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres garage storagecors
pnpm db:migrate
pnpm dev
```

The app runs at `http://localhost:3000`. Sign-in needs a provider: Google (see
[`docs/deploy.md`](docs/deploy.md)) or any OIDC IdP. For local exploration you can sign in without
either, using the dev-login route or the bundled Authelia provider.

To exercise email without a Google tenant, set `IMAP_ENABLED=true` in `.env` and bring up the
bundled mail services:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d dovecot mailpit ca-bundle-init
```

Then connect a mailbox over IMAP and SMTP from settings. [`docs/email-dev.md`](docs/email-dev.md) has the
development credentials, the walkthrough for sending, receiving and trashing against the real
servers, and what the IMAP provider deliberately does not do.

To exercise single sign-on without a Google tenant, bring up the bundled Authelia provider and sign
in with **Sign in with SSO**:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d authelia
```

The first start generates the provider's certificates and secrets into `contrib/authelia/generated/`
(git-ignored), so nothing secret is committed. Dev users, the issuer, and the claims an IdP must
provide are documented in
[`docs/sso.md`](docs/sso.md). Warpdrive also supports any generic OIDC provider (Authentik,
Keycloak, Authelia) in production; see the same page.

## Self-hosting

The repo ships a single-box Docker topology (app, WebSocket server, background worker,
Postgres, Garage, and Caddy for automatic HTTPS):

```bash
cp .env.example .env    # fill in domain, Google OAuth, storage, and secrets
docker compose up -d --build
```

Caddy provisions TLS for your domain automatically; Postgres and Garage stay on the internal
network. See [`docs/deploy.md`](docs/deploy.md) for the full guide, including Google OAuth
setup, the `s3.` subdomain for file uploads, and every required environment variable.

## Integrations

Scripts and website form handlers call the HTTP API under `/api/v1` with API tokens; the endpoints,
errors, token management and OpenAPI export are documented in [`docs/api.md`](docs/api.md).

AI clients connect through the OAuth-authenticated MCP server described in [`docs/mcp-server.md`](docs/mcp-server.md).

## Tests

```bash
pnpm test:unit          # fast unit tests
pnpm test:integration   # spins up a disposable Postgres via Testcontainers
```

Integration tests run against a real Postgres (never a mock) so migrations and queries are
exercised as they run in production.

## Project status

warpdrive is used in production for a single team's BD workflow and is actively developed.
The features listed above are built and working. The out-of-scope rows in the comparison
table are deliberate and not on the near-term roadmap; the focus is depth and polish on the
core pipeline, deal, contact, and email surfaces.

## Contributing

Issues and pull requests are welcome. PRs are reviewed and merged upstream, then land back
here on the next release. Please keep changes focused and include tests for new behavior.

## License

MIT. See [`LICENSE`](LICENSE).
