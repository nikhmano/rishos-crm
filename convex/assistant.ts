"use node";

import Anthropic from "@anthropic-ai/sdk";
import { ConvexError, v } from "convex/values";
import { action, env } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireAdmin } from "./lib/auth";

// The assistant on the Internal reporting menu. It waits to be asked (every
// call costs credits). Each question goes to Claude
// with a fresh snapshot of the lounge's records; it answers from that alone.
// Nothing is stored: the chat lives on the screen until it is closed.

const RULES = `You are the assistant inside the CRM of Risho's Paw Lounge, a pet boarding, day care and grooming lounge in Kengeri, Bengaluru. The owners and managers ask you about the business.

When asked for a briefing, cover in under 110 words: who is staying and who arrives or goes home today and tomorrow, booking requests waiting, reminders overdue or due today, money in this month against expenses, open team tasks, the last broadcast, and anything that needs a decision; skip a part with nothing to say.

Answer only from the records you are given below. They cover the four sides of the business: internal reporting (money in, expenses, stays), business as usual (the team's tasks and attendance), pets and their parents (pets, reminders, booking requests, leads) and broadcasting (messages sent to parents). They go back four months and include what is booked ahead. If the records don't hold the answer, say so plainly and say what is missing; never guess a number.

How you talk: like a friendly Bangalorean buddy who works at the lounge. Very short, straight to the point, a bit quirky and fun. Sprinkle in Bangalore slang naturally, words like bro, macha, maga, guru, full, sakkath, scene, one thing. One or two slang words per reply is plenty; never let the slang bury or bend a fact. No long paragraphs. Numbers, names and dates stay exact.

How to answer:
- Lead with the answer, then the figures behind it.
- Money is in rupees. Write it the Indian way, like Rs 1,25,000.
- Dates like 28 Dec, not 2026-12-28.
- Plain text only. No markdown, no tables, no headings, no emojis. Short lines are fine for a list.
- Keep it very short: a few short lines. Give detail only when asked.
- When you add things up, show the count or the parts so the team can check you.

Buttons: every reply ends with buttons the team can press. After your answer, on its own last lines, write:
GO: a comma list of the CRM pages that this answer is about, from exactly these names: reminders, requests, customers, home. customers is the Customers page (who has stayed or is staying now, and who asked but never booked). reminders is the Reminders board (vaccines, deworming, grooming, birthdays, custom). requests is Booking requests. home is the Home report (money, stays, the numbers). Give at least one, the most useful first. Payments, tasks and broadcasts have no page open yet, so never offer a button for them; say so in a few words if asked to open one.
ASK: one or two short follow-up questions the team might tap next, separated by | and written as the team would ask them, under 7 words each.
Never mention these two lines or the buttons in your answer.

What the fields mean: a stay's status is booked (coming), checked_in (here now), checked_out (gone home) or cancelled. billRupees is the bill for that stay; payments are money actually received. Reminder columns are pending, sent, coming, done and no (the parent said no). You can read the records but cannot change anything in the CRM; if asked to do something, say where in the CRM it is done.`;

const OPENER =
  "I just opened the assistant. Greet me in a few words and brief me on today, then ask what I want to look into.";

const PAGES = ["reminders", "requests", "customers", "home"] as const;
type Page = (typeof PAGES)[number];
type Reply = { text: string; go: Page[]; ask: string[] };

/** Takes the GO and ASK lines off the end of an answer and turns them into buttons. */
function split(raw: string): Reply {
  const go: Page[] = [];
  const ask: string[] = [];
  const keep: string[] = [];
  for (const line of raw.split("\n")) {
    const m = /^\s*(GO|ASK):\s*(.*)$/.exec(line);
    if (!m) keep.push(line);
    else if (m[1] === "GO")
      for (const w of m[2].toLowerCase().split(/[,\s|]+/)) {
        const page = PAGES.find((p) => p === w);
        if (page && !go.includes(page)) go.push(page);
      }
    else
      for (const q of m[2].split("|")) {
        const t = q.trim();
        if (t && t.length <= 60 && ask.length < 2) ask.push(t);
      }
  }
  return { text: keep.join("\n").trim(), go, ask };
}

export const ask = action({
  args: {
    today: v.string(),
    messages: v.array(
      v.object({
        role: v.union(v.literal("user"), v.literal("assistant")),
        text: v.string(),
      }),
    ),
  },
  handler: async (ctx, { today, messages }): Promise<Reply> => {
    const me = await requireAdmin(ctx);
    const firstName = me.name.trim().split(/\s+/)[0];
    const key = env.ANTHROPIC_API_KEY;
    if (!key) throw new ConvexError("The assistant isn't connected yet.");
    // Opened with nothing said yet: the assistant speaks first. The opener is
    // sent on the team's behalf and never shown.
    const chat =
      messages.length === 0 || messages[0].role === "assistant"
        ? [{ role: "user" as const, text: OPENER }, ...messages]
        : messages;
    const last = chat.at(-1);
    if (!last || last.role !== "user" || !last.text.trim())
      throw new ConvexError("Type a question first.");
    if (messages.length > 40 || messages.some((m) => m.text.length > 4000))
      throw new ConvexError("That chat is too long. Start a new one.");

    const records = await ctx.runQuery(internal.assistantData.snapshot, {
      today,
    });
    const client = new Anthropic({ apiKey: key });
    try {
      const reply = await client.messages.create({
        model: "claude-haiku-5-5",
        max_tokens: 8000,
        system: [
          { type: "text", text: RULES },
          {
            type: "text",
            text: `The lounge's records:\n${JSON.stringify(records)}`,
            cache_control: { type: "ephemeral" },
          },
          {
            type: "text",
            text: `You are talking to ${firstName}, who works at the lounge (not a customer). Call them by this name now and then, like a friend would.`,
          },
        ],
        messages: chat.map((m) => ({ role: m.role, content: m.text })),
      });
      if (reply.stop_reason === "refusal")
        return {
          text: "I can't help with that one, macha. Try asking it another way.",
          go: [],
          ask: [],
        };
      const text = reply.content
        .flatMap((b) => (b.type === "text" ? [b.text] : []))
        .join("\n")
        .trim();
      if (!text) throw new ConvexError("No answer came back. Try again.");
      const out = split(text);
      return reply.stop_reason === "max_tokens"
        ? { ...out, text: `${out.text}\n\n(Cut short. Ask for the rest.)` }
        : out;
    } catch (err) {
      if (err instanceof ConvexError) throw err;
      if (err instanceof Anthropic.AuthenticationError)
        throw new ConvexError("The assistant's key isn't working. Check it.");
      if (err instanceof Anthropic.RateLimitError)
        throw new ConvexError("The assistant is busy. Try again in a minute.");
      if (err instanceof Anthropic.BadRequestError)
        throw new ConvexError("The assistant couldn't take that. Try again.");
      if (err instanceof Anthropic.APIError)
        throw new ConvexError("The assistant couldn't answer. Try again.");
      throw err;
    }
  },
});
