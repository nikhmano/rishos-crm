import { redirect } from "next/navigation";

// Notifications was taken out of the app. Old links land on Home.
export default function RemindersPage() {
  redirect("/home");
}
