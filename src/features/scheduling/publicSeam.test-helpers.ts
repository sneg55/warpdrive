export const seam: { db: unknown; calendar: unknown } = { db: null, calendar: null };

export function dbModule() {
  return {
    get db() {
      return seam.db;
    },
  };
}

export function accessModule() {
  return {
    resolveCalendarVia: () => () => Promise.resolve({ ok: true, value: seam.calendar }),
  };
}
