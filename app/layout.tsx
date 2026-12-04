import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lourdez | Insurance inventory",
  description: "A simple car insurance sales and payment tracker.",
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
