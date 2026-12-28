---
sidebar_position: 4
title: Contacts
description: "People and organizations in Warpdrive: browsing, detail pages, linking people to organizations and deals, the contact timeline, and inline editing."
---

# Contacts

Contacts are split into **people** and **organizations**, with a shared timeline view
across both.

## People

`/contacts/people` lists everyone, searchable and filterable.

![The people list](/img/screenshots/contacts/people-list.png)

`/contacts/people/[personId]` is a person's detail page: their fields, the
organization they belong to, their deals, activities, notes, files, and email threads.

Opening a person from the list shows the record in a slide-over panel over the list,
rather than navigating away, so you keep your place. The same record is also reachable
as a full page by its own URL.

## Organizations

`/contacts/orgs` and `/contacts/orgs/[orgId]` work the same way for companies.

![An organization detail page](/img/screenshots/contacts/org-detail.png)

An organization's page shows its people, its deals, and its own activity and email
history. Its sidebar has a **Find people** action that searches for people at the
organization through your connected providers; see [Enrichment](./enrichment.md).

## List columns

Custom fields can be shown as columns in both the People and the Organizations lists.

## Merging

Duplicates can be merged. On a detail page, the actions menu has **Merge**: pick the
record to merge with and which of the two survives. In the People and Organizations
lists, select exactly two records and choose **Merge duplicates**, then pick the
survivor.

Labels, emails and phones of both are combined. If the two records have more than 24
different labels between them, remove some before merging. Other details, custom fields included,
stay as they are on the survivor, and the empty ones are filled from the other record. A
person without an organization takes over the other person's, if you can see it.

## Linking

A person can belong to one organization. When setting it, existing organizations are
suggested so that people attach to a single record rather than creating near-duplicate
companies.

Deals link to both a person and an organization, which is what makes a company's page
able to show every deal across all of its contacts.

## Timeline

`/contacts/timeline` is a chronological view of contact activity, useful for answering
"what has happened recently" without opening records one at a time.

## Inline editing

Contact fields are edited in place: click a value, change it, and it saves. Escape
cancels. Custom fields appear alongside built-in ones. See
[Data fields](../administration/data-fields.md).

## Enrichment

Both detail pages carry a **Fill the gaps** button that fills empty fields from
connected data providers (Apollo, RocketReach, GetProspect), behind a review dialog.
See [Enrichment](./enrichment.md).

## Email

Threads linked to a person appear on their detail page, alongside any Intercom support
conversations when Intercom is configured (see [Intercom](./intercom.md)). Linking is recorded on the
thread, matching inbound mail on the sender and outbound mail on the recipient. See
[Email](./email.md).

## Visibility

People and organizations follow the same visibility model as deals, so two colleagues
can legitimately see different contact lists. See
[Visibility groups](../administration/visibility-groups.md).

## Related

- [Leads](./leads.md), for prospects not yet qualified into deals.
- [Import](./import.md), for bringing contacts in from CSV.
- [Deal workspace](./deal-workspace.md)
