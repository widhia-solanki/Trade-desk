import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Trade Desk · Export outreach", description: "Discover, review and contact export buyers." };
export default function Layout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
