import { zonedDayNumber } from "./zonedDay";

export function calendarDaysBetween(from: Date, to: Date, zone: string): number {
  return zonedDayNumber(to, zone) - zonedDayNumber(from, zone);
}
