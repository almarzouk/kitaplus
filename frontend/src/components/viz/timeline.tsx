'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { cx } from './core';

export interface Block {
  id: string;
  start: number;
  end: number;
  label: string;
  /** Read-out on hover and focus. */
  detail?: string;
  color?: string;
  /** Outlined instead of filled: planned, tentative. */
  hollow?: boolean;
  href?: string;
}
export interface Lane {
  key: string;
  label: ReactNode;
  note?: string;
  blocks: Block[];
}

/** Lanes with blocks on a shared time axis: shifts, bookings, vehicles, rooms. Units are up to the caller. */
export function Timeline({ label, lanes, from, to, marks, now, nowLabel, onPick, minWidth = 720 }: { label: string; lanes: Lane[]; from: number; to: number; marks: { at: number; label: string }[]; now?: number | null; nowLabel?: string; onPick?: (id: string) => void; minWidth?: number }) {
  const [tip, setTip] = useState<{ id: string; text: string; at: number } | null>(null);
  const span = to - from || 1;
  const pct = (v: number) => (Math.min(to, Math.max(from, v)) - from) / span;
  const inside = now !== null && now !== undefined && now >= from && now <= to;
  return (
    <div className="vz-time" role="group" aria-label={label}>
      <div className="vz-time-scroll" tabIndex={0} role="region" aria-label={label}>
        <div className="vz-time-body" style={{ minWidth }}>
          <div className="vz-time-axis" aria-hidden>
            {marks.map((m) => (
              <span key={m.at} style={{ left: `${pct(m.at) * 100}%` }}>
                {m.label}
              </span>
            ))}
            {inside && (
              <b style={{ left: `${pct(now) * 100}%` }} className={cx(pct(now) > 0.94 && 'vz-end')}>
                {nowLabel}
              </b>
            )}
          </div>
          {lanes.map((lane) => (
            <div key={lane.key} className="vz-lane">
              <div className="vz-lane-name">
                {lane.label}
                {lane.note && <small>{lane.note}</small>}
              </div>
              <div className="vz-lane-track">
                {marks.map((m) => (
                  <i key={m.at} style={{ left: `${pct(m.at) * 100}%` }} aria-hidden />
                ))}
                {inside && <i className="vz-now" style={{ left: `${pct(now) * 100}%` }} aria-hidden />}
                {lane.blocks
                  .filter((b) => b.end > from && b.start < to)
                  .map((b) => {
                    const left = pct(b.start) * 100;
                    const width = Math.max(0.6, pct(b.end) * 100 - left);
                    const text = b.detail ?? b.label;
                    const props = {
                      className: cx('vz-block', b.hollow && 'vz-hollow'),
                      style: { left: `${left}%`, width: `${width}%`, '--block': b.color ?? 'var(--viz-1)' } as React.CSSProperties,
                      'aria-label': text,
                      onPointerEnter: () => setTip({ id: b.id, text, at: left + width / 2 }),
                      onPointerLeave: () => setTip(null),
                      onFocus: () => setTip({ id: b.id, text, at: left + width / 2 }),
                      onBlur: () => setTip(null),
                    };
                    return b.href ? (
                      <Link key={b.id} href={b.href} {...props}>
                        <span>{b.label}</span>
                      </Link>
                    ) : (
                      <button key={b.id} type="button" onClick={() => onPick?.(b.id)} {...props}>
                        <span>{b.label}</span>
                      </button>
                    );
                  })}
                {tip && lane.blocks.some((b) => b.id === tip.id) && (
                  <div className={cx('vz-tip vz-time-tip', tip.at > 70 && 'vz-left', tip.at < 30 && 'vz-right')} style={{ left: `${tip.at}%` }} aria-hidden>
                    {tip.text}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
