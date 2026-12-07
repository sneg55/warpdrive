---
sidebar_position: 1
slug: /
title: Introduction
description: "Warpdrive is an open-source, self-hosted CRM for business-development teams: pipeline management, a deal workspace, contacts, and two-way email over Gmail or IMAP/SMTP, on your own infrastructure."
---

# Warpdrive

Warpdrive is an open-source, self-hosted CRM for a company's business-development
team. It covers pipeline management, a deal workspace, contacts and organizations,
two-way Gmail, contact enrichment, user management, notifications, and a
performance page with sales metrics and quota goals.

It runs entirely on infrastructure you control. There is no per-seat bill and no
vendor holding your customer data.

## What it does

- **Pipeline management.** A drag-and-drop board of deals across stages, with a list
  view and an archive. Stages can flag deals that have gone stale.
- **Deal workspace.** A per-deal page holding the summary, activities, notes, files,
  participants, and the email thread history.
- **Contacts.** People and organizations, linked to each other and to deals.
- **Leads.** A separate inbox for unqualified prospects, convertible into deals.
  Custom fields work on leads too, and can be shown as columns in the list views.
- **Email.** Two-way email over Gmail (OAuth) or IMAP/SMTP: send from inside the CRM, and see replies on
  the record they belong to. The inbox shows an inbox-zero state once it is cleared.
- **Team mailboxes.** Connect shared Gmail or IMAP/SMTP mailboxes for a team. See
  [Team mailboxes](./features/team-mailboxes.md).
- **Intercom.** Optionally show Intercom support conversations in the history of
  people, deals, and leads. See [Intercom](./features/intercom.md).
- **Activities.** Calls, meetings, and tasks, in a list and on a calendar.
- **Enrichment.** Fill empty fields on people and organizations from Apollo,
  RocketReach, and GetProspect, behind an explicit review step.
- **Performance.** Sales metrics, a stage funnel built from real stage history, and
  quota goals with pace, viewable for yourself, a team, or anyone through an owner
  picker.
- **AI access.** An OAuth-protected MCP server so assistants can read and update the
  CRM under each user's own permissions.
- **Administration.** Users, teams, permission sets, and visibility groups.

## What it is not

Warpdrive reimplements the business-development portion of a CRM. It deliberately
leaves out products and projects, documents, invoicing, forecast views, and
multi-currency (each instance records every amount in one currency, set by
`BASE_CURRENCY`). If your team needs those, this is not the right tool.

## Single-tenant by design

Warpdrive is single-tenant: one deployment serves one company. There is no
organization switcher and no cross-tenant data model, which is what keeps the
permissions model comprehensible and the queries simple.

## Where to go next

- [Installation](./setup.md) walks through a single-box Docker Compose deployment.
- [Architecture](./architecture.md) covers the stack and how the pieces fit.
- The feature pages document each surface in detail, starting with
  [Pipeline](./features/pipeline.md).

## License

MIT. The source lives at
[github.com/sneg55/warpdrive](https://github.com/sneg55/warpdrive).
