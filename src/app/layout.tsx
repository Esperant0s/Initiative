import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const description = "Find a time that works for the whole group. Shared scheduling for D&D campaigns, game nights and any plans with friends.";

export const metadata: Metadata = {
  // Absolute links for the preview image; on Vercel Next.js falls back to the production URL.
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined,
  title: { default: "Initiative", template: "%s · Initiative" },
  description,
  applicationName: "Initiative",
  openGraph: { title: "Initiative", description, siteName: "Initiative", type: "website" },
  twitter: { card: "summary_large_image", title: "Initiative", description },
  // Opened from an iPhone home screen, it runs full screen like an app.
  appleWebApp: { capable: true, title: "Initiative", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  // The phone's status bar and app switcher use the logo's dark colour.
  themeColor: "#1c1917",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // The theme script below adds class="dark" before React loads.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-stone-50 text-stone-900">
        <header className="mx-auto w-full max-w-5xl px-6 pt-5">
          <Link href="/" className="inline-flex items-center gap-2 font-semibold tracking-tight text-stone-900">
            <LogoMark size={28} />
            Initiative
          </Link>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="flex justify-center py-6">
          <ThemeToggle />
        </footer>
      </body>
    </html>
  );
}
