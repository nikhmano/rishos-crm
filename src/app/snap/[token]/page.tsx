import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicConvex } from "@/components/public-convex";
import { Snap } from "@/components/snap/snap";

export const metadata: Metadata = {
  title: "Pet photo · Risho's Paw Lounge",
  robots: { index: false },
};

async function Camera({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <PublicConvex>
      <Snap token={token} />
    </PublicConvex>
  );
}

// Opened by scanning the QR code at the desk: one photo, then done.
export default function SnapPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Camera params={params} />
    </Suspense>
  );
}
