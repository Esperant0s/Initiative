import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="flex justify-center py-6">
          <ThemeToggle />
        </footer>
      </body>
    </html>
  );
}
