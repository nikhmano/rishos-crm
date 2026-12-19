import { Suspense } from "react";
import { ParentHome } from "@/components/parent/home";

export default function PetHomePage() {
  // Reads today's date on the phone, so it renders on each visit.
  return (
    <Suspense fallback={null}>
      <ParentHome />
    </Suspense>
  );
}
