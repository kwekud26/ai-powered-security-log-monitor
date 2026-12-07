"""Synthetic telemetry and explainable detection rules."""

from collections import Counter, defaultdict, deque
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from hashlib import sha256

from monitor import analyze

BASE = datetime(2026, 11, 16, 7, 0, tzinfo=UTC)
INITIAL_EVENTS = 240
SEVERITIES = ("Critical", "High", "Medium", "Low", "Info")
STATUSES = ("New", "Acknowledged", "Investigating", "Contained", "Resolved", "Closed")
ANALYSTS = ("Morgan Chen", "Alex Rivera", "Sam Okafor", "Casey Park")
SOURCES = {
    "Identity gateway": ("Authentication", "Identity service", "id-gateway.example"),
    "Linux auth": ("Linux", "Linux server", "bastion-01.example"),
    "Windows audit": ("Windows", "Workstation", "workstation-07.example"),
    "Web gateway": ("Web", "Web application", "portal.example"),
    "Edge firewall": ("Network", "Network device", "edge-fw.example"),
    "Application logs": ("Application", "Application server", "app-02.example"),
    "Cloud audit": ("Cloud", "Cloud service", "tenant-console.example"),
    "API gateway": ("API", "API service", "api-orders.example"),
}
NORMAL_ACTIONS = (
    "Session verified",
    "SSH certificate accepted",
    "Workstation session opened",
    "Portal request allowed",
    "Outbound TLS allowed",
    "Service health checked",
    "Service identity verified",
    "API request allowed",
)
IOC_IP = "203.0.113.77"
IOC_DOMAIN = "untrusted-transfer.example"
IOC_HASH = sha256(b"SentinelWatch fictional artifact").hexdigest()
TECHNIQUES = {
    "T1110.001": ("Password Guessing", "Credential Access", "T1110/001"),
    "T1110.003": ("Password Spraying", "Credential Access", "T1110/003"),
    "T1098.003": ("Additional Cloud Roles", "Privilege Escalation", "T1098/003"),
    "T1078": ("Valid Accounts", "Defense Evasion", "T1078"),
    "T1566": ("Phishing", "Initial Access", "T1566"),
}


@dataclass(frozen=True, slots=True)
class SecurityEvent:
    id: str
    time: str
    source: str
    host: str
    account: str
    ip: str
    destination: str
    category: str
    action: str
    outcome: str
    severity: str
    raw: str
    correlation: str
    byte_count: int = 0
    domain: str = ""
    artifact_hash: str = ""
    restricted: bool = False


@dataclass(frozen=True, slots=True)
class Rule:
    id: str
    name: str
    category: str
    severity: str
    threshold: int
    window: int
    technique: str | None
    logic: str
    response: str


RULES = (
    Rule(
        "ssh-guessing",
        "Repeated SSH password failures",
        "Authentication",
        "Medium",
        5,
        120,
        "T1110.001",
        "Count failures sharing host, account and source. A matching accepted "
        "login while that window holds raises severity.",
        "Confirm the login with the owner and cross-check approved access paths.",
    ),
    Rule(
        "password-spray",
        "Multi-account authentication failures",
        "Authentication",
        "High",
        4,
        120,
        "T1110.003",
        "Count distinct accounts with password failures at one service "
        "from the same source. These records do not reveal password reuse.",
        "Review lockouts and corroborate with identity-provider telemetry.",
    ),
    Rule(
        "off-hours",
        "Unusual privileged sign-in",
        "Identity",
        "Medium",
        1,
        300,
        "T1078",
        "Count privileged sign-ins flagged outside the fictional approved schedule.",
        "Verify the maintenance ticket, MFA outcome and named administrator.",
    ),
    Rule(
        "cloud-role",
        "Unexpected cloud role changes",
        "Cloud",
        "High",
        2,
        180,
        "T1098.003",
        "Count role grants sharing a source and asset without a synthetic change approval.",
        "Compare grants with approved changes and review the assigned role.",
    ),
    Rule(
        "api-denied",
        "Repeated sensitive API denials",
        "Application",
        "Medium",
        4,
        180,
        None,
        "Count authorization denials from the same source at a protected API.",
        "Review client identity, route policy and related gateway records.",
    ),
    Rule(
        "outbound",
        "Restricted outbound transfer",
        "Network",
        "Critical",
        1,
        300,
        None,
        "Count transfers of at least 20 MiB tagged restricted to an unapproved destination.",
        "Confirm the transfer owner and destination. Preserve the traffic evidence.",
    ),
    Rule(
        "indicator",
        "Synthetic indicator matched",
        "Intelligence",
        "Low",
        1,
        300,
        None,
        "Match an exact example IP, domain or hash from the offline indicator set.",
        "Corroborate the indicator with related records before escalating.",
    ),
)
RULE_BY_ID = {rule.id: rule for rule in RULES}
SSH_BURSTS = (76, 242, 411)
SPRAY_BURSTS = (114, 307)
API_BURSTS = (156, 344)


def _dataset() -> tuple[SecurityEvent, ...]:
    rows = []
    for i in range(540):
        jitter = (i * 611) % 16
        time = (BASE + timedelta(seconds=i * 44 + jitter)).isoformat()
        source = tuple(SOURCES)[i % len(SOURCES)]
        action = NORMAL_ACTIONS[i % len(SOURCES)]
        severity, outcome = "Info", "Allowed"
        account, ip = f"analyst-{i % 17 + 1:02}", f"192.0.2.{i % 52 + 10}"
        destination = f"198.51.100.{i % 40 + 11}"
        correlation = f"FLOW-{i // 3:04}"
        volume, domain, artifact, restricted = 0, "", "", False
        ssh = next((start for start in SSH_BURSTS if start <= i < start + 7), None)
        spray = next((start for start in SPRAY_BURSTS if start <= i < start + 6), None)
        api = next((start for start in API_BURSTS if start <= i < start + 6), None)
        if ssh is not None:
            source, account, ip, destination = (
                "Linux auth",
                "ops-service",
                "203.0.113.42",
                "198.51.100.12",
            )
            correlation = f"SSH-{ssh}"
            time = (BASE + timedelta(seconds=ssh * 44 + (i - ssh) * 14)).isoformat()
            accepted = i == ssh + 6
            outcome, severity = ("Accepted", "High") if accepted else ("Failed", "Medium")
            action = "SSH password accepted after retries" if accepted else "SSH password rejected"
        elif spray is not None:
            source, ip, destination = "Identity gateway", "203.0.113.58", "198.51.100.22"
            time = (BASE + timedelta(seconds=spray * 44 + (i - spray) * 15)).isoformat()
            outcome, severity, action = "Denied", "Medium", "SSO password rejected"
            correlation = f"IDENTITY-{spray}"
        elif i in {132, 134, 282, 284, 419, 421}:
            source, account, ip = "Cloud audit", "cloud-operator", "203.0.113.27"
            action, severity, correlation = "Unapproved cloud role grant", "High", "CLOUD-ROLE"
        elif i in {146, 197, 267, 355, 429}:
            source, account = "Windows audit", "admin-workstation"
            action, severity = "Privileged sign-in outside approved hours", "Medium"
        elif api is not None:
            source, ip = "API gateway", "203.0.113.28"
            action, severity, outcome = "Protected API access denied", "Medium", "Denied"
        elif i in {208, 288, 398, 447}:
            source, ip, destination = "Edge firewall", "192.0.2.92", IOC_IP
            action, severity = "Restricted transfer to unapproved destination", "High"
            volume, domain, restricted = 48 * 1024**2, IOC_DOMAIN, True
            correlation = "EGRESS-REVIEW"
        elif i in {59, 186, 255, 378}:
            source, action, severity = "Application logs", "Fictional indicator observed", "Low"
            domain, artifact = IOC_DOMAIN, IOC_HASH
        category, _, host = SOURCES[source]
        if ssh is not None:
            raw = f"{time} {host} sshd[42]: {outcome} password for {account} from {ip} port 50000 ssh2"
        else:
            raw = f"{time} {host} {outcome.lower()} {action} actor={account} src={ip} dst={destination}"
        rows.append(
            SecurityEvent(
                f"EV-{i + 1:05}",
                time,
                source,
                host,
                account,
                ip,
                destination,
                category,
                action,
                outcome,
                severity,
                raw,
                correlation,
                volume,
                domain,
                artifact,
                restricted,
            )
        )
    return tuple(sorted(rows, key=lambda row: (row.time, row.id)))


EVENTS = _dataset()


def technique_info(key: str) -> dict:
    name, tactic, path = TECHNIQUES[key]
    return {
        "id": key,
        "name": name,
        "tactic": tactic,
        "url": f"https://attack.mitre.org/techniques/{path}/",
    }


def rule_profile(overrides: dict) -> tuple[tuple[str, int, int, bool], ...]:
    return tuple((r.id, *overrides.get(r.id, (r.threshold, r.window, True))) for r in RULES)


RULE_ACTIONS = {
    "password-spray": "SSO password rejected",
    "off-hours": "Privileged sign-in outside approved hours",
    "cloud-role": "Unapproved cloud role grant",
    "api-denied": "Protected API access denied",
}


def _matches(rule_id: str, event: SecurityEvent) -> bool:
    if rule_id in RULE_ACTIONS:
        return event.action == RULE_ACTIONS[rule_id]
    if rule_id == "outbound":
        return event.restricted and event.byte_count >= 20 * 1024**2
    return (
        event.domain == IOC_DOMAIN or event.artifact_hash == IOC_HASH or event.destination == IOC_IP
    )


def _alert(
    rule: Rule, evidence: list[SecurityEvent], trigger: SecurityEvent, severity: str | None = None
) -> dict:
    ids = list(dict.fromkeys(e.id for e in evidence))
    return {
        "id": f"{rule.id}:{trigger.id}",
        "rule_id": rule.id,
        "title": rule.name,
        "severity": severity or rule.severity,
        "time": trigger.time,
        "first_at": evidence[0].time,
        "asset": trigger.host,
        "account": trigger.account,
        "ip": trigger.ip,
        "source": trigger.source,
        "event_ids": ids,
        "technique": technique_info(rule.technique) if rule.technique else None,
        "evidence": f"{len(ids)} synthetic records matched the configured rule.",
        "confidence": "Rule match only. Verify the context with related evidence.",
        "response": rule.response,
    }


def _ssh_alerts(events: tuple[SecurityEvent, ...], threshold: int, window: int) -> list:
    ssh = tuple(
        e for e in events if e.source == "Linux auth" and e.outcome in {"Accepted", "Failed"}
    )
    original = analyze((e.raw for e in ssh), threshold, window)
    alerts = []
    for match in original["alerts"]:
        key = match["host"], match["user"], match["source_ip"]
        related = [e for e in ssh if (e.host, e.account, e.ip) == key]
        trigger = next(e for e in related if e.time == match["threshold_reached_at"])
        end = match.get("first_success_at", trigger.time)
        evidence = [e for e in related if match["first_failure_at"] <= e.time <= end]
        alerts.append(
            _alert(RULE_BY_ID["ssh-guessing"], evidence, trigger, match["severity"].title())
        )
    return alerts


@lru_cache(maxsize=64)
def detect(position: int, profile: tuple[tuple[str, int, int, bool], ...]) -> tuple[dict, ...]:
    """Cache only deterministic synthetic evidence, without session records."""
    events = EVENTS[:position]
    alerts = []
    for rule_id, threshold, window, enabled in profile:
        if not enabled:
            continue
        if rule_id == "ssh-guessing":
            alerts.extend(_ssh_alerts(events, threshold, window))
            continue
        rule = RULE_BY_ID[rule_id]
        queues = defaultdict(deque)
        for event in events:
            if not _matches(rule_id, event):
                continue
            queue = queues[event.ip, event.host]
            instant = datetime.fromisoformat(event.time)
            while queue and (instant - queue[0][0]).total_seconds() > window:
                queue.popleft()
            distinct = rule_id == "password-spray"
            before = len({row.account for _, row in queue}) if distinct else len(queue)
            queue.append((instant, event))
            after = len({row.account for _, row in queue}) if distinct else len(queue)
            if before < threshold <= after:
                alerts.append(_alert(rule, [row for _, row in queue], event))
    return tuple(sorted(alerts, key=lambda item: (item["time"], item["id"]), reverse=True))


def base_events(position: int) -> list[dict]:
    return [asdict(row) for row in EVENTS[:position]]


def summarize(events: list[dict], alerts: list[dict], incidents: list[dict]) -> dict:
    sources = Counter(row["source"] for row in events)
    severity = Counter(row["severity"] for row in alerts)
    status = Counter(row["status"] for row in incidents)

    def quarter(row):
        stamp = row["time"]
        return f"{stamp[:13]}:{int(stamp[14:16]) // 15 * 15:02}"

    hours = Counter(quarter(row) for row in events)
    detections = Counter(quarter(row) for row in alerts)
    auth = Counter(
        row["outcome"]
        for row in events
        if row["category"] in {"Authentication", "Linux", "Windows"}
    )

    def gap(row, start, end):
        return (
            datetime.fromisoformat(row[end]) - datetime.fromisoformat(row[start])
        ).total_seconds()

    delays = [gap(row, "first_at", "time") for row in alerts]
    responses = [gap(r, "created", "first_response") for r in incidents if r["first_response"]]
    return {
        "events": len(events),
        "alerts": len(alerts),
        "active": sum(status[s] for s in STATUSES[:4]),
        "critical": severity["Critical"],
        "high": severity["High"],
        "resolved": status["Resolved"] + status["Closed"],
        "sources": len(sources),
        "detection_seconds": round(sum(delays) / len(delays), 1) if delays else None,
        "response_seconds": round(sum(responses) / len(responses), 1) if responses else None,
        "severity": {name: severity[name] for name in SEVERITIES},
        "status": {name: status[name] for name in STATUSES},
        "hours": sorted(hours.items()),
        "detections": sorted(detections.items()),
        "targets": Counter(row["asset"] for row in alerts).most_common(8),
        "rules": Counter(row["title"] for row in alerts).most_common(8),
        "source_counts": sources.most_common(),
        "source_alerts": Counter(row["source"] for row in alerts).most_common(),
        "authentication": auth.most_common(),
    }
