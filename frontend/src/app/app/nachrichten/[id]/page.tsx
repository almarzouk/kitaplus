"use client";

import { useParams } from "next/navigation";
import { ThreadView } from "@/components/app/messages";

export default function ThreadPage() {
  const { id } = useParams<{ id: string }>();
  return <ThreadView id={Number(id)} back="/app/nachrichten" />;
}
