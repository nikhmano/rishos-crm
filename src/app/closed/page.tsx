import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Brand } from "@/components/brand";

export const metadata: Metadata = { title: "Back soon · Risho's Paw Lounge" };

/** What parents see while the app is being rebuilt. */
export default function ClosedPage() {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center px-6 py-16">
      <Brand tone="light" />
      <h1 className="mt-10 font-heading text-[30px] leading-[1.15] font-semibold tracking-[-0.02em] text-ink">
        We&rsquo;re rebuilding this page
      </h1>
      <p className="mt-3 text-[16px] leading-relaxed text-ink-soft">
        It will be back soon. Everything about the lounge is in one PDF: prices,
        what to bring, how a day goes, where we are and the terms of a stay.
      </p>
      <a
        href="/brand/rishos-paw-lounge.pdf"
        download="Rishos-Paw-Lounge.pdf"
        className="mt-7 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-sunflower px-5 text-[16px] font-semibold text-[#171717] transition active:scale-[0.98]"
      >
        <Download className="size-[18px]" />
        Download the PDF
      </a>
      <p className="mt-5 text-[15px] leading-relaxed text-ink-soft">
        To book, call or WhatsApp{" "}
        <a
          href="tel:+919900006817"
          className="font-medium text-ink underline underline-offset-4"
        >
          99000 06817
        </a>
        .
      </p>
    </main>
  );
}
