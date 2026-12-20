// The WhatsApp message that sends pet parents their admission form links.

export function formMessage(
  owner: string,
  pets: { name: string; token: string }[],
) {
  const first = owner.split(" ")[0] || "there";
  const base = `${window.location.origin}/admission/`;
  const lines =
    pets.length === 1
      ? [
          `Please fill in ${pets[0].name}'s admission form before drop-off:`,
          `${base}${pets[0].token}`,
        ]
      : [
          "Please fill in the admission forms before drop-off:",
          ...pets.map((p) => `${p.name}: ${base}${p.token}`),
        ];
  return [
    `Hi ${first}, thanks for your payment.`,
    "",
    ...lines,
    "",
    "Risho's Paw Lounge",
  ].join("\n");
}

export function openWhatsApp(phone: string, text: string) {
  window.open(
    `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener",
  );
}
