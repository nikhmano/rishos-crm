import { ConvexError, v } from "convex/values";
import { action, env, query } from "./_generated/server";
import { api } from "./_generated/api";
import { requireAdmin } from "./lib/auth";
import { formatInr } from "./lib/money";
import { sendTemplate, whatsappReady } from "./lib/whatsapp";

// Sending an invoice to the parent's WhatsApp, in one press. It needs
// WhatsApp connected and a template named "invoice_ready" approved by Meta:
//   Hi {{1}}, invoice {{2}} from Risho's Paw Lounge comes to {{3}}. {{4}}

/** True once WhatsApp is connected, so the button can say what it will do. */
export const ready = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return whatsappReady(env);
  },
});

export const toWhatsApp = action({
  args: { id: v.string() },
  handler: async (ctx, { id }): Promise<{ to: string }> => {
    await requireAdmin(ctx);
    if (!whatsappReady(env))
      throw new ConvexError(
        "WhatsApp isn't connected yet. This will send once it is.",
      );
    const inv = await ctx.runQuery(api.invoices.get, { id });
    if (!inv) throw new ConvexError("That invoice is gone.");
    if (inv.status === "void")
      throw new ConvexError("This invoice was cancelled.");
    if (!inv.customer?.phone)
      throw new ConvexError("No phone number on file for this customer.");
    const first = inv.customer.name.trim().split(/\s+/)[0] ?? "";
    const ok = await sendTemplate(env, inv.customer.phone, "invoice_ready", [
      first,
      `#${String(inv.number).padStart(4, "0")}`,
      formatInr(inv.totalPaise),
      inv.duePaise > 0
        ? `${formatInr(inv.duePaise)} is still due.`
        : "It is all paid. Thank you!",
    ]);
    if (!ok)
      throw new ConvexError("WhatsApp couldn't send it. Try again in a bit.");
    return { to: first };
  },
});
