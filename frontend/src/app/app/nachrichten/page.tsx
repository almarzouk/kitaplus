"use client";

import { Suspense } from "react";
import { ComposeDialog, ThreadList } from "@/components/app/messages";
import { PageHeader } from "@/components/app/page";
import { UrlTabs, useTab } from "@/components/app/url-tabs";
import { useT } from "@/lib/i18n";

function Messages() {
  const t = useT();
  const tab = useTab(["inbox", "sent"]);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t("Nachrichten", "Messages")} description={t("Direkter Austausch mit Eltern, immer bezogen auf ein Kind.", "Direct exchange with parents, always about a child.")} actions={<ComposeDialog base="/app/nachrichten" searchChildren />} />
      <UrlTabs
        current={tab}
        tabs={[
          { value: "inbox", label: t("Posteingang", "Inbox") },
          { value: "sent", label: t("Gesendet", "Sent") },
        ]}
      />
      <ThreadList base="/app/nachrichten" box={tab} />
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense>
      <Messages />
    </Suspense>
  );
}
