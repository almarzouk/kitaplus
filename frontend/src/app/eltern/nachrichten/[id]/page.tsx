"use client";

import { useParams } from "next/navigation";
import { ThreadView } from "@/components/app/messages";

export default function ParentThread() {
  const { id } = useParams<{ id: string }>();
  return <ThreadView id={Number(id)} back="/eltern/nachrichten" />;
}
