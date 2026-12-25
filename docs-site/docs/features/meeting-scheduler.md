---
sidebar_position: 6
title: Meeting scheduler
description: "Booking links in Warpdrive: connecting Google Calendar, general and specific links, sharing from a deal or an email, what the invitee sees, and what happens when a meeting changes."
---

# Meeting scheduler

Share a link, and the person who opens it picks a free time in your calendar. The meeting
becomes an [activity](./activities.md) in Warpdrive and an event on your Google Calendar,
and Google emails the invite. The invitee needs no account.

The scheduler is at `/activities/scheduler`, the **Meeting scheduler** tab next to
**List** and **Calendar**. It lists your own links. An administrator can turn the scheduler
off for the whole company, see
[Company settings](../administration/company-settings.md#meeting-scheduler).

## Connecting Google Calendar

You need a connected Gmail mailbox first, see
[Email sync](../administration/email-sync.md). Then choose **Connect Google Calendar**
on the scheduler page. Google asks for permission again. Leave both calendar permissions
ticked.

Until the calendar is connected you cannot create links, and nobody can book through
existing ones. The page says why:

| You see | What to do |
| --- | --- |
| A **Connect Google Calendar** button | Connect the calendar. |
| **Connect your Gmail account first.** | Choose **Open Email sync** and connect Gmail. |
| **The scheduler works with Google Calendar, and your mailbox is IMAP.** | The scheduler is not available with an IMAP mailbox. |
| **Google isn't set up on this server. Ask your administrator.** | An administrator has to set up Google, see [Installation](../setup.md#google-calendar). |

If Google refuses access or your account is disconnected later, the page offers to
connect it again. If the page says **The Google Calendar API is not turned on for this
server.**, ask an administrator to enable it.

## Creating a link

Choose **New link**, then one of the two kinds:

- **General availability** offers times from your weekly hours, again and again.
- **Specific times** offers only the start times you pick. The link closes once someone
  books one of them, and reopens if that meeting is cancelled.

Both kinds have these settings:

- **Meeting name**, **Duration (minutes)** and **Activity type**.
- **Video call**: **Google Meet** (the default, a new link for each booking), **Your own
  link** (a fixed `https` address that invitees see after they book) or **None**.
- **Location**, **Description**, **Company name** and **Footer**.
- **Questions for the invitee**: up to 10 single-line questions, each optional or
  required. Name and email are always asked.
- **Ask for an email code**, off by default, see
  [Checking the invitee's email](#checking-the-invitees-email).

A general link also has:

- **Weekly hours**, with one or more ranges a day, and a **Time zone** for them.
- **Buffer before (minutes)** and **Buffer after (minutes)**, free time required around
  a meeting.
- **Minimum notice**, how soon a meeting can be booked. The default is 4 hours.
- **Days ahead**, how far ahead people can book. The default is 60.
- **Open from** and **Open until**, to limit the link to a range of dates.

Start times follow one another by the length of the meeting, counted from the start of
each range of hours.

For a specific link, click free half hours on the week grid, up to 20 of them. The grid
shows what you are busy with. Buffers, notice and date limits do not apply.

The menu on a link has **Edit**, **Preview** and **Delete**. An edit changes what is
offered from then on. Meetings already booked keep their name, length, description and
video choice. Deleting a link stops new bookings and keeps the booked meetings.

## Sharing a link

| Where | How | What the meeting is linked to |
| --- | --- | --- |
| Scheduler page | **Copy link** | The contact matching the invitee's email, if any |
| Deal page | **Meeting scheduler** button, not on archived deals | That deal, and a contact |
| Person page | **Meeting scheduler** button | A contact |
| Email composer | **Meeting scheduler** in the toolbar | The message's deal, and a contact |

The menus list your links and include **Offer specific times**, which creates a specific
link on the spot. A deal or person page copies the address. The composer inserts it as a
link named after the meeting.

An address looks like `/book/jane/intro-call-k7qm2xpa9d`: your first name, the meeting
name and a code. Only the code matters. If you rename the meeting, **Copy link** gives the
new name, and addresses you already sent keep working. An address copied from a deal or
person looks the same and does not show what it is linked to.

The contact is the person whose email address is the one the invitee typed. If several
match, one who is on the shared deal comes first, then the newest. If none match, the person the link was
shared from is used. The meeting also gets that person's organization, or else the
deal's. Only records you can see are linked, and no contacts are created.

- A link already in an email keeps the deal it was shared with. If you change the
  email's deal, insert the link again.
- A meeting booked from an archived deal's link is not added to that deal.

## What counts as busy

A time is not offered if it overlaps either of these:

- An activity assigned to you that has a date and time and is not done. A meeting booked
  through your link also keeps blocking you if you reassign its activity.
- A busy time that Google reports on your **primary** calendar.

These do not block a time:

- All-day activities, activities without a time, done and deleted activities.
- Activities on a deleted deal, person or organization, unless they are booked meetings.
- Activities assigned to someone else.
- Your other Google calendars.

An activity with no duration blocks the slot it falls inside. Warpdrive asks Google
again at the moment of booking. If Google cannot be checked, the link shows as
unavailable rather than offering times that may be taken.

## What the invitee sees

The booking page shows your name, the meeting details and the free times in the
visitor's time zone, which they can change. They pick a time, enter their name and email
and answer your questions. A name that contains a web address, such as `example.com`, is
refused.

If you change the questions while somebody has the page open, their booking is not saved.
The page loads the new questions, says **The questions have changed. Please check your
answers.** and keeps what they entered.

After booking, the page says **You're booked.** and offers **Reschedule** and
**Cancel**. The same page is linked from the calendar invite.

- **Rescheduling** offers the link's current free times for a meeting of the same length.
- **Cancelling** asks for confirmation, deletes the activity and removes the event from
  Google Calendar.
- Once the meeting has started, neither is possible.
- If you deleted the link, or can no longer take bookings, they can only cancel.

You get a [notification](./notifications.md) when someone books, moves or cancels. If you
reassigned the activity, its assignee is told about moves and cancellations too.

A booked activity is named after the meeting and the invitee. It is assigned to you, and
its note holds the invitee's name, email and answers.

## Changing a booked meeting

Open the activity, for example from the booking notification or the calendar. It shows
**Booked by**, the state of the calendar invite, a **Join video call** link if the meeting
has one, and each question with the invitee's answer. A question they left empty is not
listed. On a deal, person or organization page the same answers are in the activity's note.

| In Warpdrive | What happens in Google |
| --- | --- |
| Change the time, duration, location or video call link | The event is updated and Google emails the invitee. |
| Delete the activity | The meeting is cancelled, the event is removed and Google emails the invitee. |
| Reassign the activity | The invite stays on the original owner's calendar. |

You can always cancel a meeting booked through your own links by deleting its activity, as
long as you can see it, even if your permissions do not let you delete activities.

You can move a meeting to any time, including outside the link's hours. A booked meeting
needs a time, so it cannot be cleared or made all-day. Delete it instead. Once a meeting
has ended, changes are no longer sent to Google. If you move an upcoming meeting to a past
time, its event moves too.

Deleting a deal, person or organization does not cancel its booked meetings. They stay in
your activities without the link to the deleted record, and the invitee is not told. To
cancel such a meeting, delete its activity.

:::caution
Changes made in Google Calendar are not read back. Moving or deleting the event there
leaves the activity as it was, and a later change in Warpdrive overwrites the event or
sends a new invite. Make changes in Warpdrive.
:::

## Calendar invite not sent

A booking is saved first and sent to Google afterwards by the background worker. An
activity shows **Calendar invite is being sent**, **Calendar invite sent** or **Calendar
invite not sent.** The last one comes with the reason:

- The Google Calendar API is not turned on.
- Google refused access to the calendar.
- Google no longer lets Warpdrive use the account.
- The calendar is not connected.
- Google Calendar did not answer. Warpdrive retries this one by itself first.
- Google Calendar did not accept it, with an error ID.

There is no reason if the background worker stopped before it could finish. The activity
then changes from **being sent** to **not sent** once every retry is long past, after
about two hours.

The same applies to a later change that did not reach Google. Fix the cause, then choose
**Send again**. The button is not offered once the meeting has started, or if you are not
allowed to edit the activity. The scheduler page also has a banner with **Send again**
for all your upcoming meetings that did not reach Google, and connecting the calendar
again queues them.

If you change or delete a meeting that has already ended and Google Calendar cannot be
checked, you are asked once to look at the event yourself. The activity then shows
**Google Calendar was not updated.**

If Google refuses to create a Meet link, the invite goes out without one and you are
notified.

## Checking the invitee's email

Anybody who has a booking link can book with any email address, and Google then emails the
invite to that address. To make sure the invitee owns it, turn on **Ask for an email code**
on the link. It is off by default, and you can turn it on for links you already shared.

With it on, the invitee fills in the form and chooses **Email me a code**. Warpdrive emails
a 6-digit code from your Gmail. The meeting is booked, and the invite sent, only after they
enter it.

- A code works once, for one link and one address, and expires after 10 minutes. After 5
  wrong tries it stops working and the invitee has to ask for a new one.
- The email holds the code and your name, and nothing the visitor typed. You find it in
  your Gmail's Sent mail and in the Warpdrive inbox.
- Moving or cancelling a meeting needs no code.

## Limits on public booking

| What | Per visitor address | Per link |
| --- | --- | --- |
| Loading times | 60 a minute | 300 a minute |
| Opening a booking page | Counted with loading times | No limit |
| Booking, rescheduling and cancelling | 10 an hour | 30 an hour |
| Asking for an email code | 10 an hour | 30 an hour |

One mailbox gets at most 3 codes an hour, across all links. `jane+work@example.com` counts
as `jane@example.com`, and dots in a Gmail address make no difference.

An invitee email address can book at most 3 upcoming meetings with the same owner. A meeting
the invitee cancelled still counts until its time has passed, so nobody can keep booking and
cancelling to fill someone else's inbox with invites. A meeting you cancelled does not count.

:::important
**Behind a proxy**, the visitor's address must be the last entry of the
`X-Forwarded-For` header. Otherwise visitors share one limit: all of them if the header
is missing, or everyone behind the same proxy if it ends with that proxy's address.
:::

## Related

- [Activities](./activities.md)
- [Email](./email.md)
- [Email sync](../administration/email-sync.md), for the Google setup.
