"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useWidth } from "@/components/viz";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { clock, DAY_FROM, DAY_TO, paper, Peg, smooth } from "./shapes";
import { SunTrack } from "./sky";

export interface DaySlot {
  hour: number;
  children: number;
  staff: number;
  required: number;
  /** Vorschau: so viele Fachkräfte springen in dieser Stunde ein. */
  helpers?: number;
}
export interface Person {
  key: string;
  name: string;
  from: number;
  to: number;
  /** Grund der Abwesenheit; leer heißt: im Dienst. */
  away?: string | null;
  helper?: boolean;
  href?: string;
}
export interface DayBand {
  key: string;
  name: string;
  color: string;
  note?: string;
  /** Überschrift vor der ersten Gruppe einer Einrichtung. */
  place?: string;
  /** Kinder je Fachkraft nach dem Personalschlüssel. */
  per: number;
  slots: DaySlot[];
  people?: Person[];
}

export const hourOf = (time: string) => Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;
export const missingIn = (s: DaySlot | undefined) => (s ? Math.max(0, s.required - s.staff - (s.helpers ?? 0)) : 0);

/** Zusammenhängende Lücken einer Gruppe, zum Beispiel 14 bis 17 Uhr. */
export function gapsOf(band: DayBand): { band: DayBand; from: number; to: number; missing: number }[] {
  const out: { band: DayBand; from: number; to: number; missing: number }[] = [];
  for (const s of band.slots) {
    const m = missingIn(s);
    if (m === 0) continue;
    const last = out[out.length - 1];
    if (last && last.to === s.hour) {
      last.to = s.hour + 1;
      last.missing = Math.max(last.missing, m);
    } else out.push({ band, from: s.hour, to: s.hour + 1, missing: m });
  }
  return out;
}

interface Props {
  label: string;
  bands: DayBand[];
  hour: number;
  onHour: (hour: number) => void;
  now?: number | null;
  picked?: string | null;
  onPick?: (key: string) => void;
  onPerson?: (band: DayBand, person: Person) => void;
  dense?: boolean;
}

function Track({ band, width, height, max, hour, dense, onHour }: { band: DayBand; width: number; height: number; max: number; hour: number; dense: boolean; onHour: (h: number) => void }) {
  const t = useT();
  const [tip, setTip] = useState<number | null>(null);
  const span = DAY_TO - DAY_FROM;
  const cell = width / span;
  const x = (h: number) => (h - DAY_FROM) * cell;
  const base = height - 7;
  const room = height - (dense ? 18 : 36);
  const y = (v: number) => base - (v / max) * room;
  const s = band.slots;
  const color = paper(band.color);
  const ridge = smooth([[0, y(s[0]?.children ?? 0)], ...s.map((k): [number, number] => [x(k.hour + 0.5), y(k.children)]), [width, y(s[s.length - 1]?.children ?? 0)]]);
  const hill = `${ridge}V${base}H0Z`;
  let need = "";
  s.forEach((k, i) => {
    const h = y(k.required * band.per);
    need += i === 0 ? `M0 ${h}H${x(k.hour + 1)}` : `V${h}H${x(k.hour + 1)}`;
  });
  // Beschriftung der Bedarfslinie dort, wo sie am längsten gleich bleibt und nichts fehlt.
  let run = { at: -1, len: 0 };
  for (let i = 0, start = 0; i < s.length; i++) {
    if (missingIn(s[i]) > 0) {
      start = i + 1;
      continue;
    }
    if (i > 0 && s[i]!.required !== s[i - 1]!.required) start = i;
    if (i - start + 1 > run.len) run = { at: start, len: i - start + 1 };
  }
  // Unter dem Zeitstrahl wäre sie nicht zu lesen, dann rückt sie eine Stunde weiter.
  const under = run.len > 1 && s[run.at]?.hour === Math.min(DAY_TO - 1, Math.floor(hour));
  const needAt = s[run.at + (under ? 1 : 0)];
  // Beschriftung der Lücken: einmal je zusammenhängender Lücke, in ihrer Mitte.
  const marked = new Set<number>();
  for (let i = 0; i < s.length; ) {
    const m = missingIn(s[i]);
    let j = i + 1;
    while (j < s.length && missingIn(s[j]) === m) j++;
    if (m > 0) marked.add(s[i + Math.floor((j - i - 1) / 2)]!.hour);
    i = j;
  }
  const size = Math.min(dense ? 17 : 27, (cell / 3.3) * 1.75);
  const selected = Math.min(DAY_TO - 1, Math.floor(hour));
  const at = tip === null ? null : s.find((k) => k.hour === tip);
  const short = at ? missingIn(at) : 0;
  return (
    <div
      className="day-track"
      style={{ height }}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        setTip(Math.min(DAY_TO - 1, Math.max(DAY_FROM, DAY_FROM + Math.floor((e.clientX - box.left) / cell))));
      }}
      onPointerLeave={() => setTip(null)}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onHour(Math.min(DAY_TO - 0.5, DAY_FROM + Math.floor((e.clientX - box.left) / cell) + 0.5));
      }}
    >
      <svg width={width} height={height} aria-hidden focusable="false">
        <rect x={x(selected)} width={cell} height={height} className="day-beam" />
        {s.map((k) => {
          const m = missingIn(k);
          if (m === 0) return null;
          const w = cell - 5;
          const left = x(k.hour) + 2.5;
          const r = Math.min(w / 2, dense ? 16 : 30);
          return (
            <g key={k.hour} className="day-gap">
              <path d={`M${left} ${base}V${3 + r}A${r} ${r} 0 0 1 ${left + r} 3H${left + w - r}A${r} ${r} 0 0 1 ${left + w} ${3 + r}V${base}Z`} />
            </g>
          );
        })}
        <path d={hill} fill={color} />
        <path d={hill} transform={`translate(0 ${dense ? 7 : 12})`} className="day-fold" />
        <path d={hill} transform={`translate(0 ${dense ? 14 : 25})`} className="day-fold" />
        <path d={ridge} className="day-cut" />
        <rect y={base} width={width} height="7" className="day-ground" />
        <path d={need} className="day-need" />
        {!dense && run.len > 0 && needAt && (
          <text x={x(needAt.hour) + 7} y={y(needAt.required * band.per) - 6} className="day-need-text">
            {needAt.required} {t("nötig", "needed")}
          </text>
        )}
        {s.map((k) => {
          const helpers = k.helpers ?? 0;
          const total = k.staff + helpers + missingIn(k);
          const gap = Math.min(size * 0.62, (cell - 4) / Math.max(1, total));
          return Array.from({ length: total }, (_, i) => (
            <Peg key={`${k.hour}-${i}`} x={x(k.hour + 0.5) + (i - (total - 1) / 2) * gap} base={base} size={size} state={i < k.staff ? "here" : i < k.staff + helpers ? "helper" : "missing"} />
          ));
        })}
        <line x1={x(hour)} x2={x(hour)} y1="0" y2={height} className="day-now" />
        {!dense &&
          s.filter((k) => marked.has(k.hour)).map((k) => {
            const m = missingIn(k);
            return (
              <text key={k.hour} x={x(k.hour + 0.5)} y="22" textAnchor="middle" className="day-gap-text">
                {cell > 58 ? t(`${m} ${m === 1 ? "fehlt" : "fehlen"}`, `${m} short`) : `−${m}`}
              </text>
            );
          })}
      </svg>
      {at && (
        <div className="vz-tip day-tip" aria-hidden style={tip! >= DAY_TO - 4 ? { right: width - x(tip!) + 8 } : { left: x(tip! + 1) + 8 }}>
          <p>
            {band.name}, {at.hour} {t("bis", "to")} {at.hour + 1} {t("Uhr", "h")}
          </p>
          <div>
            <b>{at.children}</b> <span>{t("Kinder gebucht", "children booked")}</span>
          </div>
          <div>
            <b>{at.required}</b> <span>{t("Fachkräfte nötig", "educators needed")}</span>
          </div>
          <div>
            <b>{at.staff + (at.helpers ?? 0)}</b> <span>{t("im Dienst", "on duty")}</span>
          </div>
          {short > 0 && (
            <div className="day-tip-gap">
              <b>{short}</b> <span>{t("fehlt", "short")}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Der Tag im Haus. Fläche: gebuchte Kinder je Stunde. Linie: so viele Kinder dürfen es bei der nötigen Zahl
 * an Fachkräften höchstens sein. Figuren: Fachkräfte im Dienst. Leuchtende Bögen: Stunden, in denen jemand fehlt.
 */
export function DayPicture({ label, bands, hour, onHour, now, picked, onPick, onPerson, dense = false }: Props) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>(760);
  const slot = Math.min(DAY_TO - 1, Math.floor(hour));
  const max = Math.max(1, ...bands.flatMap((b) => b.slots.map((s) => Math.max(s.children, s.required * b.per))));
  const total = bands.reduce(
    (sum, b) => {
      const s = b.slots.find((k) => k.hour === slot);
      return { children: sum.children + (s?.children ?? 0), staff: sum.staff + (s ? s.staff + (s.helpers ?? 0) : 0), missing: sum.missing + missingIn(s) };
    },
    { children: 0, staff: 0, missing: 0 },
  );
  const spoken = `${clock(hour)}${t(" Uhr", "")}: ${total.children} ${t("Kinder", "children")}, ${total.staff} ${t("Fachkräfte", "educators")}, ${total.missing} ${total.missing === 1 ? t("fehlt", "short") : t("fehlen", "short")}`;
  return (
    <div className={cn("day", dense && "day-dense")} role="group" aria-label={label}>
      <div className="day-sky">
        <div className="day-track-cell" ref={ref}>
          <SunTrack width={width} value={hour} onChange={onHour} label={t("Uhrzeit wählen", "Choose the time")} valueText={spoken} now={now} nowLabel={t("jetzt", "now")} height={dense ? 104 : 118} />
        </div>
      </div>
      {bands.map((b) => {
        const s = b.slots.find((k) => k.hour === slot);
        const m = missingIn(s);
        const open = picked === b.key;
        const name: ReactNode = (
          <>
            <span className="day-swatch" style={{ background: paper(b.color) }} aria-hidden />
            <span className="day-title">
              {b.name}
              {b.note && <small>{b.note}</small>}
            </span>
          </>
        );
        return (
          <div key={b.key} className="day-group">
            {b.place && <p className="day-place">{b.place}</p>}
            <div className={cn("day-band", picked && !open && "day-off")}>
              <div className="day-name">
                {onPick ? (
                  <button type="button" aria-expanded={open} onClick={() => onPick(b.key)}>
                    {name}
                  </button>
                ) : (
                  <div>{name}</div>
                )}
              </div>
              <Track band={b} width={width} height={dense ? 66 : 122} max={max} hour={hour} dense={dense} onHour={onHour} />
              <div className={cn("day-read", m > 0 && "day-read-gap")}>
                <b>
                  {s?.children ?? 0} {t("Kinder", "children")}
                </b>
                <span>
                  {m > 0
                    ? t(`${(s?.staff ?? 0) + (s?.helpers ?? 0)} da, ${s?.required ?? 0} nötig`, `${(s?.staff ?? 0) + (s?.helpers ?? 0)} here, ${s?.required ?? 0} needed`)
                    : (s?.children ?? 0) === 0
                      ? t("Niemand gebucht", "Nobody booked")
                      : t(`${(s?.staff ?? 0) + (s?.helpers ?? 0)} da, passt`, `${(s?.staff ?? 0) + (s?.helpers ?? 0)} here, enough`)}
                </span>
              </div>
            </div>
            {b.people && (onPerson || open) && (
              <ul className="day-people" aria-label={t(`Schichten ${b.name}`, `Shifts ${b.name}`)}>
                {b.people.map((p) => {
                  const left = ((Math.max(DAY_FROM, p.from) - DAY_FROM) / (DAY_TO - DAY_FROM)) * 100;
                  const right = ((Math.min(DAY_TO, p.to) - DAY_FROM) / (DAY_TO - DAY_FROM)) * 100;
                  const body = (
                    <>
                      <svg width="12" height="20" viewBox="-7 -26 14 27" aria-hidden>
                        <Peg x={0} base={0} size={26} state={p.away ? "missing" : p.helper ? "helper" : "here"} />
                      </svg>
                      <span>{p.name}</span>
                      <small>{p.away ?? `${clock(p.from)} ${t("bis", "to")} ${clock(p.to)}`}</small>
                    </>
                  );
                  const cls = cn("day-person", p.away && "day-person-away", p.helper && "day-person-helper");
                  const style = { marginLeft: `${left}%`, width: `${right - left}%` };
                  return (
                    <li key={p.key}>
                      {onPerson ? (
                        <button type="button" className={cls} style={style} aria-pressed={Boolean(p.away)} onClick={() => onPerson(b, p)}>
                          {body}
                        </button>
                      ) : p.href ? (
                        <Link href={p.href} className={cls} style={style}>
                          {body}
                        </Link>
                      ) : (
                        <div className={cls} style={style}>
                          {body}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function DayLegend() {
  const t = useT();
  return (
    <ul className="day-legend">
      <li>
        <svg width="26" height="16" aria-hidden>
          <path d="M0 16C5 3 12 2 16 6s7 6 10 4v6z" fill="var(--ink)" opacity="0.55" />
        </svg>
        {t("Gebuchte Kinder", "Children booked")}
      </li>
      <li>
        <svg width="26" height="16" aria-hidden>
          <path d="M1 13H9V4H19V9H25" className="day-need" />
        </svg>
        {t("Nötige Fachkräfte", "Educators needed")}
      </li>
      <li>
        <svg width="14" height="20" viewBox="-7 -26 14 27" aria-hidden>
          <Peg x={0} base={0} size={26} />
        </svg>
        {t("Im Dienst", "On duty")}
      </li>
      <li>
        <svg width="18" height="18" aria-hidden className="day-gap">
          <path d="M1 18V9A8 8 0 0 1 17 9V18Z" />
        </svg>
        {t("Es fehlt jemand", "Someone is missing")}
      </li>
    </ul>
  );
}
