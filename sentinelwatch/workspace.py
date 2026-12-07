"""Bounded session storage and operational read models."""

import json
import sqlite3
from collections import Counter
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from re import fullmatch
from secrets import token_hex
from threading import RLock
from time import time
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from sentinelwatch.domain import (
    ANALYSTS,
    EVENTS,
    INITIAL_EVENTS,
    IOC_DOMAIN,
    IOC_HASH,
    IOC_IP,
    RULES,
    SEVERITIES,
    SOURCES,
    TECHNIQUES,
    base_events,
    detect,
    rule_profile,
    summarize,
    technique_info,
)

MAX_SESSIONS = 128
SESSION_TTL = 7200
CHECKLIST = (
    "Validate the triggering rule",
    "Review the related events",
    "Confirm the affected asset and identity",
    "Record the simulated response",
)


def now() -> str:
    return datetime.now(UTC).isoformat()


def audit(state: dict, action: str, target: str, actor: str = "Demo analyst") -> None:
    state["audit"].insert(0, {"time": now(), "action": action, "target": target, "actor": actor})
    del state["audit"][120:]


def incident_from(alert: dict, ident: str, assignee: str, created: str) -> dict:
    return {
        "id": ident,
        "title": alert["title"],
        "severity": alert["severity"],
        "status": "New",
        "assignee": assignee,
        "created": created,
        "updated": created,
        "first_response": None,
        "alert": alert,
        "asset": alert["asset"],
        "notes": [],
        "resolution": "",
        "checklist": [],
        "timeline": [{"time": created, "action": "Incident created", "actor": assignee}],
    }


def initial_state() -> dict:
    alerts = detect(INITIAL_EVENTS, rule_profile({}))
    incidents = []
    seeds = (
        ("outbound", "Investigating"),
        ("cloud-role", "Acknowledged"),
        ("ssh-guessing", "Resolved"),
    )
    for index, (rule, status) in enumerate(seeds, 1):
        alert = next(row for row in alerts if row["rule_id"] == rule)
        observed_at = datetime.fromisoformat(alert["time"])
        created = (observed_at + timedelta(minutes=index)).isoformat()
        responded = (observed_at + timedelta(minutes=index + 2)).isoformat()
        item = incident_from(alert, f"INC-{index:04}", ANALYSTS[index - 1], created)
        item.update(status=status, updated=responded, first_response=responded)
        item["timeline"].append(
            {"time": responded, "action": f"Marked {status.lower()}", "actor": item["assignee"]}
        )
        if status == "Resolved":
            item["resolution"] = "Fictional owner confirmed the approved maintenance session."
        incidents.append(item)
    entries = [{**item["timeline"][-1], "target": item["id"]} for item in incidents]
    entries.sort(key=lambda row: row["time"], reverse=True)
    return {
        "position": INITIAL_EVENTS,
        "replay": "Stopped",
        "speed": 4,
        "last_tick": 0.0,
        "rules": {},
        "acknowledged": {},
        "incidents": incidents,
        "audit": entries,
        "queries": [],
        "next_incident": len(incidents) + 1,
        "last_report": 0.0,
    }


class SessionStore:
    """Bounded SQLite sessions with atomic updates and hashed bearer cookies."""

    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.db.execute(
            "CREATE TABLE sessions (id TEXT PRIMARY KEY, touched REAL, state TEXT, "
            "window INTEGER, requests INTEGER)"
        )
        self.lock = RLock()

    @staticmethod
    def key(token: str) -> str:
        return sha256(token.encode()).hexdigest()

    def open(self, token: str | None) -> tuple[str, bool]:
        stamp = time()
        with self.lock, self.db:
            self.db.execute("DELETE FROM sessions WHERE touched < ?", (stamp - SESSION_TTL,))
            if token and fullmatch(r"[0-9a-f]{64}", token):
                result = self.db.execute(
                    "UPDATE sessions SET touched = ? WHERE id = ?", (stamp, self.key(token))
                )
                if result.rowcount:
                    return token, False
            if self.db.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] >= MAX_SESSIONS:
                self.db.execute(
                    "DELETE FROM sessions WHERE id = "
                    "(SELECT id FROM sessions ORDER BY touched LIMIT 1)"
                )
            token = token_hex(32)
            self.db.execute(
                "INSERT INTO sessions VALUES (?, ?, ?, ?, 0)",
                (self.key(token), stamp, json.dumps(initial_state()), int(stamp // 60)),
            )
            return token, True

    def allow_write(self, token: str) -> bool:
        minute = int(time() // 60)
        with self.lock, self.db:
            result = self.db.execute(
                "UPDATE sessions SET requests = CASE WHEN window = ? THEN requests + 1 ELSE 1 END,"
                " window = ? WHERE id = ? RETURNING requests",
                (minute, minute, self.key(token)),
            ).fetchone()
            return bool(result and result[0] <= 90)

    def read(self, token: str) -> dict:
        with self.lock:
            row = self.db.execute("SELECT state FROM sessions WHERE id = ?", (self.key(token),))
            result = row.fetchone()
            if result is None:
                raise LookupError("This browser session expired. Refresh to start another.")
            return json.loads(result[0])

    def update(self, token: str, change: Callable) -> object:
        with self.lock, self.db:
            state = self.read(token)
            result = change(state)
            self.db.execute(
                "UPDATE sessions SET state = ? WHERE id = ?", (json.dumps(state), self.key(token))
            )
            return result


class Query(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    search: str = Field(default="", max_length=120)
    severity: str = Field(default="", max_length=16)
    source: str = Field(default="", max_length=40)
    category: str = Field(default="", max_length=30)
    ip: str = Field(default="", max_length=45)
    minutes: int = Field(default=0, ge=0, le=1440)
    start: AwareDatetime | None = None
    end: AwareDatetime | None = None
    page: int = Field(default=1, ge=1, le=100)
    size: int = Field(default=20, ge=5, le=50)
    sort: str = Field(default="newest", pattern=r"^(newest|oldest|severity)$")
    environment: Literal["enterprise", "identity", "cloud"] = "enterprise"

    @model_validator(mode="after")
    def valid_window(self):
        if self.start and self.end and self.start > self.end:
            raise ValueError("The start timestamp must precede the end timestamp.")
        return self


def active_alerts(state: dict) -> list[dict]:
    return [
        {**row, "acknowledged": row["id"] in state["acknowledged"]}
        for row in detect(state["position"], rule_profile(state["rules"]))
    ]


def _filtered(state: dict, query: Query):
    rows = base_events(state["position"])
    active = active_alerts(state)
    last = datetime.fromisoformat(rows[-1]["time"]) if rows else datetime(2026, 11, 16, tzinfo=UTC)
    end = query.end or last
    start = query.start or (
        end - timedelta(minutes=query.minutes)
        if query.minutes
        else datetime.fromisoformat(rows[0]["time"])
        if rows
        else end
    )
    start, end = start.astimezone(UTC).isoformat(), end.astimezone(UTC).isoformat()
    needle = query.search.casefold()
    categories = {
        "enterprise": None,
        "identity": {"Authentication", "Linux", "Windows"},
        "cloud": {"Cloud", "Application", "API"},
    }[query.environment]

    def matches(row):
        return (
            (categories is None or row["category"] in categories)
            and (not query.source or row["source"] == query.source)
            and (not query.category or row["category"] == query.category)
            and (not query.ip or query.ip in {row["ip"], row["destination"]})
            and (
                not needle
                or needle
                in " ".join(
                    row[key]
                    for key in ("id", "action", "raw", "domain", "artifact_hash", "correlation")
                ).casefold()
            )
        )

    current = [row for row in rows if start <= row["time"] <= end and matches(row)]
    ids = {row["id"] for row in current}
    alerts = [
        row
        for row in active
        if ids.intersection(row["event_ids"])
        and (not query.severity or row["severity"] == query.severity)
    ]
    if query.severity:
        selected = {eid for row in alerts for eid in row["event_ids"]}
        current = [
            row for row in current if row["severity"] == query.severity or row["id"] in selected
        ]
        ids = {row["id"] for row in current}
    incidents = [row for row in state["incidents"] if ids.intersection(row["alert"]["event_ids"])]
    if query.sort == "severity":
        current.sort(key=lambda row: (SEVERITIES.index(row["severity"]), row["time"]))
    else:
        current.sort(key=lambda row: row["time"], reverse=query.sort == "newest")
    width = datetime.fromisoformat(end) - datetime.fromisoformat(start)
    past = (datetime.fromisoformat(start) - width).isoformat()
    previous_rows = [
        row
        for row in rows
        if past <= row["time"] < start
        and matches(row)
        and (not query.severity or row["severity"] == query.severity)
    ]
    previous_ids = {row["id"] for row in previous_rows}
    previous_alerts = [
        row
        for row in active
        if previous_ids.intersection(row["event_ids"])
        and (not query.severity or row["severity"] == query.severity)
    ]
    return (
        current,
        alerts,
        incidents,
        start,
        end,
        last.isoformat(),
        {
            "events": len(previous_rows),
            "alerts": len(previous_alerts),
            "start": past,
            "end": start,
        },
    )


def full_view(state: dict, query: Query) -> dict:
    events, alerts, incidents, start, end, latest, previous = _filtered(state, query)
    applied = {
        rule_id: (threshold, window, enabled)
        for rule_id, threshold, window, enabled in rule_profile(state["rules"])
    }
    hits = Counter(row["rule_id"] for row in alerts)
    rules = []
    for rule in RULES:
        threshold, window, enabled = applied[rule.id]
        related = [row for row in alerts if row["rule_id"] == rule.id]
        rules.append(
            {
                **asdict(rule),
                "threshold": threshold,
                "window": window,
                "enabled": enabled,
                "hits": hits[rule.id],
                "last_triggered": related[0]["time"] if related else None,
            }
        )
    coverage = []
    for key in TECHNIQUES:
        mapped = [r for r in rules if r["technique"] == key]
        observed = [row for row in alerts if row["technique"] and row["technique"]["id"] == key]
        coverage.append(
            {
                **technique_info(key),
                "rules": [r["name"] for r in mapped],
                "enabled": any(r["enabled"] for r in mapped),
                "observed": len(observed),
                "incidents": [
                    i["id"]
                    for i in incidents
                    if i["alert"]["technique"] and i["alert"]["technique"]["id"] == key
                ],
            }
        )
    indicators = []
    for kind, key, value in (
        ("IP address", "destination", IOC_IP),
        ("Domain", "domain", IOC_DOMAIN),
        ("SHA-256", "artifact_hash", IOC_HASH),
    ):
        matches = [row for row in events if row[key] == value]
        keys = {row["id"] for row in matches}
        times = sorted(row["time"] for row in matches)
        indicators.append(
            {
                "kind": kind,
                "value": value,
                "category": "Synthetic egress review",
                "confidence": "Exact fixture match, with no external verification.",
                "first": times[0] if times else None,
                "last": times[-1] if times else None,
                "event_ids": sorted(keys),
                "incidents": [
                    i["id"] for i in incidents if keys.intersection(i["alert"]["event_ids"])
                ],
            }
        )
    sources = []
    for name, (category, kind, asset) in SOURCES.items():
        matching = sorted(row["time"] for row in events if row["source"] == name)
        age = (
            (datetime.fromisoformat(latest) - datetime.fromisoformat(matching[-1])).total_seconds()
            if matching
            else None
        )
        sources.append(
            {
                "name": name,
                "category": category,
                "kind": kind,
                "asset": asset,
                "count": len(matching),
                "last": matching[-1] if matching else None,
                "freshness_seconds": age,
                "errors": 0,
                "mode": "Bundled replay",
                "status": "Reporting"
                if age is not None and age <= 600
                else "Outside freshness window"
                if matching
                else "No records in view",
            }
        )
    numbers = summarize(events, alerts, incidents)
    return {
        "events": events,
        "alerts": alerts,
        "incidents": incidents,
        "rules": rules,
        "numbers": numbers,
        "previous": previous,
        "start": start,
        "end": end,
        "latest": latest,
        "coverage": coverage,
        "indicators": indicators,
        "sources": sources,
        "audit": state["audit"],
        "queries": state["queries"],
        "analysts": ANALYSTS,
        "replay": {
            "state": state["replay"],
            "speed": state["speed"],
            "position": state["position"],
            "capacity": len(EVENTS),
        },
    }
