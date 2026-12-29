"use node";

import { v } from "convex/values";
import {
  sendNotification,
  setVapidDetails,
  type PushSubscription,
} from "web-push";
import { env, internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { sendTemplate } from "./lib/whatsapp";

// Web push to pet parents' phones. Called by updates.send and care.toggle.

type Sub = {
  _id: Id<"pushSubs">;
  endpoint: string;
  p256dh: string;
  auth: string;
};
type Note = { title: string; body: string; tag: string; url: string };

function ready(): boolean {
  const pub = env.VAPID_PUBLIC_KEY;
  const priv = env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  setVapidDetails(
    env.VAPID_SUBJECT ?? "mailto:hello@rishospawlounge.pet",
    pub,
    priv,
  );
  return true;
}

/** Sends to every phone; forgets the ones that no longer exist. */
type Result = { sent: number; dropped: number } | null;

export async function deliver(
  ctx: ActionCtx,
  subs: Sub[],
  note: Note,
): Promise<Result> {
  if (!ready()) {
    console.warn("Push skipped: VAPID keys are not set.");
    return { sent: 0, dropped: 0 };
  }
  const payload = JSON.stringify(note);
  const gone: Id<"pushSubs">[] = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      const sub: PushSubscription = {
        endpoint: s.endpoint,
        keys: { p256dh: s.p256dh, auth: s.auth },
      };
      try {
        await sendNotification(sub, payload, {
          TTL: 60 * 60 * 12,
          urgency: "high",
        });
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s._id);
        else console.error("Push failed", code ?? (err as Error).message);
      }
    }),
  );
  if (gone.length > 0)
    await ctx.runMutation(internal.pushData.drop, { ids: gone });
  return { sent, dropped: gone.length };
}

/** A photo, video or note went out to a parent. */
export const updateSent = internalAction({
  args: { updateId: v.id("petUpdates") },
  handler: async (ctx, { updateId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.pushData.forUpdate, { updateId });
    if (!job) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: "/pet/chat",
    });
  },
});

/** A meal, walk or meds round was ticked for a pet. */
export const careDone = internalAction({
  args: { careLogId: v.id("careLogs") },
  handler: async (ctx, { careLogId }): Promise<Result> => {
    // Runs 30 s after the tick; forCare returns null if it was undone since.
    const job = await ctx.runQuery(internal.pushData.forCare, { careLogId });
    if (!job) return null;
    const time = new Date(job.at).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });
    return deliver(ctx, job.subs, {
      title: job.title,
      body: `${job.staffName} ticked it at ${time}.`,
      tag: job.tag,
      url: "/pet",
    });
  },
});

/** Daily, from crons.ts: vaccine shots due in a week, due today, or overdue. */
/** A slot on the daily schedule was ticked for a pet. */
export const checkDone = internalAction({
  args: { checkId: v.id("dailyChecks") },
  handler: async (ctx, { checkId }): Promise<Result> => {
    // Runs 30 s after the tick; forCheck returns null if it was undone since.
    const job = await ctx.runQuery(internal.pushData.forCheck, { checkId });
    if (!job) return null;
    const time = new Date(job.at).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });
    return deliver(ctx, job.subs, {
      title: job.title,
      body: `${job.staffName} ticked it at ${time}.`,
      tag: job.tag,
      url: "/pet",
    });
  },
});

export const vaccineReminders = internalAction({
  args: {},
  handler: async (
    ctx,
  ): Promise<{ shots: number; parents: number; staff: number }> => {
    // The lounge's calendar day (IST, UTC+5:30).
    const today = new Date(Date.now() + 330 * 60_000)
      .toISOString()
      .slice(0, 10);
    const job = await ctx.runQuery(internal.vaccineNudges.plan, { today });
    // Marked first: a failed push is better than the same ping twice.
    await ctx.runMutation(internal.vaccineNudges.mark, {
      today,
      marks: job.marks,
    });
    for (const p of job.parents) {
      await deliver(ctx, p.subs, {
        title: p.title,
        body: p.body,
        tag: p.tag,
        url: p.url,
      });
    }
    if (job.staff) {
      await deliver(ctx, job.staff.subs, {
        title: job.staff.title,
        body: job.staff.body,
        tag: "vaccines-today",
        url: "/reminders",
      });
    }
    return {
      shots: job.marks.length,
      parents: job.parents.length,
      staff: job.staff?.subs.length ?? 0,
    };
  },
});

/** A message the desk wrote to a group of parents. */
export const broadcast = internalAction({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, { broadcastId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.broadcasts.forPush, {
      broadcastId,
    });
    if (!job) return null;
    const res = await deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: `note-${broadcastId}`,
      url: "/pet",
    });
    await ctx.runMutation(internal.broadcasts.reached, {
      broadcastId,
      phones: res?.sent ?? 0,
    });
    return res;
  },
});

/** A note to the owners and developer only. */
export const toAdmins = internalAction({
  args: {
    title: v.string(),
    body: v.string(),
    tag: v.string(),
    url: v.string(),
  },
  handler: async (ctx, note): Promise<Result> => {
    const subs = await ctx.runQuery(internal.checkAlerts.subsForAdmins, {});
    if (subs.length === 0) return null;
    return deliver(ctx, subs, note);
  },
});

/** The desk pushed a check-out to the doctor. */
export const doctorAsked = internalAction({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.desk.doctorJob, { bookingId });
    if (!job) return null;
    const { subs, ...note } = job;
    return deliver(ctx, subs, note);
  },
});

/** The doctor signed: the desk and the pet's parent get the report. */
export const reportSigned = internalAction({
  args: { id: v.id("medicalReports") },
  handler: async (ctx, { id }): Promise<Result> => {
    const job = await ctx.runQuery(internal.desk.signedJob, { id });
    if (!job) return null;
    // Needs the "medical_report" template approved by Meta: {{1}} the
    // parent's first name, {{2}} the pet, {{3}} the doctor's note.
    if (job.phone)
      await sendTemplate(env, job.phone, "medical_report", [
        job.parent,
        job.pet,
        job.note,
      ]);
    if (job.desk.length > 0)
      await deliver(ctx, job.desk, {
        title: `${job.pet}'s report is signed`,
        body: `${job.doctor} signed it. ${job.pet} is ready to check out.`,
        tag: `report-desk-${id}`,
        url: "/checkouts",
      });
    if (job.home.length === 0) return null;
    return deliver(ctx, job.home, {
      title: `${job.pet}'s health report`,
      body: job.note,
      tag: `report-${id}`,
      url: "/pet",
    });
  },
});

/** A schedule box ticked after its deadline. */
export const lateTick = internalAction({
  args: { checkId: v.id("dailyChecks") },
  handler: async (ctx, { checkId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.checkAlerts.lateJob, { checkId });
    if (!job) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: "/bookings",
    });
  },
});

/** A pet parent wrote in the chat: every team phone hears it. */
export const parentWrote = internalAction({
  args: { messageId: v.id("chatMessages") },
  handler: async (ctx, { messageId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.chat.wroteJob, { messageId });
    if (!job) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: job.url,
    });
  },
});

/** A lead came in, or picked a visit slot: every team phone hears it. */
export const newLead = internalAction({
  args: {
    id: v.id("enquiries"),
    kind: v.union(v.literal("lead"), v.literal("visit")),
    by: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Result> => {
    const job = await ctx.runQuery(internal.leadAlerts.job, args);
    if (!job) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: job.url,
    });
  },
});

/** An admin marked an employee's salary paid. */
export const salaryPaid = internalAction({
  args: { paymentId: v.id("salaryPayments") },
  handler: async (ctx, { paymentId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.salaryPay.paidJob, { paymentId });
    if (!job) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: "/attendance",
    });
  },
});

/** A pet was checked in or went home: every team phone hears it. */
export const teamMove = internalAction({
  args: {
    bookingId: v.id("bookings"),
    kind: v.union(v.literal("in"), v.literal("out")),
    by: v.string(),
  },
  handler: async (ctx, args): Promise<Result> => {
    const job = await ctx.runQuery(internal.stayAlerts.moveJob, args);
    if (!job) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: "/bookings",
    });
  },
});

/**
 * Each morning: who's coming in and who's going home today. To every team
 * phone on WhatsApp (template "team_day_list": {{1}} the day, {{2}} coming
 * in, {{3}} going home), and as an app notification.
 */
export const teamDay = internalAction({
  args: {},
  handler: async (ctx): Promise<Result> => {
    const job = await ctx.runQuery(internal.stayAlerts.dayJob, {});
    if (!job) return null;
    // WhatsApp goes every day, so a quiet day is said too. One line each:
    // Meta refuses line breaks inside a template's blanks.
    for (const phone of job.phones)
      await sendTemplate(env, phone, "team_day_list", [
        job.day,
        job.comingIn.slice(0, 900),
        job.goingHome.slice(0, 900),
      ]);
    if (job.quiet || job.subs.length === 0) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: "/bookings",
    });
  },
});

/**
 * Ten minutes after drop-off: a welcome on WhatsApp (template
 * "welcome_drop_off": {{1}} parent, {{2}} pets), and on the app too.
 */
export const welcome = internalAction({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.stayAlerts.welcomeJob, {
      bookingId,
    });
    if (!job) return null;
    await sendTemplate(env, job.phone, "welcome_drop_off", [
      job.parent,
      job.pets,
    ]);
    if (job.subs.length === 0) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: "/pet",
    });
  },
});

/** 45 minutes after drop-off: ask for a settled-in photo. */
export const settleNudge = internalAction({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }): Promise<Result> => {
    const job = await ctx.runQuery(internal.stayAlerts.settleJob, {
      bookingId,
    });
    if (!job) return null;
    return deliver(ctx, job.subs, {
      title: job.title,
      body: job.body,
      tag: job.tag,
      url: "/bookings",
    });
  },
});

/** A reminder from the Reminders board, to the parent's app and WhatsApp. */
export const reminderOut = internalAction({
  args: {
    key: v.string(),
    name: v.string(),
    text: v.string(),
    phone: v.optional(v.string()),
    subs: v.array(
      v.object({
        _id: v.id("pushSubs"),
        endpoint: v.string(),
        p256dh: v.string(),
        auth: v.string(),
      }),
    ),
  },
  handler: async (ctx, a) => {
    if (a.subs.length > 0)
      await deliver(ctx, a.subs, {
        title: "Risho's Paw Lounge",
        body: a.text,
        tag: `reminder-${a.key}`,
        url: "/pet",
      });
    // Needs the "care_reminder" template approved by Meta: {{1}} the
    // parent's first name, {{2}} the reminder.
    if (a.phone)
      await sendTemplate(env, a.phone, "care_reminder", [a.name, a.text]);
  },
});
