import type { Metadata } from "next";
import { HOME_PAGE, type SitePage } from "./sitePages";
import { STRINGS } from "./strings";

export const SITE_URL = "https://warpdrivecrm.com";

// Google Analytics 4 measurement ID for the marketing site. Loaded via next/script in the root
// layout. Public by design (it ships in the client bundle), so it lives here, not in env.
export const GA_MEASUREMENT_ID = "G-WN9BMJ5QD6";

export const AHREFS_ANALYTICS_KEY = "aD9VD8YqPwtacLzWcunl9g";

const SOCIAL_CARD = { url: "/opengraph-image", width: 1200, height: 630, type: "image/png" };

export function pageUrl(path: string): string {
  return path === "/" ? SITE_URL : `${SITE_URL}${path}`;
}

export function pageMetadata(page: SitePage): Metadata {
  const isHome = page.path === "/";
  const url = pageUrl(page.path);
  return {
    metadataBase: new URL(SITE_URL),
    title: page.title,
    description: page.description,
    applicationName: STRINGS.app.name,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      siteName: STRINGS.app.name,
      title: page.title,
      description: page.description,
      ...(isHome ? {} : { images: [SOCIAL_CARD] }),
    },
    twitter: {
      card: "summary_large_image",
      title: page.title,
      description: page.description,
    },
  };
}

export const metadata: Metadata = pageMetadata(HOME_PAGE);
