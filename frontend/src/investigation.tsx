import { ArrowRight, ClipboardList, ExternalLink, FileText, RotateCcw, Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { api, nextStatus, timeLabel } from "./client";
import { DataTable, Detail, Dialog, Empty, Label, Panel, Timeline } from "./components";
import { IncidentRows, PageHeading } from "./operations";
import { statuses, type Evidence, type EventRow, type Incident, type PageProps, type Rule } from "./types";

export function IncidentPage({ data, go }: PageProps) {
  const [status, setStatus] = useState("");
  const rows = data.incidents.filter(row => !status || row.status === status);
  return <><PageHeading title="Incident Management" summary="Assign and resolve simulated cases through the incident lifecycle.">
    <button className="primary" onClick={() => go("detections")}>Create from alert <ArrowRight size={15} aria-hidden /></button>
  </PageHeading><Panel title="Incident queue" subtitle={`${rows.length} cases in view`}
    actions={<label className="compact">Lifecycle status<select value={status} onChange={e => setStatus(e.target.value)}>
      <option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>}>
    <IncidentRows rows={rows} go={go} />
  </Panel></>;
}

function Relationships({ events }: { events: EventRow[] }) {
  const [group, setGroup] = useState("");
  const rows = events.filter(e => !group || e.correlation === group);
  const edges = Array.from(new Map(rows.map(e => [e.ip + "|" + e.host + "|" + e.account, e])).values()).slice(0, 6);
  return <><div className="panel-body">
    <label className="field">Correlation group<select value={group} onChange={e => setGroup(e.target.value)}>
      <option value="">All groups</option>{Array.from(new Set(events.map(e => e.correlation))).map(c => <option key={c}>{c}</option>)}</select></label>
    {edges.length > 0 && <svg viewBox={`0 0 600 ${edges.length * 42 + 12}`} role="img" aria-label="Source address, asset, and actor relationships from the related events">
      {edges.map((e, i) => <g key={e.id} transform={`translate(0,${i * 42 + 10})`}>
        <path d="M150 15H215M390 15H440" className="chart-grid" />
        <rect x="10" width="140" height="30" rx="6" className="graph-node" />
        <rect x="215" width="175" height="30" rx="6" className="graph-node" />
        <rect x="440" width="150" height="30" rx="6" className="graph-node" />
        <text x="20" y="20" className="chart-label">{e.ip}</text>
        <text x="225" y="20" className="chart-label">{e.host}</text>
        <text x="450" y="20" className="chart-label">{e.account}</text>
      </g>)}
    </svg>}
  </div><Detail summary="View relationship table"><DataTable label="Event relationships" headers={["Event", "Source", "Asset", "Actor", "Destination"]}
    rows={rows.map(e => [e.id, e.ip, e.host, e.account, e.destination])} /></Detail></>;
}

function CaseEditor({ detail, props, changed }: { detail: Evidence; props: PageProps; changed: (row: Incident) => Promise<void> }) {
  const { incident, events, alerts, checklist, rule } = detail;
  const [note, setNote] = useState("");
  const [summary, setSummary] = useState(incident.resolution);
  const [analyst, setAnalyst] = useState(incident.assignee);
  const [steps, setSteps] = useState(incident.checklist);
  const next = nextStatus(incident.status);
  const locked = incident.status === "Closed";
  async function patch(body: object) {
    const result = await props.run(() => api<Incident>(`/api/incidents/${incident.id}`, "PATCH", body), "Investigation updated.");
    if (result) await changed(result);
    return result;
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (await patch({ analyst, note, resolution: summary, checklist: steps })) setNote("");
  }
  function move() {
    if (next === "Closed") props.confirm("Close this incident?", "This makes the simulated case read-only.",
      () => void patch({ status: next, confirm: true }));
    else void patch({ status: next, resolution: next === "Resolved" ? summary : "" });
  }
  return <>
    <Panel title={incident.title} subtitle={`${incident.id} / ${incident.asset}`}
      actions={<div className="toolbar"><Label>{incident.severity}</Label><Label>{incident.status}</Label>
        <button className="secondary" onClick={() => props.go("reports", { report: "incident", incident: incident.id })}>
          <FileText size={15} aria-hidden /> Investigation report</button></div>}>
      <div className="panel-body prose"><p>{incident.alert.evidence} {incident.alert.confidence}</p><p>{incident.alert.response}</p>
        <p>Created {timeLabel(incident.created, true)}. Updated {timeLabel(incident.updated, true)}.</p></div>
    </Panel>
    <div className="dashboard-grid">
      <Panel title="Evidence timeline" subtitle="Chronological records joined by the recorded correlation identifiers">
        <DataTable label="Evidence events" headers={["Time", "Record", "Asset", "Outcome"]}
          rows={events.map(e => [timeLabel(e.time), <span><code>{e.id}</code> {e.action}</span>, e.host, e.outcome])} />
      </Panel>
      <Panel title="Case activity"><Timeline items={[...incident.timeline].reverse()} /></Panel>
      <Panel title="Investigation notes" subtitle={locked ? "This case is closed and read-only." : "Record fictional evidence and simulated actions."}>
        {!!incident.notes.length && <ul className="notes">{incident.notes.map((n, i) => <li key={i}><strong>{n.actor}</strong>
          <time>{timeLabel(n.time, true)}</time><p>{n.text}</p></li>)}</ul>}
        <form className="panel-body stack" onSubmit={save}>
          <label className="field">Assigned analyst<select value={analyst} disabled={locked} onChange={e => setAnalyst(e.target.value)}>
            {props.data.analysts.map(a => <option key={a}>{a}</option>)}</select></label>
          <label className="field">New investigation note<textarea value={note} maxLength={600} disabled={locked} rows={3}
            onChange={e => setNote(e.target.value)} /></label>
          <label className="field">Resolution summary<textarea value={summary} maxLength={600} disabled={locked} rows={3}
            onChange={e => setSummary(e.target.value)} /></label>
          <fieldset className="checklist"><legend>Investigation checklist</legend>{checklist.map(step =>
            <label key={step}><input type="checkbox" checked={steps.includes(step)} disabled={locked}
              onChange={e => setSteps(old => e.target.checked ? [...old, step] : old.filter(s => s !== step))} /> {step}</label>)}</fieldset>
          {!locked && <div className="toolbar"><button className="secondary" type="submit"><Save size={15} aria-hidden /> Save investigation</button>
            {next && <button className="primary" type="button" onClick={move}>Mark {next.toLowerCase()}</button>}</div>}
        </form>
      </Panel>
      <Panel title="Evidence relationships"><Relationships events={events} /></Panel>
    </div>
    <Panel title="Detection context" subtitle={rule.name}>
      <div className="panel-body prose"><p>{rule.logic}</p><p>{rule.response}</p>
        {incident.alert.technique && <a href={incident.alert.technique.url} target="_blank" rel="noreferrer">{incident.alert.technique.id} {incident.alert.technique.name} <ExternalLink size={13} aria-hidden /></a>}</div>
      <DataTable label="Related alerts" headers={["Rule", "Severity", "Timestamp"]}
        rows={alerts.map(a => [a.title, <Label>{a.severity}</Label>, timeLabel(a.time, true)])} />
    </Panel>
  </>;
}

export function InvestigationPage(props: PageProps) {
  const [selected, setSelected] = useState(props.route.incident || props.data.incidents[0]?.id || "");
  const [detail, setDetail] = useState<Evidence>();
  const [error, setError] = useState("");
  useEffect(() => { if (props.route.incident) setSelected(props.route.incident); }, [props.route.incident]);
  useEffect(() => {
    let active = true;
    setError(""); setDetail(undefined);
    if (selected) void api<Evidence>(`/api/incidents/${encodeURIComponent(selected)}/evidence`)
      .then(payload => { if (active) setDetail(payload); })
      .catch((issue: Error) => { if (active) setError(issue.message); });
    return () => { active = false; };
  }, [selected]);
  return <><PageHeading title="Investigation Workspace" summary="Trace events, document evidence, and record the simulated response.">
    <label className="compact">Incident<select value={selected} onChange={e => setSelected(e.target.value)}>
      <option value="">Choose incident</option>
      {selected && !props.data.incidents.some(i => i.id === selected) && <option>{selected}</option>}
      {props.data.incidents.map(i => <option key={i.id} value={i.id}>{i.id} · {i.title}</option>)}</select></label></PageHeading>
    {error && <p className="notice error" role="alert">{error}</p>}
    {!selected && <Empty>Create an incident from an alert to begin.</Empty>}
    {selected && !detail && !error && <p role="status">Loading evidence…</p>}
    {detail && <CaseEditor key={detail.incident.id} detail={detail} props={props} changed={async row => {
      setDetail(old => old ? { ...old, incident: row } : old); await props.refresh();
    }} />}
  </>;
}

export function RulesPage({ data, run, refresh, confirm, go }: PageProps) {
  const [rule, setRule] = useState<Rule>();
  const [trial, setTrial] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!rule) return;
    const { id, threshold, window, enabled } = rule;
    if (await run(() => api(`/api/rules/${id}`, "PATCH", { threshold, window, enabled }), "Rule applied.")) {
      setRule(undefined); await refresh(); setTrial(id);
    }
  }
  async function reset() {
    if (await run(() => api("/api/rules/reset", "POST", { confirm: true }), "Rules restored.")) {
      setTrial(""); await refresh();
    }
  }
  return <><PageHeading title="Detection Rules" summary="Inspect the rules, adjust safe limits, and review matches against the fictional telemetry.">
    <button className="secondary" onClick={() => confirm("Restore default rules?", "Your session’s rule overrides will be replaced.", () => void reset())}>
      <RotateCcw size={16} aria-hidden /> Reset rules</button></PageHeading>
    <Panel title="Rule library" subtitle="Changes apply within this browser session">
      <DataTable label="Detection rules" headers={["Rule", "Severity", "Threshold", "Window", "Matches", "Last triggered", "ATT&CK", "Status"]}
        rows={data.rules.map(r => [<button className="entity" onClick={() => setRule(r)}><strong>{r.name}</strong><span>{r.category}</span></button>,
          <Label>{r.severity}</Label>, r.threshold, `${r.window}s`,
          <button className="quiet" onClick={() => setTrial(r.id)} aria-label={`${r.hits} matches for ${r.name}`}>{r.hits}</button>,
          timeLabel(r.last_triggered), r.technique || "—", <Label tone={r.enabled ? "reporting" : "idle"}>{r.enabled ? "Enabled" : "Disabled"}</Label>])} />
    </Panel>
    {trial && <Panel title="Matching evidence" subtitle={data.rules.find(r => r.id === trial)?.name}>
      <DataTable label="Current rule matches" headers={["Severity", "Evidence", "Alert"]}
        rows={data.alerts.filter(a => a.rule_id === trial).map(a => [<Label>{a.severity}</Label>, a.event_ids.join(", "),
          <button className="quiet" onClick={() => go("detections", { alert: a.id })}>Inspect match</button>])} />
    </Panel>}
    {rule && <Dialog title={rule.name} close={() => setRule(undefined)}>
      <div className="prose"><p>{rule.logic}</p><p>{rule.response}</p></div>
      <form className="stack" onSubmit={save}>
        <label className="field">Threshold<input type="number" min={rule.id === "ssh-guessing" ? 2 : 1} max={20}
          value={rule.threshold} onChange={e => setRule({ ...rule, threshold: Number(e.target.value) })} required /></label>
        <label className="field">Window in seconds<input type="number" min={30} max={1800} value={rule.window}
          onChange={e => setRule({ ...rule, window: Number(e.target.value) })} required /></label>
        <label className="checkbox"><input type="checkbox" checked={rule.enabled} onChange={e => setRule({ ...rule, enabled: e.target.checked })} /> Enable this rule</label>
        <button className="primary" type="submit">Save and test rule</button>
      </form>
    </Dialog>}
  </>;
}

export function AttackPage({ data, go }: PageProps) {
  const [only, setOnly] = useState(false);
  return <><PageHeading title="MITRE ATT&CK" summary="Review the techniques associated with the demonstration and the limits of its coverage."/>
    <Panel title="Technique coverage" subtitle="Observed matches are leads for triage"
      actions={<label className="checkbox"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> Enabled mappings only</label>}>
      <DataTable label="ATT&CK techniques" headers={["Technique", "Tactic", "Detection mapping", "Observed", "Incidents"]}
        rows={data.coverage.filter(c => !only || c.enabled).map(c => [
          <a href={c.url} target="_blank" rel="noreferrer"><code>{c.id}</code> {c.name} <ExternalLink size={13} aria-hidden /></a>,
          c.tactic, <span><Label tone={c.enabled ? "reporting" : "idle"}>{c.enabled ? "Enabled" : c.rules.length ? "Disabled" : "Out of scope"}</Label>
            {c.rules.length > 0 && <p className="muted">{c.rules.join(", ")}</p>}</span>, c.observed,
          <span className="toolbar">{c.incidents.map(id => <button className="quiet" key={id} onClick={() => go("investigate", { incident: id })}>{id}</button>)}</span>])} />
    </Panel><Panel title="Coverage limitations"><p className="panel-body">The library maps the available fictional signals. Account compromise, password reuse, and attacker intent require independent evidence.</p></Panel>
  </>;
}

export function IntelligencePage({ data, go, filters, setFilters }: PageProps) {
  const [kind, setKind] = useState("");
  const [matched, setMatched] = useState(false);
  return <><PageHeading title="Threat Intelligence" summary="Match example indicators against the current fictional telemetry."/>
    <Panel title="Synthetic indicators" subtitle="Example IPs, domains and a generated SHA-256 value"
      actions={<div className="toolbar"><label className="compact">Indicator type<select value={kind} onChange={e => setKind(e.target.value)}>
        <option value="">All types</option>{data.indicators.map(i => <option key={i.kind}>{i.kind}</option>)}</select></label>
        <label className="checkbox"><input type="checkbox" checked={matched} onChange={e => setMatched(e.target.checked)} /> Observed only</label></div>}>
      <DataTable label="Threat indicators" headers={["Indicator", "Type", "First seen", "Last seen", "Matches", "Confidence", "Incidents"]}
        rows={data.indicators.filter(i => (!kind || kind === i.kind) && (!matched || i.event_ids.length)).map(i => [
          <button className="entity" onClick={() => { setFilters({ ...filters, search: i.value, page: 1 }); go("explorer"); }}>
            <code className="wrap">{i.value}</code><span>{i.category}</span></button>, i.kind, timeLabel(i.first, true), timeLabel(i.last, true), i.event_ids.length,
          i.confidence, <span className="toolbar">{i.incidents.map(id => <button className="quiet" key={id} onClick={() => go("investigate", { incident: id })}>{id}</button>)}</span>])} />
    </Panel></>;
}

export function AuditPage({ data }: PageProps) {
  const [query, setQuery] = useState("");
  return <><PageHeading title="Audit Trail" summary="Review case, rule, replay, and export actions in this browser session."/>
    <Panel title="Workspace activity" actions={<label className="compact">Filter activity<input value={query} onChange={e => setQuery(e.target.value)} /></label>}>
      <Timeline items={data.audit.filter(r => [r.action, r.actor, r.target].join(" ").toLowerCase().includes(query.toLowerCase()))} />
    </Panel></>;
}

export function SettingsPage(props: PageProps & { theme: string; setTheme: (value: string) => void }) {
  async function reset() {
    if (await props.run(() => api("/api/reset", "POST", { confirm: true }), "Workspace reset.")) {
      props.setFilters({ ...props.filters, page: 1, severity: "", source: "", category: "", ip: "",
        search: "", start: null, end: null, minutes: 0, environment: "enterprise" });
      await props.refresh();
    }
  }
  return <><PageHeading title="Settings" summary="Manage your display preferences and restore the fictional baseline."/>
    <div className="split-grid"><Panel title="Display preferences"><div className="panel-body">
      <label className="field">Color theme<select value={props.theme} onChange={e => props.setTheme(e.target.value)}>
        <option value="dark">Dark</option><option value="light">Light</option></select></label></div></Panel>
    <Panel title="Workspace boundaries"><dl className="definition-list"><dt>Mode</dt><dd>{props.data.public_demo ? "Public synthetic demo" : "Local synthetic workspace"}</dd>
      <dt>Storage</dt><dd>Short-lived session</dd><dt>External actions</dt><dd>Unavailable</dd></dl></Panel></div>
    <Panel title="Restore the synthetic environment" subtitle="Clears session incidents, notes, saved queries, and rule overrides.">
      <div className="panel-body"><button className="danger" onClick={() => props.confirm("Reset this demo workspace?",
        "Workspace changes will be cleared. The bundled fictional baseline will be restored.", () => void reset())}>
        <RotateCcw size={16} aria-hidden /> Reset workspace</button></div></Panel></>;
}

export function HelpPage({ data, startGuide }: PageProps & { startGuide: () => void }) {
  return <><PageHeading title="Help & Documentation" summary={`SentinelWatch ${data.version} is an educational security operations workspace.`}>
    <button className="primary" onClick={startGuide}><ClipboardList size={16} aria-hidden /> Start guided demo</button></PageHeading>
    <div className="split-grid"><Panel title="How to use the demo"><div className="panel-body prose">
      <ol><li>Review executive metrics and the selected interval.</li><li>Start replay and inspect a detection.</li>
        <li>Create an incident and record simulated response actions.</li><li>Generate a professional report.</li></ol>
      <p>Log Explorer accepts plain-text filters. The web app runs entirely on a fictional event set.</p></div></Panel>
      <Panel title="What the evidence means"><div className="panel-body prose">
        <p>A detection is an investigation lead. The ATT&CK view describes limited coverage.</p>
        <p>The separate SSH CLI supports authorized local files and opt-in aggregate AI narration.</p>
        <a href="/api/openapi.json">View OpenAPI definition <ExternalLink size={14} aria-hidden /></a>
      </div></Panel></div></>;
}
