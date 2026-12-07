import { Download, Eye, FileText } from "lucide-react";
import { useEffect, useState } from "react";

import { api, downloadReport, timeLabel } from "./client";
import { DataTable, Empty, Label, Panel, Rank } from "./components";
import { PageHeading } from "./operations";
import type { PageProps } from "./types";

interface Catalog { types: { id: string; title: string; sections: string[] }[]; sections: string[] }
interface Preview {
  title: string; organization: string; generated: string; start: string; end: string; disclaimer: string;
  sections: { heading: string; text: string[]; columns: string[]; rows: (string | number | null)[][]; total_rows: number }[];
  chart: Record<string, number>;
}
const formatLabels: Record<string, string> = { pdf: "PDF", docx: "Word", csv: "CSV", json: "JSON" };

export function ReportsPage({ data, filters, route, run, refresh }: PageProps) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [problem, setProblem] = useState("");
  const [kind, setKind] = useState(route.report || "executive");
  const [format, setFormat] = useState(route.format || "pdf");
  const [incident, setIncident] = useState(route.incident || "");
  const [organization, setOrganization] = useState("");
  const [title, setTitle] = useState("");
  const [sections, setSections] = useState<string[]>();
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);

  async function loadCatalog() {
    setProblem("");
    try { setCatalog(await api<Catalog>("/api/report-types")); }
    catch (error) { setProblem((error as Error).message); }
  }
  useEffect(() => { void loadCatalog(); }, []);
  useEffect(() => {
    setKind(route.report || "executive");
    setFormat(route.format || "pdf");
    setIncident(route.incident || "");
    setSections(undefined);
  }, [route.report, route.format, route.incident]);
  useEffect(() => { setPreview(undefined); }, [filters, kind, incident, organization, title, sections]);
  const chosen = sections || catalog?.types.find(type => type.id === kind)?.sections || [];
  const body = { kind, format, incident_id: kind === "incident" ? incident : "", organization, title,
    sections: chosen, filters: { ...filters, page: 1 } };

  async function previewReport() {
    setBusy(true);
    try {
      const data = await run(() => api<Preview>("/api/reports/preview", "POST", body));
      if (data) setPreview(data);
    } finally { setBusy(false); }
  }

  async function exportReport() {
    setBusy(true);
    try {
      await run(() => downloadReport(body), `${formatLabels[format]} file ready.`);
      await refresh();
    } finally { setBusy(false); }
  }

  return <><PageHeading title="Reports" summary="Generate professional reports and structured data exports from the current scenario." />
    {problem && <p role="alert" className="notice error">{problem} <button className="quiet" onClick={() => void loadCatalog()}>Retry</button></p>}
    {!catalog && !problem && <p role="status">Loading report options…</p>}
    {catalog && <div className="dashboard-grid report-grid">
      <Panel title="Report builder" subtitle={`Scope: ${timeLabel(data.start, true)} to ${timeLabel(data.end, true)}`}>
        <div className="panel-body stack">
          <div className="split-grid">
            <label className="field">Report type<select value={kind} onChange={e => {
              setKind(e.target.value); setFormat("pdf"); setSections(undefined);
            }}>{catalog.types.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
            <label className="field">File format<select value={format} onChange={e => setFormat(e.target.value)}>
              <option value="pdf">PDF document</option><option value="docx">Word document</option>
              <option value="csv">CSV data export</option><option value="json">JSON data export</option>
            </select></label>
          </div>
          {kind === "incident" && <label className="field">Incident scope<select value={incident} onChange={e => setIncident(e.target.value)}>
            <option value="">Incidents in current view</option>{data.incidents.map(row => <option key={row.id} value={row.id}>{row.id} · {row.title}</option>)}
          </select></label>}
          <div className="split-grid"><label className="field">Organization (optional)<input value={organization}
            maxLength={100} onChange={e => setOrganization(e.target.value)} /></label>
            <label className="field">Report title (optional)<input value={title} maxLength={100}
              onChange={e => setTitle(e.target.value)} /></label></div>
          <fieldset className="checks"><legend>Sections</legend>{catalog.sections.map(section => <label key={section}>
            <input type="checkbox" checked={chosen.includes(section)} onChange={e => setSections(
              e.target.checked ? [...chosen, section] : chosen.filter(item => item !== section)
            )}/> {section}</label>)}</fieldset>
          <p className="muted">Use fictional text. Documents show excerpts from long tables. Data exports retain the selected rows.</p>
          <div className="toolbar"><button className="secondary" disabled={busy || !chosen.length} onClick={() => void previewReport()}>
            <Eye size={16} aria-hidden /> Preview report</button>
            <button className="primary" disabled={busy || !chosen.length} onClick={() => void exportReport()}>
              <Download size={16} aria-hidden /> {busy ? "Preparing…" : `Generate and download ${formatLabels[format]}`}</button></div>
        </div>
      </Panel>
      <Panel title="Report preview" subtitle="Selected sections and the first rows from each table" className="report-preview">
        {preview ? <div className="panel-body stack"><Label tone="reporting">Synthetic data</Label>
          <h3>{preview.title}</h3>{preview.organization && <p>{preview.organization}</p>}
          <p>{preview.disclaimer}</p>
          {preview.sections.map(part => <section key={part.heading}><h4>{part.heading}</h4>
            {part.text.map(line => <p key={line}>{line}</p>)}
            {part.columns.length > 0 && <>
              <DataTable label={part.heading} headers={part.columns} rows={part.rows} />
              <p className="muted">{part.total_rows} rows in scope</p></>}</section>)}
          {Object.keys(preview.chart).length > 0 && <section><h4>Alerts by severity</h4><Rank values={Object.entries(preview.chart)} /></section>}
        </div> : <Empty><FileText size={24} aria-hidden /><p>Select Preview report to review your current scope.</p></Empty>}
      </Panel>
    </div>}</>;
}
