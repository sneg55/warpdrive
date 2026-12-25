---
sidebar_position: 5
title: Activities
description: "Calls, meetings, and tasks in Warpdrive: scheduling against deals and contacts, the list and calendar views, completion, and overdue handling."
---

# Activities

Activities are the scheduled work attached to records: calls, meetings, and tasks.

## Views

`/activities/list` is the table view and `/activities/calendar` is the calendar.

![The activities list](/img/screenshots/activities/list.png)

The list opens on your own open activities due today, not on every owner. Widen the
owner and date filters to see more. The from and to date pickers have a rail of
presets: This week, Last week, This month, Last month, Next month, This quarter, and
This year. Weeks run Monday to Sunday.

Tiles on the [dashboard](./dashboard.md) open this list with their scope applied, and
an **Applied scope** row of chips shows what is filtering the list, each removable.

The list is the better view for triage, since it sorts and filters. The calendar is
the better view for scheduling, since it shows conflicts.

Clicking a row, or a chip on the calendar, opens the record the activity belongs to
as a slide-over drawer: the deal if it has one, otherwise the lead, then the person,
then the organization. Only an activity linked to nothing opens its own editor. Each row
carries two distinct controls: a round toggle marks the activity done, and the plain
checkbox selects the row. The list can also be walked with `j`/`k` and opened with
Enter, see [Keyboard shortcuts](./keyboard-shortcuts.md).

![The activities calendar](/img/screenshots/activities/calendar.png)

The week calendar has a time gutter, a line at the current minute, and a highlighted
today column, and it opens scrolled to the working day. Activities without a time
sit in a dedicated all-day lane above the hour grid rather than being drawn at
midnight. Overlapping activities render side by side; past two lanes they collapse
into a counted "+N more" popover. The week shown is your local week, computed in
your timezone rather than the server's.

On a desktop, drag an activity on the week calendar to another hour or day to reschedule
it, or drag its bottom edge to change how long it lasts. Both snap to the hour. All-day
activities move between days. With the keyboard, press Space on an activity or its bottom
edge, move with the arrow keys, and press Space again to drop. Saving needs the same
permission as editing the activity; if it fails, the activity goes back and an error
says why.

## Scheduling

An activity can be created from the activities views, or directly on a deal, person,
or organization, which links it to that record.

An activity has a type, a subject, an optional due date and time, a duration, a
priority, and an assignee. Activity cards on deals, leads, and the calendar are
labelled with the assignee, not the person who created them. Activity types are configurable, see
[Company settings](../administration/company-settings.md).

Activities without a due date are valid. They appear as undated rather than being
treated as overdue.

The calendar inside the due-date picker shows how loaded each day already is for the
assignee, so a follow-up can be placed on a lighter day. Load is measured against a
personal daily activity target set on `/settings/profile`, and is informational
only: a full day never blocks a save.

To let someone outside pick the time, send a [meeting scheduler](./meeting-scheduler.md)
link. The booking creates the activity for you.

## Completion and overdue

Activities are marked done from the list, the calendar, or the record they belong to.
The assignee can mark an activity done or reopen it, and so can the owner of the deal
it is on, even when someone else created it. For an activity with no deal, the owner
of the linked person can, or of the linked organization when there is no person either.
Admins can complete any activity.

An incomplete activity past its due date is styled as overdue. An activity can be
deleted from its card's overflow menu on the record.

Marking an activity done can prompt you to schedule a follow-up. This is off by
default; turn on the follow-up setting under Interface in your profile settings
(`/settings/profile`).

A deal's next activity is surfaced on its board card, which is what makes the board
usable as a work queue rather than only a status display.

## Visibility

:::caution
Activity visibility is evaluated by **different rules** than the records they are
attached to. Restricting a deal does not automatically restrict activities that
reference it.

If you rely on restricted access, verify it by signing in as a restricted account and
checking the activities views directly.
:::

See [Visibility groups](../administration/visibility-groups.md).

## Related

- [Deal workspace](./deal-workspace.md)
- [Performance](./dashboard.md)
- [Keyboard shortcuts](./keyboard-shortcuts.md)
