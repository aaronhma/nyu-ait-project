import type { Metadata } from "next";
import { SiteNav } from "@/components/site-nav";
import { getCurrentUser } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "Polytrading - World's Best Prediction Market Trading Terminal",
  description: "The world's best prediction market trading terminal.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();

  return (
    <html lang="en">
      <body className="bg-white font-sans text-ink antialiased">
        <SiteNav user={user} />
        <main className="mx-auto max-w-[1200px] px-6 py-6">{children}</main>
      </body>
    </html>
  );
}
