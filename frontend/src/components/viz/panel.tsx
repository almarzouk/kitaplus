'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cx, useCountUp, useNow } from './core';
import { Spark } from './trend';

export interface Option<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/** A row of choices, one of which is on. */
export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly Option<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="vz-choice" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count !== undefined && <small>{o.count}</small>}
        </button>
      ))}
    </div>
  );
}

interface FigureProps {
  label: string;
  value: number;
  format?: (v: number) => string;
  /** Change against a named earlier period. */
  delta?: { text: string; good: boolean | null };
  hint?: ReactNode;
  trend?: number[];
  tone?: 'plain' | 'good' | 'warn' | 'bad';
  /** Makes the figure a switch, for example for the metric of the main chart. */
  onClick?: () => void;
  active?: boolean;
  icon?: ReactNode;
}

/** A key figure that counts up, with its trend and its change. */
export function Figure({ label, value, format = String, delta, hint, trend, tone = 'plain', onClick, active, icon }: FigureProps) {
  const shown = useCountUp(value);
  const body = (
    <>
      <span className="vz-fig-label">
        {icon}
        {label}
      </span>
      <span className="vz-fig-value">{format(shown)}</span>
      {(delta || hint) && (
        <span className="vz-fig-note">
          {delta && <em className={delta.good === null ? undefined : delta.good ? 'vz-up' : 'vz-down'}>{delta.text}</em>}
          {hint && <span>{hint}</span>}
        </span>
      )}
      {trend && trend.length > 1 && <Spark values={trend} color={active === false ? 'var(--viz-quiet)' : 'var(--viz-1)'} />}
    </>
  );
  return onClick ? (
    <button type="button" className={cx('vz-fig', `vz-${tone}`)} aria-pressed={active} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={cx('vz-fig', `vz-${tone}`)}>{body}</div>
  );
}

interface PanelProps {
  title: string;
  /** What the reader should take from it, or what is counted. */
  note?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
  /** The same data as a table. Every chart gets one. */
  table?: { head: string[]; rows: (string | number)[][] };
  tableLabel?: string;
  chartLabel?: string;
}

export function Panel({ title, note, aside, className, children, table, tableLabel = 'Tabelle', chartLabel = 'Diagramm' }: PanelProps) {
  const id = useId();
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cx('vz-panel', className)} aria-labelledby={id}>
      <header>
        <div>
          <h2 id={id}>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        <div className="vz-panel-side">
          {aside}
          {table && (
            <button type="button" className="vz-swap" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
              {asTable ? chartLabel : tableLabel}
            </button>
          )}
        </div>
      </header>
      {table && asTable ? (
        <div className="vz-table" tabIndex={0} role="region" aria-labelledby={id}>
          <table>
            <thead>
              <tr>
                {table.head.map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** States how fresh the figures are and fetches them again on demand. */
export function Live({ updatedAt, busy, onRefresh, ago, refresh }: { updatedAt: number; busy: boolean; onRefresh: () => void; ago: (seconds: number) => string; refresh: string }) {
  const now = useNow(5000);
  const seconds = now === null || !updatedAt ? 0 : Math.max(0, Math.round((now - updatedAt) / 1000));
  return (
    <button type="button" className={cx('vz-live', busy && 'vz-on')} onClick={onRefresh} title={refresh}>
      <i aria-hidden />
      <span>{ago(seconds)}</span>
      <span className="vz-sr">{refresh}</span>
    </button>
  );
}

/** Side sheet for the records behind a figure. On phones it comes up from the bottom. */
export function Sheet({ open, onClose, title, note, close, children, footer }: { open: boolean; onClose: () => void; title: string; note?: ReactNode; close: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog ref={ref} className="vz-sheet" aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      {open && (
        <div>
          <header>
            <div>
              <h2 id={id}>{title}</h2>
              {note && <p>{note}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label={close}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </header>
          <div className="vz-sheet-body">{children}</div>
          {footer && <footer>{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
