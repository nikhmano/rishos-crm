import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { normalizePhone } from "./clean";

function nextYear(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${Number(y) + 1}-${m}-${m === "02" && d === "29" ? "28" : d}`;
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A lead's vet visits belong to the pet once the pet is on file. Finds the
 * parent's old enquiries (same phone) about this pet (same name, or no name
 * given) and moves their vaccine visits onto the pet. A shot already given
 * goes on the pet's vaccine record too, so its history is all in one place.
 */
export async function linkLeadHistory(
  ctx: MutationCtx,
  petId: Id<"pets">,
  by: string,
) {
  const pet = await ctx.db.get("pets", petId);
  if (!pet) return 0;
  const parent = await ctx.db.get("customers", pet.customerId);
  if (!parent) return 0;
  const leads = await ctx.db
    .query("enquiries")
    .withIndex("by_phone", (q) => q.eq("phone", normalizePhone(parent.phone)))
    .take(20);
  let moved = 0;
  for (const lead of leads) {
    if (lead.petName?.trim() && !same(lead.petName, pet.name)) continue;
    const visits = await ctx.db
      .query("vaccineVisits")
      .withIndex("by_enquiry", (q) => q.eq("enquiryId", lead._id))
      .take(50);
    for (const visit of visits) {
      if (visit.petId) continue;
      let shotId = visit.shotId;
      if (visit.status === "given" && !shotId) {
        shotId = await ctx.db.insert("vaccinations", {
          petId,
          vaccine: visit.vaccine,
          givenOn: visit.date,
          dueOn: nextYear(visit.date),
          createdBy: by,
        });
        if (!pet.vaccinated)
          await ctx.db.patch("pets", petId, { vaccinated: true });
      }
      await ctx.db.patch("vaccineVisits", visit._id, { petId, shotId });
      moved += 1;
    }
  }
  return moved;
}
