import type {
  BookingForm,
  FormPet,
  Problems,
  Want,
} from "@/convex/lib/bookingForm";
import {
  formProblems,
  ownerProblems,
  petProblems,
  wantProblems,
} from "@/convex/lib/bookingForm";

/** A pet while it's being typed in: dog or cat may not be picked yet. */
export type DraftPet = Omit<FormPet, "species"> & {
  key: string;
  species?: "dog" | "cat";
};
export type Draft = {
  kind: "visit" | "profile";
  owner: BookingForm["owner"];
  pets: DraftPet[];
  want: Want;
  pay?: BookingForm["pay"];
};

export type StepId =
  "phone" | "you" | "pets" | "shots" | "food" | "stay" | "review" | "terms";

/** Each pet is asked about over three pages: basics, shots and food. */
export type PetPart = "pets" | "shots" | "food";
export const isPetStep = (s: StepId): s is PetPart =>
  s === "pets" || s === "shots" || s === "food";
const PARTS: Record<string, PetPart> = {
  rabiesOn: "shots",
  coreOn: "shots",
  coronaOn: "shots",
  weightBand: "pets",
  kennelCoughOn: "shots",
  dewormedOn: "shots",
  tick: "shots",
  vaccine: "shots",
  allergies: "shots",
  meds: "shots",
  diet: "food",
  meals: "food",
  vetName: "food",
  vetPhone: "food",
  bloodGroup: "food",
  microchip: "food",
  instagram: "food",
};
/** Which page a problem like "pet.0.rabiesOn" is fixed on. */
export const partOf = (key: string): PetPart =>
  PARTS[key.split(".")[2]] ?? "pets";

// Everyone books a stay now; "profile" (details only) is still understood
// by the server but no longer offered.
export const stepsFor = (kind: Draft["kind"]): StepId[] =>
  kind === "visit"
    ? ["phone", "you", "pets", "shots", "food", "stay", "review", "terms"]
    : ["phone", "you", "pets", "shots", "food", "review", "terms"];

export const newPet = (): DraftPet => ({
  key: Math.random().toString(36).slice(2),
  name: "",
  breed: "",
  photoConsent: false,
  meds: [],
  meals: [],
});

export const newDraft = (phone = ""): Draft => ({
  kind: "visit",
  owner: {
    name: "",
    phone,
    emergencyName: "",
    emergencyPhone: "",
    address: "",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "",
  },
  pets: [newPet()],
  want: {},
});

/** What gets sent: the draft without the keys only this page uses. */
export const toForm = (d: Draft): BookingForm => ({
  kind: d.kind,
  owner: d.owner,
  pets: d.pets.map((p) => {
    const rest: Partial<DraftPet> = { ...p };
    delete rest.key;
    return rest as FormPet;
  }),
  want: d.kind === "visit" ? d.want : {},
  // Pay now is picked for them until they choose the other.
  pay: d.kind === "visit" ? (d.pay ?? "now") : undefined,
});

const petsBad = (d: Draft, now: string): Problems => {
  const out: Problems = {};
  d.pets.forEach((p, i) => {
    Object.assign(out, petProblems(p as FormPet, i, now));
    if (!p.species) out[`pet.${i}.species`] = "Dog or cat?";
  });
  return out;
};

/** What stops this step from moving on. */
export function problemsOn(step: StepId, d: Draft, now: string): Problems {
  if (step === "phone") {
    const all = ownerProblems(d.owner);
    return all["owner.phone"] ? { "owner.phone": all["owner.phone"] } : {};
  }
  if (step === "you") return ownerProblems(d.owner);
  if (isPetStep(step))
    return Object.fromEntries(
      Object.entries(petsBad(d, now)).filter(([k]) => partOf(k) === step),
    );
  if (step === "stay") return wantProblems(d.want, d.pets as FormPet[], now);
  if (step === "review")
    return { ...petsBad(d, now), ...formProblems(toForm(d), now) };
  return {};
}

// A half-filled form is kept on the parent's own phone for a week, so a call
// or a closed tab doesn't lose it. Pictures aren't kept.
const KEY = "rpl-booking-draft";
const WEEK_MS = 7 * 86_400_000;

export function keepDraft(d: Draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), draft: d }));
  } catch {
    // Private windows can refuse; the form still works.
  }
}
export function dropDraft() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
export function savedDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { at, draft } = JSON.parse(raw) as { at: number; draft: Draft };
    if (Date.now() - at > WEEK_MS || !draft?.owner || !draft.pets?.length) {
      localStorage.removeItem(KEY);
      return null;
    }
    // A meal or medicine row that was opened and left blank does not come
    // back: those lists start closed, with only their Add button.
    const used = (r: Record<string, string>) =>
      Object.values(r).some((x) => `${x ?? ""}`.trim());
    return {
      ...draft,
      pets: draft.pets.map((p) => ({
        ...p,
        meals: (p.meals ?? []).filter(used),
        meds: (p.meds ?? []).filter(used),
      })),
    };
  } catch {
    return null;
  }
}
