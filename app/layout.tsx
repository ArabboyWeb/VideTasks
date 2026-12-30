import type { Metadata } from "next";
import { Instrument_Sans, Newsreader } from "next/font/google";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--app-font-sans",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--app-font-display",
  display: "swap",
});

const rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const basePath = rawBasePath && !rawBasePath.startsWith("/") ? `/${rawBasePath}` : rawBasePath;

export const metadata: Metadata = {
  title: "Vide Tasks AI",
  description:
    "Vide Tasks AI — muhim ishlarni rejalash, tartiblash va bajarish uchun AI asosidagi vazifalar makoni.",
  icons: {
    icon: `${basePath}/favicon.png`,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="uz" data-theme="light">
      <body className={`${instrumentSans.variable} ${newsreader.variable}`}>
        {children}
      </body>
    </html>
  );
}
