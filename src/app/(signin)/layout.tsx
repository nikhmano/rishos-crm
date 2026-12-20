import type { ReactNode } from "react";
import Image from "next/image";
import { Brand } from "@/components/brand";
import { GlassCard } from "@/components/glass-card";
import { StaffSignIn } from "@/components/staff-sign-in";
import { PublicConvex } from "@/components/public-convex";
import { NoKeyboard } from "@/components/no-keyboard";
import { Still } from "@/components/still";
import { photos } from "@/lib/photos";
import { PhoneInstall } from "@/components/phone-install";

/**
 * The sign-in screen lives in a layout shared by "/" (pick a face) and
 * "/profile" (enter the PIN). Moving between them, or refreshing after a
 * sign-in, keeps this screen and its animation on screen.
 */
export default function SignInLayout({ children }: { children: ReactNode }) {
  const hero = photos.lawnPoolAerial;
  return (
    <main className="relative isolate flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none bg-black">
      {/* Photo is pinned to the screen so it never stretches when the card grows. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
        <Image
          src={hero.src}
          alt=""
          fill
          priority
          sizes="100vw"
          placeholder="blur"
          blurDataURL={hero.blur}
          className="object-cover object-[35%_80%] saturate-[0.82] brightness-[0.97] contrast-[0.97]"
        />
        {/* Scrim keeps the logo readable on the roof and gives the card some separation. */}
        <div className="absolute inset-0 bg-black/10 bg-gradient-to-b from-black/35 via-transparent to-black/30 lg:bg-gradient-to-r lg:from-black/10 lg:via-transparent lg:to-black/30" />
      </div>

      <header className="px-5 py-5 md:px-10 md:py-7">
        <Brand tone="light" />
      </header>

      {/* The card keeps one size on both screens, so centring it never makes it move. */}
      <div className="flex min-h-0 flex-1 items-center px-4 pb-4 sm:px-6 sm:pb-6 lg:justify-end lg:px-[6vw] lg:pb-10">
        {/* Frosted look comes from a pre-blurred copy of the photo, not a live blur. */}
        <GlassCard
          aria-label="Sign in"
          image="/photos/location/location-01-glass.jpg"
          imageWidth={hero.width}
          imageHeight={hero.height}
          className="w-full rounded-[28px] border border-white/25 p-7 shadow-[0_1px_0_rgb(255_255_255/0.22)_inset,0_30px_80px_-20px_rgb(6_14_32/0.6)] sm:p-10 lg:max-w-[620px]"
        >
          <NoKeyboard />
          <Still>
            <PublicConvex>
              <StaffSignIn />
            </PublicConvex>
          </Still>
        </GlassCard>
      </div>
      <PhoneInstall>{children}</PhoneInstall>
    </main>
  );
}
