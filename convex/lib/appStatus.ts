import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

export type AppStatus = "installed" | "deleted" | "none";

/**
 * Whether a pet parent has the app on their phone. "Installed" once they've
 * opened it from the Home Screen; "deleted" once a ping to it bounced and
 * they haven't opened it since.
 */
export async function appStatus(
  ctx: QueryCtx,
  customerId: Id<"customers">,
): Promise<AppStatus> {
  const links = await ctx.db
    .query("parentLinks")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .take(50);
  const live = links.filter((l) => !l.revoked);
  const opened = Math.max(0, ...live.map((l) => l.appAt ?? 0));
  if (!opened) return "none";
  const gone = Math.max(0, ...live.map((l) => l.appGoneAt ?? 0));
  return gone > opened ? "deleted" : "installed";
}
