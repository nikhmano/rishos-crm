import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Home } from "@/components/app/home";
import { ARCHIVED, OPEN_PAGES } from "@/lib/archived";
import { currentStaff } from "@/lib/session";
import { openerFor, screensFor } from "@/lib/staff";

export const metadata: Metadata = { title: "Home · Risho's Paw Lounge" };

// Home is for owners. Everyone else starts on Lounge.
export default async function HomePage() {
  const me = await currentStaff();
  if (me && me.access !== "admin") {
    // During the rebuild they go to the first page of theirs that is open.
    const mine = screensFor(me) ?? [];
    const opener = openerFor(me);
    const first = [...(opener ? [opener] : []), ...mine].find((h) =>
      OPEN_PAGES.includes(h),
    );
    if (ARCHIVED && first) redirect(first);
    if (ARCHIVED)
      return (
        <main className="px-6 py-16">
          <h1 className="font-heading text-[26px] font-semibold tracking-[-0.02em] text-ink">
            The app is being rebuilt
          </h1>
          <p className="mt-2 max-w-[46ch] text-[15px] text-ink-soft">
            Your pages will be back soon. Ask the owners if you need something
            in the meantime.
          </p>
        </main>
      );
    redirect("/bookings");
  }
  return <Home />;
}
