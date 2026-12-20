import type { Metadata, Viewport } from "next";
import "./globals.css";

const title = "TarmacDue: what the airline may owe you under Nigeria's Part 19";
const description =
  "Flight cancelled, delayed or bag missing in Nigeria? TarmacDue estimates the refund and compensation NCAR 2023 Part 19 gives you, shows the math, cites the section, and writes the letters to the airline and the NCAA.";

export const metadata: Metadata = {
  metadataBase: new URL("https://tarmacdue.vercel.app"),
  title,
  description,
  applicationName: "TarmacDue",
  openGraph: {
    type: "website",
    url: "https://tarmacdue.vercel.app",
    siteName: "TarmacDue",
    title,
    description,
    locale: "en_NG",
    images: [
      {
        url: "https://tarmacdue.vercel.app/og-image.png",
        width: 1200,
        height: 630,
        alt: "TarmacDue claim pass: LOS to ABV, estimated eligible claim ₦131,875 under NCAR 2023 Part 19",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["https://tarmacdue.vercel.app/og-image.png"],
  },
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
