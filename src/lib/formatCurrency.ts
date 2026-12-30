export function formatCurrency(
  value: string | number,
  currency: string,
  { keepCents = false }: { keepCents?: boolean } = {},
): string {
  const n = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(n)) return "";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    ...(keepCents && !Number.isInteger(n) ? {} : { maximumFractionDigits: 0 }),
  }).format(n);
}
