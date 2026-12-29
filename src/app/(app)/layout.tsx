import { Suspense, type ReactNode } from "react";
import Image from "next/image";
import { redirect } from "next/navigation";
import { ConvexClientProvider } from "@/components/convex-provider";
import { AppShell } from "@/components/app/shell";
import { currentStaff } from "@/lib/session";
import { PhoneInstall } from "@/components/phone-install";

// Every screen after sign-in. The background colour is the same one the sign-in
// screen fades to, so the hand-off has no flash.
export default function SignedInLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate flex min-h-[100dvh] flex-1 flex-col bg-app text-ink">
      {/* The sky behind every page, kept faint so the words stay easy to read. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-[url(/brand/sky.webp)] bg-cover bg-center opacity-[0.16] print:hidden"
      />
      <Suspense fallback={<Frame />}>
        <PhoneInstall>
          <Gate>{children}</Gate>
        </PhoneInstall>
      </Suspense>
    </div>
  );
}

async function Gate({ children }: { children: ReactNode }) {
  const me = await currentStaff();
  if (!me) redirect("/");
  return (
    // Keyed by person: a new sign-in gets a fresh database connection and token.
    <ConvexClientProvider key={me.id}>
      <AppShell
        me={{ id: me.id, name: me.name, role: me.role, access: me.access }}
      >
        {children}
      </AppShell>
    </ConvexClientProvider>
  );
}

/**
 * The app's outline while the signed-in screen loads: the sidebar on a
 * computer, the top bar on a phone. Never a blank page.
 */
function Frame() {
  const brand = (
    <span className="flex items-center gap-2.5">
      <Image src="/brand/mark.png" alt="" width={28} height={28} priority />
      <span className="font-heading text-[15px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink">
        Risho&rsquo;s Paw Lounge
      </span>
    </span>
  );
  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-(--side-bar) flex-col border-r border-white/10 bg-white/[0.045] backdrop-blur-2xl backdrop-saturate-150 md:flex">
        <div className="flex h-16 items-center px-5">{brand}</div>
      </aside>
      <header className="border-b border-line pt-[env(safe-area-inset-top)] md:hidden">
        <div className="flex h-16 items-center px-5">{brand}</div>
      </header>
    </>
  );
}
