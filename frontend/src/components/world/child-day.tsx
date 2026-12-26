"use client";

import Link from "next/link";
import { useWidth } from "@/components/viz";
import { useT } from "@/lib/i18n";
import { clock, DAY_FROM, DAY_TO } from "./shapes";
import { SunTrack } from "./sky";

export interface ChildLine {
  key: string;
  name: string;
  note?: string;
  color: string;
  href?: string;
  from: number | null;
  to: number | null;
  lunch: string | null;
  pickedUpBy: string | null;
  away: string | null;
}

export const LUNCH = 12;

/** Der Tag der eigenen Kinder: vom Bringen über das Mittagessen bis zur Abholung. */
export function ChildDay({ label, lines, hour, onHour, now }: { label: string; lines: ChildLine[]; hour: number; onHour: (h: number) => void; now: number | null }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>(560);
  const span = DAY_TO - DAY_FROM;
  const x = (h: number) => ((Math.min(DAY_TO, Math.max(DAY_FROM, h)) - DAY_FROM) / span) * width;
  const height = 104;
  const base = height - 7;
  const where = (c: ChildLine) =>
    c.away
      ? { head: c.away, sub: t("an diesem Tag nicht da", "not there on this day") }
      : c.from === null
        ? { head: t("Noch nicht da", "Not there yet"), sub: t("keine Ankunft eingetragen", "no arrival noted") }
        : hour < c.from
          ? { head: t("Zu Hause", "At home"), sub: t(`gebracht um ${clock(c.from)}`, `brought at ${clock(c.from)}`) }
          : c.to !== null && hour >= c.to
            ? { head: t("Abgeholt", "Picked up"), sub: c.pickedUpBy ? t(`von ${c.pickedUpBy}`, `by ${c.pickedUpBy}`) : t(`um ${clock(c.to)}`, `at ${clock(c.to)}`) }
            : hour >= LUNCH && hour < LUNCH + 0.75 && c.lunch
              ? { head: t("Beim Mittagessen", "Having lunch"), sub: c.lunch }
              : { head: t("In der Kita", "At the Kita"), sub: t(`seit ${clock(c.from)}`, `since ${clock(c.from)}`) };
  return (
    <div className="day day-family" role="group" aria-label={label}>
      <div className="day-sky">
        <div className="day-track-cell" ref={ref}>
          <SunTrack width={width} value={hour} onChange={onHour} label={t("Uhrzeit wählen", "Choose the time")} valueText={`${clock(hour)}: ${lines.map((c) => `${c.name}, ${where(c).head}`).join(". ")}`} now={now} nowLabel={t("jetzt", "now")} height={112} />
        </div>
      </div>
      {lines.map((c) => {
        const w = where(c);
        const a = c.from === null ? 0 : x(c.from);
        const b = c.from === null ? 0 : x(c.to ?? now ?? DAY_TO);
        const r = Math.min(46, Math.max(4, (b - a) / 2));
        const top = 12;
        const arch = `M${a} ${base}V${top + r}A${r} ${r} 0 0 1 ${a + r} ${top}H${b - r}A${r} ${r} 0 0 1 ${b} ${top + r}V${base}Z`;
        const title = (
          <>
            <span className="day-swatch" style={{ background: c.color }} aria-hidden />
            <span className="day-title">
              {c.name}
              {c.note && <small>{c.note}</small>}
            </span>
          </>
        );
        return (
          <div key={c.key} className="day-group">
            <div className="day-band">
              <div className="day-name">{c.href ? <Link href={c.href}>{title}</Link> : <div>{title}</div>}</div>
              <div
                className="day-track"
                style={{ height }}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  onHour(Math.round((DAY_FROM + ((e.clientX - box.left) / box.width) * span) * 12) / 12);
                }}
              >
                <svg width={width} height={height} aria-hidden focusable="false">
                  {c.from !== null && !c.away ? (
                    <>
                      <path d={arch} fill={c.color} />
                      <path d={arch} transform="translate(0 13)" className="day-fold" />
                      <path d={arch} transform="translate(0 28)" className="day-fold" />
                      {x(LUNCH + 0.75) < b && x(LUNCH) > a && (
                        <g transform={`translate(${x(LUNCH)} ${base})`} className="lunch-arch">
                          <path d={`M0 0V-22A${(x(LUNCH + 0.75) - x(LUNCH)) / 2} ${(x(LUNCH + 0.75) - x(LUNCH)) / 2} 0 0 1 ${x(LUNCH + 0.75) - x(LUNCH)} -22V0Z`} />
                        </g>
                      )}
                      <text x={a + 12} y={base - 12} className="family-time">
                        {clock(c.from)}
                      </text>
                      {c.to !== null && b - a > 120 && (
                        <text x={b - 12} y={base - 12} textAnchor="end" className="family-time">
                          {clock(c.to)}
                        </text>
                      )}
                    </>
                  ) : (
                    <path d={`M0 ${base}V46A34 34 0 0 1 34 12H${width - 34}A34 34 0 0 1 ${width} 46V${base}Z`} className="family-empty" />
                  )}
                  <rect y={base} width={width} height="7" className="day-ground" />
                  <line x1={x(hour)} x2={x(hour)} y1="0" y2={height} className="day-now" />
                </svg>
              </div>
              <div className="day-read" aria-live="polite">
                <b>{w.head}</b>
                <span>{w.sub}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
