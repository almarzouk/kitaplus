"use client";

import { useWidth } from "@/components/viz";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Peg, SunDisc } from "./shapes";

interface Carrier {
  id: number;
  name: string;
  city: string | null;
  is_active: boolean;
  facilities: number;
  children: number;
  users: number;
}

const WALL = ["#ffffff", "#ffd766", "#ffd9cb", "#d9e3ff"];
const ROOF = ["var(--g-orange)", "var(--viz-1)", "var(--g-teal)", "var(--g-rose)"];

/** Jeder Träger ist ein Dorf: ein Haus je Kita, ein Fenster je fünf Kinder, eine Figur je zehn Konten. */
export function Village({ carriers, picked, onPick }: { carriers: Carrier[]; picked: number | null; onPick: (id: number) => void }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const list = [...carriers].sort((a, b) => b.children - a.children || b.facilities - a.facilities);
  // Breite je Dorf nach Zahl der Häuser, damit ein großer Träger auch groß aussieht.
  const weight = list.map((c) => Math.max(1.6, c.facilities + 0.6));
  const sum = weight.reduce((a, b) => a + b, 0) || 1;
  const small = width < 620;
  const unit = width / sum;
  const hw = Math.min(136, unit * 0.82);
  const floors = 4;
  const win = hw / 6.4;
  const wall = floors * win * 1.42 + win * 2.1;
  const roof = hw * 0.42;
  const height = wall + roof + (small ? 74 : 104);
  const base = height - 26;
  let x = 0;
  // Die Sonne steht über dem gewählten Dorf, sonst am Rand.
  const at = list.findIndex((c) => c.id === picked);
  const before = (i: number) => weight.slice(0, i).reduce((a, b) => a + b, 0) * unit;
  const sunX = at < 0 ? before(1) : before(at) + (weight[at]! * unit) / 2;
  return (
    <div className="village" role="group" aria-label={t("Träger und ihre Kitas", "Providers and their Kitas")}>
      <div ref={ref} style={{ height }}>
        <svg width={width} height={height} aria-hidden focusable="false">
          <g className="sun-pos" style={{ transform: `translate(${sunX}px, ${small ? 24 : 40}px)` }}>
            <SunDisc r={small ? 16 : 26} turn={at * 70} />
          </g>
          {list.map((c, i) => {
            const w = weight[i]! * unit;
            const x0 = x;
            x += w;
            const off = picked !== null && picked !== c.id;
            const houses = Math.max(1, c.facilities);
            const windows = Math.round(c.children / 5);
            const step = Math.min(hw * 1.12, (w - 16) / houses);
            const start = x0 + (w - step * houses) / 2 + (step - hw) / 2;
            const people = Math.max(1, Math.round(c.users / 10));
            const size = small ? 15 : 22;
            return (
              <g key={c.id} className={cn("village-one", off && "village-off")}>
                <path d={`M${x0 + 4} ${height}C${x0 + w * 0.2} ${base - 14} ${x0 + w * 0.8} ${base - 14} ${x0 + w - 4} ${height}Z`} className="village-hill" />
                {Array.from({ length: houses }, (_, h) => {
                  const hx = start + h * step;
                  const mine = Math.floor(windows / houses) + (h < windows % houses ? 1 : 0);
                  return (
                    <g key={h} transform={`translate(${hx} ${base - 8})`}>
                      <path d={`M0 0V${-wall}H${hw}V0Z`} fill={WALL[(h + i) % WALL.length]} />
                      <path d={`M${-hw * 0.07} ${-wall}L${hw / 2} ${-wall - roof}L${hw * 1.07} ${-wall}Z`} fill={ROOF[(h + i) % ROOF.length]} />
                      {Array.from({ length: Math.max(mine, 9) }, (_, k) => {
                        const cx = hw * 0.12 + (k % 3) * (hw * 0.29);
                        const cy = -wall + win * 0.7 + Math.floor(k / 3) * win * 1.62;
                        return k < 12 ? <path key={k} d={`M${cx} ${cy + win * 1.15}V${cy + win * 0.5}A${win * 0.52} ${win * 0.52} 0 0 1 ${cx + win * 1.04} ${cy + win * 0.5}V${cy + win * 1.15}Z`} className={k < mine ? "village-window" : "village-window-empty"} /> : null;
                      })}
                      <path d={`M${hw / 2 - win * 0.62} 0V${-win * 0.95}A${win * 0.62} ${win * 0.62} 0 0 1 ${hw / 2 + win * 0.62} ${-win * 0.95}V0Z`} fill="var(--ink)" />
                    </g>
                  );
                })}
                {Array.from({ length: people }, (_, k) => (
                  <Peg key={k} x={x0 + w / 2 + (k - (people - 1) / 2) * Math.min(size * 0.72, (w - 20) / people)} base={height - (k % 2 ? 3 : 7)} size={size} />
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="walls-names" style={{ gridTemplateColumns: weight.map((w) => `minmax(0, ${w}fr)`).join(" ") }}>
        {list.map((c) => (
          <button key={c.id} type="button" aria-pressed={picked === c.id} onClick={() => onPick(c.id)} style={{ "--reach": `${height}px` } as React.CSSProperties}>
            <span className="text-[15px] font-bold">{c.name}</span>
            <small>
              {c.facilities} {c.facilities === 1 ? "Kita" : "Kitas"}, {c.children} {t("Kinder", "children")}, {c.users} {c.users === 1 ? t("Konto", "account") : t("Konten", "accounts")}
              {!c.is_active && `, ${t("gesperrt", "blocked")}`}
            </small>
          </button>
        ))}
      </div>
      <p className="mt-3 text-[13px] font-medium text-sky-ink">{t("Ein Haus je Kita, ein gelbes Fenster je fünf Kinder, eine Figur je zehn Konten. Kinder sind gleichmäßig auf die Häuser verteilt.", "One house per Kita, one yellow window per five children, one figure per ten accounts. Children are spread evenly across the houses.")}</p>
    </div>
  );
}
