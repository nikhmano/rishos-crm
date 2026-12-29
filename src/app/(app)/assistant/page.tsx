import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Assistant } from "@/components/app/assistant/assistant";

export const metadata: Metadata = {
  title: "AI assistant · Risho's Paw Lounge",
};

export default function AssistantPage() {
  return (
    <AdminOnly>
      <Assistant />
    </AdminOnly>
  );
}
