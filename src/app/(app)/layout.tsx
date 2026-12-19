import type { ReactNode } from "react";
import { StaffProvider } from "@/components/auth/StaffContext";
import { AppShell } from "@/components/layout/AppShell";

export default function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <StaffProvider>
      <AppShell>{children}</AppShell>
    </StaffProvider>
  );
}
