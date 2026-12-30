---
sidebar_position: 5
title: Extensions
description: "Add your own pages, tables, jobs and deal rules to Warpdrive without editing its core files, and keep taking new releases: every extension point, with a worked example."
---

# Extensions

Warpdrive's settings cover [custom fields](./administration/data-fields.md), pipelines,
labels and permissions. When you need more than that, such as your own tables, a page for
your team, or something that happens when a deal is won, write an extension.

An extension is code in your own copy of the repository. It connects to Warpdrive through
small files in `src/extensions/`. They ship empty, and new releases leave them alone, so your
changes stay out of the files that upstream edits. Extensions are compiled in. There is no
plugin store, and nothing is loaded while the app runs.

## Extension points

| File | What you can add |
| --- | --- |
| `client/navItems.ts` | Items in the main menu |
| `server/navBadges.tsx` | A count or marker next to a menu item |
| `client/settingsNav.ts` | Items in the settings menu, depending on what the user may do |
| `client/dealSidebar.tsx` | A section at the bottom of the deal sidebar |
| `client/personSidebar.tsx` | A section in the person sidebar |
| `client/leadActions.tsx` | Buttons on the lead page |
| `server/dashboard.tsx` | A section at the top of the dashboard |
| `server/connections.tsx` | A section on the connections settings page |
| `server/routers.ts` | tRPC routers, typed in the client like the built-in ones |
| `server/jobs.ts` | Background and scheduled jobs in the worker |
| `server/dealHooks.ts` | Rules for when a deal is won, changes owner or is merged |
| `server/env.ts` | Environment variables, checked at startup with the built-in ones |
| `server/googleCallbacks.ts` | Your own Google sign-in, through the existing callback address |
| `shared/errorIds.ts`, `shared/errorDetails.ts` | Error IDs that start with `E_EXT_`, with their user text |
| `shared/notificationKinds.ts` | Kinds of in-app notification |

Each file has a type that says what it accepts, so a mistake fails `pnpm typecheck`.

Pages need no extension point. Add a folder under `src/app/(app)/`, such as
`src/app/(app)/kickoffs/page.tsx`, and link to it from `client/navItems.ts`.

## Example: schedule a kickoff when a deal is won

This extension stores a kickoff date for every deal that is won and shows it in the deal
sidebar.

### 1. Add a table

```ts title="src/db/schema/kickoffs.ts"
import { date, pgTable, uuid } from "drizzle-orm/pg-core";
import { deals } from "./deals";

export const kickoffs = pgTable("kickoffs", {
  dealId: uuid("deal_id")
    .primaryKey()
    .references(() => deals.id, { onDelete: "cascade" }),
  dueOn: date("due_on").notNull(),
});
```

```ts title="src/db/schema/extension.ts"
export * from "./kickoffs";
```

Generate its migration:

```sh
pnpm db:generate:extension --name kickoffs
```

The migration goes to `drizzle-extension/`, which has its own history. It runs after the
built-in migrations, so you never have to renumber yours when you update.

### 2. React to the deal

```ts title="src/features/kickoffs/scheduleKickoff.ts"
import { sql } from "drizzle-orm";
import { kickoffs } from "@/db/schema/kickoffs";
import type { DealHooks } from "@/types/extensionDealHooks";
import { ok } from "@/types/result";

const DAYS_UNTIL_KICKOFF = 7;

export const scheduleKickoff: NonNullable<DealHooks["won"]> = async (tx, { deal, origin }) => {
  if (origin === "import") return ok(undefined);
  await tx
    .insert(kickoffs)
    .values({ dealId: deal.id, dueOn: sql`current_date + ${DAYS_UNTIL_KICKOFF}::int` })
    .onConflictDoNothing();
  return ok(undefined);
};
```

```ts title="src/extensions/server/dealHooks.ts"
import { scheduleKickoff } from "@/features/kickoffs/scheduleKickoff";
import type { DealHooks } from "@/types/extensionDealHooks";

export const dealHooks: DealHooks = { won: scheduleKickoff };
```

`won` runs in the same database transaction as the change, however the deal was won. If it
returns an error, the deal stays as it was. Use it for data that must match the deal.

For anything that can fail on its own, such as calling another service, use `afterWon`. It runs
once the change is saved, and a failure is logged without undoing the deal. It doesn't run for
imported deals.

### 3. Read it back

```ts title="src/features/kickoffs/router.ts"
import { eq } from "drizzle-orm";
import { z } from "zod";
import { kickoffs } from "@/db/schema/kickoffs";
import { canActorAccessParent } from "@/features/files/fileAuthz";
import { reasonDenied } from "@/features/permissions/denial";
import { trpcDenied } from "@/server/trpc/errorShape";
import { protectedProcedure, router } from "@/server/trpc/trpc";

export const kickoffsRouter = router({
  forDeal: protectedProcedure
    .input(z.object({ dealId: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const signal = AbortSignal.timeout(5_000);
      if (!(await canActorAccessParent(ctx.db, ctx.actor, "deal", input.dealId, signal))) {
        throw trpcDenied("NOT_FOUND", reasonDenied("linked_record"));
      }
      const [row] = await ctx.db.select().from(kickoffs).where(eq(kickoffs.dealId, input.dealId));
      return row ?? null;
    }),
});
```

```ts title="src/extensions/server/routers.ts"
import type { AnyRouter } from "@trpc/server";
import { kickoffsRouter } from "@/features/kickoffs/router";

export const extensionRouters = {
  kickoffs: kickoffsRouter,
} satisfies Record<string, AnyRouter>;
```

`protectedProcedure` only checks that someone is signed in. **Check access to the record
yourself**, as `canActorAccessParent` does here, or people could read data about deals that are
hidden from them.

### 4. Show it

```tsx title="src/extensions/client/dealSidebar.tsx"
"use client";
import { CollapsibleSection } from "@/features/deal-workspace/CollapsibleSection";
import { formatMediumDate } from "@/lib/formatDate";
import { trpc } from "@/lib/trpc-client";
import type { DealSidebarSectionProps, ExtensionSection } from "@/types/extensionUi";

export const DealSidebarSection: ExtensionSection<DealSidebarSectionProps> = ({ workspace }) => {
  const kickoff = trpc.kickoffs.forDeal.useQuery({ dealId: workspace.deal.id }).data;
  if (kickoff === undefined || kickoff === null) return null;
  return (
    <CollapsibleSection title="Kickoff" showFilter={false}>
      <p className="px-3 py-2 text-sm">Due {formatMediumDate(kickoff.dueOn)}</p>
    </CollapsibleSection>
  );
};
```

### 5. Test it

```ts title="src/features/kickoffs/kickoffs.test.ts"
import { expect, it } from "vitest";
import { kickoffs } from "@/db/schema/kickoffs";
import { withTestDb } from "@/db/testing";
import { markWon } from "@/features/deal-workspace/wonLost";
import { adminSession } from "@/features/deals/dealMove.test-helpers";
import { setupDeal } from "@/features/deals/dealUpdate.test-helpers";

it("schedules a kickoff when a deal is won", async () => {
  await withTestDb(async (db) => {
    const { u, deal } = await setupDeal(db);
    await markWon(db, adminSession(u.id), deal.id, new AbortController().signal);
    expect(await db.select().from(kickoffs)).toMatchObject([{ dealId: deal.id }]);
  });
});
```

`withTestDb` applies your migrations too, so this runs against a real Postgres with your table
in it. [Contributing](./contributing.md) explains how to run the tests.

## Rules to know

- **Keep server code in `server/`.** Files in `client/` and `shared/` reach the browser. A test
  fails if anything the browser loads imports from `src/extensions/server/`.
- **Use new router names.** If you reuse a built-in name, the built-in router wins. A test
  catches this too.
- **An environment variable without a default needs a placeholder** in the build step of the
  `Dockerfile`, next to the existing ones, because the build checks the variables as well.
- **Your copy needs its own image.** The public image doesn't contain your code. Build one from
  the `Dockerfile`, or run `docker compose up -d --build` as in [Installation](./setup.md).

## Take new releases

Add the public repository as a remote once, then merge each release:

```sh
git remote add upstream https://github.com/sneg55/warpdrive.git
git fetch upstream --tags
git merge v2.57.0
pnpm install
pnpm typecheck && pnpm test
```

Keep your features in their own folders under `src/features/`, and connect them only through
`src/extensions/`. You can still edit other files, but each one is a possible conflict in a later
release. If you need a connection point that doesn't exist, open an issue or a pull request in
the [public repository](https://github.com/sneg55/warpdrive).
