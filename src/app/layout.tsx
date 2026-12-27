import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import WorkspaceShell from "@/components/WorkspaceShell";
import ThemeProvider from "@/components/ThemeProvider";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "DocuFree — Your private document workspace", template: "%s | DocuFree" },
  description: "Free browser-based PDF, Word, spreadsheet and image tools. No signup, no watermark, and no document uploads.",
  applicationName: "DocuFree",
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning className={`${geist.variable} ${geistMono.variable}`}><body><ThemeProvider><WorkspaceShell>{children}</WorkspaceShell></ThemeProvider></body></html>;
}

