# Email development environment

This page is for working on the email code. What the feature does for users is documented in the
published site: [Email](https://docs.warpdrivecrm.com/features/email) for the provider model and
sync behavior, and [Team mailboxes](https://docs.warpdrivecrm.com/features/team-mailboxes) for
shared mailboxes and history import.

`docker-compose.dev.yml` runs real mail servers, so the flows can be exercised without a Google
tenant: Dovecot for IMAP and Mailpit for SMTP. The IMAP provider ships behind `IMAP_ENABLED`,
default off, so a deployment opts in by setting `IMAP_ENABLED=true` in `.env`.

The flag gates the connect and reconnect actions only: `Connect IMAP` in settings/email-sync for a
personal mailbox and `Connect IMAP mailbox` in team mailbox settings for a shared one. Sync, send
and trash of an already connected mailbox are not gated.

## The development mail stack

`docker-compose.dev.yml` bundles real mail services so the flows can be exercised without a Google
tenant:

- Dovecot 2.4.5: IMAPS on port 31993, STARTTLS on 31143. The one-shot `dovecot-init` generates the
  dev CA and certificate into `contrib/dovecot/generated/`, which git ignores and restarts keep;
  delete the directory to start over. The one-shot `dovecot-seed` appends one message each to
  INBOX, Sent and Trash as user `imap1`, keyed by stable Message-IDs so re-running is a no-op.
- Mailpit: SMTP sink on port 1025 with STARTTLS using the generated dev certificate, UI at
  http://localhost:8025, chaos enabled so failures can be forced.
- The one-shot `ca-bundle-init` runs after both certificate generators and concatenates whichever
  dev CAs exist into `contrib/dev-ca-bundle.pem`. The app and worker set
  `NODE_EXTRA_CA_CERTS` to that file, so TLS to Dovecot verifies without the self-signed opt-in.
  An empty bundle is silent in Node, so the services start cleanly even before any CA exists.

The Dovecot password is `imap-password` and works for any username. The seed writes as `imap1`, so
connect with username `imap1` to see that mail.

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d
```

That mode runs the app, worker and WebSocket server in containers, and the app takes
localhost:3000, so stop any host-run `pnpm dev` first.

## Connecting a personal mailbox

Sign in, open settings/email-sync, press **Connect IMAP**, and fill in:

| Field | Value |
| --- | --- |
| Mailbox address | your login address, which it must equal |
| Username | `imap1` |
| Password | `imap-password` |
| IMAP host | `dovecot` |
| Port | `31143` |
| IMAP security | `STARTTLS` |
| SMTP host | `mailpit` |
| SMTP port | `1025` |
| SMTP security | `STARTTLS` |

Leave **Allow self-signed certificates** unchecked: the dev CA is trusted through the bundle, and
the connect error for a rejected certificate names this checkbox anyway.

Two rules are easy to trip over:

- The address must equal the signed-in address. That is the personal binding: a personal mailbox
  is the user's own address, as a UX invariant rather than a security boundary.
- Connecting anchors the sync cursor at the current position of every folder. Mail already in the
  mailbox counts as history, and personal mailboxes import no history, so the seeded messages will
  not appear. Only mail that arrives after connecting does.

## Exercising the flows

### Send

Compose from the connected mailbox and send. The worker delivers over SMTP to Mailpit (see
http://localhost:8025), appends the same bytes to the server's Sent folder, and the outbound copy
appears in the thread immediately. The next sync tick imports the Sent copy as well, and the two
converge on one row instead of duplicating.

### Receive

Mailpit is a sink, so mail sent from the app never lands in Dovecot. To watch an inbound message
arrive, append one directly:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml run --rm --no-deps dovecot-seed \
  node -e 'const {ImapFlow}=require("imapflow");
const msg=["Message-ID: <manual-inbound-1@warpdrive.local>","From: customer@example.com","To: admin@example.com","Subject: Manual inbound test","Date: "+new Date().toUTCString(),"","Hello from the outside world."].join("\r\n");
const c=new ImapFlow({host:"dovecot",port:31993,secure:true,auth:{user:"imap1",pass:"imap-password"},tls:{rejectUnauthorized:false},logger:false});
c.connect().then(async()=>{await c.append("INBOX",Buffer.from(msg,"utf8"));console.log("appended to INBOX");await c.logout();}).catch(e=>{console.error(e);process.exit(1);});'
```

Sync runs every 90 seconds, so give it that long before concluding anything is wrong.

### Trash

Trash a thread from the reader. The provider moves the thread's message UIDs into the server's
Trash folder, through `MOVE` on this server. Check that it landed:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml exec dovecot \
  doveadm search -u imap1 mailbox Trash ALL
```

Moving the message back out of Trash in any client clears the thread's trashed state on the next
tick.

### Team mailbox with history import

Team mailboxes connect in team mailbox settings with the same host, port, username and password,
plus a display name and an import window of 30, 90 or 180 days. Unlike personal mailboxes they
import history. The import window filters on each message's internal date, which is the moment the
server accepted it, so on a fresh stack the seeded messages fall inside every window and the seeded
INBOX message appears within seconds of connecting. Imported mail counts as already read, so it
lands without an unread badge. The settings card also shows which server folders resolved to
inbox, sent and trash.

Two warpdrive mailboxes may point at the same Dovecot account; each imports into its own rows, so a
message sent from one also appears in the other's Sent folder. That is per-account import, not a
duplicate.

## Running the live IMAP tests

Only `src/features/email/provider/imapClient.test.ts` talks to a real server. It skips
itself unless all five `IMAP_TEST_*` variables are set, so leave them unset and the suite
stays green offline. Every other IMAP suite drives a fake session and needs only
Postgres.

With the dev Dovecot running and seeded:

```bash
IMAP_TEST_HOST=127.0.0.1 \
IMAP_TEST_SECURE_PORT=31993 \
IMAP_TEST_STARTTLS_PORT=31143 \
IMAP_TEST_USER=imap1 \
IMAP_TEST_PASSWORD=imap-password \
pnpm test:integration src/features/email/provider/imapClient.test.ts
```

Testcontainers provides Postgres when Docker is available. Otherwise reuse the dev
database, whose Postgres is published on 5433:

```bash
WD_TEST_PG_URL=postgres://warpdrive:warpdrive@127.0.0.1:5433/warpdrive pnpm test:integration \
  src/features/email/provider/imapClient.test.ts
```

That URL must name the user and an admin database, because the harness creates and
reuses a `wd_template` database on the target server. Two runs against one server must
not overlap.

Those flags test against a self-signed certificate the tests accept explicitly. To
exercise verified TLS the way the dev stack is configured, use the certificate's own
hostname and hand Node the dev CA:

```bash
IMAP_TEST_HOST=dovecot.localhost \
IMAP_TEST_CA="$PWD/contrib/dovecot/generated/ca.crt" \
NODE_EXTRA_CA_CERTS="$PWD/contrib/dovecot/generated/ca.crt" \
IMAP_TEST_SECURE_PORT=31993 IMAP_TEST_STARTTLS_PORT=31143 \
IMAP_TEST_USER=imap1 IMAP_TEST_PASSWORD=imap-password \
pnpm test:integration src/features/email/provider/imapClient.test.ts
```

Setting `IMAP_TEST_CA` also makes the rejected-certificate test skip, because trust has
already been established, which is why CI leaves it unset.

The live suite asserts the seeded message in each of INBOX, Sent and Trash, so run
`dovecot-seed` first or those assertions fail with a real server that is simply empty.

## What the provider does

What it does and, more usefully, what it deliberately does not do, is documented once for users in
[Email](https://docs.warpdrivecrm.com/features/email#what-imapsmtp-does-not-mirror). This page only
covers the environment.

## Running the app on the host

With only the mail services in containers, the host ports apply: IMAP host `127.0.0.1` port
`31143` with IMAP security set to STARTTLS, SMTP host `127.0.0.1` port `1025` with SMTP security
set to STARTTLS. Generate the CA bundle first and point Node at it in the shell that starts the
app, because Node reads `NODE_EXTRA_CA_CERTS` at launch:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d dovecot mailpit ca-bundle-init
NODE_EXTRA_CA_CERTS="$PWD/contrib/dev-ca-bundle.pem" pnpm dev
```

The certificate covers `dovecot.localhost`, `dovecot`, `mailpit`, `localhost` and `127.0.0.1`.
