import {
  Activity as ActivityIcon, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Database,
  Download, FileText, Fingerprint, Pause, Play, Radar, Search, ShieldAlert, Square, TriangleAlert,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { api, downloadReport, duration, timeLabel } from "./client";
import { Change, DataTable, Detail, Dialog, Donut, Empty, Label, LineChart, Metrics, Panel, Rank, Timeline } from "./components";
import { severities, type Alert, type EventRow, type Incident, type PageProps, type Workspace } from "./types";

const digits = new Intl.NumberFormat("en-US");

export function PageHeading({ title, summary, children }: { title: string; summary: string; children?: React.ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1><p>{summary}</p></div>
    {children && <div className="page-actions">{children}</div>}</header>;
}

export function IncidentRows({ rows, go }: { rows: Incident[]; go: PageProps["go"] }) {
  return <DataTable label="Incidents" headers={["Incident", "Severity", "Status", "Assigned analyst"]}
    rows={rows.map(row => [
      <button className="entity" onClick={() => go("investigate", { incident: row.id })}>
        <strong>{row.title}</strong><code>{row.id}</code>
      </button>, <Label>{row.severity}</Label>, <Label>{row.status}</Label>, row.assignee,
    ])} />;
}

function SourcePreview({ data, go }: Pick<PageProps, "data" | "go">) {
  return <ul className="source-list">{data.sources.slice(0, 5).map(row => <li key={row.name}>
    <Database size={17} aria-hidden /><div><strong>{row.name}</strong><span>{row.category}</span></div>
    <div><strong>{row.count}</strong><span>{row.status}</span></div>
  </li>)}<li className="list-action"><button className="quiet" onClick={() => go("sources")}>View data sources <ArrowRight size={13} aria-hidden /></button></li></ul>;
}

export function Overview(props: PageProps) {
  const { data, go, filters, setFilters } = props;
  const counts = data.numbers;
  return <>
    <PageHeading title="Executive Overview" summary="Review security posture, open incidents, and monitored systems in the synthetic enterprise.">
      <button className="secondary" onClick={() => go("reports", { report: "comprehensive", format: "pdf" })}>
        <FileText size={16} aria-hidden /> Security assessment</button>
    </PageHeading>
    <div className="snapshot-line"><span className="status-dot" /> Synthetic enterprise
      <span>Telemetry through <time dateTime={data.latest}>{timeLabel(data.latest, true)}</time></span>
    </div>
    <Metrics items={[
      { label: "Events analyzed", value: digits.format(counts.events), detail: "Records in the selected view", icon: <ActivityIcon size={19} />, onClick: () => go("explorer") },
      { label: "Active incidents", value: counts.active, detail: `${counts.resolved} resolved or closed`, icon: <Radar size={19} />, tone: "mint", onClick: () => go("incidents") },
      { label: "Critical alerts", value: counts.critical, detail: `${counts.high} additional high-severity matches`, icon: <TriangleAlert size={19} />, tone: "red", onClick: () => { setFilters({ ...filters, severity: "Critical", page: 1 }); go("detections"); } },
      { label: "Monitored sources", value: counts.sources, detail: "Data sources represented in this view", icon: <Database size={19} />, tone: "violet", onClick: () => go("sources") },
    ]} />
    <div className="dashboard-grid">
      <Panel title="Security activity" subtitle="Events and detections grouped by time" actions={<Change current={counts.events} previous={data.previous.events} />}>
        <LineChart events={counts.hours} alerts={counts.detections} onInterval={hour => {
          const start = new Date(hour + "Z");
          const end = new Date(+start + 15 * 60_000 - 1);
          setFilters({ ...filters, start: start.toISOString(), end: end.toISOString(), page: 1 });
          go("explorer");
        }} />
      </Panel>
      <Panel title="Alert severity" subtitle="Detection rule matches in this view">
        <Donut values={severities.filter(s => s !== "Info").map(s => [s, counts.severity[s]])}
          onSelect={severity => { setFilters({ ...filters, severity, page: 1 }); go("detections"); }} />
      </Panel>
      <Panel title="Priority incidents" subtitle="Cases linked to the selected activity"
        actions={<button className="quiet" onClick={() => go("incidents")}>All incidents <ArrowRight size={13} aria-hidden /></button>}>
        <IncidentRows rows={data.incidents.slice(0, 5)} go={go} />
      </Panel>
      <Panel title="Data source health" subtitle="Freshness relative to the latest synthetic event">
        <SourcePreview data={data} go={go} />
      </Panel>
    </div>
    <div className="split-grid">
      <Panel title="Executive summary" subtitle="Investigation priorities from the current scope">
        <div className="panel-body prose"><p>{counts.events} events were analyzed across {counts.sources}
          {" "}sources. {counts.alerts} rule matches and {counts.active} active incidents are in view.</p>
          <p>{data.alerts[0]?.response || "Broaden the time range or verify data-source filters to investigate more activity."}</p></div>
      </Panel>
      <Panel title="Triage timing" subtitle="Evidence-to-match and case-to-acknowledgement">
        <dl className="definition-list"><dt>Mean time to detect</dt><dd>{duration(counts.detection_seconds)}</dd>
          <dt>Mean first response</dt><dd>{duration(counts.response_seconds)}</dd></dl>
      </Panel>
    </div>
  </>;
}

export function ReplayControls({ data, run, refresh }: Pick<PageProps, "data" | "run" | "refresh">) {
  const { replay } = data;
  async function action(name: string, speed = replay.speed) {
    await run(async () => { await api("/api/replay", "POST", { action: name, speed }); await refresh(); });
  }
  return <div className="replay"><div className="replay-state">
    <span className={`status-dot ${replay.state === "Running" ? "" : "idle"}`} />
    <strong>{replay.state}</strong><span>{replay.position} of {replay.capacity} events</span></div>
    <div className="replay-actions">
      <label className="compact">Speed<select value={replay.speed}
        onChange={event => void action("speed", Number(event.target.value) as 1 | 4 | 12)}>
        <option value="1">1 event / tick</option><option value="4">4 events / tick</option>
        <option value="12">12 events / tick</option>
      </select></label>
      {replay.state === "Running" ? <button className="secondary" onClick={() => void action("pause")}>
        <Pause size={15} aria-hidden /> Pause replay</button>
        : <button className="primary" onClick={() => void action(replay.state === "Paused" ? "resume" : "start")}
          disabled={replay.state === "Complete"}><Play size={15} aria-hidden />
          {replay.state === "Paused" ? "Resume replay" : "Start replay"}</button>}
      {["Paused", "Running"].includes(replay.state) && <button className="secondary" onClick={() => void action("stop")}>
        <Square size={14} aria-hidden /> Stop replay</button>}
    </div>
  </div>;
}

export function AlertDialog({ row, props, close }: { row: Alert; props: PageProps; close: () => void }) {
  const { data, go, run, refresh } = props;
  const [analyst, setAnalyst] = useState(data.analysts[0]);
  const linked = data.incidents.find(i => i.alert.id === row.id);
  async function create() {
    const result = await run(() => api<Incident>("/api/incidents", "POST", { alert_id: row.id, analyst }), "Incident created.");
    if (result) { close(); await refresh(); go("investigate", { incident: result.id }); }
  }
  async function acknowledge() {
    const result = await run(() => api(`/api/alerts/${encodeURIComponent(row.id)}/acknowledge`, "POST", {}), "Alert acknowledged.");
    if (result) { await refresh(); close(); }
  }
  return <Dialog title={row.title} close={close} footer={<>
    <button className="secondary" onClick={close}>Close</button>
    {!row.acknowledged && <button className="secondary" onClick={() => void acknowledge()}>Acknowledge alert</button>}
    {linked ? <button className="primary" onClick={() => { close(); go("investigate", { incident: linked.id }); }}>Open incident</button>
      : <button className="primary" onClick={() => void create()}>Create incident</button>}
  </>}><div className="detail-tags"><Label>{row.severity}</Label><code>{timeLabel(row.time, true)}</code></div>
    <dl className="definition-list"><dt>Asset</dt><dd>{row.asset}</dd><dt>Account</dt><dd>{row.account}</dd>
      <dt>Source IP</dt><dd><code>{row.ip}</code></dd><dt>Evidence IDs</dt><dd>{row.event_ids.join(", ")}</dd></dl>
    <p>{row.evidence} {row.confidence}</p><p>{row.response}</p>
    {row.technique && <p><a href={row.technique.url} target="_blank" rel="noreferrer">{row.technique.id} {row.technique.name}</a></p>}
    {!linked && <label className="field">Assign new incident to<select value={analyst} onChange={event => setAnalyst(event.target.value)}>
      {data.analysts.map(name => <option key={name}>{name}</option>)}</select></label>}
  </Dialog>;
}

export function AlertsTable({ rows, open }: { rows: Alert[]; open: (row: Alert) => void }) {
  return <DataTable label="Detection alerts" headers={["Detection", "Severity", "Affected asset", "Detected at", "Triage"]}
    rows={rows.map(row => [<button className="entity" onClick={() => open(row)}>
      <strong>{row.title}</strong><span>{row.technique?.id || row.source}</span></button>,
      <Label>{row.severity}</Label>, <code>{row.asset}</code>, <code>{timeLabel(row.time)}</code>,
      row.acknowledged ? "Acknowledged" : "Needs review"])}/>;
}

export function CommandCenter(props: PageProps) {
  const { data, go } = props;
  const [selected, setSelected] = useState<Alert>();
  return <><PageHeading title="SOC Command Center" summary="Triage alert evidence, follow the stream, and review analyst workload."
      ><button className="secondary" onClick={() => go("monitor")}>Open event monitor</button></PageHeading>
    <ReplayControls {...props} />
    <div className="dashboard-grid"><Panel title="Alert queue" subtitle="Newest matches first">
      <AlertsTable rows={data.alerts.slice(0, 8)} open={setSelected} />
    </Panel><Panel title="Active cases" subtitle="Workload from the selected activity">
      <Rank values={Object.entries(data.numbers.status)} />
    </Panel><Panel title="Recent security events">
      <DataTable label="Recent events" headers={["Event", "Source", "UTC"]} rows={data.events.slice(0, 8).map(e =>
        [e.action, e.source, <code>{timeLabel(e.time)}</code>])} />
    </Panel><Panel title="Recent analyst actions"><Timeline items={data.audit.slice(0, 5)} /></Panel>
    <Panel title="Detection timeline"><LineChart events={data.numbers.hours} alerts={data.numbers.detections} /></Panel>
    <Panel title="Monitored systems"><SourcePreview data={data} go={go} /></Panel></div>
    {selected && <AlertDialog row={selected} props={props} close={() => setSelected(undefined)} />}
  </>;
}

export function DetectionPage(props: PageProps) {
  const [selected,setSelected] = useState<Alert>();
  const { route, data, filters, setFilters } = props;
  useEffect(() => {
    if (route.alert) setSelected(data.alerts.find(a => a.id === route.alert));
  }, [route.alert]);
  return <><PageHeading title="Threat Detection" summary="Review rule matches, evidence, ATT&CK context, and recommended defensive actions." />
    <Panel title="Detection alerts" subtitle={`${data.alerts.length} alerts in this scope`}
      actions={<label className="compact">Severity<select value={filters.severity} onChange={e => setFilters({ ...filters, severity: e.target.value, page: 1 })}>
        <option value="">All severities</option>{severities.map(s => <option key={s}>{s}</option>)}</select></label>}>
      <AlertsTable rows={data.alerts} open={setSelected} />
    </Panel>{selected && <AlertDialog row={selected} props={props} close={() => setSelected(undefined)} />}</>;
}

export function EventsPage(props: PageProps & { monitor: boolean }) {
  const { monitor, data, filters, setFilters, run, refresh } = props;
  const [selected, setSelected] = useState<EventRow>();
  const [checked, setChecked] = useState<string[]>([]);
  const [columns, setColumns] = useState(["Time", "Event", "Source", "Source IP", "Destination IP", "Category", "Severity", "Detection", "Status"]);
  const [format, setFormat] = useState("csv");
  const [savedName, setSavedName] = useState("");
  const maxPages = Math.max(1, Math.ceil(data.numbers.events / filters.size));
  const eventIds = data.events.map(e => e.id);
  const actualChecked = checked.filter(id => eventIds.includes(id));
  const set = (key: string, value: unknown) => { setChecked([]); setFilters({ ...filters, [key]: value, page: 1 }); };
  async function save(event: FormEvent) {
    event.preventDefault();
    const name = savedName.trim();
    if (name && await run(() => api("/api/queries", "POST", { name, filters }), "Query saved.")) {
      setSavedName(""); await refresh();
    }
  }
  return <><PageHeading title={monitor ? "Live Event Monitor" : "Log Explorer"}
      summary={monitor ? "Replay bounded synthetic telemetry and inspect incoming evidence." :
        "Search normalized events and inspect the original synthetic log records."} />
    {monitor && <ReplayControls {...props} />}
    <Panel title={monitor ? "Event stream" : "Security events"} subtitle={`${data.numbers.events} records in the selected scope`}>
      <div className="filters">
        <label className="field">Event search<input placeholder="Event ID, account, action…" value={filters.search} maxLength={120} onChange={e => set("search", e.target.value)} /></label>
        <label className="field">Severity<select value={filters.severity} onChange={e => set("severity", e.target.value)}>
          <option value="">All severities</option>{severities.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="field">Data source<select value={filters.source} onChange={e => set("source", e.target.value)}>
          <option value="">All sources</option>{data.sources.map(s => <option key={s.name}>{s.name}</option>)}</select></label>
        <label className="field">Event category<select value={filters.category} onChange={e => set("category", e.target.value)}>
          <option value="">All categories</option>{data.sources.map(s => <option key={s.category}>{s.category}</option>)}</select></label>
      </div>
      <div className="advanced"><Detail summary="Advanced filters and columns">
        <div className="filters secondary-filters">
          <label className="field">Exact IP address<input value={filters.ip} maxLength={45} onChange={e => set("ip", e.target.value)} /></label>
          <label className="field">Sort order<select value={filters.sort} onChange={e => set("sort", e.target.value)}>
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="severity">By severity</option></select></label>
          <label className="field">Rows per page<select value={filters.size} onChange={e => set("size", Number(e.target.value))}>
            {[10, 20, 35, 50].map(n => <option key={n}>{n}</option>)}</select></label>
        </div>
        <fieldset className="checks"><legend>Visible columns</legend>
          {["Time", "Event", "Source", "Source IP", "Destination IP", "Category", "Severity", "Detection", "Status"].map(name =>
            <label key={name}><input type="checkbox" checked={columns.includes(name)}
              disabled={name === "Event"} onChange={e => setColumns(old => e.target.checked ? [...old, name] : old.filter(c => c !== name))} /> {name}</label>)}
        </fieldset></Detail></div>
      {!monitor && <div className="query-bar"><form onSubmit={save}><label className="field">Saved query name
          <input value={savedName} maxLength={50} onChange={e => setSavedName(e.target.value)} required /></label>
          <button className="secondary" type="submit">Save current query</button></form>
        {data.queries.length > 0 && <label className="field">Load saved query<select value="" onChange={e => {
          const item = data.queries.find(q => q.name === e.target.value);
          if (item) { setChecked([]); setFilters({ ...item.filters, page: 1 }); }
        }}><option value="">Choose query</option>{data.queries.map(q => <option key={q.name}>{q.name}</option>)}</select></label>}</div>}
      <DataTable label="Security event records" headers={["Select", ...columns]} rows={data.events.map(event => {
        const values: Record<string, React.ReactNode> = {
          "Time": <code>{timeLabel(event.time)}</code>,
          "Event": <button className="entity" onClick={() => setSelected(event)}><strong>{event.action}</strong><code>{event.id}</code></button>,
          "Source": event.source, "Source IP": <code>{event.ip}</code>, "Destination IP": <code>{event.destination}</code>,
          "Category": event.category, "Severity": <Label>{event.severity}</Label>,
          "Detection": event.detection || "—", "Status": event.status,
        };
        return [<input type="checkbox" aria-label={`Select ${event.id}`} checked={actualChecked.includes(event.id)}
          onChange={e => setChecked(old => e.target.checked ? [...old, event.id] : old.filter(id => id !== event.id))} />,
        ...columns.map(col => values[col])];
      })} />
      <div className="table-footer"><div className="pagination"><button className="icon-button" aria-label="Previous events page"
          disabled={filters.page === 1} onClick={() => { setChecked([]); setFilters({ ...filters, page: filters.page - 1 }); }}>
          <ChevronLeft size={18} aria-hidden /></button><span>Page {filters.page} of {maxPages}</span>
        <button className="icon-button" aria-label="Next events page" disabled={filters.page >= maxPages}
          onClick={() => { setChecked([]); setFilters({ ...filters, page: filters.page + 1 }); }}><ChevronRight size={18} aria-hidden /></button></div>
        <div className="toolbar"><label className="compact">Data format<select value={format} onChange={e => setFormat(e.target.value)}>
          <option value="csv">CSV</option><option value="json">JSON</option></select></label>
          <button className="secondary" disabled={!data.numbers.events}
            onClick={() => void run(() => downloadReport({ kind: "events", format, filters, selected_ids: actualChecked, sections: ["Events"] }), "Event data downloaded.")}>
            <Download size={15} aria-hidden /> Export {actualChecked.length ? `${actualChecked.length} selected` : "filtered"} events
          </button></div>
      </div>
    </Panel>
    {selected && <Dialog title={selected.action} close={() => setSelected(undefined)}>
      <dl className="definition-list"><dt>Event ID</dt><dd><code>{selected.id}</code></dd><dt>Correlation</dt><dd><code>{selected.correlation}</code></dd>
        <dt>Asset</dt><dd>{selected.host}</dd><dt>Actor</dt><dd>{selected.account}</dd><dt>Timestamp</dt><dd>{timeLabel(selected.time, true)}</dd></dl>
      <Detail summary="Raw log"><pre>{selected.raw}</pre></Detail><Detail summary="Structured JSON"><pre>{JSON.stringify(selected,null,2)}</pre></Detail>
      <button className="secondary" onClick={() => void run(() => navigator.clipboard.writeText(selected.raw), "Log copied.")}>Copy raw log</button>
    </Dialog>}
  </>;
}

export function SourcesPage({ data, go, filters, setFilters }: PageProps) {
  return <><PageHeading title="Data Sources" summary="Review the fictional systems, data freshness, and parsed event volumes in the current view."/>
    <Panel title="Source health" subtitle="Connection mode is bundled replay. Freshness uses the latest synthetic event as its clock.">
      <DataTable label="Data sources" headers={["Source", "System", "Mode", "Events", "Last event", "Freshness", "Parser errors", "Health"]}
        rows={data.sources.map(row => [<button className="entity" onClick={() => { setFilters({ ...filters, source: row.name, page: 1 }); go("explorer"); }}>
          <strong>{row.name}</strong><span>{row.category}</span></button>, row.asset, row.mode, row.count, timeLabel(row.last, true),
          duration(row.freshness_seconds), row.errors, <Label>{row.status}</Label>])} />
    </Panel></>;
}

export function Analytics({ data, go, filters, setFilters }: PageProps) {
  const n = data.numbers;
  return <><PageHeading title="Security Analytics" summary="Compare detection patterns, authentication activity, rule performance, and incident workload."/>
    <Metrics items={[
      { label: "Security events", value: n.events, detail: `${data.previous.events} in preceding interval`, icon: <ActivityIcon size={19} /> },
      { label: "Alert matches", value: n.alerts, detail: `${data.previous.alerts} in preceding interval`, icon: <ShieldAlert size={19} /> },
      { label: "Resolved incidents", value: n.resolved, detail: `${n.active} still active`, icon: <CheckCircle2 size={19} /> },
      { label: "Mean detection delay", value: duration(n.detection_seconds), detail: "First evidence to rule trigger", icon: <Fingerprint size={19} /> },
    ]} />
    <div className="dashboard-grid"><Panel title="Event and detection trends" subtitle="Shared time scale by 15-minute interval" actions={<Change current={n.events} previous={data.previous.events} />}>
      <LineChart events={n.hours} alerts={n.detections} onInterval={hour => {
        const start = new Date(hour + "Z"); const end = new Date(+start + 15 * 60_000 - 1);
        setFilters({ ...filters, start: start.toISOString(), end: end.toISOString(), page: 1 }); go("explorer");
      }} />
    </Panel><Panel title="Incident lifecycle"><Rank values={Object.entries(n.status)} /></Panel>
    <Panel title="Detection rule performance" actions={<button className="quiet" onClick={() => go("rules")}>Open rule library</button>}><Rank values={n.rules} /></Panel>
    <Panel title="Authentication outcomes"><Rank values={n.authentication} /></Panel>
    <Panel title="Most targeted fictional assets"><Rank values={n.targets} /></Panel>
    <Panel title="Data source distribution"><Rank values={n.source_counts} /></Panel>
    <Panel title="Alerts by source"><Rank values={n.source_alerts} /></Panel>
    <Panel title="Alert severity"><Donut values={severities.map(s => [s,n.severity[s]])} /></Panel></div>
  </>;
}
