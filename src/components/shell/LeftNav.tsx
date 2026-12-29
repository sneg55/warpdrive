"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type React from "react";
import { useEffect, useState } from "react";
import { Tip } from "@/components/ui/tooltip";
import { NAV_PREF_COOKIE } from "@/constants/cookies";
import { DOCS_SITE_URL } from "@/constants/docs";
import { type CoreNavKey, NAV_ITEMS } from "@/constants/nav";
import { SETUP_STRINGS } from "@/constants/setupStrings";
import { STRINGS } from "@/constants/strings";
import { isOverlayOpen, isTypingTarget } from "@/features/shortcuts/shortcutTarget";
import { cn } from "@/lib/utils";
import type { NavBadges } from "@/types/extensionUi";
import {
  ActivitiesIcon,
  ContactsIcon,
  DashboardIcon,
  DocsIcon,
  ExtensionIcon,
  InboxIcon,
  LeadsIcon,
  PipelineIcon,
  SettingsIcon,
  SetupIcon,
} from "./NavIcons";

const ICONS: Record<CoreNavKey, typeof PipelineIcon> = {
  pipeline: PipelineIcon,
  leads: LeadsIcon,
  contacts: ContactsIcon,
  activities: ActivitiesIcon,
  inbox: InboxIcon,
  dashboard: DashboardIcon,
  settings: SettingsIcon,
};
const ITEMS = NAV_ITEMS.map((item) => {
  if ("icon" in item) return { ...item, icon: <ExtensionIcon icon={item.icon} /> };
  const Icon = ICONS[item.key];
  return { ...item, label: STRINGS.nav[item.key], icon: <Icon /> };
});
const EXPAND_AT_MIN_WIDTH = 1024;
function readPref(): boolean | null {
  try {
    for (const part of document.cookie.split(";")) {
      const [key, value] = part.trim().split("=");
      if (key === NAV_PREF_COOKIE) return value === "1" ? true : value === "0" ? false : null;
    }
    return null;
  } catch {
    return null;
  }
}
function writePref(expanded: boolean): void {
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: ""
    document.cookie = `${NAV_PREF_COOKIE}=${expanded ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    return;
  }
}
interface SetupProgress {
  done: number;
  total: number;
}
interface LeftNavProps {
  initialExpanded?: boolean;
  badges?: NavBadges;
  setupProgress?: SetupProgress | null;
}
export function LeftNav({
  initialExpanded = false,
  badges = {},
  setupProgress = null,
}: LeftNavProps = {}): React.ReactNode {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(initialExpanded);

  useEffect(() => {
    const pref = readPref();
    if (pref !== null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setExpanded(pref);
      return;
    }
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      setExpanded(true);
      return;
    }
    const mq = window.matchMedia(`(min-width: ${EXPAND_AT_MIN_WIDTH}px)`);
    const apply = (): void => {
      if (readPref() === null) setExpanded(mq.matches);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  function toggle(): void {
    setExpanded((prev) => {
      const next = !prev;
      writePref(next);
      return next;
    });
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== "[" && e.key !== "]") return;
      if (isTypingTarget(e.target) || isOverlayOpen(document)) return;
      e.preventDefault();
      const next = e.key === "[";
      writePref(next);
      setExpanded(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <nav
      aria-label="Primary"
      className={cn(
        "flex shrink-0 flex-col gap-1 bg-slate-900 py-3 text-slate-300 transition-[width]",
        expanded ? "w-56 items-stretch px-3" : "w-16 items-center",
      )}
    >
      {ITEMS.map((item) => {
        const active = pathname === item.section || pathname.startsWith(`${item.section}/`);
        const badge = badges[item.key];
        const el = (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            aria-label={expanded ? undefined : item.label}
            className={cn(
              "flex items-center rounded-lg transition-colors",
              expanded ? "h-10 gap-3 px-3" : "h-10 w-10 justify-center",
              active
                ? "bg-slate-700 text-white"
                : "text-slate-400 hover:bg-slate-800 hover:text-white",
            )}
          >
            <span className="relative">
              {item.icon}
              {badge !== undefined && !expanded ? (
                <span className="absolute -right-2 -top-2">{badge}</span>
              ) : null}
            </span>
            <span className={cn("text-sm font-medium", expanded ? "" : "sr-only")}>
              {item.label}
            </span>
            {badge !== undefined && expanded ? <span className="ml-auto">{badge}</span> : null}
          </Link>
        );
        return expanded ? (
          el
        ) : (
          <Tip key={item.href} label={item.label}>
            {el}
          </Tip>
        );
      })}

      {setupProgress !== null && (
        <SetupNavLink expanded={expanded} active={pathname === "/setup"} progress={setupProgress} />
      )}

      <DocsLink expanded={expanded} />

      <button
        type="button"
        onClick={toggle}
        aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
        aria-expanded={expanded}
        className={cn(
          "flex items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white",
          expanded ? "h-10 gap-3 px-3" : "h-10 w-10 justify-center",
        )}
      >
        <Chevron expanded={expanded} />
        {expanded && <span className="text-sm font-medium">Collapse</span>}
      </button>
    </nav>
  );
}

function SetupNavLink({
  expanded,
  active,
  progress,
}: {
  expanded: boolean;
  active: boolean;
  progress: SetupProgress;
}): React.ReactNode {
  const { done, total } = progress;
  const label = SETUP_STRINGS.navLabel;
  const name = `${label}, ${SETUP_STRINGS.progress(done, total)}`;
  const count = (
    <span
      aria-hidden="true"
      className="flex h-4 items-center justify-center rounded-full bg-slate-600 px-1 text-xs font-medium tabular-nums text-white"
    >
      {SETUP_STRINGS.navCount(done, total)}
    </span>
  );
  const el = (
    <Link
      href="/setup"
      aria-current={active ? "page" : undefined}
      aria-label={name}
      className={cn(
        "flex items-center rounded-lg transition-colors",
        expanded ? "h-10 gap-3 px-3" : "h-10 w-10 justify-center",
        active ? "bg-slate-700 text-white" : "text-slate-400 hover:bg-slate-800 hover:text-white",
      )}
    >
      <span className="relative">
        <SetupIcon />
        {expanded ? null : <span className="absolute -right-4 -top-3.5">{count}</span>}
      </span>
      {expanded && <span className="text-sm font-medium">{label}</span>}
      {expanded && <span className="ml-auto">{count}</span>}
    </Link>
  );
  return expanded ? el : <Tip label={name}>{el}</Tip>;
}

function DocsLink({ expanded }: { expanded: boolean }): React.ReactNode {
  const label = STRINGS.nav.docs;
  const el = (
    <a
      href={DOCS_SITE_URL}
      target="_blank"
      rel="noreferrer noopener"
      aria-label={expanded ? undefined : label}
      className={cn(
        "mt-auto flex items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white",
        expanded ? "h-10 gap-3 px-3" : "h-10 w-10 justify-center",
      )}
    >
      <DocsIcon />
      <span className={cn("text-sm font-medium", expanded ? "" : "sr-only")}>{label}</span>
    </a>
  );
  return expanded ? el : <Tip label={label}>{el}</Tip>;
}

function Chevron({ expanded }: { expanded: boolean }): React.ReactNode {
  const Glyph = expanded ? ChevronLeft : ChevronRight;
  return <Glyph aria-hidden="true" className="h-4 w-4" />;
}
