import type { ComboboxOption } from "@/components/ui/Combobox";
import type { SelectOption } from "@/components/ui/Select";
import { EVERYONE_LABEL } from "@/constants/ownerFilter";

export const EVERYONE_OPTION: ComboboxOption = { value: "", label: EVERYONE_LABEL };

export const DONE_FILTER_OPTIONS: SelectOption[] = [
  { value: "open", label: "Open" },
  { value: "done", label: "Completed" },
  { value: "all", label: "All" },
];
