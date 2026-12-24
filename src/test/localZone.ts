export function localZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
