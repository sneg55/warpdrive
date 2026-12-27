---
sidebar_position: 4
title: Company settings
description: "Configure Warpdrive for your team: labels, lost reasons, activity types, and pipelines."
---

# Company settings

`/settings/company` holds the catalogs that the rest of the application draws from.
Changing one changes the options everyone sees.

## Company name and currency

The general page at `/settings/company` edits the company name and shows the base
currency. The currency is read-only here because it comes from the `BASE_CURRENCY`
environment variable (see [Setup](../setup.md#business-values)). Every amount in the
application uses it: deal and lead values, board and stage totals, list totals,
organization revenue, stats, and monetary custom fields.

## Labels

`/settings/company/labels` manages the coloured labels applied to deals, people, and
organizations.

![Label settings](/img/screenshots/company-settings/labels.png)

Labels are shared across the deployment rather than per user, so they work as a common
vocabulary. A default set is seeded on first run.

## Lost reasons

`/settings/company/lost-reasons` manages the reasons offered when a deal is marked
lost.

Keeping this list short is what makes it useful. A dozen overlapping reasons produce
data nobody analyses.

:::note
Marking a deal lost by **dragging it onto the Lost drop zone on the board** does not
prompt for a reason. To record one, close the deal from the deal page instead.
:::

## Activity types

`/settings/company/activities` manages the activity types available when scheduling,
such as call, meeting, and task.

## Meeting scheduler

The **Meeting scheduler** switch on the same page turns the
[meeting scheduler](../features/meeting-scheduler.md) on or off for everyone. It is on
by default. When it is off:

- The **Meeting scheduler** tab and its buttons on deals, people and the email composer
  are hidden.
- Booking links stop working. They work again when you turn the scheduler back on.
- Meetings that are already booked stay, and changes to them still reach Google
  Calendar. Invitees can cancel them but not move them.

## Pipelines

`/settings/company/pipelines` lists pipelines. Stages are edited from the pipeline
itself, at `/pipeline/[id]/edit`. See [Pipeline](../features/pipeline.md).

The **Add deals from any stage** switch on the pipelines settings page shows or hides
the add controls in the board's stage columns, for everyone. It is on by default. When it
is off, the **+ Deal** button at the bottom of each column and **Add deal to this stage**
in the column menu are hidden. The **+ Deal** button at the top of the board stays.
Administrators can change it, and so can users who hold both `permissions.manage` and
`pipeline.manage`.

On the stage editor you can reorder stages by dragging them. Deleting a stage that
holds deals asks where those deals should go: the dialog shows the deal count and a
**Move deals to** picker listing the other stages, and the deals are moved when you
confirm.

To create a pipeline, open the pipeline dropdown on the board and choose **Add new
pipeline**. The item appears for administrators and holders of `pipeline.manage`.

Pipelines can be restricted to a visibility group, which is the strongest access
control available: a user who cannot see the pipeline cannot see any of its deals,
even ones they own. See [Visibility groups](./visibility-groups.md).

## Who can change these

Administrators, and holders of the relevant management permission. See
[Permission sets](./permission-sets.md).

## Related

- [Data fields](./data-fields.md)
- [Pipeline](../features/pipeline.md)
