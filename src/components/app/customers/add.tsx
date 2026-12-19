"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BreedPicker } from "@/components/breed-picker";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import { primary, quiet } from "../enquiries/shared";
import { DayField } from "./shared";

type Species = "dog" | "cat" | "other";
type Sex = "male" | "female";

const digitsOf = (s: string) => {
  let d = s.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
};

/**
 * A new owner and their first pet, or one more pet for an owner already saved
 * (pass `owner`).
 */
export function AddCustomer({
  owner,
  onAdded,
  onAddPetFor,
  onCancel,
}: {
  owner?: { id: Id<"customers">; name: string };
  onAdded: (petId: Id<"pets">) => void;
  /** The phone is already saved: add the pet to that owner instead. */
  onAddPetFor: (owner: { id: Id<"customers">; name: string }) => void;
  onCancel: () => void;
}) {
  const createOwner = useMutation(api.customers.create);
  const createPet = useMutation(api.pets.create);

  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [species, setSpecies] = useState<Species | undefined>();
  const [petName, setPetName] = useState("");
  const [breed, setBreed] = useState("");
  const [sex, setSex] = useState<Sex | undefined>();
  const [birthDate, setBirthDate] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const digits = digitsOf(phone);
  const existing = useQuery(
    api.customers.byPhone,
    !owner && digits.length >= 7 ? { phone: digits } : "skip",
  );
  const taken = !owner && digits.length >= 7 ? existing : null;

  const ownerReady =
    owner !== undefined ||
    (name.trim() !== "" && digits.length >= 7 && !taken);
  const ready = ownerReady && petName.trim() !== "" && species !== undefined;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !species) return;
    setSaving(true);
    try {
      const customerId =
        owner?.id ??
        (await createOwner({
          name,
          phone: digits,
          email: email || undefined,
          address: address || undefined,
        }));
      const petId = await createPet({
        customerId,
        name: petName,
        species,
        breed: breed && breed !== "Not sure" ? breed : undefined,
        sex,
        birthDate,
        vaccinated: false,
      });
      toast(
        owner
          ? `${petName.trim()} added for ${owner.name}`
          : `${name.trim()} and ${petName.trim()} added`,
      );
      onAdded(petId);
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          {owner ? "Add pet" : "Add customer"}
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          {owner
            ? `Another pet for ${owner.name}.`
            : "The owner and their first pet. More pets can be added later."}
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-8 px-6 pb-8">
          {!owner && (
            <Group title="Owner">
              <div>
                <Label htmlFor="new-phone">Phone</Label>
                <input
                  id="new-phone"
                  className={cn(field, "tabular-nums")}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  inputMode="tel"
                  autoComplete="off"
                  autoFocus
                  aria-invalid={taken ? true : undefined}
                />
                {/* Fixed height, so the form doesn't jump when the note shows. */}
                <div className="flex h-8 items-center gap-2 text-[13px]">
                  {taken && (
                    <>
                      <span className="text-terracotta">
                        Already saved for {taken.name}.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onAddPetFor({ id: taken._id, name: taken.name })
                        }
                        className="cursor-pointer font-medium text-sunflower hover:underline"
                      >
                        Add a pet for them
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div>
                <Label htmlFor="new-name">Name</Label>
                <input
                  id="new-name"
                  className={field}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div>
                <Label htmlFor="new-email" hint="Optional">
                  Email
                </Label>
                <input
                  id="new-email"
                  className={field}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  inputMode="email"
                  autoComplete="off"
                />
              </div>
              <div>
                <Label htmlFor="new-address" hint="Optional">
                  Address
                </Label>
                <input
                  id="new-address"
                  className={field}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </Group>
          )}

          <Group title={owner ? "Pet" : "First pet"}>
            <Choice
              label="Dog or cat"
              value={species}
              options={[
                { value: "dog", label: "Dog" },
                { value: "cat", label: "Cat" },
                { value: "other", label: "Other" },
              ]}
              onChange={(v) => {
                if (v !== species) setBreed("");
                setSpecies(v);
              }}
            />
            <div>
              <Label htmlFor="new-pet">Pet&rsquo;s name</Label>
              <input
                id="new-pet"
                className={field}
                value={petName}
                onChange={(e) => setPetName(e.target.value)}
                autoComplete="off"
                autoFocus={Boolean(owner)}
              />
            </div>
            <div>
              <Label htmlFor="new-breed" hint="Optional">
                Breed
              </Label>
              <BreedPicker
                id="new-breed"
                species={species}
                value={breed}
                onChange={setBreed}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label hint="Optional">Sex</Label>
                <Choice
                  label="Sex"
                  value={sex}
                  options={[
                    { value: "male", label: "Male" },
                    { value: "female", label: "Female" },
                  ]}
                  onChange={setSex}
                />
              </div>
              <div>
                <Label htmlFor="new-bday" hint="Optional">
                  Birthday
                </Label>
                <DayField
                  id="new-bday"
                  value={birthDate}
                  onChange={setBirthDate}
                  notAfter={today()}
                  years
                />
              </div>
            </div>
          </Group>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" onClick={onCancel} className={quiet}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={!ready || saving}
          className={cn(primary, "min-w-32")}
        >
          {owner ? "Add pet" : "Add customer"}
        </button>
      </div>
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4">
      <legend className="mb-3 text-[13px] font-medium text-ink-soft">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}
