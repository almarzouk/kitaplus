import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Papierfarbe einer Gruppe; der Name kommt aus der API. */
export const paper = (color: string | null | undefined) => (color ? `var(--g-${color}, var(--primary))` : "var(--primary)");

export const DAY_FROM = 7;
export const DAY_TO = 17;

export const clock = (h: number) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};

/** Weiche Hügelkante durch alle Punkte, ohne über die Messwerte hinauszuschießen (monotone Kubik). */
export function smooth(points: [number, number][]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n < 3) return points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join("");
  const dx = points.slice(1).map((p, i) => p[0] - points[i]![0] || 1);
  const slope = points.slice(1).map((p, i) => (p[1] - points[i]![1]) / dx[i]!);
  const m = points.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const a = slope[i - 1]!;
    const b = slope[i]!;
    return a * b <= 0 ? 0 : (3 * (dx[i - 1]! + dx[i]!)) / ((2 * dx[i]! + dx[i - 1]!) / a + (dx[i]! + 2 * dx[i - 1]!) / b);
  });
  let d = `M${points[0]![0].toFixed(1)} ${points[0]![1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const h = dx[i]! / 3;
    d += `C${(x0 + h).toFixed(1)} ${(y0 + m[i]! * h).toFixed(1)} ${(x1 - h).toFixed(1)} ${(y1 - m[i + 1]! * h).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}

/** Spielfigur: steht für eine Fachkraft oder eine Person am Tor; `coat` färbt den Körper. */
export function Peg({ x, base, size, state = "here", coat }: { x: number; base: number; size: number; state?: "here" | "missing" | "helper"; coat?: string }) {
  const s = size / 26;
  return (
    <g transform={`translate(${x} ${base}) scale(${s})`} className={`peg peg-${state}`}>
      <path d="M-6.6 0v-7.5C-6.6-12-4-15 0-15s6.6 3 6.6 7.5V0z" style={coat ? { fill: coat } : undefined} />
      <circle cx="0" cy="-20" r="5" />
    </g>
  );
}

/** Sonnenblume und Sonne zugleich: zwölf Papierstrahlen um eine Scheibe. */
export function SunDisc({ r = 30, className, turn = 0 }: { r?: number; className?: string; turn?: number }) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <g className={cn("sun-disc", className)}>
      <g transform={`rotate(${turn})`}>
        {rays.map((a) => (
          <path key={a} transform={`rotate(${a})`} d={`M${-r * 0.23} ${-r * 0.92}L0 ${-r * 1.36}L${r * 0.23} ${-r * 0.92}Z`} fill="var(--sun)" />
        ))}
      </g>
      <circle r={r} fill="var(--sun)" />
    </g>
  );
}

/** Umrisse der Bauklötze in einem Feld von 100 × 100, Grundlinie unten. */
export const BLOCKS = {
  arch: "M0 100V50A50 50 0 0 1 100 50V100Z",
  gate: "M0 0H100V100H72V72A22 22 0 0 0 28 72V100H0Z",
  gable: "M0 100V46L50 0L100 46V100Z",
  dome: "M0 100A50 50 0 0 1 100 100Z",
  quarter: "M0 100V0A100 100 0 0 1 100 100Z",
  steps: "M0 100V0H34V33H67V66H100V100Z",
  cube: "M0 0H100V100H0Z",
  twin: "M0 100V75A25 25 0 0 1 50 75A25 25 0 0 1 100 75V100Z",
} as const;
export type BlockShape = keyof typeof BLOCKS;

/** Bauklotz als Füllstand: die Form ist das Ganze, die Farbe der Anteil. */
export function ShapeGauge({ shape, share, color, className }: { shape: BlockShape; share: number; color: string; className?: string }) {
  const id = `g-${shape}`;
  const fill = Math.min(1, Math.max(0, share)) * 100;
  return (
    <svg viewBox="0 0 100 100" className={cn("shape-gauge", className)} aria-hidden style={{ "--fill": `${100 - fill}px` } as CSSProperties}>
      <clipPath id={id}>
        <path d={BLOCKS[shape]} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill={color} opacity="0.2" />
        <rect className="shape-fill" width="100" height="100" fill={color} />
      </g>
    </svg>
  );
}
