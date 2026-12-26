"use client";

import { ParentShell } from "@/components/app/parent-shell";
import { CurtainState } from "@/components/app/states";
import { SessionGate } from "@/lib/session";

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate area="parent" fallback={<CurtainState />}>
      <ParentShell>{children}</ParentShell>
    </SessionGate>
  );
}
