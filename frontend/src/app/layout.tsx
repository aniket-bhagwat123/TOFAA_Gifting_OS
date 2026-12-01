import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { PwaRegister } from "@/components/pwa-register";
import { PAINT_BEFORE_FIRST_FRAME } from "@/lib/brand-cache";

export const metadata: Metadata = {
  title: "TOFAA Gifting OS",
  description: "Enterprise gifting operations workspace",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "TOFAA", statusBarStyle: "default" }
};

// viewportFit lets the app use the whole screen (safe-area insets pad it); the keyboard resizes the page, as in a native app.
export const viewport: Viewport = { themeColor: "#0B6B57", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // suppressHydrationWarning: the script below may colour <html> before React takes over.
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: PAINT_BEFORE_FIRST_FRAME }} /></head><body><Providers>{children}</Providers><PwaRegister /></body></html>;
}
