function neutralizeFormula(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function escapeCsv(v: string): string {
  const safe = neutralizeFormula(v);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function unescapeFormula(v: string): string {
  return /^'[=+\-@]/.test(v) ? v.slice(1) : v;
}
