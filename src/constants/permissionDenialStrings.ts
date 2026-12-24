import type { DenialReason } from "./denialReasons";
import type { PermissionFlagKey } from "./permissionFlags";

export const DENIED_TITLE = "You don't have permission";

export const DENIED_GENERIC_BODY = "You don't have permission to do this.";

export const ASK_ADMIN_TO_CHANGE_SET =
  "Check with your organization admin, who can change your permission set.";

export const FLAG_PHRASES: Record<PermissionFlagKey, string> = {
  "deal.create": "creating deals",
  "contact.create": "creating people and organizations",
  "activity.create": "creating activities",
  "bulk.edit": "moving several deals to another stage at once",
  "data.import": "importing data",
  "data.export": "exporting data",
  "filter.share": "sharing filters and templates with the team",
  "stats.viewOthers": "viewing other users' statistics",
  "pipeline.manage": "managing pipelines and stages",
  "metadata.manage": "managing custom fields",
  "goals.manage": "managing goals",
  "permissions.manage": "managing users and permission sets",
  "team.viewMembers": "viewing team members",
  "deal.edit_own": "editing deals you own",
  "deal.edit_any": "editing deals owned by other people",
  "deal.edit_team": "editing deals owned by people you manage",
  "deal.delete_own": "deleting deals you own",
  "deal.delete_any": "deleting deals owned by other people",
  "deal.changeOwner_own": "changing the owner of deals you own",
  "deal.changeOwner_any": "changing the owner of deals owned by other people",
  "deal.changeOwner_team": "changing the owner of deals owned by people you manage",
  "contact.edit_own": "editing people and organizations you own",
  "contact.edit_any": "editing people and organizations owned by other people",
  "contact.edit_team": "editing people and organizations owned by people you manage",
  "contact.delete_own": "deleting people and organizations you own",
  "contact.delete_any": "deleting people and organizations owned by other people",
  "contact.merge_own": "merging people and organizations you own",
  "contact.merge_any": "merging people and organizations owned by other people",
  "activity.edit_own": "editing activities you own",
  "activity.edit_any": "editing activities owned by other people",
  "activity.edit_team": "editing activities owned by people you manage",
  "activity.delete_own": "deleting activities you own",
  "activity.delete_any": "deleting activities owned by other people",
  "record.share_own": "sharing records you own",
  "record.share_any": "sharing records owned by other people",
};

export const REASON_TEXT: Record<DenialReason, string> = {
  admin_only: "Only admins can do this. Check with your organization admin.",
  pipeline_group:
    "This pipeline is limited to a visibility group you're not in. Check with your organization admin, who can add you to the group.",
  visibility_group_choice:
    "You can only set a deal's visibility to a group you belong to. Check with your organization admin, who can add you to the group.",
  mailbox_access:
    "You can't use this mailbox. Only its owner can, or for a team mailbox, its members.",
  mailbox_manager: "Only the mailbox owner can change its settings.",
  file_uploader: "Only the person who uploaded this file can finish the upload.",
  linked_record: "You can't see the record this belongs to. Ask its owner to share it with you.",
  activity_completer:
    "Only the person assigned to this activity, the owner of the deal or contact it belongs to, or an admin can mark it done or reopen it.",
};
