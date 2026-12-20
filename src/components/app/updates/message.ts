// Turns the ticked tags and a short note into a WhatsApp message that reads
// like a person wrote it.

export const TAGS = [
  "Walk",
  "Meal",
  "Playtime",
  "Bath",
  "Nap",
  "Meds given",
] as const;
export type Tag = (typeof TAGS)[number];

type Pet = { name: string; sex?: "male" | "female" };

export const SIGN_OFF = "Risho's Paw Lounge";

export function istHour(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      timeZone: "Asia/Kolkata",
    }).format(now),
  );
}

export function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function composeMessage({
  owner,
  pets,
  tags,
  note,
  hour,
}: {
  owner: string;
  pets: Pet[];
  tags: Tag[];
  note: string;
  hour: number;
}): string {
  const first = owner.trim().split(/\s+/)[0] || "there";
  const names = joinAnd(pets.map((p) => p.name));
  const one = pets.length === 1 ? pets[0] : undefined;
  const poss =
    one?.sex === "male" ? "his" : one?.sex === "female" ? "her" : "their";
  const they =
    one?.sex === "male"
      ? "He"
      : one?.sex === "female"
        ? "She"
        : one
          ? names
          : "They";

  const part = hour < 12 ? "morning" : hour < 16 ? "afternoon" : "evening";
  const meal = hour < 11 ? "breakfast" : hour < 16 ? "lunch" : "dinner";

  // The first walk or meal gets "their", the rest read on from it.
  const owned: string[] = [];
  if (tags.includes("Walk")) owned.push(`${part} walk`);
  if (tags.includes("Meal")) owned.push(meal);
  const acts = owned.map((a, i) => (i === 0 ? `${poss} ${a}` : a));
  if (tags.includes("Playtime")) acts.push("some playtime");
  if (tags.includes("Bath")) acts.push("a bath");
  if (tags.includes("Nap")) acts.push("a good nap");

  const lines: string[] = [];
  if (acts.length) lines.push(`Hi ${first}, ${names} had ${joinAnd(acts)}.`);
  else lines.push(`Hi ${first}, a quick update on ${names}.`);
  if (tags.includes("Meds given"))
    lines.push(`${acts.length ? they : names} got ${poss} meds on time.`);

  const text = note.trim();
  lines.push(text || "All good here.");
  return `${lines.join(" ")}\n\n${SIGN_OFF}`;
}
