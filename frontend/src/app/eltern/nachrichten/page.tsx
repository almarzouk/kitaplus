"use client";

import { useQuery } from "@tanstack/react-query";
import { ComposeDialog, ThreadList } from "@/components/app/messages";
import { PageHeader } from "@/components/app/page";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";

export default function ParentMessages() {
  const t = useT();
  const kids = useQuery({ queryKey: ["parent-overview"], queryFn: () => api<{ children: { id: number; first_name: string; last_name: string }[] }>("/parent/overview") });
  return (
    <>
      <PageHeader title={t("Nachrichten", "Messages")} actions={kids.data && <ComposeDialog base="/eltern/nachrichten" childOptions={kids.data.children.map((c) => ({ id: c.id, name: `${c.first_name} ${c.last_name}` }))} />} />
      <ThreadList base="/eltern/nachrichten" box="inbox" />
    </>
  );
}
