"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useMe } from "@/components/app/me";

/** Where a pet's profile lives. Every pet has one id, used everywhere. */
// Opens the owner's profile on the Customers page, with this pet marked.
export const petHref = (petId: string) => `/customers?pet=${petId}`;

/**
 * A pet's name (or face) that opens their profile under Customers. It's a
 * span, not a link, so it can sit inside rows and tiles that are buttons
 * themselves; the tap stops here and doesn't also open the row.
 */
export function PetLink({
  petId,
  children,
  className,
}: {
  petId: string | null | undefined;
  children: ReactNode;
  className?: string;
}) {
  const router = useRouter();
  // Profiles live under Customers, which is for owners only.
  const admin = useMe().access === "admin";
  if (!petId || !admin) return <>{children}</>;
  return (
    <span
      role="link"
      title="Open profile"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        router.push(petHref(petId));
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        "cursor-pointer underline-offset-[3px] decoration-current/40 hover:underline",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** "Bruno & Daisy", each name opening its own profile. */
export function PetNames({
  pets,
  sep = " & ",
  last,
}: {
  pets: { _id: string; name: string }[];
  sep?: string;
  /** Joiner before the last name, e.g. " and ". Defaults to sep. */
  last?: string;
}) {
  return (
    <>
      {pets.map((p, i) => (
        <span key={p._id}>
          {i > 0 && (i === pets.length - 1 ? (last ?? sep) : sep)}
          <PetLink petId={p._id}>{p.name}</PetLink>
        </span>
      ))}
    </>
  );
}

/**
 * A sentence with the pet's name in it ("Bruno turns 4"), where the name
 * opens the profile. Falls back to plain text when the name isn't there.
 */
export function LinkedTitle({
  text,
  names,
  ids,
}: {
  text: string;
  names: string[];
  ids: string[];
}) {
  const i = names.findIndex((n, k) => ids[k] && text.includes(n));
  if (i < 0) return <>{text}</>;
  const at = text.indexOf(names[i]);
  return (
    <>
      {text.slice(0, at)}
      <PetLink petId={ids[i]}>{names[i]}</PetLink>
      {text.slice(at + names[i].length)}
    </>
  );
}
