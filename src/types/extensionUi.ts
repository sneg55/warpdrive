import type { LucideIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import type { NavKey } from "@/constants/nav";
import type { PersonDetail } from "@/features/contacts/personsRepo";
import type { DealWorkspace } from "@/features/deal-workspace/summaryRepo";
import type { LeadDetail } from "@/features/leads/leadRepo";
import type { HydratedActor } from "@/server/hydrateActor";

export interface ExtensionNavItem {
  key: string;
  href: string;
  section: string;
  label: string;
  icon: LucideIcon;
}

export interface SettingsNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface SettingsNavAccess {
  isAdmin: boolean;
  canManageCompany: boolean;
  canImport: boolean;
  canExport: boolean;
}

export type ExtensionSettingsNavItems = (access: SettingsNavAccess) => readonly SettingsNavItem[];

export interface DealSidebarSectionProps {
  workspace: DealWorkspace;
  baseCurrency: string;
}

export interface PersonSidebarSectionProps {
  person: PersonDetail;
  baseCurrency: string;
}

export interface LeadActionsProps {
  lead: LeadDetail;
  leaveForList: () => Promise<void>;
}

export type ExtensionSection<Props> = ComponentType<Props>;

export type NavBadges = Partial<Record<NavKey, ReactNode>>;

export type ExtensionNavBadges = (actor: HydratedActor) => NavBadges;

export interface ConnectionsSectionProps {
  actor: HydratedActor;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export interface DashboardHeaderSectionProps {
  actor: HydratedActor;
}
