// Every vaccine the lounge's vet gives, for the pick list. Names match what's
// already saved on pets' records ("Rabies", "DHPPi", "Corona"...), so a shot
// given here lines up with the older ones.

export const DOG_VACCINES = [
  "Rabies",
  "DHPPi",
  "DHPPi + Lepto (9 in 1)",
  "Lepto",
  "Corona",
  "Kennel Cough",
  "Canine Influenza",
  "Puppy DP",
] as const;

export const CAT_VACCINES = ["Rabies", "Tricat", "FeLV"] as const;

export function vaccineList(species?: "dog" | "cat" | "other"): string[] {
  if (species === "dog") return [...DOG_VACCINES];
  if (species === "cat") return [...CAT_VACCINES];
  return [...new Set<string>([...DOG_VACCINES, ...CAT_VACCINES])];
}
