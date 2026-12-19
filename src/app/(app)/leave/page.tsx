import { redirect } from "next/navigation";

// Leave was taken out of the app. Old links land on attendance.
export default function LeavePage() {
  redirect("/attendance");
}
