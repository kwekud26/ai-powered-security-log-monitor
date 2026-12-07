import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./styles.css";

import {
  Activity, AlarmClock, Bell, BookOpen, ChartNoAxesCombined, ChevronRight, ClipboardList,
  Crosshair, Database, FileText, Fingerprint, Globe2, House, ListFilter, Menu, Moon,
  Network, PanelLeftClose, PanelLeftOpen, Play, Radar, ScrollText, Search, Settings,
  ShieldAlert, SlidersHorizontal, Sun, X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";

import { api, searchParams, timeLabel } from "./client";
import { Dialog, Empty, Label } from "./components";
import {
  AttackPage, AuditPage, HelpPage, IncidentPage, IntelligencePage, InvestigationPage,
  RulesPage, SettingsPage,
} from "./investigation";
import { Analytics, CommandCenter, DetectionPage, EventsPage, Overview, SourcesPage } from "./operations";
import { ReportsPage } from "./reports";
import { defaults, type Filters, type PageProps, type RouteOptions, type View, type Workspace } from "./types";

const groups = [
  { label: "Operations", pages: [
    ["overview", "Executive Overview", House], ["soc", "SOC Command Center", Radar],
    ["monitor", "Live Event Monitor", Activity], ["explorer", "Log Explorer", Search],
  ] },
  { label: "Detection & investigation", pages: [
    ["detections", "Threat Detection", ShieldAlert], ["incidents", "Incident Management", ClipboardList],
    ["investigate", "Investigation Workspace", Fingerprint], ["rules", "Detection Rules", SlidersHorizontal],
    ["attack", "MITRE ATT&CK", Crosshair],
  ] },
  { label: "Intelligence & governance", pages: [
    ["intelligence", "Threat Intelligence", Globe2], ["analytics", "Security Analytics", ChartNoAxesCombined],
    ["reports", "Reports", FileText], ["audit", "Audit Trail", ScrollText],
  ] },
  { label: "Administration", pages: [
    ["sources", "Data Sources", Database], ["settings", "Settings", Settings],
    ["help", "Help & Documentation", BookOpen],
  ] },
] as const;
const navigation = groups.flatMap(g => g.pages.map(p => ({ id: p[0], label: p[1], group: g.label })));

function routeFromHash() {
  const [path, query] = location.hash.slice(1).split("?", 2);
  const view = navigation.some(row => row.id === path) ? path as View : "overview";
  const values = new URLSearchParams(query);
  return { view, route: { report: values.get("report") || undefined, incident: values.get("incident") || undefined,
    format: values.get("format") || undefined, alert: values.get("alert") || undefined } };
}

const walkthrough: { view: View; title: string; body: string }[] = [
  { view: "overview", title: "Read the executive overview", body: "The figures describe the selected fictional telemetry. Select a metric to see the underlying view." },
  { view: "monitor", title: "Start synthetic replay", body: "Select Start replay. Queue activity becomes visible as the bounded dataset advances." },
  { view: "detections", title: "Review authentication evidence", body: "Open a repeated SSH password failure alert. Compare the time, account, source and evidence IDs." },
  { view: "detections", title: "Create a simulated incident", body: "Open an alert without a case. Assign a fictional analyst and select Create incident." },
  { view: "investigate", title: "Investigate the case", body: "Review the evidence timeline and related connections. Acknowledge the case and move it to Investigating." },
  { view: "attack", title: "Check ATT&CK context", body: "Compare password guessing with the multi-account signal. Coverage refers to the implemented exercise rules." },
  { view: "investigate", title: "Record the simulated response", body: "Write an investigation note, record a resolution summary and move the case to Contained." },
  { view: "investigate", title: "Resolve the incident", body: "Select Mark resolved to document the outcome. View the resulting action on the case timeline." },
  { view: "reports", title: "Generate an investigation report", body: "Preview the current case and download a PDF. Switch to Word if you want an editable copy." },
];

function App() {
  const [locationState, setLocationState] = useState(routeFromHash);
  const [data, setData] = useState<Workspace>();
  const [filters, setFilters] = useState<Filters>(defaults);
  const [globalSearch, setGlobalSearch] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [theme, setTheme] = useState(() => localStorage.getItem("sw-theme") === "light" ? "light" : "dark");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [guide, setGuide] = useState(-1);
  const [notices, setNotices] = useState(false);
  const [datePicker, setDatePicker] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; action: () => void }>();
  const sequence = useRef(0);
  const { view, route } = locationState;
  const selected = navigation.find(row => row.id === view)!;
  const main = useRef<HTMLElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const mobileDismiss = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function update() { setLocationState(routeFromHash()); setMobileOpen(false); }
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    document.title = `${selected.label} | SentinelWatch`;
    if (window.location.hash) main.current?.focus();
  }, [view]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme; localStorage.setItem("sw-theme", theme);
  }, [theme]);
  useEffect(() => {
    if (!mobileOpen) return;
    mobileDismiss.current?.focus();
    const desktop = matchMedia("(min-width: 981px)");
    const close = () => setMobileOpen(false);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    desktop.addEventListener("change", close);
    window.addEventListener("keydown", escape);
    return () => {
      desktop.removeEventListener("change", close);
      window.removeEventListener("keydown", escape);
      if (!desktop.matches) requestAnimationFrame(() => {
        if (document.activeElement === document.body) mobileTrigger.current?.focus();
      });
    };
  }, [mobileOpen]);
  useEffect(() => { setGlobalSearch(filters.search); }, [filters.search]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    try {
      const result = await api<Workspace>("/api/workspace?" + searchParams(filters));
      if (id === sequence.current) { setData(result); setError(""); }
    } catch (issue) {
      if (id === sequence.current) setError((issue as Error).message);
    }
  }, [filters]);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 115);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (data?.replay.state !== "Running") return;
    let active = false;
    const timer = window.setInterval(() => {
      if (active || document.hidden) return;
      active = true;
      void api("/api/replay", "POST", { action: "tick", speed: data.replay.speed }).then(refresh)
        .catch((issue: Error) => setError(issue.message)).finally(() => { active = false; });
    }, 1100);
    return () => clearInterval(timer);
  }, [data?.replay.state, data?.replay.speed, refresh]);

  function go(next: View, more: RouteOptions = {}) {
    const args = new URLSearchParams();
    for (const [name, value] of Object.entries(more)) if (value) args.set(name, value);
    location.hash = next + (args.size ? "?" + args.toString() : "");
    setMobileOpen(false);
  }
  async function run<T>(action: () => Promise<T>, message?: string): Promise<T | undefined> {
    setError("");
    try { const result = await action(); if (message) setToast(message); return result; }
    catch (issue) { setError((issue as Error).message); return undefined; }
  }
  function confirm(title: string, message: string, action: () => void) { setConfirmation({ title, message, action }); }
  function step(index: number) {
    setGuide(index);
    const where = walkthrough[index];
    const incident = data?.incidents[0]?.id;
    if (where.view === "investigate") go(where.view, { incident });
    else if (where.view === "reports") go(where.view, { incident, report: "incident" });
    else go(where.view);
  }
  function startGuide() { setFilters(defaults); step(0); }
  function search(e: FormEvent) {
    e.preventDefault(); setFilters({ ...filters, search: globalSearch.trim(), page: 1 }); go("explorer");
  }
  function dates(e: FormEvent) {
    e.preventDefault();
    if (!start || !end || start > end) { setError("Choose a valid start and end in UTC."); return; }
    setFilters({ ...filters, minutes: 0, start: start + ":00Z", end: end + ":59Z", page: 1 });
    setDatePicker(false);
  }
  function setRange(value: string) {
    if (value === "custom") {
      setStart((filters.start || data?.start || "").slice(0,16));
      setEnd((filters.end || data?.end || "").slice(0,16));
      setDatePicker(true);
    } else setFilters({ ...filters, minutes: Number(value), start: null, end: null, page: 1 });
  }
  function pageContent() {
    if (!data) return error ? <Empty><button className="primary" onClick={() => void refresh()}>Retry connection</button></Empty>
      : <div className="skeleton" role="status"><span className="sr-only">Loading workspace</span><i/><i/><i/></div>;
    const props: PageProps = { data, filters, setFilters, go, refresh, run, confirm, route };
    switch (view) {
      case "overview": return <Overview {...props}/>;
      case "soc": return <CommandCenter {...props}/>;
      case "monitor": return <EventsPage key="monitor" {...props} monitor />;
      case "explorer": return <EventsPage key="explorer" {...props} monitor={false} />;
      case "detections": return <DetectionPage {...props}/>;
      case "incidents": return <IncidentPage {...props}/>;
      case "investigate": return <InvestigationPage {...props}/>;
      case "rules": return <RulesPage {...props}/>;
      case "attack": return <AttackPage {...props}/>;
      case "intelligence": return <IntelligencePage {...props}/>;
      case "analytics": return <Analytics {...props}/>;
      case "reports": return <ReportsPage {...props}/>;
      case "audit": return <AuditPage {...props}/>;
      case "sources": return <SourcesPage {...props}/>;
      case "settings": return <SettingsPage {...props} theme={theme} setTheme={setTheme}/>;
      case "help": return <HelpPage {...props} startGuide={startGuide}/>;
    }
  }

  const flagged = data?.alerts.filter(a => ["Critical", "High"].includes(a.severity) && !a.acknowledged) || [];
  const filtered = !!(filters.search || filters.source || filters.severity || filters.category || filters.ip || filters.start || filters.end || filters.minutes || filters.environment !== "enterprise");
  return <div className={`app-shell ${collapsed ? "collapsed" : ""}`}>
    <a className="skip" href="#main-content" onClick={e => { e.preventDefault(); main.current?.focus(); }}>Skip to main content</a>
    {mobileOpen && <button className="backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation"/>}
    <aside className={`sidebar ${mobileOpen ? "visible" : ""}`} aria-label="Workspace sidebar">
      <div className="brand-row"><a href="#overview" className="brand"><img src="/mark.svg" alt=""/>
        <span><strong>SentinelWatch</strong><small>Security operations</small></span></a>
        <button className="icon-button collapse-button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen size={16} aria-hidden /> : <PanelLeftClose size={16} aria-hidden />}</button>
        <button className="icon-button mobile-close" ref={mobileDismiss} onClick={() => setMobileOpen(false)} aria-label="Close workspace menu"><X size={18} aria-hidden /></button>
      </div>
      <nav aria-label="Workspace navigation">{groups.map(group => <div className="nav-group" key={group.label}>
        <div className="nav-group-label">{group.label}</div>
        {group.pages.map(([id, label, Icon]) => <a href={`#${id}`} key={id} aria-current={view === id ? "page" : undefined}
          aria-label={label} title={label} onClick={() => setMobileOpen(false)}><Icon size={16} aria-hidden /><span>{label}</span></a>)}
      </div>)}</nav>
      <div className="sidebar-foot"><span className="status-dot"/><span>{data?.public_demo ? "Public synthetic demo" : "Synthetic workspace"}</span><code>{data ? "v" + data.version : ""}</code></div>
    </aside>
    <div className="work-area" inert={mobileOpen}>
      <header className="topbar">
        <div className="top-left"><button className="icon-button mobile-menu" ref={mobileTrigger} aria-label="Open workspace menu" aria-expanded={mobileOpen}
          onClick={() => setMobileOpen(true)}><Menu size={20} aria-hidden /></button>
          <div className="breadcrumbs"><span>{selected.group}</span><ChevronRight size={14} aria-hidden/><strong>{selected.label}</strong></div></div>
        <form className="global-search" onSubmit={search}><Search size={16} aria-hidden/>
          <label className="sr-only" htmlFor="global-search">Global search</label>
          <input id="global-search" placeholder="Search logs and assets" value={globalSearch} maxLength={120}
            onChange={e => setGlobalSearch(e.target.value)}/><button className="icon-button search-button" type="submit" aria-label="Submit global search"><Search size={16} aria-hidden /></button>
        </form>
        <div className="top-actions">
          <div className="health" title={data?.status === "ok" ? "API health verified" : "Awaiting API health"}><span className={`status-dot ${data ? "" : "idle"}`}/>{data ? "Operational" : "Connecting"}</div>
          <button className="icon-button notification-button" aria-label={`Notifications, ${flagged.length} needing review`} onClick={() => setNotices(true)}>
            <Bell size={18} aria-hidden />{flagged.length > 0 && <i aria-hidden />}</button>
          <button className="icon-button" aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}</button>
          <button className="secondary guide-launch" onClick={startGuide} disabled={!data}><Play size={15} aria-hidden /><span>Guided demo</span></button>
        </div>
      </header>
      <main ref={main} id="main-content" tabIndex={-1}>
        <div className="scope-bar"><div className="scope-title"><ListFilter size={15} aria-hidden /> Workspace scope</div>
          <div className="compact"><Globe2 size={15} aria-hidden/>
            <select aria-label="Environment" value={filters.environment} onChange={e => setFilters({ ...filters, environment: e.target.value as Filters["environment"], page: 1 })}>
              <option value="enterprise">Enterprise lab</option><option value="identity">Identity and endpoints</option><option value="cloud">Cloud and APIs</option>
            </select></div>
          <div className="compact"><AlarmClock size={15} aria-hidden/>
            <select aria-label="Time range" value={filters.start || filters.end ? "custom" : String(filters.minutes)} onChange={e => setRange(e.target.value)}>
              <option value="0">Entire dataset</option><option value="60">Last hour of replay</option>
              <option value="120">Last 2 hours of replay</option><option value="custom">Custom UTC range</option>
            </select></div>
          {filtered && <button className="quiet" onClick={() => setFilters(defaults)}>Clear filters</button>}
          {data && <span className="scope-time">{timeLabel(data.start, true)} to {timeLabel(data.end, true)}</span>}
        </div>
        {guide >= 0 && <section className="guide" aria-label="Guided demo progress">
          <div><span>Step {guide + 1} of {walkthrough.length}</span><progress aria-label="Guided demo progress" value={guide + 1} max={walkthrough.length}/><h2>{walkthrough[guide].title}</h2><p>{walkthrough[guide].body}</p></div>
          <div className="toolbar"><button className="quiet" disabled={guide === 0} onClick={() => step(guide - 1)}>Previous step</button>
            <button className="primary" onClick={() => guide < walkthrough.length - 1 ? step(guide + 1) : (setGuide(-1), setToast("Guided demo complete."))}>
              {guide === walkthrough.length - 1 ? "Finish guide" : "Next step"}</button>
            <button className="quiet" onClick={startGuide}>Restart</button><button className="quiet" onClick={() => setGuide(-1)}>Exit guide</button></div>
        </section>}
        {error && <div className="notice error" role="alert"><span>{error}</span><button className="icon-button" onClick={() => setError("")} aria-label="Dismiss error"><X size={16} aria-hidden /></button></div>}
        <div className="page-content">{pageContent()}</div>
      </main>
    </div>
    {toast && <div className="toast" role="status">{toast}</div>}
    {notices && <Dialog title="Notifications" close={() => setNotices(false)}>{flagged.length ? <ul className="notes">
      {flagged.map(a => <li key={a.id}><Label>{a.severity}</Label><button className="quiet" onClick={() => {
        setNotices(false); go("detections", { alert: a.id });
      }}>{a.title}</button><p>{a.asset} · {timeLabel(a.time)}</p></li>)}</ul> : <Empty>No high or critical alerts need review in this scope.</Empty>}</Dialog>}
    {datePicker && <Dialog title="Custom UTC range" close={() => setDatePicker(false)}><form className="stack" onSubmit={dates}>
      <label className="field">Start (UTC)<input required type="datetime-local" value={start} onChange={e => setStart(e.target.value)}/></label>
      <label className="field">End (UTC)<input required type="datetime-local" value={end} onChange={e => setEnd(e.target.value)}/></label>
      {error && <p className="notice error" role="alert">{error}</p>}<button type="submit" className="primary">Apply range</button></form></Dialog>}
    {confirmation && <Dialog title={confirmation.title} close={() => setConfirmation(undefined)} footer={<>
      <button className="secondary" onClick={() => setConfirmation(undefined)}>Cancel</button>
      <button className="danger" onClick={() => { setConfirmation(undefined); confirmation.action(); }}>Confirm</button>
    </>}><p>{confirmation.message}</p></Dialog>}
  </div>;
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
