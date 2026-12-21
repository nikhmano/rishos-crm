import { redirect } from "next/navigation";

// Approvals now sit beside the day's visits.
export default function ApprovalsPage() {
  redirect("/enquiries/visits");
}
