"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { GroupDot } from "@/components/app/kita";
import { Button } from "@/components/ui/button";
import { DayLegend, DayPicture, gapsOf, missingIn, type DayBand, type Person } from "@/components/world/day-picture";
import { clock, DAY_FROM, DAY_TO, Peg } from "@/components/world/shapes";
import { useT } from "@/lib/i18n";

/** Beispielhaus: Kinder je Stunde von 7 bis 17 Uhr und die Schichten des Teams. */
const HOUSE = [
  {
    key: "otter",
    name: "Otter",
    color: "teal",
    per: 10,
    de: "20\u00a0Kinder, über\u00a03\u00a0Jahren",
    en: "20\u00a0children, over\u00a03",
    children: [5, 13, 19, 20, 20, 20, 18, 13, 8, 4],
    people: [
      ["Paula", 7, 13],
      ["Jannis", 8, 15],
      ["Ruth", 13, 17],
    ],
  },
  {
    key: "igel",
    name: "Igel",
    color: "amber",
    per: 4,
    de: "11\u00a0Kinder, unter\u00a03\u00a0Jahren",
    en: "11\u00a0children, under\u00a03",
    children: [3, 7, 10, 11, 11, 11, 10, 7, 4, 2],
    people: [
      ["Miriam", 7, 14],
      ["Tarek", 8, 16],
      ["Lena", 9, 17],
      ["Oskar", 8, 12],
      ["Hatice", 11, 15],
    ],
  },
] as const;
const SUBS = ["Nina", "Emre"];
/** So beginnt das Beispiel: eine Krankmeldung, noch keine Vertretung. */
const START_ILL = ["Paula"];

interface Cover {
  name: string;
  band: string;
  from: number;
  to: number;
}

/** Das Bild der Leitung zum Ausprobieren: eine Person krankmelden, Lücken sehen, Vertretung holen. */
export function PlayDay() {
  const t = useT();
  const [hour, setHour] = useState(9.5);
  const [ill, setIll] = useState<string[]>(START_ILL);
  const [cover, setCover] = useState<Cover[]>([]);

  const build = (sick: string[], help: Cover[]): DayBand[] =>
    HOUSE.map((g) => {
      const on = (from: number, to: number, h: number) => h >= from && h < to;
      return {
        key: g.key,
        name: g.name,
        color: g.color,
        note: t(g.de, g.en),
        per: g.per,
        slots: g.children.map((n, i) => {
          const h = DAY_FROM + i;
          return { hour: h, children: n, staff: g.people.filter(([name, a, b]) => !sick.includes(name) && on(a, b, h)).length, required: Math.ceil(n / g.per), helpers: help.filter((c) => c.band === g.key && on(c.from, c.to, h)).length };
        }),
        people: [
          ...g.people.map(([name, from, to]): Person => ({ key: name, name, from, to, away: sick.includes(name) ? t("krank", "ill") : null })),
          ...help.filter((c) => c.band === g.key).map((c): Person => ({ key: c.name, name: c.name, from: c.from, to: c.to, helper: true })),
        ],
      };
    });
  const bands = build(ill, cover);
  const gaps = bands.flatMap(gapsOf);
  const slot = Math.min(DAY_TO - 1, Math.floor(hour));
  const short = bands.reduce((s, b) => s + missingIn(b.slots.find((x) => x.hour === slot)), 0);
  const free = SUBS.filter((n) => !cover.some((c) => c.name === n));

  const toggle = (band: DayBand, p: Person) => {
    if (p.helper) return setCover(cover.filter((c) => c.name !== p.name));
    const next = ill.includes(p.name) ? ill.filter((n) => n !== p.name) : [...ill, p.name];
    setIll(next);
    const gap = build(next, cover)
      .filter((b) => b.key === band.key)
      .flatMap(gapsOf)[0];
    if (gap && !ill.includes(p.name)) setHour(gap.from + 0.5);
  };
  const send = (name: string) => {
    const gap = gaps.find((g) => slot >= g.from && slot < g.to) ?? gaps[0];
    if (!gap) return;
    setHour(gap.from + 0.5);
    setCover([...cover, { name, band: gap.band.key, from: gap.from, to: gap.to }]);
  };

  return (
    <div>
      <DayPicture label={t("Beispielhaus: Kinder und Fachkräfte je Stunde", "Sample house: children and educators per hour")} bands={bands} hour={hour} onHour={setHour} onPerson={toggle} />
      <div className="mt-2 md:ml-[148px]">
        <DayLegend />
      </div>
      <div className="sheet mt-5 flex flex-wrap items-center gap-x-8 gap-y-4 p-5 md:p-6">
        <div className="min-w-64 flex-1" aria-live="polite">
          <p className="text-xl leading-tight font-extrabold tracking-tight">
            {gaps.length === 0
              ? ill.length === 0
                ? t("Alle da. Jede Stunde ist besetzt.", "Everyone is in. Every hour is covered.")
                : t("Wieder besetzt, trotz Krankmeldung.", "Covered again, despite the sick note.")
              : short > 0
                ? t(`Um ${clock(hour)} Uhr ${short === 1 ? "fehlt eine Fachkraft" : `fehlen ${short} Fachkräfte`}.`, `${short} ${short === 1 ? "educator" : "educators"} short at ${clock(hour)}.`)
                : t("Zu dieser Stunde reicht es, später nicht.", "Enough at this hour, but not all day.")}
          </p>
          <p className="mt-1 text-[15px] text-muted-foreground">
            {gaps.length === 0
              ? t("Tippen Sie auf einen Namen, um noch jemanden krankzumelden.", "Tap a name to call someone else in sick.")
              : gaps.map((g, i) => (
                  <span key={`${g.band.key}${g.from}`}>
                    {i > 0 && ", "}
                    <button type="button" className="font-bold text-ink underline underline-offset-4" onClick={() => setHour(g.from + 0.5)}>
                      <GroupDot color={g.band.color} className="mr-1 inline-block h-3.5 w-2.5 align-[-2px]" />
                      {t(`${g.band.name} ${g.from} bis ${g.to} Uhr`, `${g.band.name} ${g.from} to ${g.to}`)}
                    </button>
                  </span>
                ))}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {gaps.length > 0 &&
            free.map((n) => (
              <Button key={n} type="button" variant="sun" onClick={() => send(n)}>
                <svg viewBox="-7 -26 14 27" aria-hidden className="!h-5 !w-3 overflow-visible">
                  <Peg x={0} base={0} size={26} />
                </svg>
                {t(`${n} springt ein`, `${n} steps in`)}
              </Button>
            ))}
          {(cover.length > 0 || ill.join() !== START_ILL.join()) && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setIll(START_ILL);
                setCover([]);
                setHour(9.5);
              }}
            >
              <RotateCcw aria-hidden /> {t("Von vorn", "Start over")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
