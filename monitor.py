
"""Offline-first SSH authentication monitoring and optional incident narration."""

import argparse
from collections import Counter, defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from ipaddress import ip_address
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
AUTH = re.compile(
    r"(?P<time>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?"
    r"(?:Z|[+-]\d{2}:\d{2})) (?P<host>[A-Za-z0-9.-]{1,253}) "
    r"sshd\[\d+\]: (?P<outcome>Failed|Accepted) (?P<method>password|publickey)"
    r" for (?:invalid user )?(?P<user>[A-Za-z0-9_.@-]{1,64})"
    r" from (?P<ip>[0-9A-Fa-f:.]{2,45}) port (?P<port>\d{1,5}) ssh2(?:[: ].*)?"
)
ATTACK = {
    "id": "T1110.001",
    "name": "Password Guessing",
    "tactic": "Credential Access",
    "url": "https://attack.mitre.org/techniques/T1110/001/",
}


@dataclass(frozen=True)
class Event:
    time: datetime
    host: str
    user: str
    ip: str
    outcome: str
    method: str


def parse_line(line):
    """Allowlist the fields used in alerts and canonicalize source addresses."""
    match = AUTH.fullmatch(line.rstrip("\r\n")) if len(line) <= 4096 else None
    if not match:
        return None
    row = match.groupdict()
    try:
        timestamp = datetime.fromisoformat(row["time"]).astimezone(timezone.utc)
        addr = ip_address(row["ip"])
        source = str(getattr(addr, "ipv4_mapped", None) or addr)
        if not 1 <= int(row["port"]) <= 65535:
            return None
    except (ValueError, OverflowError):
        return None
    return Event(timestamp, row["host"].lower(), row["user"], source,
                 row["outcome"], row["method"])


def analyze(lines, threshold=5, window_seconds=120):
    """Detect repeated failures on the same host, username and source address."""
    if threshold < 2 or not 1 <= window_seconds <= 86400:
        raise ValueError("Threshold must be at least 2 and window must be 1–86400 seconds")
    events = []
    rejected = 0
    for line in lines:
        event = parse_line(line)
        if event is None:
            rejected += 1
        else:
            events.append(event)
    queues = defaultdict(deque)
    active = {}
    alerts = []
    window = timedelta(seconds=window_seconds)
    # Sorting makes rotated or merged batches usable. Python preserves input order for ties.
    for event in sorted(events, key=lambda item: item.time):
        key = event.host, event.user, event.ip
        queue = queues[key]
        while queue and event.time - queue[0] > window:
            queue.popleft()
        if len(queue) < threshold:
            active.pop(key, None)
        if event.outcome == "Accepted":
            # A follow-up login is triage evidence. NAT and legitimate retries can explain it.
            if key in active and not active[key].get("first_success_at"):
                active[key]["first_success_at"] = event.time.isoformat()
                active[key]["success_method"] = event.method
                active[key]["severity"] = "high"
            continue
        if event.method != "password":
            continue
        queue.append(event.time)
        if len(queue) == threshold:
            alert = {
                "id": f"SSH-{len(alerts) + 1:04d}", "severity": "medium",
                "host": event.host, "user": event.user, "source_ip": event.ip,
                "first_failure_at": queue[0].isoformat(),
                "threshold_reached_at": event.time.isoformat(),
                "peak_failures_in_window": threshold, "mitre_attack": ATTACK,
            }
            alerts.append(alert)
            active[key] = alert
        elif key in active:
            active[key]["peak_failures_in_window"] = max(
                active[key]["peak_failures_in_window"], len(queue)
            )
    counts = Counter(alert["severity"] for alert in alerts)
    return {
        "schema_version": 1, "threshold": threshold, "window_seconds": window_seconds,
        "parsed_lines": len(events), "unparsed_lines": rejected,
        "severity_counts": {level: counts[level] for level in ("high", "medium")},
        "alerts": alerts,
    }


def ai_note(report, model, client):
    # Send only rule-derived counts. Hostnames, users, IPs and raw log text stay local.
    summary = {key: report[key] for key in ("threshold", "window_seconds", "severity_counts")}
    result = client.responses.create(
        model=model, store=False, max_output_tokens=350,
        instructions=("Draft a short SOC triage note from aggregate SSH alert metrics. "
                      "Give verification steps. Treat successful login correlation as a lead."),
        input=json.dumps(summary),
    )
    return result.output_text.strip()


def markdown(report, note=""):
    lines = [
        "# SSH Authentication Incident Report", "",
        f"- Parsed events: {report['parsed_lines']}",
        f"- Unparsed lines: {report['unparsed_lines']}",
        f"- Rule: {report['threshold']} failures within {report['window_seconds']} seconds",
        f"- Alerts: {len(report['alerts'])}", "",
        f"ATT&CK mapping: [{ATTACK['id']} {ATTACK['name']}]({ATTACK['url']}).", "",
    ]
    for alert in report["alerts"]:
        lines.extend([
            f"## {alert['id']} — {alert['severity'].title()}", "",
            f"- Principal: `{alert['user']}` on `{alert['host']}`",
            f"- Source: `{alert['source_ip']}`",
            f"- First failure: {alert['first_failure_at']}",
            f"- Threshold reached: {alert['threshold_reached_at']}",
            f"- Peak failures in window: {alert['peak_failures_in_window']}",
        ])
        if "first_success_at" in alert:
            lines.append(f"- Correlated login: {alert['first_success_at']} ({alert['success_method']})")
        lines.append("")
    lines.extend([
        "## Analyst triage", "",
        "Confirm the login with the account owner and correlate identity, endpoint and "
        "network telemetry. Review approved access paths and preserve relevant evidence. "
        "A threshold match alone establishes suspicious activity for investigation.", "",
    ])
    if note:
        lines.extend(["## AI draft for analyst review", "",
                      # Indent model output as literal text to avoid rendering links or HTML.
                      *["    " + row for row in note.splitlines()], ""])
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=ROOT / "data" / "auth.log")
    parser.add_argument("--output", type=Path, default=ROOT / "output")
    parser.add_argument("--threshold", type=int, default=5)
    parser.add_argument("--window", type=int, default=120)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--offline", action="store_true", help="Use local reporting (default)")
    modes.add_argument("--ai-model", help="Opt in to OpenAI reporting using OPENAI_API_KEY")
    args = parser.parse_args(argv)
    try:
        with args.input.open(encoding="utf-8") as handle:
            report = analyze(handle, args.threshold, args.window)
        note = ""
        if args.ai_model and report["alerts"]:
            from openai import OpenAI, OpenAIError

            try:
                with OpenAI(timeout=15, max_retries=0) as client:
                    note = ai_note(report, args.ai_model, client)
                report["ai_reporting"] = "generated" if note else "empty_response"
            except OpenAIError:
                # API exception payloads may contain request details. Keep them out of output.
                report["ai_reporting"] = "unavailable"
                print("AI narration unavailable. Local reporting continued.", file=sys.stderr)
        args.output.mkdir(parents=True, exist_ok=True)
        (args.output / "alerts.json").write_text(
            json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n"
        )
        (args.output / "incident.md").write_text(markdown(report, note), encoding="utf-8", newline="\n")
    except (ValueError, OSError) as exc:
        parser.exit(2, f"error: {exc}\n")
    print(f"Generated reports with {len(report['alerts'])} alert(s) in {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
