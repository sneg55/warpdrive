import { DatePicker } from "@/components/ui/DatePicker";
import { TimePicker } from "@/components/ui/TimePicker";
import { formatMediumDate } from "@/lib/formatDate";
import { type ControlProps, rangeVal } from "./render.widget-types";

const ENDS = [
  { key: "start", label: "Start" },
  { key: "end", label: "End" },
] as const;

export function RangeControl({
  def,
  value,
  onChange,
  inputType,
}: ControlProps & { inputType: "date" | "time" }) {
  const range = rangeVal(value);
  return (
    <fieldset className="m-0 space-y-2 border-0 p-0">
      <legend className="sr-only">{def.name}</legend>
      {ENDS.map(({ key, label }) => {
        const ariaLabel = `${def.name} ${key}`;
        const set = (next: string) => onChange({ ...range, [key]: next });
        return (
          <div key={key} className="flex flex-col items-start gap-1">
            <span className="text-xs font-medium text-muted-foreground">{label}</span>
            {inputType === "date" ? (
              <DatePicker
                ariaLabel={ariaLabel}
                value={range[key] === "" ? null : range[key]}
                onChange={(next) => set(next ?? "")}
                formatLabel={formatMediumDate}
              />
            ) : (
              <TimePicker ariaLabel={ariaLabel} value={range[key]} onChange={set} />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
