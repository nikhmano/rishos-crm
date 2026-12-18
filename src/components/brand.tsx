import Image from "next/image";
import { cn } from "@/lib/utils";

/** Risho's Paw Lounge wordmark. `tone` picks text colour for light or photo backgrounds. */
export function Brand({
  tone = "dark",
  className,
}: {
  tone?: "dark" | "light";
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="grid size-10 place-items-center rounded-[12px] bg-white shadow-[0_1px_2px_rgb(11_25_60/0.12),0_6px_16px_-6px_rgb(11_25_60/0.35)]">
        <Image src="/brand/mark.png" alt="" width={28} height={28} priority />
      </span>
      <span
        className={cn(
          "font-heading text-[17px] font-semibold tracking-[-0.01em]",
          tone === "light"
            ? "text-white [text-shadow:0_1px_12px_rgb(0_0_0/0.35)]"
            : "text-[#1F3F6E]",
        )}
      >
        Risho&rsquo;s Paw Lounge
      </span>
    </span>
  );
}
