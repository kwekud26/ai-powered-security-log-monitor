import type { Filters } from "./types";

type Method = "GET" | "POST" | "PATCH";

export async function api<T>(path: string, method: Method = "GET", body?: unknown): Promise<T> {
  const response = await request(path, method, body);
  return await response.json() as T;
}

async function request(path: string, method: Method, body?: unknown) {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { detail?: string };
    throw new Error(typeof payload.detail === "string" ? payload.detail : "The service could not complete the request.");
  }
  return response;
}

export function searchParams(filters: Filters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== null && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

export async function downloadReport(body: unknown) {
  const response = await request("/api/reports/download", "POST", body);
  const filename = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
  if (!filename) throw new Error("The server did not supply a report file.");
  const objectUrl = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function timeLabel(time: string | null | undefined, date = false): string {
  if (!time) return "—";
  return date ? time.slice(0, 16).replace("T", " ") + "Z" : time.slice(11, 19) + "Z";
}

export function duration(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return Math.round(seconds) + "s";
  return Math.floor(seconds / 60) + "m " + Math.round(seconds % 60) + "s";
}

export function nextStatus(status: string): string | undefined {
  const states = ["New", "Acknowledged", "Investigating", "Contained", "Resolved", "Closed"];
  const at = states.indexOf(status);
  return at < 0 ? undefined : states[at + 1];
}
