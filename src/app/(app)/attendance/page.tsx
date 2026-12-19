import type { Metadata } from "next";
import { Attendance } from "@/components/app/attendance/attendance";

export const metadata: Metadata = { title: "Attendance · Risho's Paw Lounge" };

export default function AttendancePage() {
  return <Attendance />;
}
