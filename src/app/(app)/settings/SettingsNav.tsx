"use client";
import {
  Bell,
  Building2,
  Download,
  Eye,
  Mail,
  MailCheck,
  Plug,
  ShieldCheck,
  Sparkles,
  Table2,
  Target,
  Upload,
  User,
  Users,
  UsersRound,
} from "lucide-react";
import { usePathname } from "next/navigation";
import type React from "react";
import { SecondaryNavLink } from "@/components/navigation/SecondaryNavLink";
import { ENRICHMENT_STRINGS } from "@/constants/enrichmentStrings";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";
import { STRINGS } from "@/constants/strings";
import { extensionSettingsNavItems } from "@/extensions/client/settingsNav";
import type { SettingsNavAccess, SettingsNavItem } from "@/types/extensionUi";

interface NavSection {
  title: string;
  items: SettingsNavItem[];
}

const MY_ACCOUNT: NavSection = {
  title: STRINGS.settings.myAccount,
  items: [
    { href: "/settings/profile", label: STRINGS.settings.profile, icon: User },
    { href: "/settings/notifications", label: STRINGS.settings.notifications, icon: Bell },
    { href: "/settings/email-sync", label: STRINGS.settings.emailSync, icon: MailCheck },
    { href: "/settings/email", label: STRINGS.settings.emailTemplates, icon: Mail },
    { href: "/settings/connections", label: STRINGS.settings.connectedApps, icon: Plug },
  ],
};

const COMPANY: NavSection = {
  title: STRINGS.settings.companyOverview,
  items: [
    { href: "/settings/company", label: STRINGS.settings.companySettings, icon: Building2 },
    { href: "/settings/users", label: STRINGS.settings.users, icon: Users },
    { href: "/settings/teams", label: STRINGS.settings.teams, icon: UsersRound },
    { href: "/settings/goals", label: SETTINGS_STRINGS.goals, icon: Target },
    {
      href: "/settings/permission-sets",
      label: STRINGS.settings.permissionSets,
      icon: ShieldCheck,
    },
    { href: "/settings/visibility-groups", label: STRINGS.settings.visibilityGroups, icon: Eye },
    { href: "/settings/fields", label: STRINGS.settings.dataFields, icon: Table2 },
  ],
};

const ENRICHMENT_ITEM: SettingsNavItem = {
  href: "/settings/enrichment",
  label: ENRICHMENT_STRINGS.nav,
  icon: Sparkles,
};

export function SettingsNav(access: SettingsNavAccess): React.ReactNode {
  const { isAdmin, canManageCompany, canImport, canExport } = access;
  const pathname = usePathname();
  const importItem: SettingsNavItem = {
    href: "/settings/import",
    label: STRINGS.settings.importData,
    icon: Download,
  };
  const exportItem: SettingsNavItem = {
    href: "/settings/export",
    label: STRINGS.settings.exportData,
    icon: Upload,
  };
  const trailingItems = [
    ...extensionSettingsNavItems(access),
    ...(canImport ? [importItem] : []),
    ...(canExport ? [exportItem] : []),
  ];
  const companyItems = [
    ...COMPANY.items,
    ...(isAdmin
      ? [ENRICHMENT_ITEM, { href: "/settings/team-mailboxes", label: "Team mailboxes", icon: Mail }]
      : []),
    ...trailingItems,
  ];
  const sections = canManageCompany
    ? [MY_ACCOUNT, { title: COMPANY.title, items: companyItems }]
    : trailingItems.length > 0
      ? [MY_ACCOUNT, { title: COMPANY.title, items: trailingItems }]
      : [MY_ACCOUNT];

  return (
    <nav aria-label="Settings sections" className="w-56 shrink-0 space-y-4">
      {sections.map((section) => (
        <div key={section.title}>
          <p className="mb-1 px-2 text-[13px] font-semibold uppercase text-muted-foreground">
            {section.title}
          </p>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <SecondaryNavLink
                    href={item.href}
                    label={item.label}
                    icon={Icon}
                    active={active}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
