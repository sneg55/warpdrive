# Changelog

Notable changes to Warpdrive, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 2.57.1 - 2026-12-30

### Fixed

- **leads**: ask before deleting leads

## 2.57.0 - 2026-12-30

### Added

- **ui**: one look for labels, counts, errors, empty lists, tags and owners

### Fixed

- **ui**: the same action behaves the same way everywhere
- **ui**: show the same information the same way on every screen

## 2.56.0 - 2026-12-30

### Added

- **deals**: move a deal to another pipeline

## 2.55.0 - 2026-12-30

### Added

- **cloud**: deploy buttons for Railway and Render, and a cloud guide
- **ui**: show Archived as one clear amber badge everywhere

### Fixed

- **realtime**: open one connection when the page changes mid-connect

## 2.54.2 - 2026-12-30

### Fixed

- **realtime**: reconnect by itself after a dropped connection

## 2.54.1 - 2026-12-30

### Fixed

- **cloud**: count each visitor by their real address on Railway, Render and Fly.io

## 2.54.0 - 2026-12-30

### Added

- **cloud**: run Warpdrive from one public image

## 2.53.0 - 2026-12-29

### Added

- **extensions**: slots for lead page actions and Google sign-ins

### Fixed

- **realtime**: remove a deleted deal from other people's open boards

## 2.52.0 - 2026-12-29

### Added

- **extensions**: error IDs, env variables and notifications an extension can declare

### Fixed

- **deals**: refresh the kept deal's board after a merge and keep a matching source ID
- **deals**: keep the merged deal's details when the kept one has none
- **deals**: refresh open boards when a deal changes owner

## 2.51.0 - 2026-12-28

### Added

- **extensions**: separate migrations folder and history for extensions
- **extensions**: extension points for navigation, routers, jobs, page sections and deal events

### Fixed

- **db**: list the core tables in the schema index, since a nested barrel breaks the production build

## 2.50.0 - 2026-12-28

### Added

- MCP tools to reassign a deal and turn it back into a lead, and server render errors in PostHog
- **search**: show each deal's status in search results, plus two small UI fixes
- **leads**: converting a lead gives its deal, open tasks and contact to the person converting

## 2.49.1 - 2026-12-28

### Fixed

- **contacts**: keep the merged record's details when the survivor has none

## 2.49.0 - 2026-12-27

### Added

- **deals**: let a company hide the + Deal button in stage columns

## 2.48.2 - 2026-12-27

### Fixed

- **deals**: say when a bulk move or archive got no answer

## 2.48.1 - 2026-12-27

### Fixed

- **stats**: count the stage a deal was created in after it moves back
- **deals**: record bulk stage moves in the deal history

## 2.48.0 - 2026-12-26

### Added

- **deals**: change the owner of several deals at once

## 2.47.0 - 2026-12-26

### Added

- **setup**: guide the first admin through a new workspace

## 2.46.0 - 2026-12-25

### Added

- **scheduler**: let a booking link ask invitees for an emailed code
- **scheduler**: add a company switch that turns the meeting scheduler off

### Fixed

- **scheduler**: count cancelled meetings toward the per-invitee booking cap

## 2.45.1 - 2026-12-25

### Fixed

- **activities**: keep activity lengths, merge organizations again, and other scheduler follow-ups

## 2.45.0 - 2026-12-25

### Added

- **settings**: add an Export data page

### Fixed

- **dates**: make the profile timezone the single source of truth

## 2.44.0 - 2026-12-25

### Added

- **email**: show synced emails on their deal or contact unless marked private

### Fixed

- **activities**: save Mark as done in the deal page activity editor

## 2.43.0 - 2026-12-25

### Added

- **scheduling**: readable booking addresses
- **scheduling**: meeting scheduler with Google Calendar

## 2.42.1 - 2026-12-24

### Security

- **docs**: move the docs site to domutils 4.1.2

## 2.42.0 - 2026-12-24

### Added

- **email**: rename, recolor and delete mail labels, and filter the inbox by any

## 2.41.0 - 2026-12-24

### Added

- **security**: run only the app's own scripts with a nonce-based policy
- **email**: limit which IMAP and SMTP hosts mailboxes can connect to

### Fixed

- **activities**: refuse video call text that would become a dead link
- **oauth**: keep token reuse from ending later sign-ins, and close a refresh race
- **activities**: let people paste a video call link and stop generating dead ones
- **auth**: guard logout and Gmail connect against cross-site requests
- **leads**: require the data.export permission to export leads
- **activities**: require the create permission for activities made over MCP
- **oauth**: revoke the token family when a refresh token is reused

## 2.40.2 - 2026-12-23

### Fixed

- **import**: map plain Email and Phone columns and keep unmapped address parts

## 2.40.1 - 2026-12-23

### Fixed

- **import**: keep values the CSV has no column for when updating contacts

## 2.40.0 - 2026-12-23

### Added

- **activities**: drag to reschedule and resize on the week calendar
- **api**: organizations resource with create, name lookup and update

### Fixed

- **activities**: move an activity's reminder when its due time changes

## 2.39.0 - 2026-12-23

### Added

- **contacts**: list a person's leads on the person page, and keep long content inside dialogs

### Fixed

- **activities**: say why an activity can't be edited, deleted or completed

## 2.38.2 - 2026-12-23

### Fixed

- **activities**: let the owner of a deal or contact complete activities on it

## 2.38.1 - 2026-12-22

No user-facing changes.

## 2.38.0 - 2026-12-22

### Added

- **api**: deals resource with pipelines, stages and lost reasons

### Fixed

- **deals**: log every won or lost change, and answer 400 for text and amounts the database cannot store

## 2.37.1 - 2026-12-21

### Fixed

- **api**: never save an API token whose secret was not shown

## 2.37.0 - 2026-12-21

### Added

- **api**: notes resource, bounded request bodies and create visibility in one transaction

## 2.36.0 - 2026-12-21

### Added

- **deals**: edit the person from the deal summary

### Fixed

- **entity-create**: keep the NEW badge inside the picker when its label is hidden

## 2.35.0 - 2026-12-21

### Added

- **notes**: @mention picker in notes and comments
- **contacts**: edit a person's organization from the person page

## 2.34.0 - 2026-12-21

### Added

- **notes**: notify newly mentioned users when a note is edited

## 2.33.2 - 2026-12-20

### Fixed

- **activities**: keep pasted activity notes readable in dark mode

## 2.33.1 - 2026-12-20

### Fixed

- **deals**: keep stage time on same-stage moves
- **deals**: keep the original close time when a deal's won or lost status is repeated

## 2.33.0 - 2026-12-19

### Added

- **api**: REST API v1 with API tokens, OpenAPI document and Swagger UI

## 2.32.2 - 2026-12-18

### Fixed

- **errors**: use ERROR_IDS constants and type ClientError.id as a registered ErrorId

## 2.32.1 - 2026-12-18

### Fixed

- **email**: surface a failed initial sync enqueue and bind team Reconnect to the same Google account

## 2.32.0 - 2026-12-18

### Added

- **email**: pause Gmail sync when Google still refuses it 72 hours after the last good sync

### Fixed

- **mcp**: require the contact.create permission to create persons and organizations
- **deals**: rot only after no done activity for the stage's rotting days

### Security

- bump semver past the 6.3.1 and 7.8.5 advisories

## 2.31.1 - 2026-12-15

### Fixed

- **deals**: explain archived-deal failures instead of a stale-edit or bare code message

## 2.31.0 - 2026-12-14

### Added

- **permissions**: permission-denied errors name the missing permission and point to the org admin

## 2.30.3 - 2026-12-14

### Fixed

- **email**: show a not-configured notice on the Email page and wrap the IMAP credentials in a form

## 2.30.2 - 2026-12-14

### Fixed

- **ui**: format the remaining client timestamps without a server/browser timezone mismatch

## 2.30.1 - 2026-12-14

### Fixed

- **ui**: format dates in the viewer's zone so server and browser render the same text
- **email**: back off a rate-limited Gmail account and record which limit it hit
- **jobs**: handle pg-boss error events so a failed poll cannot kill the worker

## 2.30.0 - 2026-12-14

### Added

- **email**: generic IMAP/SMTP two-way email sync behind a provider-neutral layer

## 2.29.0 - 2026-12-13

### Added

- **email**: link older threads when a person gains an email address

### Fixed

- **email**: rename the nav entry to Email and rework the mailbox rail into a tree
- **goals**: mark the booked value on a goal chart's first day
- **goals**: track monthly, quarterly and yearly goals by calendar period; default Performance to the current month

### Security

- clear 3 advisories (css-what@6.2.2 -> 8.1.0)

## 2.28.0 - 2026-12-07

### Added

- **release**: show the app version and commit in the account menu
- **import**: list Organizations before People in the import picker

## 2.27.1 - 2026-12-07

### Fixed

- **filters**: no horizontal scrollbar in the filter menus

## 2.27.0 - 2026-12-07

### Added

- **filters**: built-in filters and a 'me' owner value

### Fixed

- **email**: download attachments whose filename has non-Latin-1 characters

## 2.26.0 - 2026-12-07

### Added

- **notifications**: say what happened in notification emails

## 2.25.0 - 2026-12-07

### Added

- **deals**: optional workspace rule requiring a preset lost reason

### Changed

- **tooling**: run the type-aware lint rules in oxlint and ESLint without type information

## 2.24.0 - 2026-12-06

### Added

- **import**: better automatic column matching for Pipedrive exports

## 2.23.0 - 2026-12-06

### Added

- **import**: offer to create a custom field from the Map columns step

### Security

- clear 1 advisory (minimatch@11.0.9 -> 11.0.10)

## 2.22.0 - 2026-12-06

### Added

- **import**: show the detected row count on the Map columns step
- **import**: go back from Preview to Map columns and revalidate
- **import**: grey out fields already mapped to another column

## 2.21.0 - 2026-12-04

### Added

- **import**: map separate Phone and Email columns for Persons, with editable labels

### Fixed

- **ui**: keep long Select lists inside the viewport so every option is reachable
- **import**: truncate long sample values in the Map columns step

### Security

- clear 1 advisory (dompurify@3.4.18 -> 3.5.1)

## 2.20.2 - 2026-12-03

### Security

- clear 13 advisories (ws 8.23.1, cross-spawn 7.1.2, websocket-driver 0.8.3, http-proxy-middleware 2.0.12, terser 5.51.4)

## 2.20.1 - 2026-12-03

### Fixed

- **import**: check label limits before commit and respect a hidden Label field

## 2.20.0 - 2026-12-03

No user-facing changes.

## 2.19.0 - 2026-11-30

### Added

- **x-dms**: show matched X conversations on deal pages

### Fixed

- **email**: let admins share email templates with the team

## 2.18.1 - 2026-11-28

### Fixed

- **oss**: harden the publish against secret and identity leaks

## 2.18.0 - 2026-11-26

### Added

- **auth**: login failure alert and opt-in gravatar avatars (OSS #36, #37)

## 2.17.1 - 2026-11-26

### Changed

- server render timing per page, soft-nav-aware web vitals, one-hop landing

### Security

- clear 3 advisories (glob@10.5.0 -> 14.0.6, minimatch@9.0.9 -> 11.x, uuid@8.3.2 -> 11.1.1)

## 2.17.0 - 2026-11-25

### Added

- **auth**: sign in with a generic OIDC provider alongside Google

## 2.16.1 - 2026-11-25

### Fixed

- **brevo**: render merge tags in campaign subjects instead of showing raw template syntax

## 2.16.0 - 2026-11-25

### Added

- **brevo**: show Brevo marketing campaigns in person, deal and lead history

### Security

- clear 6 docs-site advisories (tinypool@1.1.1 -> 2.2.0, serialize-javascript@6.0.2 -> 7.1.4, @swc/html@1.15.46 -> 1.16.22)

## 2.15.1 - 2026-11-24

### Fixed

- load the Vitest configs as ESM without a package module type (#19)

## 2.15.0 - 2026-11-24

No user-facing changes.

## 2.14.5 - 2026-11-23

### Fixed

- **files**: discover the bucket region when S3_REGION is unset

## 2.14.4 - 2026-11-23

### Fixed

- **tests**: make the suite pass on the public mirror and in any timezone (OSS #16)

## 2.14.3 - 2026-11-22

### Fixed

- **files**: destructure S3 credentials so the mirror's gitleaks gate passes

### Security

- clear 11 advisories, replace minio with the AWS S3 SDK

## 2.14.2 - 2026-11-22

No user-facing changes.

## 2.14.1 - 2026-11-22

### Fixed

- **currency**: render every money surface in the configured base currency

## 2.14.0 - 2026-11-22

### Added

- **realtime**: read the browser WebSocket URL at runtime (OSS #29)
- **dev**: containerized dev mode with hot reload and Adminer (OSS #15)

### Fixed

- **settings**: actually apply the BASE_CURRENCY setting (OSS #24)

### Security

- upgrade the app to pnpm 12.21.0 (OSS #20)

## 2.13.2 - 2026-11-19

### Changed

- **search**: store plain text in generated columns and prefilter custom fields by trigram index

## 2.13.1 - 2026-11-19

No user-facing changes.

## 2.13.0 - 2026-11-19

### Added

- **search**: find records through notes, emails, Intercom and other attached content

## 2.12.0 - 2026-11-19

### Fixed

- **storage**: sign presigned URLs for the browser endpoint and dial a separate server endpoint (OSS #8)

### Security

- clear 148 advisories across the app, site and docs-site lockfiles

## 2.11.6 - 2026-11-18

### Fixed

- surface activity save and lead convert failures instead of failing silently

## 2.11.5 - 2026-11-18

### Fixed

- **site**: stamp stars and release at publish so a refused GitHub call cannot blank the build

## 2.11.4 - 2026-11-18

### Added

- **site**: give the landing page the app's look and fix its weak spots

## 2.11.3 - 2026-11-18

### Fixed

- **site**: fetch GitHub facts with no-store so cached builds stop freezing the star count

## 2.11.2 - 2026-11-18

No user-facing changes.

## 2.11.1 - 2026-11-18

### Added

- **site**: add five comparison pages, per-page FAQs, WebP screenshots, and real sitemap dates

## 2.11.0 - 2026-11-18

### Added

- **observability**: emit menu_item_selected from the shared dropdown menu wrapper

### Fixed

- **entity-create**: show every Save failure inside the add deal, lead, person and org modals

## 2.10.1 - 2026-11-18

### Fixed

- pending states and idempotent repeats for activities, leads, data fields, add modals and lead export
- **email**: give inbox refresh, reader archive and draft delete real feedback states
- **deals**: show archived state on the deal page and make repeat closes no-ops
- **clipboard**: report copy failures and reset the Copied label

## 2.10.0 - 2026-11-18

### Added

- **mcp**: browse and search any mailbox the actor can use

### Fixed

- **dates**: canonicalize every legacy tz link and fall back when Postgres lacks a zone

## 2.9.1 - 2026-11-18

### Fixed

- **history**: show names instead of raw ids in changelog rows
- **email**: send agentic mail with the mailbox display name

## 2.9.0 - 2026-11-17

### Added

- **email**: connect a Cloudflare agentic inbox as a team mailbox

## 2.8.2 - 2026-11-17

### Fixed

- **email**: stop a deactivated member from blocking team mailbox member saves

## 2.8.1 - 2026-11-17

### Fixed

- **dates**: map legacy browser time zone names before they reach Postgres

## 2.8.0 - 2026-11-16

### Added

- **x-dms**: read and reply in end-to-end encrypted X conversations

## 2.7.0 - 2026-11-16

### Added

- **email**: search contacts by name and email in To, Cc and Bcc

### Fixed

- **email**: keep a forward in the original thread

## 2.6.1 - 2026-11-16

### Fixed

- **x-dms**: read the whole conversation list, since X does not sort it by activity

## 2.6.0 - 2026-11-13

### Added

- **x-dms**: X DMs in the team inbox

### Fixed

- **email**: offer a reconnect for a disconnected team mailbox

## 2.5.1 - 2026-11-13

### Changed

- **intercom**: fetch more conversations in parallel and end each sync run inside its time limit

## 2.5.0 - 2026-11-12

### Added

- **intercom**: show Intercom support conversations in person, deal and lead history

## 2.4.0 - 2026-11-12

### Added

- **dates**: add range presets to the from/to date pickers
- **email**: show an inbox-zero state when the mail inbox is cleared

## 2.3.0 - 2026-11-11

### Added

- **dashboard**: open the activities and won-deals lists from the scoreboard tiles

### Changed

- **email**: index messages by thread and attachments by message

### Fixed

- **goals**: ask for the person or team when a goal has none picked
- **inline-edit**: keep a disabled Save readable in the light theme
- **stats**: count only the picked person's share of a goal
- **stats**: scope the dashboard goals to the person picked

## 2.2.0 - 2026-11-11

### Added

- **email**: prefill the linked contact when adding a deal from a thread

### Fixed

- **email**: show a working state while a row archive is in flight

## 2.1.1 - 2026-11-10

### Fixed

- **nav**: put the inbox unread count at the right end of the row

## 2.1.0 - 2026-11-10

### Added

- **email**: team mailboxes

## 2.0.0 - 2026-11-04

### Added

- **storage**: replace MinIO with Garage

## 1.4.1 - 2026-11-02

### Added

- **site**: make the landing site easier for AI answer engines to cite

## 1.4.0 - 2026-10-30

### Added

- **import**: import Pipedrive leads

## 1.3.0 - 2026-10-30

### Added

- **import**: migrate from Pipedrive through the CSV importer

## 1.2.1 - 2026-10-24

### Fixed

- **stats**: leave deals won before their creation date out of the sales cycle

## 1.2.0 - 2026-10-02

### Added

- **pipelines**: move a stage's deals to another stage when deleting it
- **deals**: filter the board and list by deal status
- **stats**: pick any person, team, or everyone in the Performance owner filter
- **notes**: let users reply to a note with comments
- **nav**: link to the docs site from the sidebar

### Fixed

- **deals**: share the persisted board view with the pipeline list and archive
- **deals**: keep the board filter across a browser back-navigation
- **deals**: merge the current deal into the picked one and land there
- **deals**: search the whole pipeline in the merge picker
- **email**: resolve merge fields in a timeline email reply
- **email**: report a rejected draft autosave instead of leaving it unhandled

## 1.1.0 - 2026-09-09

### Added

- **board**: add an "Add new pipeline" entry to the pipeline dropdown
- **settings**: show the MCP server URL and connect steps under Connected apps
- **mcp**: add an archive_lead tool
- **activities**: open the list on the current user's activities due today
- **filters**: next and last activity date conditions with relative periods
- **lists**: custom-field columns in the leads, people, organizations and deals lists
- **activities**: prompt to schedule a follow-up after marking an activity done
- **notes**: render URLs and emails in notes as clickable links
- **deals**: create a new person from the participants dialog
- **leads**: custom fields on leads
- **prospects**: add the GetProspect people-search adapter
- **prospects**: find people at an organization, select, then reveal
- **deals**: bulk archive from the list selection toolbar
- **pipelines**: drag-reorder stages in the pipeline editor
- **identity**: assign a permission set from the users admin page
- **leads**: carry a converted lead's history onto the deal
- **ui**: interactive label selectors on lead, person, and org record surfaces
- **ui**: unify interactions and record detail surfaces
- **docs**: capture the 7 interaction screenshots and link Docs from the marketing nav
- **docs**: capture documentation screenshots from a clean seeded database
- **docs**: add Docusaurus documentation site for docs.warpdrivecrm.com
- **ws**: per-channel seq + channel-tagged event frames
- **site**: SEO/GEO optimization for the marketing landing page

### Changed

- **nav**: instant navigation - cache retention, optimistic drawer previews, prod measurement
- **realtime**: multiplex all channels over one shared tab socket
- **deal-workspace**: drop redundant board memos; trim workspace payload
- **inbox**: prefetch the thread server-side to seed the reader
- **client**: version localStorage keys; narrow PhaseWait effect dep
- **bundle**: code-split react-day-picker out of DatePicker
- **cache**: cache near-static defs + base currency per Db
- **context**: carry actor name+avatar, drop the per-page re-read
- **labels**: build label index once, not per row
- **lists**: bound large list render cost
- **db**: parallelize independent server-side reads

### Fixed

- **filters**: disable Save in the filter dialog while the save is in flight
- **mcp**: serve tools/list again by making the custom-field sort key JSON-Schema representable
- **email**: a template applied to a reply keeps the Re: subject
- **activities**: label deal, lead and calendar activity cards with the assignee, not the creator
- **activities**: label edit-composer link rows from the activity's own links
- **deals**: count the deal's contact as a participant, and let the sidebar switch them
- **activities**: follow-up prompt reuses the full activity composer
- **notes**: apply the markdown link boundary only inside an actual [label](target)
- **sidebar**: title record custom fields Details when there is no organization
- **prospects**: make a prospect apply say it worked, and stop it re-running a paid search
- **prospects**: Apollo people search moved to api_search, and reveal now uses the profile id
- **prospects**: keep reveal bookkeeping on the transaction's own connection
- **email**: thread replies, target the counterparty, and resolve merge fields in the composer
- **activities**: refresh the activities list when an activity is completed elsewhere
- **pipelines**: adopt partially applied stage ops so a retry does not duplicate them
- **deals**: retarget inline-edit optimistic patch to the live deal-list cache
- **deals**: parse bulkStageAction input at the boundary
- **email**: commit a typed recipient on blur so Send stops being dead
- **leads**: dismiss the lead drawer after delete; keep the deal Person panel visible
- **leads**: convert past a dead contact link and a stale default pipeline
- **email**: make the spam sweep runnable in the production image
- keep Gmail spam out of the Inbox, and unblock lead convert
- **ui**: make links look like links in the editor and in activity notes
- **email**: make toolbar links insertable and stop silent blank-name saves
- **labels**: make the catalog the real source of truth for applied labels
- **notifications**: stop deep links pointing at records that do not exist
- **ui**: replace the last two window.confirm calls with a shadcn dialog
- **oauth**: let the consent grant leave the origin past form-action
- entity-qualified import map labels, and dark: bound to the .dark class
- **security**: address codex review of the hardening branch
- **security**: harden the externally facing surface
- **settings**: serialize interface preference writes
- **settings**: address design system review
- **ui**: stop create-modal comboboxes opening their menu on mount
- **ui**: stop a nested Select from closing the modal it sits in
- **settings**: constrain the permission-set and visibility-group create forms
- **settings**: tidy the broken-looking Teams create-team form

## 1.0.0 - 2026-07-18

Initial public release.

