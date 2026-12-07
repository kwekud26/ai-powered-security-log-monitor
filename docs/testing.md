# Verification and performance

## Reproduce the checks

From an activated virtual environment at the repository root, install the CLI and web development dependencies.

```console
python -m pip install -r requirements.txt -r requirements-dev.txt -r requirements-web-dev.txt
python -m pytest -q --cov=monitor --cov=sentinelwatch --cov-branch --cov-report=term
ruff check sentinelwatch tests/test_workspace.py
ruff format --check sentinelwatch tests/test_workspace.py
python -m bandit -r monitor.py sentinelwatch
python -m pip_audit --strict
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend run build
npm --prefix frontend run test
npm --prefix frontend audit --audit-level=high
```

For browser tests, run `python -m sentinelwatch` with `PORT=18731` and `SENTINELWATCH_PUBLIC_DEMO=1`. Run `npm --prefix frontend run test:e2e` in a second shell. The local suite uses Chrome. GitHub Actions installs Chromium. Set `SENTINELWATCH_CAPTURE=1` for the visual capture and look under `frontend/test-results/visual`.

## Local verification

| Check | Observed result |
| --- | --- |
| Python on Windows, 3.14.2 | 23 tests passed, including nine preserved SSH tests. Branch-aware aggregate coverage was 91% across the CLI and `sentinelwatch` package according to coverage.py. |
| Frontend on Node 24 | Production build and type check passed. All three Vitest tests passed. |
| Browser workflows | Chrome verified navigation across sixteen destinations, end-to-end guide completion, replay, event search, alert acknowledgement, incident state and notes, rule changes, and independent sessions. |
| Exports | Chrome downloaded PDF, Word, CSV, and JSON from the report builder and a selected-event JSON from Log Explorer. Python tests parse each report type and format. Microsoft Word opened and exported the sample DOCX, and all five pages in each sample were visually reviewed. |
| Responsive and accessibility checks | All ten Playwright checks passed with visual capture enabled. Chrome checked overview layout at 320, 390, 768, 1024, 1280, 1440, and 1920 px. The automated axe sweep covered all sixteen desktop pages and the 320 px overview. Browser capture produced 48 screenshots across desktop, tablet, and mobile. |
| Static and dependency checks | Ruff, Bandit, pip dependency checks, pip-audit and npm audit passed locally. |
| Secret checks | Gitleaks scanned existing history and staged feature files. Download samples use fictional records. |
| Local container | Docker Compose ran the app as UID 10001. The health endpoint returned version 1.0.0 and confirmed the public synthetic mode. Trivy reported zero fixable high or critical vulnerabilities and zero secret matches after the Debian update and removal of runtime build tooling. |

The automated accessibility checks cover the tested states. A manual screen-reader walkthrough, Safari testing, and concurrency benchmarking remain outside this verification. On small screens, dense event and evidence tables scroll inside their panels. Sample browser screenshots are linked in the [README](../README.md).

## Hosted verification

Nine functional Playwright tests passed against the [public Render demo](https://sentinelwatch-demo.onrender.com/) in fresh, signed-out desktop Chrome contexts with mobile viewport checks. The suite covered all sixteen destinations, the guide, replay, event search, alert triage, incident updates, rule changes, session isolation, and PDF, Word, CSV, and JSON downloads. The optional screenshot-capture test was skipped for this run. The public health endpoint reported version 1.0.0 with synthetic mode active.

## Measured performance

Measurements were taken December 7, 2026, on a Windows workstation with Python 3.14.2, Node 24.13, Chrome, and the 240-event synthetic baseline in one process. The API timings include a loopback HTTP request and response after establishing the session. Report timings cover in-process rendering after the report model was assembled. These are single-client local measurements.

| Operation | Runs | Median | p95 |
| --- | ---: | ---: | ---: |
| Workspace GET, 240 events and 10 alerts | 40 | 21.9 ms | 29.8 ms |
| Comprehensive PDF rendering | 8 | 170.4 ms | — |
| Comprehensive Word rendering | 8 | 309.1 ms | — |

The sample PDF is 22,871 bytes. The sample Word report is 49,564 bytes. Vite reported a production JavaScript bundle of roughly 298 kB before compression and 90 kB gzip, excluding fonts and CSS. Hosted cold-start latency and concurrent traffic have yet to be measured.
