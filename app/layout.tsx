import type { Metadata } from "next";
import { Familjen_Grotesk, Spline_Sans_Mono } from "next/font/google";
import { AlertsProvider } from "@/components/alerts-provider";
import { OddsProvider } from "@/components/odds";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { getCurrentUser } from "@/lib/auth";
import { getOddsFormat } from "@/lib/odds";
import { realtimeEnabled } from "@/lib/realtime/start";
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
      // Tells lib/realtime/client.ts that this server has live feeds to
      // connect to. Under plain `next dev` there are none, and pages poll.
      data-realtime={realtimeEnabled() ? "on" : undefined}
      suppressHydrationWarning
    >
      <head>
        {/* Runs as the HTML parses, before first paint, so there is no flash of
            the wrong theme. React only warns about it in development, when an
            error makes it rebuild the page in the browser; fix that error and
            the warning goes with it. next/script's beforeInteractive is not a
            substitute: in the App Router it waits for Next's JavaScript. */}
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </head>
      <body className="flex min-h-full flex-col overflow-x-clip bg-canvas font-sans text-ink antialiased">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-40 focus:rounded-md focus:bg-paper focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <OddsProvider saved={odds}>
          {/* Checks the user's price alerts from every page, and shows the toast when one triggers. */}
          <AlertsProvider signedIn={user != null}>
            <SiteNav user={user} />
            {/* At least as tall as the window under the nav bar, so even a
                short page keeps the footer below the fold: its wordmark is
                met by scrolling, with its light, and never sits beside the
                page's own content. */}
            <main
              id="content"
              className="mx-auto min-h-[calc(100svh-var(--nav-height))] w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8"
            >
              {children}
            </main>
            <SiteFooter />
          </AlertsProvider>
        </OddsProvider>
      </body>
    </html>
  );
}
