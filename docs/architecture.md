# Architecture and API

```mermaid
flowchart LR
    UI[React workspace] -->|same-origin JSON| API[FastAPI]
    API --> STORE[Bounded SQLite session store]
    API --> DATA[Synthetic event replay]
    DATA --> ENGINE[Original SSH analyzer and new deterministic rules]
    ENGINE --> VIEW[Filtered operational read model]
    VIEW --> API
    VIEW --> DOCS[In-memory PDF Word CSV JSON]
    LEGACY[Original SSH CLI] --> ENGINE
    LEGACY -. Optional aggregate-only narration .-> AI[OpenAI Responses API]
```

The frontend uses a hash route and a common workspace query to keep global filters consistent. Replay posts a bounded tick to the same-origin API. The server derives alerts and charts from the same event records. Incident records keep their source-alert snapshots. Evidence links use event IDs and recorded correlation keys.

## API

The running app exposes its [OpenAPI schema](http://127.0.0.1:8000/api/openapi.json). Reads use the browser session cookie. Mutations accept JSON and apply origin checks. Reports reuse the same filter model as the dashboard.

The [public demo](https://sentinelwatch-demo.onrender.com/) uses the same routes over HTTPS. The [hosted health endpoint](https://sentinelwatch-demo.onrender.com/api/health) reports its version and synthetic-data mode.

| Route | Purpose |
| --- | --- |
| GET /api/health | Version and public/synthetic mode |
| GET /api/workspace | Filtered summary, incident and detection data, paginated event rows |
| POST /api/replay | Start, pause, resume, stop, speed and tick |
| POST /api/alerts/{id}/acknowledge | Record alert acknowledgement |
| POST /api/incidents | Open a case from a visible alert |
| PATCH /api/incidents/{id} | Assign analyst, record notes, and advance lifecycle |
| GET /api/incidents/{id}/evidence | Related synthetic records and rule context |
| PATCH /api/rules/{id} | Allowlisted threshold, window and enablement |
| POST /api/rules/reset | Restore default rules with confirmation |
| POST /api/queries | Save a named set of structured filters |
| GET /api/report-types | Report menus and section catalog |
| POST /api/reports/preview | Scoped report preview |
| POST /api/reports/download | In-memory file response |
| POST /api/reset | Restore this browser’s demo workspace |

Session state is short-lived and process-local. This deployment does not offer durable audit retention, distributed session storage, or access control appropriate for real security logs.
