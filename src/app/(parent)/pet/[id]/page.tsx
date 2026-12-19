import { Suspense } from "react";
import { PetPage } from "@/components/parent/pet-page";

export default function OnePetPage() {
  return (
    <Suspense fallback={null}>
      <PetPage />
    </Suspense>
  );
}
