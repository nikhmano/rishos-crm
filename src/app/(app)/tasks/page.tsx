import { redirect } from "next/navigation";

// The old Tasks board is now two pages.
export default function TasksPage() {
  redirect("/pet-care");
}
