"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Download } from "lucide-react";
import { EventList } from "@/components/app/event-list";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { api, fileUrl } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { EventItem } from "@/lib/types";

export default function ParentEvents() {
  const t = useT();
  const q = useQuery({ queryKey: ["events"], queryFn: () => api<EventItem[]>("/events") });
  return (
    <>
      <PageHeader
        title={t("Termine", "Events")}
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={fileUrl("/events.ics")}><Download /> {t("In Kalender übernehmen", "Add to calendar")}</a>
          </Button>
        }
      />
      <QueryView query={q} empty={<EmptyState icon={CalendarDays} title={t("Keine Termine", "No events")} />}>
        {(list) => <EventList events={list} />}
      </QueryView>
    </>
  );
}
