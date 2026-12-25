---
sidebar_position: 6
title: Email sync
description: "Connect a Gmail or IMAP/SMTP mailbox to Warpdrive, understand what the first sync does, and troubleshoot a disconnected mailbox."
---

# Email sync

Each user connects their own mailbox, either a Google mailbox over OAuth or an
IMAP/SMTP mailbox with its server details. Admins can additionally connect shared
team mailboxes at `/settings/team-mailboxes`; see
[Team mailboxes](../features/team-mailboxes.md).

`/settings/email-sync` manages the connection; `/settings/email` holds the
message-level preferences such as your signature.

![Email sync settings](/img/screenshots/email-sync/settings.png)

## Connecting a mailbox

Start the connection from `/settings/email-sync` and complete Google's consent screen.

### Account requirements

Connecting needs a Google Workspace account on the domain the deployment is configured
for (`GOOGLE_WORKSPACE_DOMAIN`). A personal Gmail account, or an account on another
domain, is rejected. A personal connection must also be the same address you signed in
with.

This is independent of how you sign in: a Google mailbox is always a Google mailbox,
even when sign-in goes through another provider. That provider therefore has to report
your workspace address as your verified email, or personal connection is refused. See
[Single sign-on](./single-sign-on.md#gmail-and-sso-together).

An IMAP/SMTP mailbox has no such requirement, because it does not go through Google.
The address still has to be the one you signed in with.

### Required scopes

The OAuth client needs the **`openid` and `email` scopes in addition to the Gmail
scopes**. The callback binds the returned mailbox to a Warpdrive user through Google's
userinfo endpoint, so without them the connection fails after consent. The symptom
looks like a Gmail permission problem but is an OAuth client configuration problem.

See [Installation](../setup.md) for creating the client.

The [meeting scheduler](../features/meeting-scheduler.md) needs two more scopes:

| Scope | Why |
| --- | --- |
| `https://www.googleapis.com/auth/calendar.freebusy` | Read when you are busy, so only free times are offered. |
| `https://www.googleapis.com/auth/calendar.events.owned` | Create, update and remove the meeting events on your calendar. |

They are asked for only when a user connects a calendar. Reconnecting a mailbox that
already has them asks for them again. Enable the Google Calendar API in the same Google
Cloud project as the Gmail API. For an **External** app, also add both scopes to the
list on the OAuth consent screen. An **Internal** app does not need that. If the API is
not enabled, the scheduler page says **The Google Calendar API is not turned on for this
server.**

After updating Warpdrive, make sure the worker has started on the new version. It
creates the calendar queue, and bookings fail until it exists. Invites are sent only
while the worker is running.

### Offline access

Warpdrive requests offline access with forced consent on every connection, because it
needs a refresh token to sync in the background. A connection that returns no refresh
token is rejected rather than silently accepted.

The OAuth exchange is protected by a state cookie that expires after 10 minutes and is
deleted as soon as the callback reads it. Leaving the consent screen open longer than
that requires restarting the connection.

## IMAP and SMTP mailboxes

The rest of this page describes Google mailboxes, whose requirements come from Google's
OAuth rules. An IMAP/SMTP mailbox is an alternative that a deployment opts into with
`IMAP_ENABLED=true`; with the flag unset, the connect controls stay hidden and existing
IMAP mailboxes keep syncing.

An admin connects one from `/settings/email-sync`, or from
`/settings/team-mailboxes` for a shared mailbox, by entering the IMAP host and port, the
SMTP host and port, and the username and password. The same account binds a personal
mailbox to your signed-in address.

Both hosts and ports are stored per mailbox, so a server that does not follow the usual
`imap.` to `smtp.` convention needs the SMTP values entered explicitly. IMAP and SMTP
have separate connection-security settings, each choosing between SSL/TLS and STARTTLS.
The defaults are SSL/TLS for both, which means port 993 for IMAP and 465 for SMTP;
STARTTLS servers use port 143 for IMAP and 587 for SMTP. A server can use either mode
for each endpoint independently, so the common IMAPS plus submission pairing is IMAP
SSL/TLS on 993 with SMTP STARTTLS on 587. **Allow self-signed certificates** exists for
a server with a private certificate, and the connect error names it when a certificate
is rejected. Credentials are encrypted at rest like every other provider's.

Any signed-in user can connect a personal mailbox, which makes the server open a
connection to the host they enter. To limit that to your own mail servers, list them in
`IMAP_ALLOWED_HOSTS`, for example `IMAP_ALLOWED_HOSTS=mail.example.com,*.example.org`.
Both the IMAP and the SMTP host have to match.

What IMAP/SMTP deliberately does not do is described in
[Mail providers](../features/email.md#mail-providers).

## What the first sync does

The first sync records Gmail's current history cursor and starts from there.

:::caution
**Existing mail is not imported.** Sync is go-forward only. A freshly connected
mailbox shows nothing until new mail arrives, which is expected rather than a fault.
:::

## Disconnecting

Disconnecting sets the account to disconnected and removes the stored refresh token,
but keeps the account row and everything already synced. Reconnecting resumes rather
than starting over.

## Troubleshooting

**Mail arrives in Gmail but not in Warpdrive.** Sync runs in the background worker
process. Confirm the worker is running: `docker compose ps`, then
`docker compose logs -f worker`.

**The mailbox disconnected itself.** Google rejected the stored grant outright, which
happens when access is revoked or the password changes. Reconnect from
`/settings/email-sync`. Transient failures do not cause this, so a mailbox that
disconnects repeatedly points at revoked access rather than a flaky network.

**The status shows "Not syncing" in amber.** The mailbox is connected, but its last
successful sync is more than 15 minutes old, or its last sync ended in an error. Check
that the worker is running first (see above). If the worker is healthy, reconnect the
mailbox.

**Nothing appears after connecting.** Expected if no new mail has arrived. Sync does
not backfill. This applies to personal mailboxes only.

## Related

- [Email](../features/email.md), for using the mailbox once connected.
- [Team mailboxes](../features/team-mailboxes.md), for shared mailboxes.
- [Installation](../setup.md), for OAuth client setup.
