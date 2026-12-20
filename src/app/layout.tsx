import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TarmacDue: what the airline owes you under Nigeria's Part 19",
  description:
    "Flight cancelled, delayed or bag missing in Nigeria? TarmacDue works out the refund and compensation NCAR 2023 Part 19 gives you, shows the math, cites the section, and writes the letters to the airline and the NCAA.",
};

export const viewport: Viewport = {
  themeColor: "#0b0f14",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
