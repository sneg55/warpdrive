import type { ReactNode } from "react";
import { PERMISSION_FLAGS } from "@/constants/permissionFlags";
import { STRINGS } from "@/constants/strings";
import { listAllApiTokens } from "@/features/api/tokensRepo";
import { listPermissionSets } from "@/features/identity/permission-sets.service";
import { listUsers } from "@/features/identity/users.service";
import { createContext } from "@/server/trpc/context";
import { SettingsHeading } from "../SettingsHeading";
import { SettingsPage } from "../SettingsSurface";
import { AdminApiTokensCard } from "./AdminApiTokensCard";
import { UsersClient } from "./UsersClient";

export const metadata = { title: STRINGS.settings.users };

export default async function UsersPage(): Promise<ReactNode> {
  const { actor, db } = await createContext();
  if (actor === null || (actor.type !== "admin" && !actor.flags.has(PERMISSION_FLAGS.MANAGE))) {
    return <p className="text-sm text-destructive">{STRINGS.settings.requiresAdmin}</p>;
  }
  const viewerIsAdmin = actor.type === "admin";
  const signal = AbortSignal.timeout(5000);
  const [rows, sets, tokens] = await Promise.all([
    listUsers(db, signal),
    listPermissionSets(db, signal),
    viewerIsAdmin ? listAllApiTokens(db, signal) : Promise.resolve([]),
  ]);
  const serializable = rows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    isAdmin: u.isAdmin,
    isActive: u.isActive,
    invitedAt: u.invitedAt === null ? null : u.invitedAt.toISOString(),
    permissionSetId: u.permissionSetId,
  }));
  const setOptions = sets.map((ps) => ({ id: ps.id, name: ps.name }));
  const userNames = new Map(rows.map((u) => [u.id, u.name]));
  const tokenRows = tokens.map((t) => ({
    id: t.id,
    userId: t.userId,
    userName: userNames.get(t.userId) ?? t.userId,
    name: t.name,
    scopes: t.scopes,
    createdAtIso: t.createdAt.toISOString(),
    lastUsedAtIso: t.lastUsedAt?.toISOString() ?? null,
    revokedAtIso: t.revokedAt?.toISOString() ?? null,
  }));
  return (
    <SettingsPage>
      <SettingsHeading
        title={STRINGS.settings.users}
        description={STRINGS.settings.usersDescription}
      />
      <UsersClient rows={serializable} permissionSets={setOptions} viewerIsAdmin={viewerIsAdmin} />
      {viewerIsAdmin ? (
        <AdminApiTokensCard
          tokens={tokenRows}
          users={rows.filter((u) => u.isActive).map((u) => ({ id: u.id, name: u.name }))}
        />
      ) : null}
    </SettingsPage>
  );
}
