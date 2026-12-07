import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { timeLabel } from "./client";
import type { Activity, Series } from "./types";

export function Label({ children, tone }: { children: ReactNode; tone?: string }) {
  const variant = (tone || String(children)).toLowerCase().replaceAll(" ", "-");
  return <span className={`label label-${variant}`}>{children}</span>;
}

export function Panel({ title, subtitle, actions, children, className = "" }:
  { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}><div className="panel-head">
    <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{actions}
  </div>{children}</section>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function DataTable({ label, headers, rows }: { label: string; headers: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <Empty>No records match this view.</Empty>;
  return <div className="table-scroll" tabIndex={0} aria-label={label} role="region">
    <table><caption className="sr-only">{label}</caption><thead>
      <tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr>
    </thead><tbody>{rows.map((row, index) => <tr key={index}>
      {row.map((cell, column) => <td key={column}>{cell}</td>)}
    </tr>)}</tbody></table>
  </div>;
}

export function Detail({ summary, children }: { summary: string; children: ReactNode }) {
  return <details className="detail"><summary>{summary}<ChevronDown size={15} aria-hidden /></summary>
    <div className="detail-content">{children}</div>
  </details>;
}

export function Dialog({ title, children, close, footer }:
  { title: string; children: ReactNode; close: () => void; footer?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = dialog.current;
    const trigger = document.activeElement;
    el?.showModal();
    return () => {
      el?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={dialog} aria-labelledby={id} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="dialog-head"><h2 id={id}>{title}</h2><button className="icon-button" onClick={close}
      aria-label="Close dialog"><X size={18} aria-hidden /></button></div>
    <div className="dialog-body">{children}</div>{footer && <div className="dialog-actions">{footer}</div>}
  </dialog>;
}

export function Metrics({ items }: { items: { label: string; value: ReactNode; detail: string; icon: ReactNode; tone?: string; onClick?: () => void }[] }) {
  return <div className="metrics">{items.map(item => <div className="metric" key={item.label}>
    <span className={`metric-icon ${item.tone || ""}`} aria-hidden>{item.icon}</span>
    <div className="metric-label">{item.label}</div>
    <strong>{item.value}</strong><p>{item.detail}</p>
    {item.onClick && <button className="metric-hit" aria-label={`Inspect ${item.label}`} onClick={item.onClick} />}
  </div>)}</div>;
}

export function Change({ current, previous }: { current: number; previous: number }) {
  if (!previous) return <span className="muted">No prior-period baseline</span>;
  const delta = current - previous;
  return <span className="change">{delta > 0 ? <ArrowUpRight size={14} aria-hidden /> :
    delta < 0 ? <ArrowDownRight size={14} aria-hidden /> : <Check size={14} aria-hidden />}
    {delta > 0 ? "+" : ""}{delta} vs preceding interval</span>;
}

export function Timeline({ items }: { items: Activity[] }) {
  if (!items.length) return <Empty>No activity in this workspace yet.</Empty>;
  return <ol className="timeline">{items.map((row, index) => <li key={index}>
    <div><strong>{row.action}</strong>{row.target && <p>{row.target}</p>}<span>{row.actor}</span></div>
    <time dateTime={row.time}>{timeLabel(row.time, true)}</time>
  </li>)}</ol>;
}

export function LineChart({ events, alerts, onInterval }: {
  events: Series; alerts: Series; onInterval?: (hour: string) => void;
}) {
  const id = useId();
  if (!events.length) return <Empty>No events within the selected interval.</Empty>;
  const max = Math.max(5, Math.ceil(Math.max(...events.map(([, v]) => v)) / 20) * 20);
  const alertMap = Object.fromEntries(alerts);
  const dx = 560 / Math.max(events.length - 1, 1);
  const pos = (index: number, value: number) => [47 + dx * index, 166 - (value / max) * 142];
  const data = events.map(([, v], i) => pos(i, v));
  const alertPoints = events.map(([hour], i) => pos(i, alertMap[hour] ?? 0));
  const polygon = [[47, 166], ...data, [data.at(-1)![0], 166]];
  return <div className="chart-wrap">
    <svg viewBox="0 0 636 195" role="img" aria-label="Event and alert counts by 15-minute interval">
      <defs><linearGradient id={id} x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop offset="0%" stopColor="var(--accent)" stopOpacity=".2" />
        <stop offset="100%" stopColor="var(--accent)" stopOpacity=".01" />
      </linearGradient></defs>
      {[0, 1, 2, 3, 4].map(i => { const y = 166 - i * 35.5; return <g key={i}>
        <line x1="47" y1={y} x2="610" y2={y} className="chart-grid" />
        <text x="36" y={y + 4} textAnchor="end" className="chart-label">{max * i / 4}</text>
      </g>; })}
      <polygon points={polygon.map(p => p.join(",")).join(" ")} fill={`url(#${id})`} />
      <polyline points={data.map(p => p.join(",")).join(" ")} className="event-line" />
      <polyline points={alertPoints.map(p => p.join(",")).join(" ")} className="alert-line" />
      {data.map(([x, y], i) => <g key={events[i][0]}><circle cx={x} cy={y} r="4" className="event-point">
        <title>{events[i][0].slice(11)} UTC, {events[i][1]} events and {alertMap[events[i][0]] ?? 0} alerts</title>
      </circle>{i % Math.ceil(events.length / 8) === 0 && <text x={x} y="185" textAnchor="middle" className="chart-label">{events[i][0].slice(11)}</text>}</g>)}
    </svg>
    <div className="plot-legend"><span><i /> Events</span><span><i className="mint" /> Alerts</span><span>UTC</span></div>
    <Detail summary="View interval counts"><DataTable label="Interval counts" headers={["Interval start (UTC)", "Events", "Alerts"]}
      rows={events.map(([hour, amount]) => [onInterval ? <button className="quiet" onClick={() => onInterval(hour)}>{hour.replace("T", " ")}</button> : hour, amount, alertMap[hour] ?? 0])} /></Detail>
  </div>;
}

export function Donut({ values, onSelect }: { values: [string, number][]; onSelect?: (label: string) => void }) {
  const total = values.reduce((sum, [, count]) => sum + count, 0);
  let offset = 0;
  return <div className="donut-layout">
    <svg viewBox="0 0 152 152" role="img" aria-label={`${total} total alerts. Individual counts follow.`}>
      <circle cx="76" cy="76" r="61" fill="none" stroke="var(--line)" strokeWidth="13" />
      {values.map(([name, count]) => {
        const dash = total ? count * 100 / total : 0;
        const start = offset; offset += dash;
        return <circle key={name} cx="76" cy="76" r="61" pathLength="100" fill="none"
          strokeWidth="13" transform="rotate(-90 76 76)"
          strokeDasharray={`${dash} ${100 - dash}`} strokeDashoffset={-start}
          className={`ring ring-${name.toLowerCase()}`} />;
      })}
      <text x="76" y="77" textAnchor="middle" className="ring-total">{total}</text>
      <text x="76" y="97" textAnchor="middle" className="chart-label">Total alerts</text>
    </svg>
    <ul className="donut-legend">{values.map(([label, n]) => <li key={label}>
      {onSelect ? <button className="quiet" onClick={() => onSelect(label)}><Label>{label}</Label></button> : <Label>{label}</Label>}
      <strong>{n}</strong>
    </li>)}</ul>
  </div>;
}

export function Rank({ values }: { values: Series }) {
  if (!values.length) return <Empty>No matching data.</Empty>;
  const maximum = Math.max(...values.map(([, n]) => n), 1);
  return <ul className="rank">{values.map(([label, n]) => <li key={label}>
    <div><span>{label}</span><strong>{n}</strong></div>
    <div className="bar" aria-hidden><span style={{ width: `${n * 100 / maximum}%` }} /></div>
  </li>)}</ul>;
}
