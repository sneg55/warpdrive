import type { SelectOption } from "@/components/ui/Select";
import { CURRENT_USER_FILTER_LABEL, CURRENT_USER_FILTER_VALUE } from "@/constants/currentUser";

export function withCurrentUserOption(options: readonly SelectOption[]): SelectOption[] {
  return [{ value: CURRENT_USER_FILTER_VALUE, label: CURRENT_USER_FILTER_LABEL }, ...options];
}
