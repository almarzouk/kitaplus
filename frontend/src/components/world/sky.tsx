"use client";

import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { clock, DAY_FROM, DAY_TO, SunDisc } from "./shapes";

/** Himmel über die volle Breite, unten von zwei Papierhügeln abgeschnitten. */
export function SkyStage({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section className={cn("sky-stage", className)} aria-label={label}>
      {children}
    </section>
  );
}

interface SunTrackProps {
  width: number;
  value: number;
  onChange: (hour: number) => void;
  label: string;
  valueText: string;
  now?: number | null;
  nowLabel?: string;
  height?: number;
}

/** Die Sonne auf ihrem Bogen ist der Zeitregler: ziehen, tippen oder Pfeiltasten. */
export function SunTrack({ width, value, onChange, label, valueText, now, nowLabel, height = 118 }: SunTrackProps) {
  const drag = useRef(false);
  const span = DAY_TO - DAY_FROM;
  const x = (h: number) => ((h - DAY_FROM) / span) * width;
  const small = width < 520;
  const r = small ? 23 : 29;
  const foot = height - 26;
  const lift = foot - r * 1.42;
  const arc = (h: number) => foot - lift * Math.sin(Math.PI * ((h - DAY_FROM) / span)) * 0.96 - 2;
  const path = Array.from({ length: 41 }, (_, i) => DAY_FROM + (i / 40) * span)
    .map((h, i) => `${i ? "L" : "M"}${x(h).toFixed(1)} ${arc(h).toFixed(1)}`)
    .join("");
  const set = (h: number) => onChange(Math.min(DAY_TO, Math.max(DAY_FROM, Math.round(h * 12) / 12)));
  const at = (e: PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    set(DAY_FROM + ((e.clientX - box.left) / box.width) * span);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -0.25, ArrowDown: -0.25, ArrowRight: 0.25, ArrowUp: 0.25, PageUp: 1, PageDown: -1 }[e.key];
    if (step !== undefined) set(value + step);
    else if (e.key === "Home") set(DAY_FROM);
    else if (e.key === "End") set(DAY_TO);
    else return;
    e.preventDefault();
  };
  const hours = Array.from({ length: span + 1 }, (_, i) => DAY_FROM + i);
  return (
    <div
      className="sun-track"
      style={{ height }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={DAY_FROM}
      aria-valuemax={DAY_TO}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-valuetext={valueText}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        drag.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => drag.current && at(e)}
      onPointerUp={() => (drag.current = false)}
      onPointerCancel={() => (drag.current = false)}
    >
      <svg width={width} height={height} aria-hidden focusable="false">
        <path d={path} className="sun-arc" />
        {hours.map((h) =>
          small && h % 2 === 0 ? null : (
            <text key={h} x={x(h)} y={height - 6} textAnchor={h === DAY_FROM ? "start" : h === DAY_TO ? "end" : "middle"} className="sun-hour">
              {h}
            </text>
          ),
        )}
        {now !== null && now !== undefined && now >= DAY_FROM && now <= DAY_TO && Math.abs(now - value) > 0.3 && (
          <g transform={`translate(${x(now)} ${arc(now)})`}>
            <circle r="6" fill="var(--ink)" />
            <text y="-12" textAnchor="middle" className="sun-hour">
              {nowLabel}
            </text>
          </g>
        )}
        <g className="sun-pos" style={{ transform: `translate(${Math.min(width - r, Math.max(r, x(value)))}px, ${arc(value)}px)` }}>
          <SunDisc r={r} turn={value * 24} />
          <text textAnchor="middle" dy="0.36em" className="sun-time" style={{ fontSize: small ? 14 : 17 }}>
            {clock(value)}
          </text>
        </g>
      </svg>
    </div>
  );
}
