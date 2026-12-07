"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, MessageSquarePlus, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { EmptyState, ErrorState, LoadingState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/session";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { fmtDateTime, initials, relative } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { ThreadSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Thread {
  id: number;
  subject: string;
  child: { id: number; name: string } | null;
  participants: { id: number; name: string }[];
  messages: { id: number; body: string; created_at: string; sender: string; is_mine: boolean; read_by: { name: string; read_at: string | null }[] | null }[];
}

export function ThreadList({ base, box }: { base: string; box: string }) {
  const t = useT();
  const q = useQuery({ queryKey: ["messages", box], queryFn: () => api<ThreadSummary[]>("/messages", { query: { box } }) });
  return (
    <QueryView query={q} empty={<EmptyState title={box === "sent" ? t("Noch nichts gesendet", "Nothing sent yet") : t("Keine Nachrichten", "No messages")} />}>
      {(threads) => (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-[var(--shadow-card)]">
          {threads.map((m) => (
            <li key={m.id}>
              <Link href={`${base}/${m.id}`} className={cn("flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-accent/50", m.unread > 0 && "bg-primary-soft/40")}>
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold text-muted-foreground" aria-hidden>
                  {initials(m.sender)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate", m.unread > 0 ? "font-bold" : "font-semibold")}>{m.subject}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{relative(m.last_activity_at)}</span>
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {m.is_mine ? t("Von mir", "From me") : m.sender}
                    {m.child && ` · ${m.child.name}`}
                    {m.reply_count > 0 && ` · ${m.reply_count} ${m.reply_count === 1 ? t("Antwort", "reply") : t("Antworten", "replies")}`}
                  </span>
                </span>
                {m.unread > 0 && (
                  <span className="mt-1 grid min-w-5 place-items-center rounded-full bg-promo px-1.5 text-[11px] font-bold text-white tabular">
                    <span className="sr-only">{t("ungelesen", "unread")}: </span>
                    {m.unread}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </QueryView>
  );
}

export function ThreadView({ id, back }: { id: number; back: string }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["message", id], queryFn: () => api<Thread>(`/messages/${id}`) });
  const [body, setBody] = useState("");
  const isDemo = useSession().is_demo;
  useEffect(() => {
    // Demo-Konten sind schreibgeschützt: kein Gelesen-Marker.
    if (q.data && !isDemo) {
      void api(`/messages/${id}/read`, { method: "POST" })
        .then(() => {
          void qc.invalidateQueries({ queryKey: ["messages"] });
          void qc.invalidateQueries({ queryKey: ["notifications"] });
        })
        .catch(() => undefined);
    }
  }, [q.data, id, qc, isDemo]);
  const reply = useAction((text: string) => api(`/messages/${id}/reply`, { method: "POST", body: { body: text } }), {
    onSuccess: () => {
      setBody("");
      void q.refetch();
    },
    invalidate: [["messages"]],
  });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const th = q.data;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={back} className="text-sm text-muted-foreground hover:text-foreground">
        ← {t("Alle Nachrichten", "All messages")}
      </Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">{th.subject}</h1>
      <p className="text-sm text-muted-foreground">
        {th.child && `${th.child.name} · `}
        {th.participants.map((p) => p.name).join(", ")}
      </p>
      <ol className="mt-6 space-y-4">
        {th.messages.map((m) => (
          <li key={m.id} className={cn("flex", m.is_mine ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 shadow-sm", m.is_mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border bg-card")}>
              <p className={cn("text-xs font-semibold", m.is_mine ? "text-primary-foreground/80" : "text-primary")}>{m.is_mine ? t("Ich", "Me") : m.sender}</p>
              <p className="mt-1 whitespace-pre-line">{m.body}</p>
              <p className={cn("mt-1.5 flex items-center gap-1 text-[11px]", m.is_mine ? "text-primary-foreground/75" : "text-muted-foreground")}>
                {fmtDateTime(m.created_at)}
                {m.read_by && m.read_by.some((r) => r.read_at) && (
                  <span className="inline-flex items-center gap-0.5" title={m.read_by.filter((r) => r.read_at).map((r) => `${r.name} ${fmtDateTime(r.read_at)}`).join("\n")}>
                    · <CheckCheck className="size-3.5" aria-hidden /> {t("Gelesen", "Read")}
                  </span>
                )}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <form
        className="sticky bottom-0 mt-6 flex items-end gap-2 border-t bg-background/95 py-4 backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) reply.mutate(body.trim());
        }}
      >
        <label htmlFor="reply" className="sr-only">
          {t("Antwort", "Reply")}
        </label>
        <Textarea id="reply" value={body} onChange={(e) => setBody(e.target.value)} rows={2} placeholder={t("Antwort schreiben …", "Write a reply …")} className="flex-1" />
        <SubmitButton pending={reply.isPending} disabled={!body.trim()} size="icon" aria-label={t("Senden", "Send")}>
          <Send />
        </SubmitButton>
      </form>
    </div>
  );
}

/** Neue Nachricht zu einem Kind; Empfänger ergeben sich aus der Zuständigkeit. */
export function ComposeDialog({ base, childOptions, searchChildren }: { base: string; childOptions?: { id: number; name: string }[]; searchChildren?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [childId, setChildId] = useState<number | null>(childOptions?.length === 1 ? childOptions[0]!.id : null);
  const search = useQuery({
    queryKey: ["child-search", q],
    queryFn: () => api<{ id: number; first_name: string; last_name: string }[]>("/children", { query: { q, per_page: 8 } }),
    enabled: !!searchChildren && q.trim().length >= 2,
  });
  const recipients = useQuery({
    queryKey: ["recipients", childId],
    queryFn: () => api<{ id: number; name: string; role: string }[]>("/messages/recipients", { query: { child_id: childId! } }),
    enabled: childId !== null,
  });
  const send = useAction((b: { subject: string; body: string }) => api<{ id: number }>("/messages", { method: "POST", body: { ...b, child_id: childId } }), {
    success: t("Nachricht gesendet", "Message sent"),
    invalidate: [["messages"]],
    onSuccess: (r) => {
      setOpen(false);
      if (r?.id) router.push(`${base}/${r.id}`);
    },
  });
  const options = searchChildren ? (search.data ?? []).map((c) => ({ id: c.id, name: `${c.first_name} ${c.last_name}` })) : (childOptions ?? []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <MessageSquarePlus /> {t("Neue Nachricht", "New message")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Neue Nachricht", "New message")}</DialogTitle>
          <DialogDescription>{t("Nachrichten beziehen sich immer auf ein Kind. Die Empfänger ergeben sich aus der Zuständigkeit.", "Messages always concern a child. Recipients follow from responsibility.")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            send.mutate({ subject: String(f.get("subject")), body: String(f.get("body")) });
          }}
        >
          {searchChildren && (
            <Field label={t("Kind suchen", "Find child")} htmlFor="msg-q">
              <Input id="msg-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Mindestens 2 Buchstaben", "At least 2 letters")} autoComplete="off" />
            </Field>
          )}
          <Field label={t("Kind", "Child")} htmlFor="msg-child" required>
            <select id="msg-child" className={selectClass} value={childId ?? ""} onChange={(e) => setChildId(Number(e.target.value) || null)} required>
              <option value="">{t("Bitte wählen", "Please choose")}</option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          {recipients.data && (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">
              <span className="text-muted-foreground">{t("An", "To")}: </span>
              {recipients.data.length ? recipients.data.map((r) => r.name).join(", ") : t("Keine Empfänger", "No recipients")}
            </p>
          )}
          <Field label={t("Betreff", "Subject")} htmlFor="msg-subject" required>
            <Input id="msg-subject" name="subject" required maxLength={150} />
          </Field>
          <Field label={t("Nachricht", "Message")} htmlFor="msg-body" required>
            <Textarea id="msg-body" name="body" rows={5} required maxLength={5000} />
          </Field>
          <DialogFooter>
            <SubmitButton pending={send.isPending} disabled={!childId || recipients.data?.length === 0}>
              <Send /> {t("Senden", "Send")}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
