"use client";

import { FeesBoard } from "@/components/dashboard/fees";
import { GroupBoard } from "@/components/dashboard/group";
import { HouseBoard } from "@/components/dashboard/house";
import { can, useSession } from "@/lib/session";

/** Die Startseite richtet sich nach der Aufgabe: Haus im Blick, eigene Gruppe oder Beiträge. */
export default function Home() {
  const me = useSession();
  if (can(me, "ratio.read")) return <HouseBoard />;
  if (can(me, "attendance.read")) return <GroupBoard />;
  return <FeesBoard />;
}
