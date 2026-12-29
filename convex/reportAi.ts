"use node";

import Anthropic from "@anthropic-ai/sdk";
import { ConvexError, v } from "convex/values";
import { action, env } from "./_generated/server";
import { internal } from "./_generated/api";

// The doctor says what they saw in plain words; Claude lays it out as the
// medical report and writes the short note the parent reads. Nothing is
// saved here: the doctor reads it, fixes it and signs.

const RULES = `You help the vet at Risho's Paw Lounge, a pet boarding lounge in Bengaluru, write a pet's check-out medical report.

The vet gives you rough notes in plain English. Turn them into the report fields. Use only what the notes say: never add a finding, a number, a medicine or a diagnosis that is not in them. If the notes leave a field out, give an empty string (0 for weight, "unknown" for condition). Fix spelling and grammar, keep medicine names, doses and readings exactly as written, and add no units the vet did not write.

- temperature: the reading as a bare number in degrees Celsius, no unit. A reading above 50 is Fahrenheit: convert it to Celsius, one decimal.
- weightKg: the weight in kg.
- findings: what the vet saw, in clear clinical sentences.
- treatment: what was given or done at the lounge.
- advice: what the parent should do at home, as short plain steps.
- condition: good, fair or poor, only if the notes make it clear.
- flags: a list of anything in the notes that looks wrong or unsafe and that the vet should look at again, each as one short plain sentence: a reading no living dog or cat could have (say 200 degrees), a dose far outside the usual, notes that contradict each other, or words that make no sense. Leave a reading you flag as impossible out of the fields. An empty list when all is fine.
- parentNote: a warm, plain message for the pet's parent, 2 to 4 short sentences, no jargon, no line breaks, no emojis. Say how the pet is, anything that was treated, and what to do at home. Use the pet's name.`;

const SCHEMA = {
  type: "object",
  properties: {
    weightKg: { type: "number" },
    temperature: { type: "string" },
    condition: { type: "string", enum: ["good", "fair", "poor", "unknown"] },
    findings: { type: "string" },
    treatment: { type: "string" },
    advice: { type: "string" },
    parentNote: { type: "string" },
    flags: { type: "array", items: { type: "string" } },
  },
  required: [
    "weightKg",
    "temperature",
    "condition",
    "findings",
    "treatment",
    "advice",
    "parentNote",
    "flags",
  ],
  additionalProperties: false,
};

type Draft = {
  weightKg: number | null;
  temperature: string;
  condition: "good" | "fair" | "poor" | null;
  findings: string;
  treatment: string;
  advice: string;
  parentNote: string;
  flags: string[];
};

export const draft = action({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    notes: v.string(),
  },
  handler: async (ctx, { bookingId, petId, notes }): Promise<Draft> => {
    const about = await ctx.runQuery(internal.desk.reportContext, {
      bookingId,
      petId,
    });
    if (!about.doctor)
      throw new ConvexError("Only the doctor can write the medical report.");
    const said = notes.trim();
    if (said.length < 8) throw new ConvexError("Say a little more first.");
    if (said.length > 4000) throw new ConvexError("That's too long.");
    const key = env.ANTHROPIC_API_KEY;
    if (!key)
      throw new ConvexError(
        "The AI isn't connected yet. Fill the report in by hand.",
      );

    const client = new Anthropic({ apiKey: key });
    try {
      const reply = await client.messages.create({
        model: "claude-haiku-5-5",
        max_tokens: 2000,
        system: RULES,
        output_config: { format: { type: "json_schema", schema: SCHEMA } },
        messages: [
          {
            role: "user",
            content: `Pet: ${about.pet} (${about.kind}). Stayed ${about.from} to ${about.to}.\n\nThe vet's notes:\n${said}`,
          },
        ],
      });
      if (reply.stop_reason !== "end_turn")
        throw new ConvexError(
          "The AI couldn't write that one. Fill it in by hand.",
        );
      const text = reply.content
        .flatMap((b) => (b.type === "text" ? [b.text] : []))
        .join("");
      let out: Draft;
      try {
        out = JSON.parse(text) as Draft;
      } catch {
        throw new ConvexError("The AI's answer came back broken. Try again.");
      }
      const str = (x: unknown, max: number) =>
        typeof x === "string" ? x.trim().slice(0, max) : "";
      return {
        weightKg:
          typeof out.weightKg === "number" &&
          out.weightKg > 0 &&
          out.weightKg < 150
            ? out.weightKg
            : null,
        temperature: str(out.temperature, 20).replace(/[^\d.]/g, ""),
        condition:
          out.condition === "good" ||
          out.condition === "fair" ||
          out.condition === "poor"
            ? out.condition
            : null,
        findings: str(out.findings, 1500),
        treatment: str(out.treatment, 1500),
        advice: str(out.advice, 1500),
        parentNote: str(out.parentNote, 900).replace(/\s+/g, " "),
        flags: (Array.isArray(out.flags) ? out.flags : [])
          .map((x) => str(x, 200))
          .filter(Boolean)
          .slice(0, 6),
      };
    } catch (err) {
      if (err instanceof ConvexError) throw err;
      if (err instanceof Anthropic.AuthenticationError)
        throw new ConvexError("The AI's key isn't working. Check it.");
      if (err instanceof Anthropic.RateLimitError)
        throw new ConvexError("The AI is busy. Try again in a minute.");
      if (err instanceof Anthropic.APIError) {
        console.error("Report AI failed", err.status, err.message);
        throw new ConvexError("The AI couldn't answer. Try again.");
      }
      throw err;
    }
  },
});
