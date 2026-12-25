---
sidebar_position: 7
title: Export
description: "Download organizations, people, leads, deals, activities, and notes from Warpdrive as CSV: what each file holds, who can export, and what is left out."
---

# Export

`/settings/export` downloads your records as CSV, one file each for organizations, people,
leads, deals, activities, and notes. It needs the `data.export` permission, which regular
users do not have by default. Every download is recorded in the audit log.

## What each file holds

- Every record you can see, including archived leads and deals. The **Archived** column
  holds the date.
- One column per active custom field. Options and references appear by name. A field named
  like another column gets **(custom field)** after its name.
- Activities follow your Activities list. One that is linked only to a lead, or to nothing,
  is included if it is assigned to you or you take part in it.
- The record's **ID** and the IDs of the records it links to, so the files can be joined.
  A link to a record you cannot see is left blank, and a custom field that points to one
  says **Restricted**.
- Times in UTC, and money as plain numbers in the workspace's base currency.

A value that starts with `=`, `+`, `-`, or `@` gets a leading apostrophe, so a spreadsheet
does not run it as a formula. This includes phone numbers such as `+1 555 0100`. The
[importer](./import.md) removes that apostrophe again.

## What is left out

- Deleted records, and deals in archived pipelines.
- Notes on a record that is deleted or not visible to you, and activities on such a deal,
  person, or organization.
- Email, files, comments, change history, and archived custom fields.

## Related

- [Import](./import.md)
- [Leads](./leads.md), which can also export the current filtered list
