import type { Metadata } from "next";
import { headers } from "next/headers";
import { cache } from "react";
import type { AppError } from "@/constants/errorIds";
import { db } from "@/db/client";
import type { SchedulingLink } from "@/db/schema/scheduling";
import { causeOf } from "@/lib/causeOf";
import { checkRateLimit } from "@/server/rateLimitGuard";
import type { Result } from "@/types/result";
import { isPublicToken } from "./bookingAddress";
import { loadManagedBooking } from "./managedBooking";
import { REQUEST_TIMEOUT_MS } from "./publicHttp";
import { loadPublicLink } from "./publicLink";
import {
  type PublicBookingView,
  type PublicLinkView,
  publicBookingView,
  publicLinkView,
} from "./publicView";
import { bookableWindow, slotRuleOf } from "./slots";
import { PUBLIC_STRINGS } from "./ui/public/strings";

interface PageProps<View> {
  token: string;
  view: View;
  window: { start: string; end: string };
}

type LoadedPage<View> =
  | { state: "ready"; props: PageProps<View> }
  | { state: "unavailable" | "limited" };

function windowOf(link: SchedulingLink, now: Date): PageProps<never>["window"] {
  const open = bookableWindow(slotRuleOf(link), now);
  const { start, end } = open ?? { start: now, end: new Date(now.getTime() + 1) };
  return { start: start.toISOString(), end: end.toISOString() };
}

async function loadPage<Found, View>(
  token: string,
  load: (signal: AbortSignal) => Promise<Result<Found, AppError>>,
  show: (found: Found, now: Date) => Omit<PageProps<View>, "token">,
): Promise<LoadedPage<View>> {
  const visitor = await headers();
  if (!checkRateLimit("bookingSlotsIp", visitor).allowed) return { state: "limited" };
  if (!isPublicToken(token)) return { state: "unavailable" };
  try {
    const found = await load(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
    if (!found.ok) return { state: "unavailable" };
    return { state: "ready", props: { token, ...show(found.value, new Date()) } };
  } catch (error) {
    console.error("public booking page failed", { cause: causeOf(error) });
    return { state: "unavailable" };
  }
}

export const loadBookingPage = cache(
  (token: string): Promise<LoadedPage<PublicLinkView>> =>
    loadPage(
      token,
      (signal) => loadPublicLink(db, token, signal),
      (found, now) => ({ view: publicLinkView(found), window: windowOf(found.link, now) }),
    ),
);

export const loadManagePage = cache(
  (token: string): Promise<LoadedPage<PublicBookingView>> =>
    loadPage(
      token,
      (signal) => loadManagedBooking(db, token, signal),
      (found, now) => ({ view: publicBookingView(found, now), window: windowOf(found.link, now) }),
    ),
);

export function publicPageMetadata(page: LoadedPage<PublicLinkView | PublicBookingView>): Metadata {
  if (page.state !== "ready") return { title: { absolute: PUBLIC_STRINGS.untitled } };
  const { meetingName, hostName } = page.props.view;
  return { title: { absolute: PUBLIC_STRINGS.pageTitle(meetingName, hostName) } };
}
