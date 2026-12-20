"use client";

import { useEffect, type ReactNode } from "react";
import { useClerk } from "@clerk/nextjs";

/**
 * Exposes Clerk signOut safely to StaffContext ONLY when ClerkProvider is mounted.
 * Never rendered during local DEV_AUTH_STUB development.
 */
export function ClerkSignOutBinder({
  onBind,
}: {
  onBind: (fn: (() => Promise<void>) | null) => void;
}) {
  const clerk = useClerk();

  useEffect(() => {
    onBind(async () => {
      await clerk.signOut({ redirectUrl: "/" });
    });
    return () => {
      onBind(null);
    };
  }, [clerk, onBind]);

  return null;
}

export function ClerkBoundaryWrapper({
  enabled,
  children,
  provider,
}: {
  enabled: boolean;
  children: ReactNode;
  provider: (node: ReactNode) => ReactNode;
}) {
  return enabled ? <>{provider(children)}</> : <>{children}</>;
}
