import type { Metadata } from "next";
import { Invoices } from "@/components/app/invoices/invoices";

export const metadata: Metadata = { title: "Invoices · Risho's Paw Lounge" };

export default function InvoicesPage() {
  return <Invoices />;
}
