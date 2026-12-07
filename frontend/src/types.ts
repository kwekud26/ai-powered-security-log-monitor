export type Severity = "Critical" | "High" | "Medium" | "Low" | "Info";
export type IncidentStatus = "New" | "Acknowledged" | "Investigating" | "Contained" | "Resolved" | "Closed";
export const severities: Severity[] = ["Critical", "High", "Medium", "Low", "Info"];
export const statuses: IncidentStatus[] = ["New", "Acknowledged", "Investigating", "Contained", "Resolved", "Closed"];

export interface Filters {
  search: string; severity: string; source: string; category: string; ip: string;
  minutes: number; start: string | null; end: string | null; page: number; size: number;
  sort: string; environment: "enterprise" | "identity" | "cloud";
}

export const defaults: Filters = {
  search: "", severity: "", source: "", category: "", ip: "", minutes: 0, start: null,
  end: null, page: 1, size: 20, sort: "newest", environment: "enterprise",
};

export interface EventRow {
  id: string; time: string; source: string; host: string; account: string; ip: string;
  destination: string; category: string; action: string; outcome: string; severity: Severity;
  raw: string; correlation: string; byte_count: number; domain: string; artifact_hash: string;
  restricted: boolean; detection?: string; status?: string;
}

export interface Technique { id: string; name: string; tactic: string; url: string }
export interface Alert {
  id: string; rule_id: string; title: string; severity: Severity; time: string; first_at: string;
  asset: string; account: string; ip: string; source: string; event_ids: string[];
  technique: Technique | null; evidence: string; confidence: string; response: string;
  acknowledged?: boolean;
}
export interface Activity { time: string; action: string; actor: string; target?: string }
export interface Incident {
  id: string; title: string; severity: Severity; status: IncidentStatus; assignee: string; asset: string;
  created: string; updated: string; first_response: string | null; alert: Alert;
  resolution: string; checklist: string[]; timeline: Activity[];
  notes: { time: string; text: string; actor: string }[];
}
export interface Rule {
  id: string; name: string; category: string; severity: Severity; threshold: number;
  window: number; technique: string | null; logic: string; response: string; enabled: boolean;
  hits: number; last_triggered: string | null;
}
export interface Source {
  name: string; category: string; kind: string; asset: string; status: string;
  count: number; last: string | null; freshness_seconds: number | null; errors: number; mode: string;
}
export interface Coverage extends Technique {
  rules: string[]; enabled: boolean; observed: number; incidents: string[];
}
export interface Indicator {
  kind: string; value: string; category: string; confidence: string;
  first: string | null; last: string | null; event_ids: string[]; incidents: string[];
}
export type Series = [string, number][];
export interface Numbers {
  events: number; alerts: number; active: number; critical: number; high: number;
  resolved: number; sources: number; detection_seconds: number | null; response_seconds: number | null;
  severity: Record<Severity, number>; status: Record<IncidentStatus, number>;
  hours: Series; detections: Series; targets: Series; rules: Series; source_counts: Series;
  source_alerts: Series; authentication: Series;
}
export interface Workspace {
  version: string; public_demo: boolean; data_mode: string; status: string;
  events: EventRow[]; alerts: Alert[]; incidents: Incident[]; rules: Rule[];
  sources: Source[]; coverage: Coverage[]; indicators: Indicator[]; audit: Activity[];
  queries: { name: string; filters: Filters }[]; analysts: string[];
  numbers: Numbers; previous: { events: number; alerts: number; start: string; end: string };
  start: string; end: string; latest: string;
  replay: { state: string; speed: 1 | 4 | 12; position: number; capacity: number };
}
export interface Evidence { incident: Incident; events: EventRow[]; alerts: Alert[]; checklist: string[]; rule: Rule }
export type View = "overview" | "soc" | "monitor" | "explorer" | "detections" | "incidents" |
  "investigate" | "rules" | "attack" | "intelligence" | "analytics" | "reports" | "audit" |
  "sources" | "settings" | "help";
export interface RouteOptions { incident?: string; report?: string; format?: string; alert?: string }
export type Navigate = (view: View, options?: RouteOptions) => void;
export interface PageProps {
  data: Workspace; filters: Filters; setFilters: (filters: Filters) => void; go: Navigate;
  refresh: () => Promise<void>; run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  confirm: (title: string, message: string, action: () => void) => void;
  route: RouteOptions;
}
