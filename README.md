# SentinelWatch
## Enterprise Security Operations & Threat Intelligence Platform

SentinelWatch is a synthetic SOC workspace for practicing alert triage, following evidence into an incident, and reporting what the evidence supports. This educational portfolio project uses fictional telemetry and simulated detections.

[![Launch Live Demo](https://img.shields.io/badge/Launch%20Live%20Demo-SentinelWatch-16749e?style=for-the-badge)](https://sentinelwatch-demo.onrender.com/)

![SentinelWatch Executive Overview with synthetic event volume, threat severity, and source health](docs/screenshots/desktop-overview.png)

## Live demo

Open [SentinelWatch in your browser](https://sentinelwatch-demo.onrender.com/). You can follow the guided demo, replay fictional events, investigate a case, and download reports without an account, an API key, or software installation. Use fictional names and notes during the exercise.

Render Free spins down after 15 minutes without inbound traffic. The first visit after idle can show a loading page for about a minute. For a scheduled demonstration, open the site before the call and wait for **Executive Overview** to appear. [Render Free limits](https://render.com/docs/free#spinning-down-on-idle)

Follow the [five-minute demonstration](#five-minute-demonstration) below, or select **Guided demo** in the app to get started.

## Run locally

**Docker.** Install Docker with Compose, then run from the repository root.

```console
docker compose up --build
```

Open [SentinelWatch on localhost](http://127.0.0.1:8000). Stop it with Ctrl+C or `docker compose down`.

**Windows.** Install Python 3.11 or later with its launcher and Node.js 24 LTS. Double-click [Start-SentinelWatch.cmd](Start-SentinelWatch.cmd), wait for the first build, and open the displayed URL. The startup script installs project dependencies on first run.

**Manual.** Create a virtual environment with `python -m venv .venv`. Activate it with `.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS and Linux. Run the following from the repository root.

```console
python -m pip install -r requirements-web.txt
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend run build
python -m sentinelwatch
```

## Five-minute demonstration

1. Open **Executive Overview** and select **Guided demo**. The guide moves through nine stops in the real workspace.
2. Start replay in **Live Event Monitor**, then pause it. Open **Log Explorer**, search for `SSH password`, and inspect an event’s raw log and structured data.
3. In **Threat Detection**, open and acknowledge an alert. Assign an analyst, create a case, and review its evidence in **Investigation Workspace**.
4. In **Detection Rules**, change a threshold or disable a rule and review the resulting matches and ATT&CK coverage. Review findings in **Security Analytics**.
5. In **Reports**, preview a scoped report and download it as PDF, Word, CSV, or JSON. **Settings** can reset your session before the next demonstration.

The scenario contains 540 synthetic events across eight source types. A fresh session exposes the first 240 events. Use **Workspace scope** to switch between the enterprise, identity, and cloud views.

## Workspace

| Area | Sections |
| --- | --- |
| Overview and monitoring | Executive Overview, SOC Command Center, Live Event Monitor, Log Explorer |
| Detection and response | Threat Detection, Incident Management, Investigation Workspace, Detection Rules |
| Intelligence and reporting | MITRE ATT&CK, Threat Intelligence, Security Analytics, Reports |
| Administration | Audit Trail, Data Sources, Settings, Help & Documentation |

[Mobile overview](docs/screenshots/mobile-overview.png) · [Investigation workspace](docs/screenshots/desktop-investigate.png) · [Reports](docs/screenshots/desktop-reports.png) · [Tablet analytics](docs/screenshots/tablet-analytics.png)

[Sample comprehensive PDF](docs/reports/sentinelwatch-comprehensive.pdf) · [Sample comprehensive Word report](docs/reports/sentinelwatch-comprehensive.docx) · [Reporting guide](docs/reporting.md)

## Architecture

```mermaid
flowchart LR
    UI[React and TypeScript] --> API[FastAPI]
    API --> Session[Expiring in-memory SQLite sessions]
    API --> Replay[Synthetic event replay]
    Replay --> Rules[SSH correlation and detection rules]
    Rules --> Results[Scoped events, alerts and cases]
    Results --> UI
    Results --> Reports[PDF, Word, CSV and JSON]
```

The existing OpenSSH batch monitor remains available. Install `requirements.txt` and run `python monitor.py --offline` to reproduce the original alerts and report. Optional AI narration is CLI-only, requires an explicit `--ai-model` and an `OPENAI_API_KEY` in your environment, and sends aggregate counts with response storage disabled. The web demo requires no API keys.

[Architecture and API](docs/architecture.md) · [Detection rules](docs/detections.md) · [Design and acknowledgments](docs/design.md) · [Testing](docs/testing.md) · [Deployment](docs/deployment.md)

## Security and project status

The web application accepts no log uploads. Sessions use isolated, expiring in-memory state. Alerts are deterministic rule matches, and findings need human corroboration. There is no live telemetry collection, enterprise authentication, durable audit or case retention, or certification for production use. See the [security policy and threat model](SECURITY.md) for the trust boundary and resource limits.

The [deployment guide](docs/deployment.md) covers the public service, Render Free limits, and how to verify a new deployment.

[Changelog](CHANGELOG.md) · [Contribution and license information](CONTRIBUTING.md) · [Security CI](.github/workflows/security-ci.yml)
