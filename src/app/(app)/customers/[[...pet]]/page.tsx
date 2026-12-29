import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { People } from "@/components/app/people/people";
import { Profile } from "@/components/app/people/profile";

export const metadata: Metadata = { title: "Customers · Risho's Paw Lounge" };

// /customers is everyone, in piles. /customers/RPLC001 is one customer's
// profile. ?pet= (a pet's name clicked elsewhere) opens that pet's owner.
export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ pet?: string[] }>;
  searchParams: Promise<{ pet?: string | string[] }>;
}) {
  const [{ pet: path }, { pet }] = await Promise.all([params, searchParams]);
  const id = path?.[0] ?? (Array.isArray(pet) ? pet[0] : pet);
  return <AdminOnly>{id ? <Profile id={id} /> : <People />}</AdminOnly>;
}
