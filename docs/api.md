# Warpdrive HTTP API

Warpdrive exposes a JSON HTTP RESTful API under `/api/v1` for programs that hold a credential: website form handlers, sync jobs, reporting scripts. It is the fourth interface to the same data, next to the app itself (session cookie), CSV import (UI only), and the MCP server (OAuth, for AI agents). The design is deliberately minimal and loosely inspired by Pipedrive's API, but it uses Warpdrive's own shapes: UUID identifiers and labels referenced by name, never numeric ids.

## Authentication

Requests authenticate with an **API token**: a revocable credential that one user creates for their own use. An admin can also create a token for any user, which is how an integration user gets its credential: an integration user is an ordinary user whose email address no identity provider will ever issue, so nobody can sign in as them. There is no flag or special user kind behind this, it is a convention for attribution, and an admin mints the machine's token.

A token is presented in either of two headers:

```sh
curl -H "x-api-token: $WARPDRIVE_API_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"name":"Jane Doe","emails":[{"label":"work","value":"jane@example.com"}]}' \
     https://crm.example.com/api/v1/persons

curl -H "Authorization: Bearer $WARPDRIVE_API_TOKEN" \
     https://crm.example.com/api/v1/persons?email=jane@example.com
```

Properties of a token:

- **Format**: `wd_<tokenId>_<secret>`. The token id is a 12-character base32 string, public, and the lookup key. The secret is 32 random bytes in base64url. The `wd_` prefix lets secret scanners recognize the pattern.
- **Storage**: only the SHA-256 hash of the secret is stored, compared in constant time. The full token is displayed exactly once, at creation, and is never retrievable again.
- **Lifetime**: a token never expires. Disabling it is revocation, which is immediate and final; there is no un-revoke. Rotation means creating a new token and revoking the old one. Disabling the owning user disables their tokens.
- **Naming**: every token carries a required name, so the management list stays readable. There is no per-user limit on token count.
- **Scopes**: `read` and `write`, both granted by default, enforced per route: `GET` requires `read`, `POST`, `PUT` and `PATCH` require `write`.
- **Usage tracking**: `last_used_at` is updated at most once per minute per token, so the hot path stays one indexed lookup plus one conditional write.

A token acts as the user it is bound to: the same permissions, the same visibility groups, the same change log entries. The history shows that user as the actor, so point integrations at a dedicated integration user when machine actions should be attributable to the machine rather than to a person. Tokens are for server-side use only. The API sends no CORS response headers, so browser code on another origin can neither read an API response nor complete the preflight that a request carrying the token header requires: the browser blocks the request before it is sent, which keeps other websites from driving the API through a visitor's browser. That is a browser-enforced convenience, not the security boundary: CORS applies only to browsers, and a token visible in a public page can simply be copied and replayed from a server. There is no rate limiting; revocation is the kill switch, and abuse is observable through `last_used_at`.

## OpenAPI and Swagger UI

`GET /api/v1/openapi.json` serves the machine-readable, public contract for the API in [OpenAPI 3.1](https://openapis.org) format, from a static asset committed at `src/features/api/openapi.json`. It is generated from the same Zod schemas the routes validate with; the API-specific `sourceOrigin` default of `api` is composed only inside the generator, never in the shared schema.

After changing a route or one of those schemas, do not forget to refresh the OpenAPI JSON file with `pnpm openapi:generate`. A unit test recomputes the document in memory and compares it with the committed file, so `pnpm test` fails when the spec drifts from the code.

When in local development (either `pnpm dev` as per [quickstart](../README.md#quickstart-local-development) or `docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build` in the [fully dockerized set-up](deploy.md#local-development-against-this-stack)) open `http://localhost:3000/api/v1/docs` to access a same-origin [Swagger UI](https://swagger.io/open-source/swagger-ui/) where you can browse the API and try it out, after clicking **Authorize** and pasting an API token into the `x-api-token` scheme. Scripts outside Swagger UI may also send the same token as `Authorization: Bearer`.

## Endpoints

The API covers organizations, persons, leads, notes and deals. Organizations, persons, leads and notes together support the contact-form flow: create or look the organization up by name, look the person up by email, create the person when the array is empty, create the lead carrying the person's `id`, then attach the form message as a note on the person. Deals support automations such as moving a deal when an offer is sent and closing it when the ERP receives the order. Every endpoint validates input with the same schema and calls the same create action as the app UI and the corresponding MCP tool, so behavior cannot drift between surfaces. The full machine-readable contract is served at `GET /api/v1/openapi.json` (OpenAPI 3.1, public, generated from those same schemas).

### Organizations

Create and update call the same actions as the app UI and the MCP tools, except that an update here merges custom fields, while the MCP `update_organization` tool replaces them. Unlike persons, organizations also have an update endpoint, and their lookup is a name search rather than an exact key match, because organization names are not unique identifiers and callers usually hold only the name a visitor typed. The lookup exists only in this API.

An organization record holds `id`, `name`, `address`, `domain`, `industry`, `employeeCount`, `annualRevenue`, `linkedinUrl`, `ownerId`, `visibilityLevel`, `visibilityGroupId`, `visibleToUserIds`, `labels`, `customFields`, `createdAt` and `updatedAt`. `annualRevenue` is a decimal string both ways, such as `"5000000.00"`.

#### Create an organization

`POST /api/v1/organizations`

Creates an organization exactly as the app UI and the MCP `create_organization` tool do. The token's user is the owner.

Request body (JSON, `Content-Type: application/json` required):

```json
{
  "name": "Acme GmbH",
  "address": null,
  "labels": ["inbound"],
  "customFields": {}
}
```

All fields except `name` are optional and default as shown. `lat` and `lng` in the address must be given together or not at all, otherwise `400 E_CONTACT_002`. Custom field values follow the app's rules: unknown custom field keys are stripped, and an invalid value or an empty required important field answers `400 E_CF_003`. Any other field in the body answers `400 E_CONTACT_010`, including `domain`, `industry`, `linkedinUrl`, `employeeCount`, `annualRevenue` and `ownerId`, which only the update accepts. Duplicates are never rejected: dedupe is the caller's job, using the lookup below. Returns `201` with the created record, including its `id` (UUID).

#### Find organizations by name

`GET /api/v1/organizations?name=acme`

The query matches case-insensitively as a substring of the name; `%` and `_` are literal characters, not patterns. Returns `200` with an array ordered exact matches first, then names starting with the query, then all other substring matches, alphabetical within each tier. Optional `start` (default 0) and `limit` (default 100, max 500) paginate after the ordering, so page one always starts with the exact matches. A missing or empty `name`, an unknown parameter, an empty value, a parameter given twice, or bad pagination answers `400 E_API_005`; a parameter is never ignored. No match is `200` with `[]`, not an error. Only organizations visible to the token's user are returned.

The integration recipe differs from the persons flow: attach to the first returned record when it is an exact match, otherwise create, because the matches are merely similar names. A strict caller compares `record.name` with its query case-insensitively instead of relying on position.

#### Update an organization

`PATCH /api/v1/organizations/{id}`

```json
{ "domain": "acme.example", "industry": "manufacturing", "labels": ["inbound", "retail"] }
```

Every field is optional and only the fields sent are written: `name`, `address`, `domain`, `industry`, `linkedinUrl`, `employeeCount`, `annualRevenue`, `labels`, `customFields` and `ownerId`. Parallel requests that change different fields all persist. Any other field answers `400 E_CONTACT_008`. Returns `200` with the updated record.

- `address` and `labels` are replaced as a whole.
- `customFields` is merged by key: custom fields that are not sent keep their values, and `{}` changes nothing. An unknown or archived key, or an invalid value, answers `400 E_CF_003` and nothing is written. An empty string empties a text field; `null` is not accepted.
- `address`, `domain`, `industry`, `linkedinUrl`, `employeeCount` and `annualRevenue` are cleared with `null`.
- `employeeCount` is a whole number up to 2,147,483,647. `annualRevenue` is a string such as `"5000000"` or `"5000000.50"`, up to 999,999,999,999.99.
- `ownerId` transfers ownership. The bound user needs the owner-transfer capability; without it the field is silently ignored. An unknown or inactive target answers `404 E_USER_001`.

There is no version check: when two requests change the same field, the last write wins. An update that changes nothing still moves `updatedAt`. Missing, deleted, and invisible organizations all answer the same `404 E_CONTACT_001`; without the edit capability the answer is `403` (`E_PERM_*`).

### Persons

#### Create a person

`POST /api/v1/persons`

Creates a person exactly as the app UI and the MCP `create_person` tool do. The token's user is the creator.

Request body (JSON, `Content-Type: application/json` required):

```json
{
  "name": "Jane Doe",
  "firstName": "Jane",
  "lastName": "Doe",
  "emails": [{ "label": "work", "value": "jane@example.com" }],
  "phones": [{ "label": "mobile", "value": "+123456789" }],
  "orgId": null,
  "labels": ["inbound"],
  "customFields": {}
}
```

All fields except `name` are optional and default as shown. Returns `201` with the created person record, including its `id` (UUID).

#### Find persons by email

`GET /api/v1/persons?email=jane@example.com`

Returns `200` with a JSON array of person records matching the address. Matching is case-insensitive and ignores surrounding whitespace: the lookup lowercases and trims the address, the same normalization applied to stored person emails, so `Jane@Example.com` finds `jane@example.com`, and leading or trailing spaces are ignored. The response is an array because a person can hold several emails and several persons can share one address; no match is `200` with `[]`, not an error. This is the dedupe step of the form flow: search first, create the person only when the array is empty, then create the lead with the returned `id` as `personId`.

### Leads

#### Create a lead

`POST /api/v1/leads`

Creates a lead exactly as the app UI and the MCP `create_lead` tool do, typically carrying the person found or created above as `personId`.

Request body (JSON, `Content-Type: application/json` required):

```json
{
  "title": "Contact form: Jane Doe",
  "personId": "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21",
  "value": null,
  "orgId": null,
  "expectedCloseDate": null,
  "labels": ["inbound"],
  "sourceOrigin": "contact_form",
  "customFields": {}
}
```

Only `title` is required. Three points worth knowing:

- `sourceOrigin` defaults to `api` on this endpoint when omitted, where the app itself defaults to `manually_created`, so leads arriving through the API are distinguishable in the inbox. Send your own value, such as `contact_form`, to be more specific.
- The bound user needs the lead-creation capability; a token bound to a user without it gets `403`.
- A `personId` or `orgId` you pass must reference a record visible to the bound user, or the request fails before anything is written.
- An `ownerId` you pass must be an existing user's id (the bound user needs the owner-transfer capability, or the field is ignored); omit it to own the lead as the token's user. A `visibilityGroupId` you pass must be one of the bound user's groups. Omit optional fields rather than sending placeholder values.

Returns `201` with the created lead record. In the rare case where the created lead is not visible to the bound user (a restrictive default visibility combined with an owner other than the bound user), the response is `201` with `{ "created": true }` and no record, matching what the MCP tool returns in the same situation.

### Notes

Notes are free-text records attached to exactly one parent (`personId`, `dealId`, `orgId` or `leadId`). Bodies are plain text: the API stores what it receives without sanitizing, and the app renders bodies as text, so HTML tags show up literally. The author is always the token's user; `createdAt` and `updatedAt` are server-set. Notes understand `@mentions`: the same resolution the UI uses runs on create and update, so a mentioned user is notified once per note.

#### List notes on a parent

`GET /api/v1/notes?personId=<uuid>`

Exactly one of `personId`, `dealId`, `orgId`, `leadId` is required; passing none or several returns `400 E_API_005`. Optional `start` (default 0) and `limit` (default 100, max 500) paginate. Returns `200` with an array of note records, pinned notes first, then newest first. The parent must be visible to the token's user, or the request fails with the same visibility error the write paths return.

#### Read one note

`GET /api/v1/notes/{id}`

Returns `200` with the note record. A missing, deleted, or invisible note all answer the same `404 E_NOTE_001`, so a token cannot probe for note ids.

#### Create a note

`POST /api/v1/notes`

```json
{
  "personId": "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21",
  "body": "Contact form\nemail: jane@example.com\npage: https://simevo.com/partner/\nmessage: Please contact me.",
  "pinned": false
}
```

Exactly one parent field is required. `body` is required, 1 to 50,000 characters of plain text. `pinned` is optional and defaults to `false`; pinned notes sort first in lists. The parent must be visible to the token's user, or the request fails before anything is written. Returns `201` with the created note record. Mentions in the body notify the mentioned users exactly as they do in the UI.

#### Update a note

`PUT /api/v1/notes/{id}`

```json
{ "body": "Corrected text", "pinned": true }
```

`body` follows the same rules as on create. `pinned` is an ordinary field written in the same update; omitting it leaves the pin unchanged. The parent cannot be changed: sending `personId`, `dealId`, `orgId`, or `leadId` returns `400 E_NOTE_002`. Returns `200` with the updated record; an update that changes nothing still bumps `updatedAt`. An edit notifies only users newly mentioned by it. Missing, deleted, and invisible notes answer the same `404 E_NOTE_001` as the read.

There is no delete operation for notes; notes deleted in the app disappear from every read.

### Deals

A deal record holds `id`, `title`, `value`, `status` (`open`, `won` or `lost`), `pipelineId`, `stageId`, `personId`, `orgId`, `ownerId`, `expectedCloseDate`, `wonTime`, `lostTime`, `lostReasonId`, `lostReason`, `customFields`, `archivedAt`, `createdAt` and `updatedAt`. `value` is sent as a number up to 999,999,999,999.99 and returned as a decimal string, such as `"11850.00"`. There is no currency field.

#### List pipelines and stages

`GET /api/v1/pipelines` returns `200` with the active pipelines the token's user can see: `[{ "id", "name" }]`.

`GET /api/v1/pipelines/{id}/stages` returns `200` with the stages in board order: `[{ "id", "name", "position" }]`. An unknown, archived or invisible pipeline answers `404 E_PIPELINE_001`.

#### List lost reasons

`GET /api/v1/lost-reasons` returns `200` with the active lost reasons and one workspace-wide flag:

```json
{
  "requiresLostReason": true,
  "lostReasons": [{ "id": "5a1f7c2e-3b64-4c0d-8f1e-9d2b6a7c4e10", "name": "Price" }]
}
```

#### List deals

`GET /api/v1/deals?status=open&customFields.odoo_order_id=SO-2026-00417`

Returns `200` with an array of deals, newest first. Archived deals are left out, as in the app's lists; reading one by id still works. Every parameter is optional, and filters combine with AND:

- `personId`, `orgId`: UUIDs.
- `status`: `open`, `won` or `lost`. Without it, deals of every status are returned.
- `customFields.<key>`: an exact, case-sensitive match on an active custom field of type text. The key is generated from the field name in lowercase with underscores, so "Odoo order ID" becomes `odoo_order_id`. The prefix keeps a field named "Status" apart from the `status` parameter.
- `start` (default 0) and `limit` (default 100, max 500).

A filter is never ignored. An unknown parameter, an unknown or archived custom field, a field of another type, an empty value, or a parameter given twice answers `400 E_API_005`. Several deals may share one order number, and all of them are returned.

#### Read one deal

`GET /api/v1/deals/{id}`

Returns `200` with the deal. A missing, deleted, or invisible deal answers `404 E_DEAL_001`.

#### Create a deal

`POST /api/v1/deals`

```json
{
  "title": "Acme retrofit",
  "pipelineId": "3f0c7d7e-6f1a-4a51-9d52-0b8f2a1c9e10",
  "stageId": "7d4b2a9e-1c3f-4e8a-8b7d-2f6e5a4c3b21",
  "personId": "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21",
  "orgId": null,
  "value": 12000,
  "expectedCloseDate": "2027-01-31",
  "customFields": { "odoo_order_id": "SO-2026-00417" }
}
```

`title`, `pipelineId` and `stageId` are required, and the stage must belong to the pipeline (`400 E_DEAL_003`). The deal starts `open` and belongs to the token's user. Custom fields marked required or important in the app are required here too, and an unknown custom field key answers `400 E_CF_003`. Returns `201` with the created deal, or `{ "created": true }` when the token's user cannot see it.

#### Update, move or close a deal

`PATCH /api/v1/deals/{id}`

```json
{
  "stageId": "a1e2c3d4-0000-4000-8000-000000000001",
  "status": "won",
  "value": 11850,
  "customFields": { "odoo_order_id": "SO-2026-00417" }
}
```

Only the fields sent are changed: `title`, `value`, `expectedCloseDate`, `personId`, `orgId`, `stageId`, `pipelineId`, `status`, `lostReasonId`, `lostReasonName`, `lostReason` and `customFields`. Custom fields that are not sent keep their values. The request is all or nothing: when any part is refused, nothing is written. There is no version check, so the last write wins. Returns `200` with the updated deal.

- `stageId` must belong to the deal's own pipeline (`400 E_DEAL_003`), unless `pipelineId` names another one. The deal goes to the bottom of the new stage. Sending the current stage leaves the card and its time in stage alone.
- `pipelineId` moves the deal to another pipeline. It needs a `stageId` of that pipeline in the same request (`400 E_DEAL_022` without one, `400 E_DEAL_003` when the stage belongs elsewhere). An unknown, archived or invisible pipeline answers `404 E_PIPELINE_001`.
- `status` moves an open deal to `won` or `lost`. Repeating the current status is safe and keeps the original close time, so a retry with the same body only refreshes `updatedAt`. Switching between `won` and `lost`, or going back to `open`, answers `409 E_DEAL_021`.
- `lostReasonId` or `lostReasonName` picks an active lost reason, and `lostReason` is a free-text comment. They are only accepted together with `status` `lost`. A missing reason answers `400 E_DEAL_018` when the workspace requires one, and an unknown reason answers `400 E_DEAL_005`.

Followers and the won or lost audience are notified as they are in the app. A retry that changes nothing notifies nobody.

Not covered: archiving, deleting, labels, participants, products, and changing the owner.

## Errors

Every failure returns a JSON body in one shape, carrying a stable error id and a matching HTTP status:

```json
{ "ok": false, "error": { "id": "E_API_001", "message": "API token is required" } }
```

| Status | Meaning | Error ids |
| --- | --- | --- |
| 400 | Request body or query invalid | the input-validation id of the target entity, e.g. `E_CONTACT_010` or `E_LEAD_010`, and `E_CONTACT_008` for an organization update; invalid custom field values are `E_CF_003`; a broken address coordinate pair is `E_CONTACT_002`; malformed JSON body is `E_API_006`; a NUL character in any text of the body is `E_API_013`; missing or invalid query parameter is `E_API_005` |
| 413 | Request body is over 1 MiB (1,048,576 bytes) | `E_API_012` |
| 415 | Request `Content-Type` is not `application/json` | `E_API_004` |
| 401 | Token missing, unknown, or malformed | `E_API_001` |
| 401 | Token revoked, or its user disabled | `E_API_002` |
| 403 | Token lacks the route's scope | `E_API_003` |
| 403 | The bound user may not perform the action | `E_PERM_*` |
| 404 | Record does not exist or is not visible to the bound user | the entity's not-found id, e.g. `E_CONTACT_001` for a person or an organization, `E_DEAL_001` for a deal, `E_NOTE_001` for a note in any state, `E_USER_001` for an owner |
| 400 | Note input invalid | `E_NOTE_002` |
| 400 | Deal input invalid | `E_DEAL_022`; a stage outside the pipeline is `E_DEAL_003`, an unknown lost reason `E_DEAL_005`, a missing required one `E_DEAL_018` |
| 404 | Pipeline does not exist or is not visible to the bound user | `E_PIPELINE_001` |
| 409 | A closed deal cannot be reopened or switched to the other outcome | `E_DEAL_021` |

Not-visible resources answer `404`, never `403`, so the API does not leak the existence of records outside the caller's visibility.

## Token management

Users manage their own tokens on the Settings, Connections page, in an "API tokens" card below the connected MCP clients. The two lists sit on one page because both answer the same question, what can act as this user, and their rows look alike: name, created, last used, and a revoke button. Creating a token asks for a name and the scopes, then displays the secret exactly once in a dialog. Admins additionally see every token in the workspace and can create or revoke tokens for any user from Settings, under "Users", which is how an integration user gets its first token.

## Storage and request path

Tokens live in one table, `api_tokens`: `id` (UUID), `token_id` (public, unique), `secret_hash`, `user_id`, `name`, `scopes`, `last_used_at`, `revoked_at`, `created_by`, `created_at`. Revoked rows are kept, not deleted, so the audit trail survives.

Each request resolves the token by its public id, compares the secret hash in constant time, hydrates the bound user, and builds the same request context the rest of the app uses, then calls the feature action directly. There is no separate API logic layer to drift out of sync.

## What is deliberately not implemented

- **No version check on updates.** Organizations, notes and deals can be updated, and persons and leads cannot yet. An update does not take the optimistic-concurrency timestamp the UI sends: the last write wins.
- **No deletes.** None of the planned integrations needs one.
- **No rate limiting, no CORS.** The API sends no CORS response headers, so browser code on another origin can neither read responses nor pass the preflight a request with the token header needs. Tokens are server-side credentials; revocation and `last_used_at` are the controls.
- **No second authentication surface for MCP.** The MCP server keeps its own OAuth flow; API tokens are accepted only under `/api/v1`.
