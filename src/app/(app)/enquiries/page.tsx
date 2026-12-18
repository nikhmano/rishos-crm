import { redirect } from "next/navigation";

// Leads come first.
export default function EnquiriesPage() {
  redirect("/enquiries/leads");
}
