"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { AddCustomer } from "./add";
import { PetProfile } from "./profile";
import { CustomersTable } from "./table";
import { PageHeader, PageTitle } from "@/components/app/page-header";
import { useMe } from "../me";
import { useRouter } from "next/navigation";

type Owner = { id: Id<"customers">; name: string };
type Panel = { kind: "pet"; id: Id<"pets"> } | { kind: "addPet"; owner: Owner };

/** Every pet parent and their pets, with each pet's profile one click away. */
export function Customers() {
  // Owners only. Staff who open it are sent Home.
  const admin = useMe().access === "admin";
  const router = useRouter();
  useEffect(() => {
    if (!admin) router.replace("/home");
  }, [admin, router]);
  const rows = useQuery(api.customers.pets, admin ? {} : "skip");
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
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <PageTitle>Customers</PageTitle>
          </div>
          <p className="mt-1.5 h-5 text-[14px] text-ink-soft tabular-nums">
            {rows &&
              `${rows.length} ${rows.length === 1 ? "pet" : "pets"}, ${owners} ${owners === 1 ? "parent" : "parents"}`}
          </p>
        </div>
      </PageHeader>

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
              owner={panel.owner}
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
