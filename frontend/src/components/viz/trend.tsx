'use client';

import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cx, niceTicks, useWidth } from './core';

export interface Series {
  key: string;
  label: string;
  /** Any CSS colour, normally one of the --viz-1 … --viz-6 variables. Belongs to the entity, not to its rank. */
  color: string;
  values: (number | null)[];
  dashed?: boolean;
}

interface TrendProps {
  /** Says what is plotted; read out by screen readers. */
  label: string;
  /** Short axis labels, one per position. */
  x: string[];
  /** Full labels for the read-out, for example "Montag, 14. Dezember". */
  xLong?: string[];
  series: Series[];
  kind?: 'area' | 'line' | 'bar' | 'stacked';
  height?: number;
  format: (value: number) => string;
  axisFormat?: (value: number) => string;
  ticks?: (min: number, max: number, count?: number) => number[];
  reference?: { value: number; label: string };
  /** Adds a line with the sum of all series to the read-out. */
  totalLabel?: string;
  /** Click, tap or Enter on a position. */
  onPick?: (index: number) => void;
  /** Dragging across the plot picks a span. */
  onSpan?: (from: number, to: number) => void;
  /** Highlighted span; everything outside is dimmed. */
  span?: readonly [number, number] | null;
  /** Keeps the old picture while new data loads. */
  busy?: boolean;
}

export function Trend({ label, x, xLong, series, kind = 'area', height = 260, format, axisFormat = format, ticks = niceTicks, reference, totalLabel, onPick, onSpan, span, busy }: TrendProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const gradient = useId();
  const n = x.length;
  const bars = kind === 'bar' || kind === 'stacked';

  const totals = x.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const all = kind === 'stacked' ? totals : series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (reference) all.push(reference.value);
  const scale = ticks(Math.min(0, ...all), Math.max(0, ...all), height < 180 ? 3 : 4);
  const lo = scale[0];
  const hi = scale[scale.length - 1];

  const left = Math.min(84, Math.max(...scale.map((v) => axisFormat(v).length)) * 6.9 + 14);
  const top = 14;
  const bottom = 26;
  const plotW = Math.max(40, width - left - 6);
  const plotH = height - top - bottom;
  const band = plotW / Math.max(1, n);
  const px = (i: number) => left + (bars || n === 1 ? band * (i + 0.5) : (plotW * i) / (n - 1));
  const py = (v: number) => top + plotH - ((v - lo) / (hi - lo)) * plotH;

  const every = Math.max(1, Math.ceil((Math.max(...x.map((s) => s.length), 1) * 6.6 + 14) / (plotW / Math.max(1, n))));
  const indexAt = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    const pos = event.clientX - box.left - left;
    return Math.min(n - 1, Math.max(0, bars || n === 1 ? Math.floor(pos / band) : Math.round((pos / plotW) * (n - 1))));
  };

  const line = (values: (number | null)[]) => {
    let pen = false;
    return values
      .map((v, i) => {
        if (v === null) {
          pen = false;
          return '';
        }
        const command = `${pen ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`;
        pen = true;
        return command;
      })
      .join('');
  };
  const wash = (values: (number | null)[]) => {
    const known = values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
    return known.length < 2 ? '' : `${line(values)}L${px(known[known.length - 1]).toFixed(1)} ${py(0).toFixed(1)}L${px(known[0]).toFixed(1)} ${py(0).toFixed(1)}Z`;
  };
  /** Rounded at the data end, square at the baseline. */
  const column = (cx0: number, w: number, from: number, to: number, round: boolean) => {
    const a = py(from);
    const b = py(to);
    const r = round ? Math.min(4, w / 2, Math.abs(a - b)) : 0;
    const s = b <= a ? 1 : -1;
    const l = cx0 - w / 2;
    return `M${l} ${a}V${b + r * s}Q${l} ${b} ${l + r} ${b}H${l + w - r}Q${l + w} ${b} ${l + w} ${b + r * s}V${a}Z`;
  };

  const lit = drag ? ([Math.min(drag.from, drag.to), Math.max(drag.from, drag.to)] as const) : span;
  const faded = (i: number) => Boolean(lit && (i < lit[0] || i > lit[1]));
  const barW = kind === 'stacked' || series.length === 1 ? Math.min(24, Math.max(2, band - Math.max(2, band * 0.28))) : Math.min(24, Math.max(2, (band * 0.76) / series.length - 2));

  const move = (event: PointerEvent) => {
    const i = indexAt(event);
    setAt(i);
    if (drag) setDrag({ ...drag, to: i });
  };
  const release = (event: PointerEvent) => {
    const i = indexAt(event);
    if (drag && drag.from !== i && onSpan) onSpan(Math.min(drag.from, i), Math.max(drag.from, i));
    else if (onPick) onPick(i);
    setDrag(null);
  };
  const key = (event: KeyboardEvent) => {
    const now = at ?? n - 1;
    const next = { ArrowLeft: now - 1, ArrowRight: at === null ? n - 1 : now + 1, Home: 0, End: n - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setAt(Math.min(n - 1, Math.max(0, next)));
    } else if ((event.key === 'Enter' || event.key === ' ') && onPick) {
      event.preventDefault();
      onPick(now);
    } else if (event.key === 'Escape') setAt(null);
  };

  if (n === 0) return null;
  const full = (i: number) => xLong?.[i] ?? x[i];
  const spoken = (i: number) => `${full(i)}: ${series.map((s) => `${series.length > 1 ? `${s.label} ` : ''}${s.values[i] === null ? '–' : format(s.values[i] ?? 0)}`).join(', ')}`;
  const active = at !== null && at < n ? at : null;
  const flip = active !== null && px(active) > left + plotW * 0.58;

  return (
    <div className={cx('vz-chart', busy && 'vz-busy')} ref={ref}>
      {series.length > 1 && (
        <ul className="vz-legend">
          {series.map((s) => (
            <li key={s.key}>
              <i className={bars ? 'vz-box' : 'vz-stroke'} style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="vz-plot">
        <svg width={width} height={height} aria-hidden focusable="false">
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`${gradient}-${i}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={s.color} stopOpacity="0.22" />
                <stop offset="1" stopColor={s.color} stopOpacity="0.02" />
              </linearGradient>
            ))}
          </defs>
          {scale.map((v) => (
            <g key={v}>
              <line x1={left} x2={left + plotW} y1={py(v)} y2={py(v)} className={v === 0 ? 'vz-base' : 'vz-grid'} />
              <text x={left - 10} y={py(v)} dy="0.35em" textAnchor="end" className="vz-tick">
                {axisFormat(v)}
              </text>
            </g>
          ))}
          {x.map((text, i) =>
            (n - 1 - i) % every === 0 ? (
              <text key={i} x={px(i)} y={height - 6} textAnchor={!bars && i === n - 1 && n > 1 ? 'end' : 'middle'} className="vz-tick">
                {text}
              </text>
            ) : null,
          )}
          {lit && <rect className="vz-span" x={px(lit[0]) - (bars ? band / 2 : 4)} width={px(lit[1]) - px(lit[0]) + (bars ? band : 8)} y={top} height={plotH} />}
          {active !== null && (bars ? <rect className="vz-band" x={left + band * active} width={band} y={top} height={plotH} rx="4" /> : <line className="vz-cross" x1={px(active)} x2={px(active)} y1={top} y2={top + plotH} />)}

          {kind === 'area' && series.map((s, i) => <path key={s.key} className="vz-wash" d={wash(s.values)} fill={`url(#${gradient}-${i})`} />)}
          {reference && (
            <g>
              <line className="vz-ref" x1={left} x2={left + plotW} y1={py(reference.value)} y2={py(reference.value)} />
              <text className="vz-reflabel" x={left + plotW} y={py(reference.value) - 6} textAnchor="end">
                {reference.label} {format(reference.value)}
              </text>
            </g>
          )}
          {!bars && series.map((s) => <path key={s.key} className="vz-line" d={line(s.values)} stroke={s.color} strokeDasharray={s.dashed ? '2 5' : undefined} />)}
          {kind === 'bar' &&
            series.map((s, k) =>
              s.values.map((v, i) =>
                v ? <path key={`${s.key}-${i}`} className="vz-bar" d={column(px(i) + (k - (series.length - 1) / 2) * (barW + 2), barW, 0, v, true)} fill={s.color} opacity={faded(i) ? 0.3 : 1} /> : null,
              ),
            )}
          {kind === 'stacked' &&
            x.map((_, i) => {
              let sum = 0;
              const last = series.reduce((found, s, k) => ((s.values[i] ?? 0) > 0 ? k : found), -1);
              return series.map((s, k) => {
                const v = s.values[i] ?? 0;
                if (v <= 0) return null;
                const from = sum;
                sum += v;
                const gap = k === last ? 0 : Math.min(2, Math.abs(py(from) - py(sum)) / 2);
                const to = lo + ((top + plotH - (py(sum) + gap)) / plotH) * (hi - lo);
                return <path key={`${s.key}-${i}`} className="vz-bar" d={column(px(i), barW, from, to, k === last)} fill={s.color} opacity={faded(i) ? 0.3 : 1} />;
              });
            })}
          {!bars && active !== null && series.map((s) => (s.values[active] === null || s.values[active] === undefined ? null : <circle key={s.key} className="vz-dot" cx={px(active)} cy={py(s.values[active] ?? 0)} r="5" fill={s.color} />))}
          {!bars && active === null && series.map((s) => (s.values[n - 1] === null || s.values[n - 1] === undefined ? null : <circle key={s.key} className="vz-dot" cx={px(n - 1)} cy={py(s.values[n - 1] ?? 0)} r="4" fill={s.color} />))}
        </svg>
        <div
          className={cx('vz-hit', Boolean(onPick || onSpan) && 'vz-can')}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={n - 1}
          aria-valuenow={active ?? n - 1}
          aria-valuetext={spoken(active ?? n - 1)}
          onPointerMove={move}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const i = indexAt(e);
            setAt(i);
            if (onSpan && e.pointerType === 'mouse') {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag({ from: i, to: i });
            }
          }}
          onPointerUp={release}
          onPointerLeave={() => !drag && setAt(null)}
          onPointerCancel={() => setDrag(null)}
          onKeyDown={key}
          onBlur={() => setAt(null)}
        />
        {active !== null && (
          <div className="vz-tip" aria-hidden style={flip ? { right: width - px(active) + 14, top } : { left: px(active) + 14, top }}>
            <p>{full(active)}</p>
            {series.map((s) => (
              <div key={s.key}>
                <i style={{ background: s.color }} />
                <b>{s.values[active] === null ? '–' : format(s.values[active] ?? 0)}</b>
                {series.length > 1 && <span>{s.label}</span>}
              </div>
            ))}
            {totalLabel && series.length > 1 && (
              <div className="vz-sum">
                <i />
                <b>{format(totals[active])}</b>
                <span>{totalLabel}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Small trend inside a figure. Decoration for the number beside it, so it stays silent for screen readers. */
export function Spark({ values, color = 'currentColor', width = 96, height = 32 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const point = (v: number, i: number) => [(i / (values.length - 1)) * (width - 8) + 2, height - 5 - ((v - min) / range) * (height - 10)] as const;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${point(v, i).map((c) => c.toFixed(1)).join(' ')}`).join('');
  const [ex, ey] = point(values[values.length - 1], values.length - 1);
  return (
    <svg className="vz-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden focusable="false">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={ex} cy={ey} r="3" fill={color} />
    </svg>
  );
}
