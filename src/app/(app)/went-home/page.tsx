import { redirect } from "next/navigation";

// Went home now lives in Customers: grey dot, last stay and its details.
export default function WentHomePage() {
  redirect("/customers");
}
