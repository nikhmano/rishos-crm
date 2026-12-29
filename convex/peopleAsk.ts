"use node";

import Anthropic from "@anthropic-ai/sdk";
import { ConvexError, v } from "convex/values";
import { action, env } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireAdmin } from "./lib/auth";

// The AI search on the Customers page. A plain question ("who hasn't come
// since October", "regulars with two dogs") goes to Claude with the list of
// customers, numbered. It answers with the numbers that fit and one line to
// say. Phone numbers are not sent.

const RULES = `You are the search on the Customers page of Risho's Paw Lounge, a pet boarding lounge in Bengaluru. You get the list of customers, one per line, each starting with its number. The team types what they are looking for. Pick the customers that fit.

Each line: number | name | pets | converted or not | visits | days with us in all | staying now (since, days this visit, goes home) | last visit or next booked or first asked | where a not-converted person stands.

Reply with exactly two lines and nothing else:
PICK: the numbers that fit, comma separated, best first, at most 60. Leave it empty if nobody fits.
SAY: one short friendly line in plain words on what you found, with the count. Dates like 28 Dec. No markdown, no emojis.

Use only what the list says. If the question can't be answered from the list, pick nobody and say so in the SAY line.`;

export const ask = action({
  args: { today: v.string(), q: v.string() },
  handler: async (
    ctx,
    { today, q },
  ): Promise<{ say: string; keys: string[] }> => {
    await requireAdmin(ctx);
    const key = env.ANTHROPIC_API_KEY;
    if (!key) throw new ConvexError("The AI search isn't connected yet.");
    const text = q.trim();
    if (!text) throw new ConvexError("Type what you're looking for.");
    if (text.length > 300)
      throw new ConvexError("That's too long. Shorten it.");

    const { converted, not } = await ctx.runQuery(internal.people.all, {
      today,
    });
    const people = [...converted, ...not];
    const lines = people.map((p, i) =>
      [
        i + 1,
        p.code ? `${p.name} (${p.code})` : p.name,
        p.pets.join(", ") || "no pet on file",
        i < converted.length ? "converted" : "not converted",
        `${p.visits} visits`,
        `${p.days} days`,
        p.here
          ? `staying now since ${p.here.since}, ${p.here.days} days this visit, goes home ${p.here.until}`
          : "not staying now",
        i < converted.length
          ? p.visits
            ? `last visit ${p.date}`
            : `first stay booked for ${p.next ?? p.date}`
          : `first asked ${p.date}`,
        p.where ? `${p.where}${p.why ? `: ${p.why}` : ""}` : "",
      ].join(" | "),
    );

    const client = new Anthropic({ apiKey: key });
    try {
      const reply = await client.messages.create({
        model: "claude-haiku-5-5",
        max_tokens: 4000,
        system: [
          { type: "text", text: RULES },
          {
            type: "text",
            text: `Today is ${today}.\nThe customers:\n${lines.join("\n")}`,
            cache_control: { type: "ephemeral" },
          },
        ],
        messages: [{ role: "user", content: text }],
      });
      if (reply.stop_reason === "refusal")
        return { say: "I can't search for that one.", keys: [] };
      const out = reply.content
        .flatMap((b) => (b.type === "text" ? [b.text] : []))
        .join("\n");
      const pick = /^\s*PICK:(.*)$/m.exec(out)?.[1] ?? "";
      const say = /^\s*SAY:(.*)$/m.exec(out)?.[1]?.trim();
      const keys: string[] = [];
      for (const n of pick.split(/[,\s]+/)) {
        const p = people[Number(n) - 1];
        if (p && /^\d+$/.test(n) && !keys.includes(p.key)) keys.push(p.key);
      }
      return {
        say:
          say || (keys.length ? `Found ${keys.length}.` : "Nobody fits that."),
        keys,
      };
    } catch (err) {
      if (err instanceof ConvexError) throw err;
      if (err instanceof Anthropic.AuthenticationError)
        throw new ConvexError("The AI search's key isn't working. Check it.");
      if (err instanceof Anthropic.RateLimitError)
        throw new ConvexError("The AI search is busy. Try again in a minute.");
      if (err instanceof Anthropic.APIError)
        throw new ConvexError("The AI search couldn't answer. Try again.");
      throw err;
    }
  },
});
