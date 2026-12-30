import { vi } from "vitest";

export function useGermanBrowserLocale(): void {
  const Real = Intl.NumberFormat;
  vi.spyOn(Intl, "NumberFormat").mockImplementation(function germanByDefault(
    locales?: Intl.LocalesArgument,
    options?: Intl.NumberFormatOptions,
  ) {
    return new Real(locales ?? "de-DE", options);
  });
}
