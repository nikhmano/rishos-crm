import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  Caveat,
  Geist,
  Geist_Mono,
} from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkEnabled } from "@/lib/clerk";
import "./globals.css";
import { NoCopy } from "@/components/no-copy";
import { NoZoom } from "@/components/no-zoom";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const display = Bricolage_Grotesque({
  variable: "--font-display",
  subsets: ["latin"],
});

// Handwriting, for the little notes scribbled next to a figure.
const hand = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: "Risho's Paw Lounge",
  description:
    "Bookings, daily updates and the run sheet for Risho's Paw Lounge.",
  // Installed on a phone's home screen, it opens full screen like an app.
  appleWebApp: {
    capable: true,
    title: "Paw Lounge",
    statusBarStyle: "black-translucent",
  },
  icons: { apple: "/app-icons/apple-180.png" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  // Zoom is locked; see <NoZoom> for the browsers that ignore this.
  maximumScale: 1,
  userScalable: false,
  // Lets the app draw under the notch and home bar; the shell pads for them.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const page = (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${hand.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <NoCopy />
        <NoZoom />
        {children}
      </body>
    </html>
  );
  return clerkEnabled ? <ClerkProvider>{page}</ClerkProvider> : page;
}
