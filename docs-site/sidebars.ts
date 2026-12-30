import type { SidebarsConfig } from "@docusaurus/plugin-content-docs";

// Information architecture for docs.warpdrivecrm.com.
// Administration is split out of Features deliberately: warpdrive has 15 settings
// routes and a real permissions model, so permission sets and visibility groups each
// carry enough behavior to earn their own page.
// Design: docs/superpowers/specs/2026-07-19-docs-site-docusaurus-design.md
const sidebars: SidebarsConfig = {
  docs: [
    "intro",
    "setup",
    "cloud",
    "architecture",
    "extensions",
    {
      type: "category",
      label: "Features",
      collapsed: false,
      items: [
        "features/pipeline",
        "features/deal-workspace",
        "features/leads",
        "features/contacts",
        "features/activities",
        "features/meeting-scheduler",
        "features/email",
        "features/team-mailboxes",
        "features/intercom",
        "features/x-dms",
        "features/enrichment",
        "features/import",
        "features/export",
        "features/dashboard",
        "features/notifications",
        "features/search",
        "features/saved-filters",
        "features/collaboration",
        "features/files",
        "features/keyboard-shortcuts",
        "features/mcp",
      ],
    },
    {
      type: "category",
      label: "Administration",
      collapsed: false,
      items: [
        "administration/users-and-teams",
        "administration/permission-sets",
        "administration/visibility-groups",
        "administration/company-settings",
        "administration/data-fields",
        "administration/email-sync",
        "administration/single-sign-on",
      ],
    },
    {
      type: "category",
      label: "Guides",
      collapsed: false,
      items: ["guides/migrating-from-pipedrive"],
    },
    {
      type: "category",
      label: "Operations",
      collapsed: false,
      items: ["operations/updating", "operations/kubernetes"],
    },
    "contributing",
  ],
};

export default sidebars;
