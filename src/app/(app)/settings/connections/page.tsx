import type { ReactNode } from "react";
import { env } from "@/config/env";
import { STRINGS } from "@/constants/strings";
import { db } from "@/db/client";
import { ConnectionsSection } from "@/extensions/server/connections";
import { listApiTokensForUser } from "@/features/api/tokensRepo";
import { resolveMcpEndpoint } from "@/features/oauth/mcpEndpoint";
import { createContext } from "@/server/trpc/context";
import { createCaller } from "@/server/trpc/root";
import type { ConnectionsSectionProps } from "@/types/extensionUi";
import { SettingsHeading } from "../SettingsHeading";
import { SettingsPage } from "../SettingsSurface";
import { ApiTokensCard } from "./ApiTokensCard";
import { ConnectionsClient } from "./ConnectionsClient";
import { McpConnectCard } from "./McpConnectCard";

const S = STRINGS.settings;
const TOKEN_TIMEOUT_MS = 10_000;

export const metadata = { title: S.connectedApps };

export default async function ConnectionsPage({
  searchParams,
}: Pick<ConnectionsSectionProps, "searchParams">): Promise<ReactNode> {
  const ctx = await createContext();
  if (ctx.actor === null) return <p className="text-sm text-destructive">{S.requiresAuth}</p>;

  const connections = await createCaller(ctx).oauth.listConnections();
  const tokens = await listApiTokensForUser(
    db,
    ctx.actor.id,
    AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  );
  const mcpEndpoint = resolveMcpEndpoint({
    mcpEnabled: env.MCP_ENABLED,
    baseUrl: env.BASE_URL,
  });
  return (
    <SettingsPage>
      <SettingsHeading title={S.connectedApps} description={S.connectedAppsDescription} />
      {mcpEndpoint !== null ? <McpConnectCard endpointUrl={mcpEndpoint} /> : null}
      <ConnectionsSection actor={ctx.actor} searchParams={searchParams} />
      <ConnectionsClient
        connections={connections.map((row) => ({
          clientId: row.clientId,
          clientName: row.clientName,
          connectedAtIso: row.connectedAt?.toISOString() ?? null,
          lastUsedAtIso: row.lastUsedAt?.toISOString() ?? null,
        }))}
      />
      <ApiTokensCard
        tokens={tokens
          .filter((row) => row.revokedAt === null)
          .map((row) => ({
            id: row.id,
            name: row.name,
            scopes: row.scopes,
            createdAtIso: row.createdAt.toISOString(),
            lastUsedAtIso: row.lastUsedAt?.toISOString() ?? null,
          }))}
      />
    </SettingsPage>
  );
}
