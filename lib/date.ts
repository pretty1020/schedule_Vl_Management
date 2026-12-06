/** Parse a YYYY-MM-DD calendar key as UTC midnight. */
export function dateFromKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
