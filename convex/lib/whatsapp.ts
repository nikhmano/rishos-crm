// Sending through Meta's WhatsApp Cloud API. Off until the keys are set in
// Convex: WHATSAPP_TOKEN (a permanent system-user token) and
// WHATSAPP_PHONE_NUMBER_ID (from WhatsApp > API setup). Messages a business
// starts must use a template Meta has approved; replies inside 24 hours of a
// parent writing can be plain text.

const GRAPH = "https://graph.facebook.com/v23.0";

export function whatsappReady(env: Record<string, string | undefined>) {
  return Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}

/** "9876543210" -> "919876543210". */
const toIntl = (phone: string) =>
  phone.length === 10 ? `91${phone}` : phone.replace(/\D/g, "");

/**
 * Sends an approved template, filling its {{1}}, {{2}} ... in order.
 * Returns false when WhatsApp isn't set up yet or Meta refuses it.
 */
export async function sendTemplate(
  env: Record<string, string | undefined>,
  phone: string,
  template: string,
  params: string[],
  language = "en",
): Promise<boolean> {
  if (!whatsappReady(env)) return false;
  const res = await fetch(`${GRAPH}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: toIntl(phone),
      type: "template",
      template: {
        name: template,
        language: { code: language },
        components: params.length
          ? [
              {
                type: "body",
                parameters: params.map((text) => ({ type: "text", text })),
              },
            ]
          : [],
      },
    }),
  });
  if (!res.ok) {
    console.error("WhatsApp send failed", res.status, await res.text());
    return false;
  }
  return true;
}
