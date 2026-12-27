import { anyVariant, ownVariant, teamVariant } from "@/features/permissions/actions-meta";

const CHANGE_OWNER_FLAGS = [
  ownVariant("deal.changeOwner"),
  teamVariant("deal.changeOwner"),
  anyVariant("deal.changeOwner"),
];

export function mayChangeSomeDealOwner(actor: {
  type: string;
  flags: ReadonlySet<string>;
}): boolean {
  return actor.type === "admin" || CHANGE_OWNER_FLAGS.some((flag) => actor.flags.has(flag));
}
