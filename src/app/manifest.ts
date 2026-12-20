import type { MetadataRoute } from "next";

// Lets the team install the CRM on their phones as an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/home",
    name: "Risho's Paw Lounge",
    short_name: "Paw Lounge",
    description: "Bookings, daily care and payments for Risho's Paw Lounge.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      {
        src: "/app-icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/app-icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/app-icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
