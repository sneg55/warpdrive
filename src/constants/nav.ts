import { extensionNavItems } from "@/extensions/client/navItems";
import type { ExtensionNavItem } from "@/types/extensionUi";

const RECORD_NAV_ITEMS = [
  { href: "/pipeline", key: "pipeline", section: "/pipeline" },
  { href: "/leads", key: "leads", section: "/leads" },
  { href: "/contacts/people", key: "contacts", section: "/contacts" },
  { href: "/activities", key: "activities", section: "/activities" },
  { href: "/inbox", key: "inbox", section: "/inbox" },
  { href: "/dashboard", key: "dashboard", section: "/dashboard" },
] as const;

const SETTINGS_NAV_ITEM = { href: "/settings", key: "settings", section: "/settings" } as const;

type CoreNavItem = (typeof RECORD_NAV_ITEMS)[number] | typeof SETTINGS_NAV_ITEM;

export type CoreNavKey = CoreNavItem["key"];

const ALL_NAV_ITEMS = [...RECORD_NAV_ITEMS, ...extensionNavItems, SETTINGS_NAV_ITEM] as const;

export type NavKey = (typeof ALL_NAV_ITEMS)[number]["key"];

type KeyedExtensionNavItem = Omit<ExtensionNavItem, "key"> & { key: NavKey };

export const NAV_ITEMS: readonly (CoreNavItem | KeyedExtensionNavItem)[] = ALL_NAV_ITEMS;
