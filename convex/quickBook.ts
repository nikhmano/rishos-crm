import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import {
  action,
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { order } from "./bookingPay";
import { digits } from "./lib/bookingForm";
import { todayIst } from "./lib/dates";
import {
  BOARD_SIZES,
  QUICK_PAY,
  SERVICES,
  clock,
  dayText,
  fromQuick,
  optionsFor,
  quickProblems,
  quickQuote,
  quickValidator,
  rupeeText,
  toQuick,
} from "./lib/quickBook";

// The short booking form at /book. No sign-in, so it never says whether a
// number is already on file. Each form becomes a lead the team calls back;
// "Pay now" takes the price through Razorpay as an advance on that lead.

const AGAIN_MS = 10 * 60_000; // one form per number in this time
const HOUR_MAX = 20; // and this many from everyone in an hour
const DAY_MAX = 100; // or in a day

async function tooSoon(ctx: QueryCtx, phone: string) {
  const now = Date.now();
  const last = await ctx.db
    .query("quickBookings")
    .withIndex("by_phone", (q) => q.eq("phone", phone))
    .order("desc")
    .first();
  if (last && now - last._creationTime < AGAIN_MS)
    return "We already have your booking. We'll call you soon.";
  const busy = "We're getting a lot of bookings right now. Please call us.";
  const hour = await ctx.db
    .query("quickBookings")
    .withIndex("by_creation_time", (q) =>
      q.gt("_creationTime", now - 3_600_000),
    )
    .take(HOUR_MAX);
  if (hour.length >= HOUR_MAX) return busy;
  const day = await ctx.db
    .query("quickBookings")
    .withIndex("by_creation_time", (q) =>
      q.gt("_creationTime", now - 86_400_000),
    )
    .take(DAY_MAX);
  return day.length >= DAY_MAX ? busy : null;
}

export const blocked = internalQuery({
  args: { phone: v.string() },
  handler: (ctx, { phone }) => tooSoon(ctx, phone),
});

type Due = { orderId: string; keyId: string; amountPaise: number };

/**
 * Takes the form. The price is worked out here, never taken from the page.
 * `due` comes back for Pay now, for the page to open Razorpay on.
 */
export const submit = action({
  args: {
    form: quickValidator,
    // Hidden box people never see. Bots fill it in.
    website: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { form, website },
  ): Promise<{ due: Due | null; amountPaise: number }> => {
    if (website) return { due: null, amountPaise: 0 };
    const draft = fromQuick(form);
    const wrong = Object.values(quickProblems(draft, todayIst()))[0];
    if (wrong) throw new ConvexError(wrong);
    // Answers that don't apply to this service are dropped.
    const clean = toQuick(draft)!;
    const quote = quickQuote(fromQuick(clean));
    if (!quote) throw new ConvexError("We couldn't work out the price.");
    const phone = digits(form.phone);

    const no = await ctx.runQuery(internal.quickBook.blocked, { phone });
    if (no) throw new ConvexError(no);
    const amountPaise = quote.total * 100;
    const id: Id<"quickBookings"> = await ctx.runMutation(
      internal.quickBook.save,
      { form: { ...clean, phone }, amountPaise },
    );
    if (clean.pay !== "now") return { due: null, amountPaise };
    // The booking is in either way; if Razorpay is down they pay later.
    try {
      const due = await order({
        amountPaise,
        receipt: `quick_${id}`,
        name: clean.name,
      });
      if (due)
        await ctx.runMutation(internal.quickBook.opened, {
          id,
          orderId: due.orderId,
        });
      return { due, amountPaise };
    } catch (err) {
      console.error("Quick booking order failed", err);
      return { due: null, amountPaise };
    }
  },
});

// The line a form leaves on its lead. A second form replaces the first.
const FORM_LINE = "Booking form: ";

export const save = internalMutation({
  args: { form: quickValidator, amountPaise: v.number() },
  handler: async (ctx, { form, amountPaise }) => {
    // Checked again here, so two taps at once can't both get in.
    const no = await tooSoon(ctx, form.phone);
    if (no) throw new ConvexError(no);
    const id = await ctx.db.insert("quickBookings", { ...form, amountPaise });

    const service = SERVICES.find((s) => s.value === form.service)!.label;
    const option = optionsFor(form.service, form.species).find(
      (i) => i.id === form.option,
    )?.name;
    const size = BOARD_SIZES.find((s) => s.value === form.size)?.label;
    const what = [option, `${size ? `${size.toLowerCase()} ` : ""}${form.species}`]
      .filter(Boolean)
      .join(", ");
    const when = form.to
      ? `${dayText(form.date)} to ${dayText(form.to)}, drop-off ${clock(form.time)}`
      : `${dayText(form.date)}, ${clock(form.time)}`;
    const line = `${FORM_LINE}${service} (${what}). ${when}. ${
      QUICK_PAY.find((w) => w.value === form.pay)!.label
    }, ${rupeeText(amountPaise / 100)}.`;

    const services = await ctx.db
      .query("services")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(50);
    const named: Record<typeof form.service, RegExp> = {
      boarding: /board/i,
      daycare: /day/i,
      vaccination: /vaccin/i,
      grooming: /groom/i,
      party: /party|birthday/i,
    };
    const serviceId = services.find((s) => named[form.service].test(s.name))
      ?._id;

    const old = (
      await ctx.db
        .query("enquiries")
        .withIndex("by_phone", (q) => q.eq("phone", form.phone))
        .order("desc")
        .take(10)
    ).find((e) => e.stage !== "booked");
    let enquiryId: Id<"enquiries">;
    if (old) {
      enquiryId = old._id;
      const kept = (old.note ?? "")
        .split("\n")
        .filter((l) => l && !l.startsWith(FORM_LINE))
        .join("\n");
      await ctx.db.patch("enquiries", old._id, {
        // Species only fills a gap, so the team's corrections stay.
        species: old.species ?? form.species,
        serviceId: serviceId ?? old.serviceId,
        from: form.date,
        to: form.to ?? form.date,
        note: [kept.slice(0, 990 - line.length), line]
          .filter(Boolean)
          .join("\n"),
        // They came back, so a lost lead is worth another call.
        ...(old.stage === "lost"
          ? { stage: "new" as const, stageAt: Date.now() }
          : {}),
      });
    } else {
      enquiryId = await ctx.db.insert("enquiries", {
        name: form.name.slice(0, 80),
        phone: form.phone,
        species: form.species,
        serviceId,
        from: form.date,
        to: form.to ?? form.date,
        source: "booking_form",
        note: line,
        stage: "new",
        stageAt: Date.now(),
        askedAt: Date.now(),
        createdBy: "booking form",
      });
    }
    await ctx.db.patch("quickBookings", id, { enquiryId });
    await ctx.scheduler.runAfter(0, internal.push.newLead, {
      id: enquiryId,
      kind: "lead",
    });
    return id;
  },
});

export const opened = internalMutation({
  args: { id: v.id("quickBookings"), orderId: v.string() },
  handler: async (ctx, { id, orderId }) => {
    await ctx.db.patch("quickBookings", id, { payOrderId: orderId });
    // In case the page never gets to say it was paid.
    for (const min of [3, 15, 60, 24 * 60])
      await ctx.scheduler.runAfter(min * 60_000, internal.bookingPay.check, {
        orderId,
      });
  },
});
