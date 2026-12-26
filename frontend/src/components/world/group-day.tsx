"use client";

import Link from "next/link";
import { useWidth } from "@/components/viz";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { clock, DAY_FROM, DAY_TO, paper, smooth } from "./shapes";
import { SunTrack } from "./sky";

export interface DayChild {
  id: number;
  first: string;
  last: string;
  /** Dezimalstunden, null solange das Kind nicht gebracht oder abgeholt wurde. */
  from: number | null;
  to: number | null;
  /** Grund der Abwesenheit; leer heißt: wird erwartet oder war da. */
  away?: string | null;
}

export const inHouse = (c: DayChild, h: number) => c.from !== null && c.from <= h && (c.to === null || c.to > h);

interface Props {
  label: string;
  name: string;
  color: string;
  note?: string;
  rows: DayChild[];
  hour: number;
  onHour: (h: number) => void;
  /** Aktuelle Uhrzeit, wenn der gezeigte Tag heute ist. */
  now: number | null;
  /** Ein Papierstreifen je Kind unter dem Hügel. */
  strips?: boolean;
}

/** Der Tag einer Gruppe: der Hügel ist die Zahl der Kinder im Haus, jeder Streifen ein Kind von der Ankunft bis zur Abholung. */
export function GroupDay({ label, name, color, note, rows, hour, onHour, now, strips = false }: Props) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>(760);
  const span = DAY_TO - DAY_FROM;
  const x = (h: number) => ((Math.min(DAY_TO, Math.max(DAY_FROM, h)) - DAY_FROM) / span) * width;
  const height = strips ? 150 : 176;
  const base = height - 7;
  const max = Math.max(1, rows.length);
  const y = (v: number) => base - (v / max) * (height - 46);
  const end = now === null ? DAY_TO : Math.min(DAY_TO, Math.max(DAY_FROM, now));
  const steps = Math.max(1, Math.round((end - DAY_FROM) * 4));
  const points = Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const h = DAY_FROM + ((end - DAY_FROM) * i) / steps;
    return [x(h), y(rows.filter((c) => inHouse(c, h)).length)];
  });
  const ridge = smooth(points);
  const hill = `${ridge}L${x(end)} ${base}L0 ${base}Z`;
  const here = rows.filter((c) => inHouse(c, hour)).length;
  const peak = Math.max(0, ...points.map((_, i) => rows.filter((c) => inHouse(c, DAY_FROM + ((end - DAY_FROM) * i) / steps)).length));
  const count = `${here} ${here === 1 ? t("Kind", "child") : t("Kinder", "children")}`;
  const order = [...rows].sort((a, b) => Number(a.from === null) - Number(b.from === null) || (a.from ?? 0) - (b.from ?? 0) || a.first.localeCompare(b.first));
  return (
    <div className="day" role="group" aria-label={label}>
      <div className="day-sky">
        <div className="day-track-cell" ref={ref}>
          <SunTrack width={width} value={hour} onChange={onHour} label={t("Uhrzeit wählen", "Choose the time")} valueText={`${clock(hour)}${t(" Uhr", "")}: ${count} ${t("im Haus", "in the house")}`} now={now} nowLabel={t("jetzt", "now")} />
        </div>
      </div>
      <div className="day-band">
        <div className="day-name">
          <div>
            <span className="day-swatch" style={{ background: paper(color) }} aria-hidden />
            <span className="day-title">
              {name}
              {note && <small>{note}</small>}
            </span>
          </div>
        </div>
        <div
          className="day-track"
          style={{ height }}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            onHour(Math.round((DAY_FROM + ((e.clientX - box.left) / box.width) * span) * 12) / 12);
          }}
        >
          <svg width={width} height={height} aria-hidden focusable="false">
            <line x1="0" x2={width} y1={y(max)} y2={y(max)} className="day-full" />
            <text x="4" y={y(max) - 8} className="day-need-text">
              {t(`alle ${rows.length} Kinder`, `all ${rows.length} children`)}
            </text>
            {peak > 0 && (
              <>
                <path d={hill} fill={paper(color)} />
                <path d={hill} transform="translate(0 14)" className="day-fold" />
                <path d={hill} transform="translate(0 30)" className="day-fold" />
                <path d={ridge} className="day-cut" />
              </>
            )}
            <rect y={base} width={width} height="7" className="day-ground" />
            {rows.map((c) => (
              <g key={c.id}>
                {c.from !== null && <path d={`M${x(c.from)} ${base}v-13`} className="day-tick" />}
                {c.to !== null && <path d={`M${x(c.to)} ${base}v-13`} className="day-tick day-tick-out" />}
              </g>
            ))}
            <line x1={x(hour)} x2={x(hour)} y1="0" y2={height} className="day-now" />
            {peak > 0 && hour <= end && <circle cx={x(hour)} cy={y(here)} r="7" className="day-dot" />}
          </svg>
        </div>
        <div className="day-read">
          <b aria-live="polite">{count}</b>
          <span>{t(`um ${clock(hour)} Uhr im Haus`, `in the house at ${clock(hour)}`)}</span>
        </div>
      </div>
      {strips && (
        <div className="day-people">
          {order.map((c) => {
            const from = c.from ?? DAY_FROM;
            const to = c.to ?? (c.from === null ? DAY_TO : now ?? DAY_TO);
            const left = x(from) / width;
            const share = Math.max(0.02, (x(to) - x(from)) / width);
            const on = inHouse(c, hour);
            return (
              <Link
                key={c.id}
                href={`/app/kinder/${c.id}`}
                className={cn("day-person", c.away ? "day-person-away day-child-away" : c.from === null ? "day-child-open" : !on && "day-child-off")}
                style={{ marginLeft: `min(${left * 100}%, calc(100% - 170px))`, width: `${share * 100}%`, minWidth: 170 }}
              >
                <i className="day-child-mark" style={{ background: paper(color) }} aria-hidden />
                <span>
                  {c.first} {c.last}
                </span>
                <small>{c.away ?? (c.from === null ? t("noch nicht da", "not here yet") : `${clock(c.from)}${c.to !== null ? ` ${t("bis", "to")} ${clock(c.to)}` : ` ${t("gebracht", "arrived")}`}`)}</small>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
