import type { Metadata } from "next";
import localFont from "next/font/local";
import { ThemeProvider } from "@/components/theme-provider";
import NativeAuthReturn from "@/components/native-auth-return";
import "./globals.css";

const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
  fallback: ["Arial", "sans-serif"],
});

const dmSerifDisplay = localFont({
  src: "./fonts/dm-serif-display-latin.woff2",
  variable: "--font-dm-serif",
  weight: "400",
  display: "swap",
  preload: false,
  fallback: ["Georgia", "serif"],
});

export const metadata: Metadata = {
  title: "NoloTrack",
  description: "Gestione NCC — Noleggio Con Conducente",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="it"
      className={`${inter.variable} ${dmSerifDisplay.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>{children}</ThemeProvider>
        <NativeAuthReturn />
      </body>
    </html>
  );
}
