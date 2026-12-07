"use client";

import { ParentShell } from "@/components/app/parent-shell";
import { LoadingState } from "@/components/app/states";
import { SessionGate } from "@/lib/session";

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate area="parent" fallback={<LoadingState className="mx-auto max-w-3xl p-8" />}>
      <ParentShell>{children}</ParentShell>
    </SessionGate>
  );
}
