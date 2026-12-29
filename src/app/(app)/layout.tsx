import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ActionErrorProvider } from "@/components/shell/ActionErrorProvider";
import { CsrfRefresher } from "@/components/shell/CsrfRefresher";
import { LeftNav } from "@/components/shell/LeftNav";
import { ReconnectBanner } from "@/components/shell/ReconnectBanner";
import { TopBar } from "@/components/shell/TopBar";
import { Toaster } from "@/components/ui/sonner";
import { env } from "@/config/env";
import { NAV_PREF_COOKIE } from "@/constants/cookies";
import { NONCE_HEADER } from "@/constants/securityPolicy";
import { SETUP_STEPS } from "@/constants/setup";
import { db } from "@/db/client";
import { extensionNavBadges } from "@/extensions/server/navBadges";
import { FollowUpPromptProvider } from "@/features/activities/followUpAfterDone";
import { VideoCallLinkBaseProvider } from "@/features/activities/VideoCallLinkBaseProvider";
import { CSRF_COOKIE } from "@/features/auth/csrf";
import { BrevoEnabledProvider } from "@/features/brevo/BrevoEnabledProvider";
import { isBrevoEnabled } from "@/features/brevo/settings";
import { InboxNavBadge } from "@/features/email/InboxNavBadge";
import { InterfacePrefsProvider } from "@/features/identity/InterfacePrefsProvider";
import { interfacePrefsFromUi } from "@/features/identity/interfacePrefs";
import { getPreferencesForActor } from "@/features/identity/preferencesForActor";
import { IntercomEnabledProvider } from "@/features/intercom/IntercomEnabledProvider";
import { isIntercomEnabled } from "@/features/intercom/settings";
import { IdentifyUser } from "@/features/observability/IdentifyUser";
import { timed } from "@/features/observability/serverTiming";
import { RealtimeUrlProvider } from "@/features/realtime/RealtimeUrlProvider";
import { VersionBanner } from "@/features/release/ui/VersionBanner";
import { isSchedulerOn } from "@/features/scheduling/companySwitch";
import { SchedulerOnProvider } from "@/features/scheduling/ui/SchedulerOnProvider";
import { CommandPalette } from "@/features/search/ui/CommandPalette";
import { BaseCurrencyProvider } from "@/features/settings/BaseCurrencyProvider";
import { readBaseCurrency } from "@/features/settings/readBaseCurrency";
import { openSetupFor } from "@/features/setup/setupState";
import { GlobalShortcuts } from "@/features/shortcuts/GlobalShortcuts";
import { AppearanceScript } from "@/features/theme/AppearanceScript";
import { appearanceSeedScript, parseAppearance } from "@/features/theme/appearance";
import { isXDmsEnabled } from "@/features/x-dms/settings";
import { XDmsEnabledProvider } from "@/features/x-dms/XDmsEnabledProvider";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { createContext } from "@/server/trpc/context";

export default async function AppLayout({ children }: { children: ReactNode }): Promise<ReactNode> {
  const ctx = await timed("layout.session", () => createContext());
  if (ctx.actor === null) redirect("/login");
  const jar = await cookies();
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  const hasCsrf = jar.get(CSRF_COOKIE) !== undefined;
  const navExpanded = jar.get(NAV_PREF_COOKIE)?.value === "1";
  const actorId = ctx.actor.id;
  const [prefs, baseCurrency, schedulerOn, openSetup] = await timed("layout.prefs", () =>
    Promise.all([
      getPreferencesForActor(db, actorId),
      readBaseCurrency(db, AbortSignal.timeout(8000)),
      isSchedulerOn(db, AbortSignal.timeout(8000)),
      openSetupFor(db, ctx.actor, AbortSignal.timeout(8000)),
    ]),
  );
  return (
    <ActionErrorProvider>
      <IdentifyUser
        user={{
          id: ctx.actor.id,
          name: ctx.actor.name,
          email: ctx.actor.email,
          role: ctx.actor.type,
        }}
      />
      <AppearanceScript
        html={appearanceSeedScript(parseAppearance(prefs.ui.appearance))}
        nonce={nonce}
      />
      <RealtimeUrlProvider url={env.NEXT_PUBLIC_WS_URL}>
        <ViewerTimeZoneProvider value={prefs.timezone}>
          <InterfacePrefsProvider value={interfacePrefsFromUi(prefs.ui)}>
            <IntercomEnabledProvider enabled={isIntercomEnabled()}>
              <BrevoEnabledProvider enabled={isBrevoEnabled()}>
                <XDmsEnabledProvider enabled={isXDmsEnabled()}>
                  <BaseCurrencyProvider currency={baseCurrency}>
                    <VideoCallLinkBaseProvider base={env.VIDEO_CALL_LINK_BASE ?? null}>
                      <SchedulerOnProvider on={schedulerOn}>
                        <FollowUpPromptProvider>
                          <div data-density={prefs.density} className="flex h-screen flex-col">
                            <CsrfRefresher hasCsrf={hasCsrf} />
                            {ctx.actor.type === "admin" && <VersionBanner />}
                            <ReconnectBanner />
                            <TopBar
                              userId={ctx.actor.id}
                              userName={ctx.actor.name}
                              avatarUrl={ctx.actor.avatarUrl}
                              appearance={parseAppearance(prefs.ui.appearance)}
                            />
                            <div className="flex min-h-0 flex-1">
                              <LeftNav
                                initialExpanded={navExpanded}
                                badges={{
                                  ...extensionNavBadges(ctx.actor),
                                  inbox: <InboxNavBadge selfActorId={ctx.actor.id} />,
                                }}
                                setupProgress={
                                  openSetup === null
                                    ? null
                                    : { done: openSetup.done, total: SETUP_STEPS.length }
                                }
                              />
                              <main className="min-w-0 flex-1 overflow-auto bg-muted/70 p-6">
                                {children}
                              </main>
                            </div>
                            <CommandPalette />
                            <GlobalShortcuts />
                            <Toaster />
                          </div>
                        </FollowUpPromptProvider>
                      </SchedulerOnProvider>
                    </VideoCallLinkBaseProvider>
                  </BaseCurrencyProvider>
                </XDmsEnabledProvider>
              </BrevoEnabledProvider>
            </IntercomEnabledProvider>
          </InterfacePrefsProvider>
        </ViewerTimeZoneProvider>
      </RealtimeUrlProvider>
    </ActionErrorProvider>
  );
}
