const PLAIN_NUMBER = /^(-?)(\d+)(\.\d+)?$/;
const THOUSANDS_BOUNDARY = /\B(?=(\d{3})+$)/g;
const ZERO_FRACTION = /^\.0+$/;

export function groupDigits(stored: string): string {
  const match = PLAIN_NUMBER.exec(stored);
  if (match === null) return stored;
  const [, sign = "", whole = "", fraction = ""] = match;
  const grouped = whole.replace(THOUSANDS_BOUNDARY, ",");
  return `${sign}${grouped}${ZERO_FRACTION.test(fraction) ? "" : fraction}`;
}
