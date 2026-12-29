import type { Metadata } from "next";
import { PublicConvex } from "@/components/public-convex";
import { Snap } from "@/components/snap/snap";

export const metadata: Metadata = {
  title: "Pet photo · Risho's Paw Lounge",
  robots: { index: false },
};

// Opened by scanning the QR code at the desk: one photo, then done.
export default async function SnapPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <PublicConvex>
      <Snap token={token} />
    </PublicConvex>
  );
}
