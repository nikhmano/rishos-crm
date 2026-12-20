"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { formatInr, parseRupees } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import { primary, quiet } from "../enquiries/shared";
import { packLine, speciesText, type Pack } from "./shared";

type Who = "dog" | "cat" | "any";
type Draft = {
  id?: Id<"packs">;
  name: string;
  who: Who;
  service: string;
  sessions: string;
  price: string;
  validDays: string;
};

const blank: Draft = {
  name: "",
  who: "dog",
  service: "Daycare",
  sessions: "10",
  price: "",
  validDays: "45",
};

/** Packs on sale: add one, change one, take one off sale. Admins only. */
export function Catalog({ packs }: { packs: Pack[] }) {
  const create = useMutation(api.packs.create);
  const update = useMutation(api.packs.update);
  const archive = useMutation(api.packs.archive);
  const [draft, setDraft] = useState<Draft | null>(
    packs.length === 0 ? blank : null,
  );
  const [saving, setSaving] = useState(false);

  const edit = (p: Pack) =>
    setDraft({
      id: p._id,
      name: p.name,
      who: p.species ?? "any",
      service: p.service,
      sessions: String(p.sessions),
      price: p.pricePaise !== undefined ? String(p.pricePaise / 100) : "",
      validDays: String(p.validDays),
    });

  const set = (k: keyof Draft) => (e: { target: { value: string } }) =>
    setDraft((d) => (d ? { ...d, [k]: e.target.value } : d));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const pricePaise = parseRupees(draft.price);
    if (!pricePaise) {
      toast.error("Enter a price above zero.");
      return;
    }
    const args = {
      name: draft.name,
      species: draft.who === "any" ? undefined : draft.who,
      service: draft.service,
      sessions: Number(draft.sessions),
      pricePaise,
      validDays: Number(draft.validDays),
    };
    setSaving(true);
    try {
      if (draft.id) await update({ id: draft.id, ...args });
      else await create(args);
      toast(draft.id ? "Pack saved" : `${draft.name.trim()} is on sale`);
      setDraft(null);
    } catch (err) {
      toast.error(errorText(err));
    }
    setSaving(false);
  };

  const toggle = async (p: Pack) => {
    try {
      await archive({ id: p._id, active: !p.active });
      toast(
        p.active ? `${p.name} taken off sale` : `${p.name} is back on sale`,
      );
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          Packs on sale
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          Changes here don&apos;t touch packs already sold.
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          {draft ? (
            <form onSubmit={submit} className="grid gap-5">
              <div>
                <Label htmlFor="pk-name">Name</Label>
                <input
                  id="pk-name"
                  className={field}
                  value={draft.name}
                  onChange={set("name")}
                  placeholder="10 Day Pack"
                  autoComplete="off"
                />
              </div>
              <div>
                <p className="mb-1.5 text-[13.5px] font-medium text-ink">For</p>
                <Choice
                  label="For"
                  value={draft.who}
                  options={[
                    { value: "dog", label: "Dogs" },
                    { value: "cat", label: "Cats" },
                    { value: "any", label: "Any pet" },
                  ]}
                  onChange={(who) => setDraft((d) => (d ? { ...d, who } : d))}
                />
              </div>
              <div>
                <Label htmlFor="pk-service" hint="What one session is">
                  Service
                </Label>
                <input
                  id="pk-service"
                  className={field}
                  value={draft.service}
                  onChange={set("service")}
                  autoComplete="off"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="min-w-0">
                  <Label htmlFor="pk-sessions">Sessions</Label>
                  <input
                    id="pk-sessions"
                    className={cn(field, "tabular-nums")}
                    inputMode="numeric"
                    value={draft.sessions}
                    onChange={set("sessions")}
                  />
                </div>
                <div className="min-w-0">
                  <Label htmlFor="pk-days">Valid days</Label>
                  <input
                    id="pk-days"
                    className={cn(field, "tabular-nums")}
                    inputMode="numeric"
                    value={draft.validDays}
                    onChange={set("validDays")}
                  />
                </div>
                <div className="min-w-0">
                  <Label htmlFor="pk-price">Price ₹</Label>
                  <input
                    id="pk-price"
                    className={cn(field, "tabular-nums")}
                    inputMode="decimal"
                    value={draft.price}
                    onChange={set("price")}
                    placeholder="6000"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                {packs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraft(null)}
                    className={quiet}
                  >
                    Back
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className={cn(primary, "min-w-28")}
                >
                  {saving ? "Saving" : draft.id ? "Save" : "Add pack"}
                </button>
              </div>
            </form>
          ) : (
            <>
              <ul>
                {packs.map((p) => (
                  <li
                    key={p._id}
                    className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0"
                  >
                    <button
                      type="button"
                      onClick={() => edit(p)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span
                        className={cn(
                          "block truncate text-[14.5px] font-medium",
                          p.active ? "text-ink" : "text-ink-soft",
                        )}
                      >
                        {p.name}
                        {p.pricePaise !== undefined && (
                          <span className="font-normal text-ink-soft tabular-nums">
                            , {formatInr(p.pricePaise)}
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[12.5px] text-ink-soft">
                        {packLine(p)}. {speciesText(p.species)}
                        {!p.active && ". Off sale"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggle(p)}
                      className="h-8 shrink-0 cursor-pointer rounded-lg px-2.5 text-[13px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
                    >
                      {p.active ? "Take off sale" : "Put back"}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setDraft(blank)}
                className={cn(quiet, "-ml-3 justify-self-start px-3")}
              >
                <Plus className="size-4" />
                New pack
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
