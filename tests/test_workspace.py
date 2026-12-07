from io import BytesIO
from ipaddress import ip_address

import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfReader

from sentinelwatch import api
from sentinelwatch.domain import EVENTS, INITIAL_EVENTS, detect, rule_profile
from sentinelwatch.reports import REPORTS, ReportRequest, build, csv_literal, render
from sentinelwatch.workspace import Query, full_view, initial_state


def test_synthetic_addresses_and_preserved_ssh_threshold_followup():
    assert len(EVENTS) == 540
    assert len({e.id for e in EVENTS}) == len(EVENTS)
    assert all(e.host.endswith(".example") for e in EVENTS)
    assert all(ip_address(v).is_private for e in EVENTS for v in (e.ip, e.destination))
    profile = rule_profile({})
    early = [a for a in detect(81, profile) if a["rule_id"] == "ssh-guessing"]
    later = [a for a in detect(INITIAL_EVENTS, profile) if a["rule_id"] == "ssh-guessing"]
    assert early[0]["severity"] == "Medium"
    assert later[0]["severity"] == "High"
    assert early[0]["id"] == later[0]["id"]
    assert len(later[0]["event_ids"]) == 7
    assert not detect(10, profile)


def test_filtered_view_and_rule_evidence():
    state = initial_state()
    critical = full_view(state, Query(severity="Critical"))
    assert critical["numbers"]["critical"] == 1
    assert all(a["severity"] == "Critical" for a in critical["alerts"])
    assert critical["incidents"][0]["status"] == "Investigating"
    identity = full_view(state, Query(environment="identity", minutes=90))
    assert set(e["category"] for e in identity["events"]) <= {"Authentication", "Linux", "Windows"}
    assert identity["numbers"]["events"] < INITIAL_EVENTS
    ssh = full_view(state, Query(search="SSH password"))
    assert ssh["events"]
    assert all("SSH password" in event["action"] for event in ssh["events"])
    assert full_view(state, Query(search="this does not occur"))["numbers"]["events"] == 0


def test_public_safeguards_validation_and_session_isolation(monkeypatch):
    monkeypatch.setattr(api, "PUBLIC", True)
    with (
        TestClient(api.app, base_url="https://testserver") as a,
        TestClient(api.app, base_url="https://testserver") as b,
    ):
        health = a.get("/api/health")
        assert health.json()["public_demo"] is True
        first = a.get("/api/workspace")
        cookie = first.headers["set-cookie"].lower()
        assert all(flag in cookie for flag in ("secure", "httponly", "samesite=strict"))
        assert first.headers["cache-control"] == "no-store"
        assert "frame-ancestors 'none'" in first.headers["content-security-policy"]
        other = b.get("/api/workspace")
        assert a.cookies[api.COOKIE] != b.cookies[api.COOKIE]
        before = first.json()["numbers"]["alerts"]
        reply = a.patch(
            "/api/rules/ssh-guessing",
            json={
                "threshold": 12,
                "window": 120,
                "enabled": False,
            },
        )
        assert reply.is_success
        assert a.get("/api/workspace").json()["numbers"]["alerts"] < before
        assert (
            other.json()["numbers"]["alerts"] == b.get("/api/workspace").json()["numbers"]["alerts"]
        )
        assert a.post("/api/rules/reset", json={"confirm": False}).status_code == 422
        assert a.post("/api/rules/reset", json={"confirm": True}).is_success
        assert (
            a.post(
                "/api/reset",
                json={"confirm": True},
                headers={
                    "Origin": "https://other.example",
                },
            ).status_code
            == 403
        )
        assert a.post("/api/reset", content="test").status_code == 415
        assert a.post("/api/reports/preview", json={"title": "x" * 16384}).status_code == 413
        assert a.get("/api/workspace?sort=arbitrary").status_code == 422
        assert a.post("/api/upload", json={"file": "untrusted"}).status_code == 404
        assert a.post("/api/rules/ssh-guessing", json={"code": "untrusted"}).status_code == 405


def test_replay_pause_resume_and_saved_query():
    with TestClient(api.app) as c:
        assert c.get("/api/workspace").json()["replay"]["position"] == INITIAL_EVENTS
        assert c.post("/api/replay", json={"action": "speed", "speed": 12}).json()["speed"] == 12
        c.post("/api/replay", json={"action": "start", "speed": 12})
        running = c.post("/api/replay", json={"action": "tick", "speed": 12}).json()
        assert running["position"] == INITIAL_EVENTS + 12
        c.post("/api/replay", json={"action": "pause"})
        assert (
            c.post("/api/replay", json={"action": "tick"}).json()["position"] == running["position"]
        )
        assert c.post("/api/replay", json={"action": "resume"}).json()["state"] == "Running"
        assert c.post("/api/replay", json={"action": "stop"}).json()["state"] == "Stopped"
        saved = {"name": "SSH review", "filters": {"source": "Linux auth"}}
        assert c.post("/api/queries", json=saved).is_success
        assert c.post("/api/queries", json=saved).status_code == 409
        assert c.get("/api/workspace").json()["queries"][0]["name"] == "SSH review"


def test_incident_lifecycle_requires_evidence_and_confirmation():
    with TestClient(api.app) as c:
        view = c.get("/api/workspace").json()
        linked = {item["alert"]["id"] for item in view["incidents"]}
        alert = next(item for item in view["alerts"] if item["id"] not in linked)
        route = f"/api/alerts/{alert['id']}/acknowledge"
        assert c.post(route, json={}).is_success
        payload = {"alert_id": alert["id"], "analyst": view["analysts"][1]}
        case = c.post("/api/incidents", json=payload)
        assert case.status_code == 201
        path = f"/api/incidents/{case.json()['id']}"
        assert c.post("/api/incidents", json=payload).status_code == 409
        assert c.patch(path, json={"status": "Resolved"}).status_code == 409
        for stage in ("Acknowledged", "Investigating", "Contained"):
            assert c.patch(path, json={"status": stage}).is_success
        assert c.patch(path, json={"status": "Resolved"}).status_code == 422
        change = c.patch(
            path, json={"status": "Resolved", "resolution": "Fictional owner verified."}
        )
        assert change.json()["status"] == "Resolved"
        assert c.patch(path, json={"status": "Closed"}).status_code == 409
        assert c.patch(path, json={"status": "Closed", "confirm": True}).is_success
        assert c.patch(path, json={"note": "Cannot change closed case"}).status_code == 409
        evidence = c.get(path + "/evidence").json()
        assert set(alert["event_ids"]) <= {e["id"] for e in evidence["events"]}
        assert evidence["incident"]["resolution"] == "Fictional owner verified."
        assert c.get("/api/incidents/unknown/evidence").status_code == 404


@pytest.mark.parametrize("kind", list(REPORTS))
def test_report_type_content_and_all_formats(kind):
    view = full_view(initial_state(), Query())
    report = build(ReportRequest(kind=kind, organization="Fictional & <research>"), view)
    pdf, _, _ = render(report, "pdf")
    word, _, _ = render(report, "docx")
    assert REPORTS[kind] in " ".join(PdfReader(BytesIO(pdf)).pages[0].extract_text().split())
    assert Document(BytesIO(word)).core_properties.title == REPORTS[kind]
    assert render(report, "csv")[0].startswith(b"\xef\xbb\xbf")
    assert render(report, "json")[0].startswith(b"{")


def test_report_api_selected_event_privacy_and_throttle():
    with TestClient(api.app) as c:
        event = c.get("/api/workspace").json()["events"][0]["id"]
        body = {
            "kind": "events",
            "format": "json",
            "sections": ["Metrics", "Events"],
            "selected_ids": [event],
            "organization": "Synthetic",
        }
        preview = c.post("/api/reports/preview", json=body)
        assert preview.json()["sections"][0]["rows"][0] == ["Events analyzed", 1]
        assert preview.json()["sections"][1]["total_rows"] == 1
        response = c.post("/api/reports/download", json=body)
        assert response.headers["content-type"] == "application/json"
        assert response.json()["sections"][1]["rows"][0][0] == event
        assert response.headers["content-disposition"].endswith('sentinelwatch-events.json"')
        assert c.post("/api/reports/download", json=body).status_code == 429
        assert (
            c.post(
                "/api/reports/preview", json={**body, "selected_ids": ["unavailable"]}
            ).status_code
            == 422
        )
    assert csv_literal("  =2+2").startswith("'")
    assert csv_literal(-3) == -3
