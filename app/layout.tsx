import type { Metadata } from "next";
import { IBM_Plex_Sans, Inter, JetBrains_Mono, DM_Serif_Display } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import NativeAuthReturn from "@/components/native-auth-return";
import "./globals.css";

const ibmSans = IBM_Plex_Sans({
  variable: "--font-ibm-sans",
  weight: ["300", "400", "500", "600"],
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  weight: ["300", "400", "500", "600"],
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  weight: ["400", "500"],
  subsets: ["latin"],
});

const dmSerifDisplay = DM_Serif_Display({
  variable: "--font-dm-serif",
  weight: ["400"],
  subsets: ["latin"],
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
      className={`${ibmSans.variable} ${inter.variable} ${jetbrainsMono.variable} ${dmSerifDisplay.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>{children}</ThemeProvider>
        <NativeAuthReturn />
      </body>
    </html>
  );
}
