import type { DenialReason } from "@/constants/denialReasons";
import type { PermissionFlagKey } from "@/constants/permissionFlags";

export type Denial =
  | { kind: "flag"; flag: PermissionFlagKey }
  | { kind: "reason"; reason: DenialReason };
