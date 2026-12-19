import type { Metadata } from "next";
import { InvoiceView } from "@/components/app/invoices/view";

export const metadata: Metadata = { title: "Invoice · Risho's Paw Lounge" };

export default function InvoicePage() {
  return <InvoiceView />;
}
