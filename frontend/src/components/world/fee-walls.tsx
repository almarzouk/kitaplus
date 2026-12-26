"use client";

import { useWidth } from "@/components/viz";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { SunDisc } from "./shapes";

export interface Wall {
  key: string;
  name: string;
  amount: string;
  status: string;
  /** Summen in Cent je Steinsorte, von unten nach oben. */
  parts: { key: string; cents: number; color: string }[];
  /** Summe der ganzen Mauer; was über die Teile hinausgeht, erscheint als leerer Stein. */
  total: number;
  done: boolean;
  returned: number;
}

const BRICK = 50_000;

/** Beiträge als gemauerte Häuser: ein Stein sind 500 Euro, zurückgebuchte Posten liegen vor der Mauer. */
export function FeeWalls({ walls, picked, onPick, label }: { walls: Wall[]; picked: string; onPick: (key: string) => void; label: string }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const col = width / Math.max(1, walls.length);
  const small = col < 170;
  const per = small ? 5 : 8;
  const bw = Math.min(26, (col - (small ? 26 : 72)) / per);
  const bh = Math.round(bw * 0.62);
  const gap = small ? 1.5 : 2.5;
  const levels = (w: Wall) => Math.ceil(Math.max(1, Math.round(w.total / BRICK)) / per);
  const rows = Math.max(1, ...walls.map(levels));
  const roof = bw * 2.1;
  const sun = small ? 17 : 26;
  const height = Math.max(150, rows * (bh + gap) + roof + sun * 2.9 + 12);
  const base = height - 8;
  const at = Math.max(0, walls.findIndex((w) => w.key === picked));
  const wide = per * (bw + gap) - gap;
  const left = (i: number) => i * col + (col - wide) / 2 - (small ? 4 : 14);
  const topOf = (w: Wall) => base - levels(w) * (bh + gap);
  return (
    <div className="walls" role="group" aria-label={label}>
      <div ref={ref} style={{ height }}>
        <svg width={width} height={height} aria-hidden focusable="false">
          {walls[at] && (
            <g className="sun-pos" style={{ transform: `translate(${left(at) + wide / 2}px, ${topOf(walls[at]!) - roof - sun * 1.45}px)` }}>
              <SunDisc r={sun} turn={at * 45} />
            </g>
          )}
          <path d={`M0 ${base}H${width}V${height}H0Z`} className="day-ground" />
          {walls.map((w, i) => {
            const n = Math.max(1, Math.round(w.total / BRICK));
            const colors: (string | null)[] = [];
            for (const p of w.parts) for (let k = 0; k < Math.round(p.cents / BRICK); k++) colors.push(p.color);
            while (colors.length < n) colors.push(null);
            const x0 = left(i);
            const top = topOf(w);
            return (
              <g key={w.key}>
                {n % per > 0 && w.done && <rect x={x0 + (n % per) * (bw + gap)} y={top + gap} width={wide - (n % per) * (bw + gap)} height={bh} rx={small ? 1.5 : 3} className="wall-attic" />}
                {colors.slice(0, n).map((c, k) => {
                  const row = Math.floor(k / per);
                  return <rect key={k} x={x0 + (k % per) * (bw + gap)} y={base - (row + 1) * (bh + gap) + gap} width={bw} height={bh} rx={small ? 1.5 : 3} style={{ transitionDelay: `${k * 5}ms`, ...(c ? { fill: c } : {}) }} className={cn("brick", !c && "brick-empty", !w.done && "brick-draft")} />;
                })}
                <path d={`M${x0 - bw * 0.35} ${top}L${x0 + wide / 2} ${top - roof}L${x0 + wide + bw * 0.35} ${top}Z`} className={w.done ? "wall-roof" : "wall-roof wall-roof-open"} />
                {Array.from({ length: Math.min(w.returned, 4) }, (_, k) => (
                  <rect key={k} x={-bw / 2} y={-bh / 2} width={bw} height={bh} rx="3" className="brick-back" transform={`translate(${x0 + wide + bw * (small ? 0.45 : 0.8) + (k % 2) * bw * (small ? 0.2 : 0.75)} ${base - bh * 0.55 - Math.floor(k / 2) * bh * 1.15}) rotate(${[-14, 9, 22, -6][k]})`} />
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="walls-names" style={{ gridTemplateColumns: `repeat(${walls.length}, minmax(0, 1fr))` }}>
        {walls.map((w) => (
          <button key={w.key} type="button" aria-pressed={w.key === picked} onClick={() => onPick(w.key)} style={{ "--reach": `${height}px` } as React.CSSProperties}>
            <span className="walls-month">{w.name}</span>
            <b>{w.amount}</b>
            <small>
              {w.status}
              {w.returned > 0 && t(`, ${w.returned} zurück`, `, ${w.returned} returned`)}
            </small>
          </button>
        ))}
      </div>
    </div>
  );
}
