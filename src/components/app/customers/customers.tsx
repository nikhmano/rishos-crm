"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { primary } from "../enquiries/shared";
import { SectionSwitch } from "../section-switch";
import { AddCustomer } from "./add";
import { PetProfile } from "./profile";
import { CustomersTable } from "./table";

type Owner = { id: Id<"customers">; name: string };
type Panel =
  | { kind: "pet"; id: Id<"pets"> }
  | { kind: "new" }
  | { kind: "addPet"; owner: Owner };

/** Every pet parent and their pets, with each pet's profile one click away. */
export function Customers() {
  const rows = useQuery(api.customers.pets);
  // /customers/<pet id> opens that pet's profile: every pet name in the app
  // links here, and a refresh keeps it open.
  const params = useParams<{ pet?: string[] }>();
  const linked = params.pet?.[0] as Id<"pets"> | undefined;
  const [open, setOpen] = useState(Boolean(linked));
  // Kept after closing, so the content doesn't vanish while the panel slides out.
  const [panel, setPanel] = useState<Panel | null>(
    linked ? { kind: "pet", id: linked } : null,
  );
  const [opened, setOpened] = useState(0);
  const show = (p: Panel) => {
    setPanel(p);
    setOpened((n) => n + 1);
    setOpen(true);
  };
  const close = () => setOpen(false);

  // The address follows the open profile.
  const shownPet = open && panel?.kind === "pet" ? panel.id : null;
  useEffect(() => {
    const url = shownPet ? `/customers/${shownPet}` : "/customers";
    if (window.location.pathname !== url)
      window.history.replaceState(null, "", url);
  }, [shownPet]);

  const owners = rows ? new Set(rows.map((r) => r.customerId)).size : undefined;

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-10 pb-20 duration-500 sm:px-8 lg:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
              Customers
            </h1>
            <SectionSwitch group="customers" />
          </div>
          <p className="mt-1.5 h-5 text-[14px] text-ink-soft tabular-nums">
            {rows &&
              `${rows.length} ${rows.length === 1 ? "pet" : "pets"}, ${owners} ${owners === 1 ? "owner" : "owners"}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => show({ kind: "new" })}
          className={primary}
        >
          <Plus className="size-4" strokeWidth={2.4} />
          Add customer
        </button>
      </div>

      <CustomersTable rows={rows} onOpen={(id) => show({ kind: "pet", id })} />

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[560px]"
        >
          {panel?.kind === "pet" ? (
            <PetProfile
              key={`${panel.id}${opened}`}
              petId={panel.id}
              onSwitch={(id) => show({ kind: "pet", id })}
              onAddPet={(owner) => show({ kind: "addPet", owner })}
              onClose={close}
            />
          ) : panel ? (
            <AddCustomer
              key={`add${opened}`}
              owner={panel.kind === "addPet" ? panel.owner : undefined}
              onAdded={(id) => show({ kind: "pet", id })}
              onAddPetFor={(owner) => show({ kind: "addPet", owner })}
              onCancel={close}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </main>
  );
}
