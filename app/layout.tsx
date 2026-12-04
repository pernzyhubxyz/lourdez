import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lourdez | Policy stock",
  description: "Track policy stock quantities and recorded dates.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
