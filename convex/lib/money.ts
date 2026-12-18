import type { Staff } from "./auth";

export function formatInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100);
}

/** Admins see prices and totals. Everyone else gets the same row without them. */
export function withoutMoney<T extends { unitPricePaise?: number; totalPaise?: number }>(
  me: Staff,
  row: T,
): T {
  if (me.access === "admin") return row;
  const { unitPricePaise: _u, totalPaise: _t, ...rest } = row;
  return rest as T;
}
