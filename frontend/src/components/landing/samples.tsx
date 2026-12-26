"use client";

import { useState, type CSSProperties } from "react";
import { Choice } from "@/components/viz";
import { Peg } from "@/components/world/shapes";
import { money, number } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Wer vor dem Tor stehen kann. `slip` ist der Eintrag in der Kinderakte, `coat` und `size` machen die Figur unterscheidbar. */
const PEOPLE = [
  { key: "mutter", de: "Maria, Mutter", en: "Maria, mother", ok: true, coat: "#ffa98c", size: 98, deSlip: "Sorgerecht", enSlip: "Custody", deTerm: "ohne Frist", enTerm: "no end date", deWhy: "Sorgeberechtigt. Die Abholung wird mit Uhrzeit notiert.", enWhy: "Has custody. The pick-up is noted with the time." },
  { key: "oma", de: "Inge, Oma", en: "Inge, grandmother", ok: true, coat: "#ffd766", size: 90, deSlip: "Vollmacht", enSlip: "Permission", deTerm: "bis 31. Juli", enTerm: "until 31 July", deWhy: "Von den Eltern als abholberechtigt eingetragen.", enWhy: "Listed by the parents as allowed to pick up." },
  { key: "sitter", de: "Jonas, Babysitter", en: "Jonas, babysitter", ok: false, coat: "#8fd8c4", size: 102, deSlip: "Vollmacht", enSlip: "Permission", deTerm: "bis 30. Nov.", enTerm: "until 30 Nov", deWhy: "Seine Vollmacht ist am 30. November abgelaufen. Mila bleibt im Haus.", enWhy: "His permission ended on 30 November. Mila stays inside." },
  { key: "nachbar", de: "Nachbarin", en: "Neighbour", ok: false, coat: "#ffffff", size: 95, deSlip: "Kein Eintrag", enSlip: "Not listed", deTerm: "", enTerm: "", deWhy: "Sie steht nicht auf der Liste. Das Team informiert die Leitung.", enWhy: "She is not on the list. The team informs the manager." },
] as const;

/** Regel aus der Anwendung: mitgehen darf ein Kind nur mit eingetragenen Personen und gültiger Vollmacht. */
export function PickupGate() {
  const t = useT();
  const [who, setWho] = useState<string>("sitter");
  const p = PEOPLE.find((x) => x.key === who);
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <h2 className="text-3xl leading-tight font-extrabold tracking-[-0.03em] sm:text-[42px]">{t("Wer steht am Tor?", "Who is at the gate?")}</h2>
        <p className="mt-3 max-w-md text-lg text-muted-foreground">{t("Mila wird abgeholt. Wählen Sie, wer vor dem Tor steht. Das Tor kennt die Regeln.", "Mila is being picked up. Choose who is at the gate. The gate knows the rules.")}</p>
        <div className="mt-6 grid max-w-md grid-cols-2 gap-2.5" role="group" aria-label={t("Wer holt ab", "Who picks up")}>
          {PEOPLE.map((x) => (
            <button key={x.key} type="button" aria-pressed={who === x.key} onClick={() => setWho(x.key)} className={cn("flex items-center gap-2.5 rounded-2xl px-3.5 py-3 text-left text-[15px] font-bold transition-colors", who === x.key ? "bg-ink text-white" : "bg-muted hover:bg-secondary")}>
              <svg width="15" height="25" viewBox="-7 -26 14 27" aria-hidden className="shrink-0 overflow-visible">
                <Peg x={0} base={0} size={26} coat={x.coat} />
              </svg>
              {t(x.de, x.en)}
            </button>
          ))}
        </div>
        <p className="mt-5 min-h-14 max-w-md text-[17px] font-semibold" aria-live="polite">
          {p && (
            <>
              <span className={cn("mr-2 inline-block rounded-lg px-2 py-0.5", p.ok ? "bg-success-soft text-success" : "bg-glow text-glow-ink")}>{p.ok ? t("Darf abholen", "May pick up") : t("Tor bleibt zu", "Gate stays shut")}</span>
              {t(p.deWhy, p.enWhy)}
            </>
          )}
        </p>
      </div>
      <svg viewBox="0 0 520 330" className={cn("gate-pic w-full", p && (p.ok ? "gate-open" : "gate-shut"))} aria-hidden>
        <rect width="520" height="330" rx="26" fill="#9ab6ff" />
        <path d="M0 236C90 200 180 206 270 226S440 250 520 214V304A26 26 0 0 1 494 330H26A26 26 0 0 1 0 304Z" fill="#7c9df5" />
        <path d="M0 284C120 262 240 270 340 282S470 288 520 272V304A26 26 0 0 1 494 330H26A26 26 0 0 1 0 304Z" fill="#c4d4ff" />
        <path d="M58 286V96H98V120H138V96H222V120H262V96H302V286Z" fill="#3552c4" />
        <path d="M118 286V206A62 62 0 0 1 242 206V286Z" fill="#fff2bf" />
        <g className="gate-child">
          <Peg x={180} base={284} size={62} state="helper" />
        </g>
        <clipPath id="gate-hole">
          <path d="M118 286V206A62 62 0 0 1 242 206V286Z" />
        </clipPath>
        <g clipPath="url(#gate-hole)">
          <g className="gate-door">
            <rect x="112" y="136" width="136" height="154" fill="#dc4f1e" />
            {[134, 157, 180, 203, 226].map((x) => (
              <path key={x} d={`M${x} 140V288`} stroke="#fff" strokeWidth="5" strokeLinecap="round" />
            ))}
            <path d="M112 224H248" stroke="#fff" strokeWidth="5" />
          </g>
        </g>
        <g className="gate-guest" key={who}>
          {p && (
            <>
              <Peg x={400} base={292} size={p.size} coat={p.coat} />
              <g className="gate-note">
                <path d="M336 104H464A12 12 0 0 1 476 116V160A12 12 0 0 1 464 172H412L400 184 388 172H336A12 12 0 0 1 324 160V116A12 12 0 0 1 336 104Z" fill={p.ok ? "#fff" : "var(--glow)"} />
                <text x="340" y={p.deTerm ? 133 : 143}>{t(p.deSlip, p.enSlip)}</text>
                {p.deTerm && (
                  <text x="340" y="154" className="gate-note-small">
                    {t(p.deTerm, p.enTerm)}
                  </text>
                )}
                {p.ok ? <path d="M446 133l5 6 10-12" fill="none" stroke="var(--success)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M448 128l11 11M459 128l-11 11" fill="none" stroke="#b3261e" strokeWidth="4" strokeLinecap="round" />}
              </g>
            </>
          )}
        </g>
      </svg>
    </div>
  );
}

const RIVALS = [
  { key: "a", name: "Emil", parts: [30, 0, 20, 0, 0, 8] },
  { key: "b", name: "Jale", parts: [0, 25, 0, 15, 10, 4] },
  { key: "c", name: "Theo", parts: [0, 0, 20, 15, 0, 6] },
  { key: "d", name: "Frida", parts: [0, 0, 0, 15, 10, 12] },
];
const POINT_COLOR = ["#3552c4", "#d9477a", "#ffffff", "#0b6a58", "#7a4fd6", "#dc4f1e"];

/** Punkte der Warteliste, wie sie in der Demo eingestellt sind. */
export function WaitingPoints() {
  const t = useT();
  const [flags, setFlags] = useState([true, false, false, false, false]);
  const [months, setMonths] = useState(3);
  const rules = [
    { label: t("Geschwister in der Kita", "Sibling at the Kita"), points: 30 },
    { label: t("Alleinerziehend", "Single parent"), points: 25 },
    { label: t("Eltern berufstätig", "Parents working"), points: 20 },
    { label: t("Wohnt im Ort", "Lives in town"), points: 15 },
    { label: t("Zum Start über 1 Jahr", "Over 1 at the start"), points: 10 },
  ];
  const mine = { key: "ich", name: t("Ihr Kind", "Your child"), parts: [...rules.map((r, i) => (flags[i] ? r.points : 0)), Math.min(12, months) * 2] };
  const sum = (p: number[]) => p.reduce((a, b) => a + b, 0);
  const list = [...RIVALS, mine].sort((a, b) => sum(b.parts) - sum(a.parts));
  const rank = list.findIndex((x) => x.key === "ich") + 1;
  return (
    <div className="flex h-full flex-col">
      <h2 className="text-3xl leading-tight font-extrabold tracking-[-0.03em]">{t("Wer bekommt den Platz?", "Who gets the place?")}</h2>
      <p className="mt-2 text-[17px]">{t("Punkte statt Bauchgefühl. Kreuzen Sie an, was für Ihr Kind gilt.", "Points instead of gut feeling. Tick what applies to your child.")}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {rules.map((r, i) => (
          <button key={r.label} type="button" aria-pressed={flags[i]} onClick={() => setFlags(flags.map((f, k) => (k === i ? !f : f)))} className={cn("inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold transition-colors", flags[i] ? "bg-ink text-white" : "bg-[#ffe08a] hover:bg-[#ffeaae]")}>
            <i className="size-3 rounded-[4px] ring-[1.5px] ring-white" style={{ background: POINT_COLOR[i] }} aria-hidden /> {r.label} <span className="tabular">{r.points}</span>
          </button>
        ))}
      </div>
      <label className="mt-4 block text-sm font-bold">
        <span className="inline-flex items-center gap-2">
          <i className="size-3 rounded-[4px] ring-[1.5px] ring-white" style={{ background: POINT_COLOR[5] }} aria-hidden />
          {t(`Wartet seit ${months} ${months === 1 ? "Monat" : "Monaten"}`, `Waiting for ${months} ${months === 1 ? "month" : "months"}`)}
        </span>
        <input type="range" min={0} max={12} value={months} onChange={(e) => setMonths(Number(e.target.value))} className="range mt-1.5 w-full" style={{ "--at": months / 12, "--range-rest": "#ffe08a" } as CSSProperties} />
      </label>
      <ol className="points-list mt-6" style={{ height: list.length * 46 }}>
        {[...RIVALS, mine].map((x) => {
          const at = list.findIndex((y) => y.key === x.key);
          return (
            <li key={x.key} style={{ transform: `translateY(${at * 46}px)` }} className={cn(x.key === "ich" && "points-mine")}>
              <span className="tabular">{at + 1}.</span>
              <b>{x.name}</b>
              <span className="points-bar" aria-hidden>
                {x.parts.map((v, i) => v > 0 && <i key={i} style={{ width: `${v * 0.8}%`, background: POINT_COLOR[i] }} />)}
              </span>
              <b className="tabular">{sum(x.parts)}</b>
            </li>
          );
        })}
      </ol>
      <p className="mt-auto pt-4 font-semibold" aria-live="polite">
        {rank === 1 ? t("Platz 1: Das nächste Angebot geht an Sie.", "First in line: the next offer is yours.") : t(`Platz ${rank} von ${list.length}.`, `Number ${rank} of ${list.length}.`)}
      </p>
    </div>
  );
}

const LEVELS = [
  { key: "A", upTo: 25_000, base: 0 },
  { key: "B", upTo: 37_000, base: 45 },
  { key: "C", upTo: 50_000, base: 95 },
  { key: "D", upTo: 62_000, base: 150 },
  { key: "E", upTo: 75_000, base: 210 },
  { key: "F", upTo: Infinity, base: 275 },
];
const HOURS: Record<string, number> = { "25": 1, "35": 1.25, "45": 1.6 };

/** Beitragstabelle der Demo: Einkommensstufe, Wochenstunden, Alter und Geschwister. */
export function FeeSteps() {
  const t = useT();
  const [income, setIncome] = useState(48_000);
  const [hours, setHours] = useState<"25" | "35" | "45">("35");
  const [small, setSmall] = useState<"u3" | "ue3">("ue3");
  const [rank, setRank] = useState<"0" | "1" | "2">("0");
  const fee = (base: number) => {
    const full = Math.round(base * HOURS[hours]! * (small === "u3" ? 1.5 : 1) * 2) / 2;
    return full * (1 - Math.min(1, Number(rank) * 0.5));
  };
  const at = LEVELS.findIndex((l) => income <= l.upTo);
  const top = LEVELS[LEVELS.length - 1]!.base * HOURS["45"]! * 1.5;
  return (
    <div className="flex h-full flex-col">
      <h2 className="text-3xl leading-tight font-extrabold tracking-[-0.03em]">{t("Was kostet der Platz?", "What does a place cost?")}</h2>
      <p className="mt-2 text-[17px] text-muted-foreground">{t("Eine Treppe nach Einkommen. Schieben Sie sich auf Ihre Stufe.", "Stairs by income. Slide to your step.")}</p>
      <p className="mt-5 text-[54px] leading-none font-extrabold tracking-[-0.04em] tabular" aria-live="polite">
        {t(money(fee(LEVELS[at]!.base) * 100), `€${fee(LEVELS[at]!.base).toFixed(2)}`)}
        <span className="ml-2 text-base font-semibold tracking-normal text-muted-foreground">{t("im Monat", "a month")}</span>
      </p>
      <div className="fee-steps mt-5 sm:-mt-6" role="group" aria-label={t("Einkommensstufe", "Income level")}>
        {LEVELS.map((l, i) => (
          <button key={l.key} type="button" aria-pressed={i === at} onClick={() => setIncome(i === LEVELS.length - 1 ? 85_000 : l.upTo)} style={{ height: 50 + (fee(l.base) / top) * 182 }}>
            <b className="text-lg">{l.key}</b>
            <span className="text-[13px] font-semibold tabular">{number(Math.round(fee(l.base)))} €</span>
          </button>
        ))}
      </div>
      <label className="mt-4 block text-sm font-bold">
        {t(`Einkommen im Jahr: ${number(income)} €`, `Yearly income: €${income.toLocaleString("en-GB")}`)}
        <input type="range" min={15_000} max={95_000} step={1_000} value={income} onChange={(e) => setIncome(Number(e.target.value))} className="range mt-1.5 w-full" style={{ "--at": (income - 15_000) / 80_000 } as CSSProperties} />
      </label>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <Choice label={t("Stunden in der Woche", "Hours per week")} value={hours} onChange={setHours} options={(["25", "35", "45"] as const).map((h) => ({ value: h, label: `${h} ${t("Std.", "h")}` }))} />
        <Choice label={t("Alter", "Age")} value={small} onChange={setSmall} options={[{ value: "ue3", label: t("ab 3", "3 and up") }, { value: "u3", label: t("unter 3", "under 3") }]} />
        <Choice label={t("Das wievielte Kind", "Which child")} value={rank} onChange={setRank} options={[{ value: "0", label: t("1. Kind", "1st child") }, { value: "1", label: t("2. Kind", "2nd child") }, { value: "2", label: t("3. Kind", "3rd child") }]} />
      </div>
      <p className="mt-auto pt-4 text-sm text-muted-foreground">
        {rank === "0" ? t(`Stufe ${LEVELS[at]!.key}, erstes Kind ohne Ermäßigung`, `Level ${LEVELS[at]!.key}, first child without a discount`) : rank === "1" ? t(`Stufe ${LEVELS[at]!.key}, für das zweite Kind die Hälfte`, `Level ${LEVELS[at]!.key}, half for the second child`) : t("Ab dem dritten Kind beitragsfrei", "Free from the third child")}
      </p>
    </div>
  );
}
