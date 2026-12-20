"use client";

import { SignIn } from "@clerk/nextjs";

/**
 * Real Clerk Sign-In component rendered on /login when DEV_AUTH_STUB is disabled.
 * Supports email code / magic link / SSO as configured in your Clerk Dashboard.
 */
export function ClerkSignInBox() {
  return (
    <div className="flex flex-col items-center justify-center py-2">
      <SignIn
        routing="hash"
        forceRedirectUrl="/queue"
        fallbackRedirectUrl="/overview"
        appearance={{
          elements: {
            rootBox: "w-full",
            cardBox: "shadow-none border border-slate-200/80 rounded-2xl w-full",
            headerTitle: "text-slate-900 text-base font-semibold",
            headerSubtitle: "text-slate-500 text-xs",
            formButtonPrimary: "bg-blue-600 hover:bg-blue-700 text-sm font-medium",
          },
        }}
      />
    </div>
  );
}
