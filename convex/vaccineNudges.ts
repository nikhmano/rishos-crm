import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { addDays, diffDays, isIsoDate } from "./lib/dates";
import { OVERDUE_DAYS, dayMonthText, supersededBy } from "./lib/shotDue";

// The daily vaccine check (see crons.ts and push.ts vaccineReminders).

type Kind = "week" | "today" | "overdue";
type Sub = {
  _id: Id<"pushSubs">;
  endpoint: string;
  p256dh: string;
  auth: string;
};

/** What to send today: one ping per shot to its parent, one summary to the team. */
export const plan = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    if (!isIsoDate(today)) throw new Error("Bad date.");
    const shots = await ctx.db
      .query("vaccinations")
      .withIndex("by_dueOn", (q) =>
        q
          .gte("dueOn", addDays(today, -OVERDUE_DAYS))
          .lte("dueOn", addDays(today, 7)),
      )
      .take(2000);

    const parents: {
      subs: Sub[];
      title: string;
      body: string;
      url: string;
      tag: string;
    }[] = [];
    const team: { kind: Kind; text: string }[] = [];
    const marks: { vaccinationId: Id<"vaccinations">; kind: Kind }[] = [];
    const subsByCustomer = new Map<string, Sub[]>();

    for (const s of shots) {
      if (!s.dueOn) continue;
      const pet = await ctx.db.get("pets", s.petId);
      if (!pet || pet.archived) continue;
      const done = await ctx.db
        .query("reminderDone")
        .withIndex("by_key", (q) => q.eq("key", `vax:${s._id}:${s.dueOn}`))
        .first();
      // Only a finished one is skipped; "Doing" still gets its nudge.
      if (done && done.stage !== "doing") continue;
      const history: Doc<"vaccinations">[] = await ctx.db
        .query("vaccinations")
        .withIndex("by_pet", (q) => q.eq("petId", s.petId))
        .take(100);
      if (supersededBy(s, history)) continue;

      const left = diffDays(today, s.dueOn);
      const kind: Kind = left > 0 ? "week" : left === 0 ? "today" : "overdue";
      const sent = await ctx.db
        .query("vaccineNudges")
        .withIndex("by_vaccination", (q) =>
          q.eq("vaccinationId", s._id).eq("kind", kind),
        )
        .order("desc")
        .first();
      if (sent && (kind !== "overdue" || diffDays(sent.sentOn, today) < 7))
        continue;

      marks.push({ vaccinationId: s._id, kind });
      team.push({ kind, text: `${pet.name} (${s.vaccine})` });

      let subs = subsByCustomer.get(pet.customerId);
      if (!subs) {
        subs = (
          await ctx.db
            .query("pushSubs")
            .withIndex("by_customer", (q) => q.eq("customerId", pet.customerId))
            .take(20)
        ).map((x) => ({
          _id: x._id,
          endpoint: x.endpoint,
          p256dh: x.p256dh,
          auth: x.auth,
        }));
        subsByCustomer.set(pet.customerId, subs);
      }
      if (subs.length === 0) continue;
      const shot = `${pet.name}'s ${s.vaccine} shot`;
      parents.push({
        subs,
        title:
          kind === "week"
            ? `${shot} is due on ${dayMonthText(s.dueOn)}`
            : kind === "today"
              ? `${shot} is due today`
              : `${shot} is overdue`,
        body:
          kind === "overdue"
            ? `It was due on ${dayMonthText(s.dueOn)}. Message or call us and we'll book it in.`
            : "Message or call us and we'll book it in with our vet.",
        url: `/pet/${pet._id}`,
        tag: `vax-${s._id}`,
      });
    }

    let staff: { subs: Sub[]; title: string; body: string } | null = null;
    if (team.length > 0) {
      const all = await ctx.db.query("pushSubs").take(1000);
      const subs = all
        .filter((x) => x.staffId !== undefined)
        .map((x) => ({
          _id: x._id,
          endpoint: x.endpoint,
          p256dh: x.p256dh,
          auth: x.auth,
        }));
      const count = (k: Kind) => team.filter((t) => t.kind === k).length;
      const parts = [
        count("today") && `${count("today")} due today`,
        count("week") && `${count("week")} due this week`,
        count("overdue") && `${count("overdue")} overdue`,
      ].filter(Boolean);
      const order: Kind[] = ["today", "week", "overdue"];
      const names = order.flatMap((k) =>
        team.filter((t) => t.kind === k).map((t) => t.text),
      );
      const body =
        names.length > 6
          ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more`
          : names.join(", ");
      const n = team.length;
      if (subs.length > 0) {
        staff = {
          subs,
          title: `${n} ${n === 1 ? "vaccine" : "vaccines"}: ${parts.join(", ")}`,
          body,
        };
      }
    }

    return { parents, staff, marks };
  },
});

export const mark = internalMutation({
  args: {
    today: v.string(),
    marks: v.array(
      v.object({
        vaccinationId: v.id("vaccinations"),
        kind: v.union(
          v.literal("week"),
          v.literal("today"),
          v.literal("overdue"),
        ),
      }),
    ),
  },
  handler: async (ctx, { today, marks }) => {
    for (const m of marks)
      await ctx.db.insert("vaccineNudges", { ...m, sentOn: today });
  },
});
