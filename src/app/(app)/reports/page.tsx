import { redirect } from "next/navigation";

// The month report lives on Home now. Old links land there.
export default function ReportsPage() {
  redirect("/home");
}
