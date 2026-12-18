import type { Metadata } from "next";
import { Empty, Page } from "@/components/app/kit";

export const metadata: Metadata = { title: "Pets & owners · Risho's Paw Lounge" };

export default function PetsPage() {
  return (
    <Page>
      <Empty title="Being built" body="This screen is next. Its layout is being decided." />
    </Page>
  );
}
