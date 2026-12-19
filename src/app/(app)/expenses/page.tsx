import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Expenses } from "@/components/app/expenses/expenses";

export const metadata: Metadata = { title: "Expenses · Risho's Paw Lounge" };

export default function ExpensesPage() {
  return (
    <AdminOnly>
      <Expenses />
    </AdminOnly>
  );
}
