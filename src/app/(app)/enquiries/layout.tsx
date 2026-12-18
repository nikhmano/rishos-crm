import type { ReactNode } from "react";
import { EnquiriesFrame } from "@/components/app/enquiries/frame";

export default function EnquiriesLayout({ children }: { children: ReactNode }) {
  return <EnquiriesFrame>{children}</EnquiriesFrame>;
}
