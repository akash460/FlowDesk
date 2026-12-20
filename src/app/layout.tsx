import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import { isDevAuthStubEnabled } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlowDesk — Smart Queue for Clinics",
  description:
    "Calm, explainable patient-flow coordination for diagnostic centres (sample demo data).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let useDevStub = false;
  try {
    useDevStub = isDevAuthStubEnabled();
  } catch {
    // At build time or outside local dev stub, default to real ClerkProvider.
    useDevStub = false;
  }

  const content = (
    <html lang="en">
      <body className="min-h-screen bg-[#f8fafc] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );

  if (useDevStub) {
    return content;
  }

  return (
    <ClerkProvider signInUrl="/login" afterSignOutUrl="/">
      {content}
    </ClerkProvider>
  );
}
