export const BULK_OWNER_DESCRIPTION =
  "Only the owner changes. You may lose sight of leads that only their owner can see. There is no undo, so changing them back is another owner change.";

export function bulkOwnerTitle(count: number, ownerName: string): string {
  const unit = count === 1 ? "lead" : "leads";
  return `Change the owner of ${count} ${unit} to ${ownerName}?`;
}
