import type { Metadata } from "next";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlowDesk — The Intelligent Queue",
  description:
    "Explainable, resource-aware patient-flow orchestrator for diagnostic centres (fictional assessment dataset).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f6f8fb] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
