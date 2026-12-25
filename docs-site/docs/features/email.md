---
sidebar_position: 6
title: Email
description: "Two-way email in Warpdrive over Gmail or IMAP/SMTP: connecting a mailbox, how sync works, how threads link to deals and contacts, composing, merge fields, scheduled send, and tracking."
---

# Email

Warpdrive connects to a mailbox so that mail sent and received about a deal shows up on
the deal, without anyone copying and pasting.

Each user connects their own mailbox. See
[Email sync](../administration/email-sync.md) for connecting one. Admins can also
connect shared [team mailboxes](./team-mailboxes.md).

Support conversations from Intercom, when configured, show next to email in a
record's history. See [Intercom](./intercom.md).

## Mail providers

A mailbox is either a **Google** mailbox, connected over OAuth, or an **IMAP/SMTP**
mailbox, connected with the server details. Both behave the same once connected: mail
arrives in the Inbox, threads link to records, and sending stores a copy in the Sent
folder on the server.

| | Google | IMAP/SMTP |
| --- | --- | --- |
| Connecting | OAuth consent screen | IMAP host, port, username, password, plus the SMTP host and port |
| Account | Google Workspace address on the configured domain | Any mailbox the server accepts |
| Sync | Gmail history from the connect point forward | Each folder polled on a 90 second cadence |

IMAP/SMTP is enabled per deployment. When it is off, the connect controls do not
appear. Ask an admin to set `IMAP_ENABLED=true`; see
[Email sync](../administration/email-sync.md#imap-and-smtp-mailboxes).

Connecting an IMAP/SMTP mailbox asks for separate IMAP and SMTP connection-security
settings, each choosing between SSL/TLS and STARTTLS. **Allow self-signed certificates**
is off by default and is only for a server whose certificate was not issued by a public
authority.

The SMTP host and port default from the IMAP host, by swapping `imap.` for `smtp.` and
picking 465 when SMTP security is SSL/TLS or 587 when it is STARTTLS. A server that does
not follow that convention needs both entered explicitly, or sending fails while
receiving works.

### What IMAP/SMTP does not mirror

Warpdrive stores mail and links it to records; it does not mirror mailbox state. On an
IMAP/SMTP mailbox:

- Opening a message in Warpdrive does not mark it read on the server, and reading it in
  another mail client does not mark it read here.
- Labels, archive and read state stay local to Warpdrive.
- Deleting a thread moves its messages into the server's Trash folder, and mail trashed
  in another client is marked trashed here on the next sync. Trash is the one state that
  reconciles in both directions, because a trashed message is unambiguous where a flag
  is not.

A mailbox with no Trash folder cannot delete threads, and a mailbox with no Sent folder
cannot confirm that sent mail was stored on the server. Both are detected at connect and
shown in team mailbox settings.

## The Inbox

`/inbox` lists the threads in your connected mailbox, and `/inbox/[threadId]` opens
one.

![The inbox](/img/screenshots/email/inbox.png)

:::important
**Your personal mailbox is private.** Its threads show only to you. Colleagues do not
see your inbox, and you do not see theirs.

Sharing happens in two ways. A thread linked to a deal or a contact appears on that
deal or contact for everyone who can see it, so link a conversation to the record
instead of forwarding it. Warpdrive links a new thread by itself when it knows the
address. To keep a thread to yourself, open its lock menu and choose **Private**. New
replies then stay private too. A [team mailbox](./team-mailboxes.md) is the exception to
the private inbox: its members see every thread in a **Team** section of the Inbox,
with one shared read state.
:::

### Inbox zero

When the Inbox folder is empty, Warpdrive shows an inbox-zero state. It appears only
on an unfiltered Inbox with no search active and a connected mailbox. An empty result
from a filter or a search shows the usual empty list instead.

### Labels

Labels mark conversations in Warpdrive only; they are not connected to the labels in Gmail
or any other mail client. **+ Add label** on a conversation applies one or creates it, and
the **Label** filter above the Inbox lists them all.

Hover a label in that menu to rename it, change its color or delete it. The list is shared:
everyone sees every label, and any user can add, change or delete one. Deleting a label
removes it from every conversation, in everyone's mailboxes, and the confirmation says how
many that is.

## How sync works

Connecting a mailbox records the **current** position of the mailbox and begins
applying changes from that point forward.

:::caution
**Personal mailboxes have no backfill.** Mail already in the mailbox before you connect
it is not imported. Only messages that arrive afterwards are synced.

Team mailboxes differ: the admin picks 30, 90, or 180 days of history to import when
connecting. See [Team mailboxes](./team-mailboxes.md#history-import).
:::

On a Google mailbox, sync polls Gmail's history and pages through the changes,
advancing the cursor only once every page has been applied. It processes added messages
and Trash and Spam transitions, rather than reconciling every Gmail label, so mail Gmail
marks as spam stays out of the Warpdrive Inbox.

On an IMAP/SMTP mailbox, sync reads each expected folder by its role, meaning the
server's inbox, sent and trash folders, and advances a per-folder cursor after each
page. It fetches message bodies in a way that leaves them unread on the server. If the
server reports a new mailbox identity for a folder, meaning the folder was recreated,
Warpdrive rescans it and deduplicates by message id rather than importing the mail
twice. A single pass applies at most 200 new messages, so a large backlog catches up
over several passes.

Sync runs in the background worker process. If mail stops arriving in Warpdrive but
still arrives in the mail client, an absent worker is the first thing to check.

### When a mailbox disconnects itself

A Google mailbox disconnects itself when Google rejects the stored credentials outright (an `invalid_grant` response). Warpdrive then discards the token, because the grant will
not recover on its own. Transient network failures and decryption errors do **not**
disconnect it.

An IMAP/SMTP mailbox keeps its connection and records the error instead, so a server
that is briefly unreachable recovers on its own. Changing the password on the server
needs a **Reconnect**, which replaces the stored credentials.

Disconnecting is soft in both cases: the account row and everything already synced are
kept, so reconnecting picks up where it left off.

## How threads link to records

Linking is recorded on the **thread**, not on individual messages, so a whole
conversation belongs to a deal or a person rather than message by message.

The direction determines what is matched:

- **Inbound** messages match on the **sender** address.
- **Outbound** messages match on the **recipient** address.

A thread can be linked to a person, a deal, or both.

A few rules decide whether a link is made:

- Mail whose participants are all on your internal domain is not linked.
- If two people you can see share the sender's address, the thread is treated as an
  **ambiguous contact** and is not linked to either.
- A deal is linked automatically only when the matched person has exactly one open
  deal you can see. With none, or with several, the thread links to the person only
  and you choose the deal.

From a thread's sidebar, **Add new deal** opens the Add deal dialog with the thread's
linked contact already selected.

On the record itself, linked mail appears as cards in the timeline, one per message,
interleaved with activities and notes. See
[Deal workspace](./deal-workspace.md#email) for how they behave.

## Composing

`/inbox/compose` opens a full-page composer, and the same composer is available in
place on a deal or a contact.

![The composer](/img/screenshots/email/compose.png)

The **Meeting scheduler** button in the composer toolbar inserts a
[booking link](./meeting-scheduler.md#sharing-a-link).

### Merge fields

A message body can contain `{{token}}` placeholders that are substituted at send time
from the linked records, covering person, deal, and organization fields.

Applying a template or choosing a field from **Insert field** puts the resolved value
into the body when the linked records have one. A token that cannot be resolved stays
as the literal `{{token}}` in the composer and is resolved when the message is sent;
if it still has no value then, it is removed. Anything written as literal text, for
example `[NAME]`, is sent exactly as typed and is not a merge field.

### Drafts

Drafts persist, including their visibility setting, so resuming a private draft keeps
it private.

A draft also remembers the deal or person it was written for. A message started from
a deal's Email tab keeps that link across autosave and resume, the deal shows your
own unsent drafts next to its sent mail, and sending files the message on that
record. Drafts stay private to their author: unsent text in your mailbox is not a
colleague's business.

### Logging as an activity

The composer's **Add as activity** toggle logs the sent message as a completed
activity on the linked record, so sent mail counts as done work on the
[Performance page](./dashboard.md) rather than piling up as open to-dos.

### Scheduled send

A message can be scheduled instead of sent immediately. Scheduled sends are performed
later by the background worker.

### Replies

A reply is sent into the same Gmail thread, using the `In-Reply-To` and `References`
headers, so it stays one conversation on both sides. Replying to a message you sent
yourself addresses the reply to that message's recipients, not to you.

### Open and link tracking

Outbound messages can be tracked. **Opens** records when a recipient opens the
message, and **Links** records clicks on links in it. Both are toggles in the
composer footer, and both can raise a [notification](./notifications.md).

## Signatures

A signature is embedded into the body when a new message is composed, rather than
appended at send. Resuming a draft therefore does not add it a second time.

## Permissions and visibility

Mail is subject to the same visibility rules as the record it is linked to. Linking a
thread to a deal makes it visible to everyone who can see that deal.

## Related

- [Email sync](../administration/email-sync.md), for connecting and troubleshooting a
  mailbox.
- [Team mailboxes](./team-mailboxes.md), for shared inboxes and history import.
- [Team mailboxes](./team-mailboxes.md), for shared inboxes.
- [Intercom](./intercom.md), for support conversations in record history.
- [Deal workspace](./deal-workspace.md), where deal threads appear.
- [Contacts](./contacts.md), where person threads appear.
