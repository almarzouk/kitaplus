import { hourOf, type DayBand } from "@/components/world/day-picture";
import { AGE_BAND, lbl } from "@/lib/labels";
import type { RatioCheck, RatioRule, Shift } from "@/lib/types";

export const STAFF_REASON: Record<string, { de: string; en: string }> = {
  krank: { de: "krank", en: "ill" },
  urlaub: { de: "Urlaub", en: "on holiday" },
  fortbildung: { de: "Fortbildung", en: "in training" },
};

/** Vorschau einer Vertretung: wer, bei welcher Gruppe, von wann bis wann. */
export interface Help {
  staff: number;
  name: string;
  band: string;
  from: number;
  to: number;
}

/** Schlüsselprüfung und Schichten eines Tages als Bänder für das Tagesbild. */
export function bandsOf(check: RatioCheck, { rules, shifts, help = [], place, locale }: { rules: RatioRule[]; shifts: Shift[]; help?: Help[]; place?: string; locale: "de" | "en" }): DayBand[] {
  const per = Object.fromEntries(rules.map((r) => [r.age_band, r.children_per_staff]));
  return check.groups.map((g, k) => {
    const key = String(g.group_id);
    const mine = help.filter((h) => h.band === key);
    return {
      key,
      name: g.group,
      color: g.color,
      place: k === 0 ? place : undefined,
      // Geschützte Leerzeichen: die Zeile bricht nur nach dem Komma um.
      note: `${g.children_expected}\u00a0${locale === "en" ? "children" : "Kinder"}, ${lbl(AGE_BAND, g.age_band, locale).replaceAll(" ", "\u00a0")}`,
      per: per[g.age_band] ?? per.mixed ?? 10,
      slots: g.slots.map((s) => ({ hour: s.hour, children: s.children, staff: s.staff, required: s.required, helpers: mine.filter((h) => s.hour >= h.from && s.hour < h.to).length })),
      people: [
        ...shifts
          .filter((s) => s.group_id === g.group_id)
          .map((s) => {
            const away = g.absent_staff.find((a) => a.staff_id === s.staff_id);
            return { key: `s${s.id}`, name: s.staff, from: hourOf(s.starts_at), to: hourOf(s.ends_at), away: away ? lbl(STAFF_REASON, away.reason, locale) : null, href: `/app/personal/${s.staff_id}` };
          })
          .sort((a, b) => a.from - b.from),
        ...mine.map((h) => ({ key: `h${h.staff}`, name: h.name, from: h.from, to: h.to, helper: true })),
      ],
    };
  });
}
