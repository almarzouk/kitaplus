"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpenCheck, CalendarDays, ChevronRight, Megaphone, Thermometer, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { GroupChip } from "@/components/app/kita";
import { StatusBadge, ToneBadge } from "@/components/app/page";
import { EmptyState, ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { fmtAge, fmtDate, fmtTime, fmtWeekday, initials, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ATTENDANCE_STATE } from "@/lib/labels";
import { useSession } from "@/lib/session";
import type { Age, Announcement, ConsentForm, EventItem } from "@/lib/types";

interface ParentChild {
  id: number;
  facility_id: number;
  first_name: string;
  last_name: string;
  birth_date: string;
  age: Age;
  group: { id: number; name: string; color: string } | null;
  today: { state: string; check_in_at: string | null; check_out_at: string | null; picked_up_by: string | null; absence: { reason: string; note: string | null } | null; meal: string | null };
}

export default function ParentHome() {
  const t = useT();
  const me = useSession();
  const overview = useQuery({ queryKey: ["parent-overview"], queryFn: () => api<{ children: ParentChild[]; unread_messages: number }>("/parent/overview") });
  const announcements = useQuery({ queryKey: ["announcements"], queryFn: () => api<Announcement[]>("/announcements") });
  const consents = useQuery({ queryKey: ["consents"], queryFn: () => api<ConsentForm[]>("/consent-forms") });
  const events = useQuery({ queryKey: ["events"], queryFn: () => api<EventItem[]>("/events") });
  if (overview.isPending) return <LoadingState />;
  if (overview.isError) return <ErrorState error={overview.error} onRetry={() => overview.refetch()} />;
  const today = todayIso();
  const unreadNews = (announcements.data ?? []).filter((a) => a.requires_read_receipt && !a.read_at);
  const openConsents = (consents.data ?? []).filter((c) => c.is_open && c.my_children?.some((x) => x.answer === null));
  const next = (events.data ?? []).filter((e) => e.starts_at.slice(0, 10) >= today).slice(0, 3);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">
          {t("Hallo", "Hello")} {me.first_name}!
        </h1>
        <p className="text-sm text-muted-foreground">{new Intl.DateTimeFormat("de-DE", { dateStyle: "full", timeZone: "Europe/Berlin" }).format(new Date())}</p>
      </div>

      {overview.data.children.length === 0 ? (
        <EmptyState title={t("Noch kein Kind verknüpft", "No child linked yet")} hint={t("Die Kita verknüpft Ihr Konto mit Ihrem Kind.", "The Kita links your account to your child.")} />
      ) : (
        <ul className="space-y-3">
          {overview.data.children.map((c) => (
            <li key={c.id}>
              <Link href={`/eltern/kind/${c.id}`} className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)] transition-colors hover:border-primary/40">
                <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary-soft text-lg font-extrabold text-primary" aria-hidden>
                  {initials(`${c.first_name} ${c.last_name}`)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold">{c.first_name}</span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <GroupChip group={c.group} /> {fmtAge(c.age)}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
                    <StatusBadge map={ATTENDANCE_STATE} value={c.today.state} />
                    {c.today.check_in_at && (
                      <span className="text-muted-foreground">
                        {t("seit", "since")} {fmtTime(c.today.check_in_at)}
                      </span>
                    )}
                    {c.today.check_out_at && (
                      <span className="text-muted-foreground">
                        {fmtTime(c.today.check_out_at)} {c.today.picked_up_by && `· ${c.today.picked_up_by}`}
                      </span>
                    )}
                    {c.today.meal === "ordered" && (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <UtensilsCrossed className="size-3.5" aria-hidden /> {t("Essen bestellt", "Lunch ordered")}
                      </span>
                    )}
                  </span>
                </span>
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Button asChild size="lg" variant="outline" className="h-14 w-full justify-start text-base">
        <Link href="/eltern/abwesenheit">
          <Thermometer className="text-promo" /> {t("Kind krank- oder abmelden", "Report child sick or absent")}
        </Link>
      </Button>

      {openConsents.length > 0 && (
        <section aria-labelledby="h-consents" className="rounded-2xl border border-info/30 bg-info-soft p-4">
          <h2 id="h-consents" className="flex items-center gap-2 font-bold text-info">
            <BookOpenCheck className="size-5" aria-hidden /> {t("Ihre Antwort wird erbeten", "Your answer is needed")}
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {openConsents.map((c) => (
              <li key={c.id}>
                <Link href="/eltern/einverstaendnisse" className="font-semibold underline-offset-4 hover:underline">
                  {c.title}
                </Link>{" "}
                · {t("bis", "by")} {fmtDate(c.due_date)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="h-news">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="h-news" className="flex items-center gap-2 font-bold">
            <Megaphone className="size-5 text-primary" aria-hidden /> {t("Mitteilungen", "Announcements")}
          </h2>
          <Link href="/eltern/mitteilungen" className="text-sm font-semibold text-primary">
            {t("Alle", "All")}
          </Link>
        </div>
        {(announcements.data ?? []).slice(0, 2).map((a) => (
          <article key={a.id} className="mb-2 rounded-2xl border bg-card p-4">
            <p className="flex items-center justify-between gap-2 font-semibold">
              {a.title}
              {a.requires_read_receipt && !a.read_at && <ToneBadge tone="promo">{t("Neu", "New")}</ToneBadge>}
            </p>
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{a.body}</p>
          </article>
        ))}
        {unreadNews.length > 2 && (
          <p className="text-sm text-muted-foreground">
            +{unreadNews.length - 2} {t("weitere ungelesene", "more unread")}
          </p>
        )}
      </section>

      <section aria-labelledby="h-events">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="h-events" className="flex items-center gap-2 font-bold">
            <CalendarDays className="size-5 text-primary" aria-hidden /> {t("Nächste Termine", "Upcoming events")}
          </h2>
          <Link href="/eltern/termine" className="text-sm font-semibold text-primary">
            {t("Alle", "All")}
          </Link>
        </div>
        {next.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Keine anstehenden Termine", "No upcoming events")}</p>
        ) : (
          <ul className="divide-y rounded-2xl border bg-card">
            {next.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-20 shrink-0 font-bold text-primary">
                  {fmtWeekday(e.starts_at)} {fmtDate(e.starts_at).slice(0, 6)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{e.title}</span>
                  <span className="text-muted-foreground">{e.closed_day ? t("Kita geschlossen", "Kita closed") : fmtTime(e.starts_at)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
