"use client";

import { useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { HeaderTools } from "@/components/app/header-tools";
import { petHref } from "@/components/app/pet-link";
import { useMe } from "@/components/app/me";
import { today } from "@/lib/day";
import { Manage } from "../bookings/manage";
import { PageHeader, PageTitle } from "../page-header";

/**
 * Business as usual: today's schedule for every pet staying, a row per pet
 * and a column per slot, ticked off as the team goes.
 */
export function Bau() {
  const day = today();
  const data = useQuery(api.rooms.board, { from: day, to: day });
  const router = useRouter();
  // Profiles live under Customers, which is for owners only.
  const admin = useMe().access === "admin";
  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1320px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>BAU</PageTitle>
        <div className="flex items-center gap-2">
          <HeaderTools />
        </div>
      </PageHeader>
      <Manage
        data={data}
        date={day}
        onOpen={(key) => {
          const s = data?.stays.find((x) => x.key === key);
          if (s && admin) router.push(petHref(s.petId));
        }}
      />
    </main>
  );
}
