import type { Metadata } from "next";
import { Familjen_Grotesk, Spline_Sans_Mono } from "next/font/google";
import { OddsProvider } from "@/components/odds";
import { SiteNav } from "@/components/site-nav";
import { getCurrentUser } from "@/lib/auth";
import { getOddsFormat } from "@/lib/odds";
import { themeBoot } from "@/lib/theme-boot";
import "./globals.css";

const sans = Familjen_Grotesk({
  subsets: ["latin"],
  variable: "--font-familjen",
  display: "swap",
});

const mono = Spline_Sans_Mono({
  subsets: ["latin"],
  variable: "--font-spline",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Polytrading - World's Best Prediction Market Trading Terminal",
  description: "The world's best prediction market trading terminal.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [user, odds] = await Promise.all([getCurrentUser(), getOddsFormat()]);

  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </head>
      <body className="min-h-full overflow-x-clip bg-canvas font-sans text-ink antialiased">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-md focus:bg-paper focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <OddsProvider saved={odds}>
          <SiteNav user={user} />
          <main id="content" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
        </OddsProvider>
      </body>
    </html>
  );
}
