import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { SendNotifications } from "@/components/app/send/send";

export const metadata: Metadata = {
  title: "Send notifications · Risho's Paw Lounge",
};

export default function SendPage() {
  return (
    <AdminOnly>
      <SendNotifications />
    </AdminOnly>
  );
}
