import type { Metadata } from "next";
import { Customers } from "@/components/app/customers/customers";

export const metadata: Metadata = { title: "Customers · Risho's Paw Lounge" };

export default function CustomersPage() {
  return <Customers />;
}
