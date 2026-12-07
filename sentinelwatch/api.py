"""Same-origin SentinelWatch API. Browser inputs never execute actions on external systems."""

import os
from dataclasses import asdict
from pathlib import Path
from time import time
from typing import Annotated, Literal

from fastapi import Body, FastAPI, HTTPException, Request
from fastapi import Path as Param
from fastapi import Query as Params
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from sentinelwatch import __version__
from sentinelwatch.domain import ANALYSTS, EVENTS, RULE_BY_ID, STATUSES, base_events
from sentinelwatch.reports import REPORTS, SECTIONS, SECTIONS_BY_KIND, ReportRequest, build, render
from sentinelwatch.workspace import (
    CHECKLIST,
    SESSION_TTL,
    Query,
    SessionStore,
    active_alerts,
    audit,
    full_view,
    incident_from,
    initial_state,
    now,
)

ROOT = Path(__file__).resolve().parents[1] / "frontend" / "dist"
COOKIE = "sentinelwatch_session"
MAX_BODY = 16_384
PUBLIC = os.environ.get("SENTINELWATCH_PUBLIC_DEMO") == "1"
SECURE_COOKIE = os.environ.get("SENTINELWATCH_SECURE_COOKIE") == "1"
store = SessionStore()
app = FastAPI(
    title="SentinelWatch",
    version=__version__,
    docs_url=None,
    redoc_url=None,
    openapi_url="/api/openapi.json",
)


@app.middleware("http")
async def boundaries(request: Request, call_next):
    path = request.url.path
    token = None
    created = False
    if path.startswith("/api/") and path not in {"/api/health", "/api/openapi.json"}:
        if request.method in {"POST", "PATCH", "PUT", "DELETE"}:
            origin = request.headers.get("origin")
            # Compare exact origin host and effective scheme. The local Vite proxy preserves Host.
            host = request.headers.get("host")
            if origin and origin not in {f"http://{host}", f"https://{host}"}:
                return JSONResponse(
                    {"detail": "Cross-origin changes are blocked."}, status_code=403
                )
            length = request.headers.get("content-length")
            if not length or not length.isascii() or not length.isdecimal() or len(length) > 6:
                return JSONResponse(
                    {"detail": "A bounded JSON request is required."}, status_code=411
                )
            if int(length) > MAX_BODY:
                return JSONResponse({"detail": "The request exceeds 16 KiB."}, status_code=413)
            if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
                return JSONResponse({"detail": "Send JSON for workspace changes."}, status_code=415)
        token, created = store.open(request.cookies.get(COOKIE))
        request.state.token = token
        if request.method not in {"GET", "HEAD", "OPTIONS"} and not store.allow_write(token):
            return JSONResponse(
                {"detail": "Workspace rate limit reached. Try again in one minute."},
                status_code=429,
                headers={"Retry-After": "60"},
            )
    response = await call_next(request)
    if created and token is not None:
        response.set_cookie(
            COOKIE,
            token,
            max_age=SESSION_TTL,
            httponly=True,
            secure=SECURE_COOKIE or request.url.scheme == "https",
            samesite="strict",
        )
    if path.startswith("/api/") or path == "/":
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
        "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    )
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_request, _error):
    return JSONResponse(
        {"detail": "Check the fields and use values within the displayed limits."}, status_code=422
    )


@app.exception_handler(LookupError)
async def expired(_request, error):
    return JSONResponse({"detail": str(error)}, status_code=409)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Replay(Input):
    action: Literal["start", "pause", "resume", "stop", "tick", "speed"]
    speed: Literal[1, 4, 12] = 4


class CreateIncident(Input):
    alert_id: str = Field(max_length=100)
    analyst: str = Field(max_length=40)


class ChangeIncident(Input):
    status: (
        Literal["New", "Acknowledged", "Investigating", "Contained", "Resolved", "Closed"] | None
    ) = None
    analyst: str | None = Field(default=None, max_length=40)
    note: str = Field(default="", max_length=600)
    resolution: str = Field(default="", max_length=600)
    checklist: list[str] | None = Field(default=None, max_length=len(CHECKLIST))
    confirm: bool = False


class RuleChange(Input):
    threshold: int = Field(ge=1, le=20)
    window: int = Field(ge=30, le=1800)
    enabled: bool


class SavedQuery(Input):
    name: str = Field(min_length=1, max_length=50)
    filters: Query


class Confirm(Input):
    confirm: Literal[True]


def read(request: Request) -> dict:
    return store.read(request.state.token)


def _selected_alert(state: dict, alert_id: str) -> dict:
    for alert in active_alerts(state):
        if alert["id"] == alert_id:
            return alert
    raise HTTPException(404, "That alert is not in this workspace.")


def _incident(state: dict, incident_id: str) -> dict:
    for item in state["incidents"]:
        if item["id"] == incident_id:
            return item
    raise HTTPException(404, "That incident is not in this workspace.")


def _analyst(name: str) -> str:
    if name not in ANALYSTS:
        raise HTTPException(422, "Select one of the fictional analysts.")
    return name


@app.get("/api/health")
def health():
    return {"status": "ok", "version": __version__, "public_demo": PUBLIC, "data_mode": "synthetic"}


@app.get("/api/workspace")
def workspace(request: Request, filters: Annotated[Query, Params()]):
    view = full_view(read(request), filters)
    offset = (filters.page - 1) * filters.size
    view["events"] = view["events"][offset : offset + filters.size]
    evidence = {eid: a for a in reversed(view["alerts"]) for eid in a["event_ids"]}
    for row in view["events"]:
        match = evidence.get(row["id"])
        row["detection"] = match["title"] if match else ""
        row["status"] = "Flagged" if match else "Analyzed"
    return {**view, **health()}


@app.post("/api/replay")
def replay(request: Request, body: Replay):
    def mutate(state):
        action = body.action
        if action != "tick":
            state["speed"] = body.speed
        if action == "speed":
            return {
                "state": state["replay"],
                "position": state["position"],
                "speed": state["speed"],
            }
        if action == "tick":
            moment = time()
            if state["replay"] == "Running" and moment - state["last_tick"] >= 0.85:
                state["position"] = min(len(EVENTS), state["position"] + state["speed"])
                state["last_tick"] = moment
                if state["position"] == len(EVENTS):
                    state["replay"] = "Complete"
                    audit(state, "Replay completed", "Synthetic event stream")
        else:
            state["replay"] = {
                "start": "Running",
                "resume": "Running",
                "pause": "Paused",
                "stop": "Stopped",
            }[action]
            if state["position"] == len(EVENTS) and action in {"start", "resume"}:
                state["replay"] = "Complete"
            audit(state, "Replay " + action, "Synthetic event stream")
        return {"state": state["replay"], "position": state["position"], "speed": state["speed"]}

    return store.update(request.state.token, mutate)


@app.post("/api/alerts/{alert_id}/acknowledge")
def acknowledge(
    request: Request,
    alert_id: Annotated[str, Param(max_length=100)],
    _body: Annotated[dict, Body()],
):
    def mutate(state):
        alert = _selected_alert(state, alert_id)
        if alert_id not in state["acknowledged"]:
            state["acknowledged"][alert_id] = now()
            audit(state, "Alert acknowledged", alert["title"])
        return {"acknowledged": True}

    return store.update(request.state.token, mutate)


@app.post("/api/incidents", status_code=201)
def create_incident(request: Request, body: CreateIncident):
    analyst = _analyst(body.analyst)

    def mutate(state):
        alert = _selected_alert(state, body.alert_id)
        if len(state["incidents"]) >= 32:
            raise HTTPException(409, "The workspace supports up to 32 incidents.")
        if any(row["alert"]["id"] == alert["id"] for row in state["incidents"]):
            raise HTTPException(409, "This alert is already linked to an incident.")
        ident = f"INC-{state['next_incident']:04}"
        state["next_incident"] += 1
        row = incident_from(alert, ident, analyst, now())
        state["incidents"].insert(0, row)
        audit(state, "Incident created", ident, analyst)
        return row

    return store.update(request.state.token, mutate)


@app.patch("/api/incidents/{incident_id}")
def update_incident(
    request: Request, incident_id: Annotated[str, Param(max_length=20)], body: ChangeIncident
):
    def mutate(state):
        row = _incident(state, incident_id)
        if row["status"] == "Closed":
            raise HTTPException(409, "Closed incidents are read-only.")
        changes = []
        if body.analyst:
            row["assignee"] = _analyst(body.analyst)
            changes.append("Assigned analyst updated")
        if body.note:
            if len(row["notes"]) >= 12:
                raise HTTPException(409, "An incident supports up to 12 investigation notes.")
            row["notes"].append({"time": now(), "text": body.note, "actor": row["assignee"]})
            changes.append("Investigation note added")
        if body.resolution:
            row["resolution"] = body.resolution
            changes.append("Resolution summary updated")
        if body.checklist is not None:
            if not set(body.checklist).issubset(CHECKLIST):
                raise HTTPException(422, "Select only listed investigation steps.")
            row["checklist"] = [step for step in CHECKLIST if step in body.checklist]
            changes.append("Checklist updated")
        if body.status and body.status != row["status"]:
            if STATUSES.index(body.status) != STATUSES.index(row["status"]) + 1:
                raise HTTPException(409, "Move the incident through each lifecycle stage in order.")
            if body.status == "Resolved" and not row["resolution"]:
                raise HTTPException(
                    422, "Record a resolution summary before resolving this incident."
                )
            if body.status == "Closed" and not body.confirm:
                raise HTTPException(409, "Confirm closure before locking this incident.")
            row["status"] = body.status
            if body.status == "Acknowledged":
                row["first_response"] = now()
            changes.append(f"Status changed to {body.status}")
        if changes:
            row["updated"] = now()
            action = ". ".join(changes)
            row["timeline"].append(
                {"time": row["updated"], "action": action, "actor": row["assignee"]}
            )
            del row["timeline"][:-40]
            audit(state, action, incident_id, row["assignee"])
        return row

    return store.update(request.state.token, mutate)


@app.get("/api/incidents/{incident_id}/evidence")
def evidence(request: Request, incident_id: Annotated[str, Param(max_length=20)]):
    state = read(request)
    incident = _incident(state, incident_id)
    events = base_events(state["position"])
    trigger_ids = set(incident["alert"]["event_ids"])
    keys = {row["correlation"] for row in events if row["id"] in trigger_ids}
    timeline = [row for row in events if row["id"] in trigger_ids or row["correlation"] in keys][
        :50
    ]
    related_ids = {row["id"] for row in timeline}
    alerts = [a for a in active_alerts(state) if related_ids.intersection(a["event_ids"])]
    if incident["alert"]["id"] not in {a["id"] for a in alerts}:
        alerts.append(incident["alert"])
    return {
        "incident": incident,
        "events": timeline,
        "alerts": alerts,
        "checklist": CHECKLIST,
        "rule": asdict(RULE_BY_ID[incident["alert"]["rule_id"]]),
    }


@app.patch("/api/rules/{rule_id}")
def update_rule(request: Request, rule_id: Annotated[str, Param(max_length=40)], body: RuleChange):
    if rule_id not in RULE_BY_ID:
        raise HTTPException(404, "Select a listed detection rule.")
    if rule_id == "ssh-guessing" and body.threshold < 2:
        raise HTTPException(422, "The SSH rule requires at least two failures.")

    def mutate(state):
        state["rules"][rule_id] = [body.threshold, body.window, body.enabled]
        audit(state, "Detection rule changed", RULE_BY_ID[rule_id].name)
        return {"updated": rule_id}

    return store.update(request.state.token, mutate)


@app.post("/api/rules/reset")
def reset_rules(request: Request, _body: Confirm):
    def mutate(state):
        state["rules"].clear()
        audit(state, "Detection rules restored", "Default rule settings")
        return {"reset": True}

    return store.update(request.state.token, mutate)


@app.post("/api/reset")
def reset_workspace(request: Request, _body: Confirm):
    def mutate(state):
        state.clear()
        state.update(initial_state())
        audit(state, "Demo workspace reset", "Synthetic baseline")
        return {"reset": True}

    return store.update(request.state.token, mutate)


@app.post("/api/queries")
def save_query(request: Request, body: SavedQuery):
    def mutate(state):
        if any(row["name"].casefold() == body.name.casefold() for row in state["queries"]):
            raise HTTPException(409, "Use a unique saved-query name.")
        if len(state["queries"]) >= 12:
            raise HTTPException(409, "The workspace supports up to 12 saved queries.")
        row = {"name": body.name, "filters": body.filters.model_dump(mode="json")}
        state["queries"].append(row)
        audit(state, "Query saved", body.name)
        return row

    return store.update(request.state.token, mutate)


@app.get("/api/report-types")
def report_types():
    return {
        "types": [
            {"id": k, "title": v, "sections": SECTIONS_BY_KIND[k]} for k, v in REPORTS.items()
        ],
        "sections": SECTIONS,
    }


def _report(state, body):
    try:
        return build(body, full_view(state, body.filters))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@app.post("/api/reports/preview")
def report_preview(request: Request, body: ReportRequest):
    report = _report(read(request), body)
    report["sections"] = [
        {**entry, "total_rows": len(entry["rows"]), "rows": entry["rows"][:6]}
        for entry in report["sections"]
    ]
    return report


@app.post("/api/reports/download")
def report_download(request: Request, body: ReportRequest):
    def reserve(state):
        stamp = time()
        if stamp - state["last_report"] < 3:
            raise HTTPException(
                429, "Wait three seconds between report downloads.", headers={"Retry-After": "3"}
            )
        state["last_report"] = stamp
        return state

    state = store.update(request.state.token, reserve)
    report = _report(state, body)
    try:
        data, mime, filename = render(report, body.format)
    except RuntimeError as error:
        raise HTTPException(429, str(error)) from error
    except ValueError as error:
        raise HTTPException(422, str(error)) from error

    def record(state):
        audit(state, "Report exported", f"{REPORTS[body.kind]} ({body.format.upper()})")

    store.update(request.state.token, record)
    return Response(
        data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


if (ROOT / "assets").exists():
    app.mount("/assets", StaticFiles(directory=ROOT / "assets"), name="assets")


@app.get("/mark.svg", include_in_schema=False)
def mark():
    source = ROOT / "mark.svg"
    if not source.exists():
        source = ROOT.parent / "public" / "mark.svg"
    return FileResponse(source, media_type="image/svg+xml")


@app.get("/", include_in_schema=False)
def index():
    if not (ROOT / "index.html").exists():
        return JSONResponse(
            {"detail": "Build the browser app or start the Vite development server."},
            status_code=503,
        )
    return FileResponse(ROOT / "index.html")
