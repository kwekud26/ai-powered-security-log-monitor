# AI-Powered Security Log Monitor

A batch detection and incident reporting tool for OpenSSH authentication telemetry. It correlates password failures using a sliding window and gives analysts a JSON alert feed and a Markdown triage report.

```mermaid
flowchart LR
    A[Synthetic SSH log] --> B[Regex parser and UTC normalization]
    B --> C[Per host, user and source failure windows]
    C --> D[ATT&CK mapped JSON alerts]
    C --> E[Local Markdown report]
    C -. Explicit opt-in, aggregate metrics .-> F[OpenAI Responses API]
    F -. Draft for analyst review .-> E
```

## Run locally

The demo uses Python 3.14 and bundled synthetic data. Run these commands from this repository in PowerShell.

```powershell
python -m venv .venv
$python = ".venv/Scripts/python.exe"
& $python -m pip install --upgrade pip==26.3
& $python -m pip install -r requirements.txt -r requirements-dev.txt
& $python monitor.py --offline
```

On Linux or macOS, use `.venv/bin/python` for the commands below.

## Verify and reproduce

```powershell
& $python -m pip check
& $python -m unittest discover -s tests -v
& $python -m bandit -r monitor.py tests
& $python -m pip_audit --strict
```

The dependency audit queries public vulnerability advisories for the packages installed in the environment. GitHub Actions runs the same checks, compares generated reports with the checked-in samples, and archives passing synthetic reports as workflow artifacts. See [security CI](.github/workflows/security-ci.yml).

## How detection works

- The parser accepts ISO 8601 timestamps with a UTC offset and SSH password or public-key results. It validates IP addresses and ports, normalizes IPv4-mapped IPv6, and counts unsupported lines for data-quality review.
- Events are sorted before correlation. The rule tracks failures by host, username and source IP. Its default is five failures in an inclusive 120-second window. An alert opens on each threshold crossing.
- A later successful login for the same tuple raises severity while the failure threshold still holds. Analysts should verify whether the login was expected. The alert maps repeated guesses to [MITRE ATT&CK T1110.001](https://attack.mitre.org/techniques/T1110/001/).
- Scope covers batch files with offsets. Legacy syslog timestamps, distributed attempts that split a tuple, and detection across multiple hosts require different correlation or parsing.

## Reports and optional narration

The fixture contains 18 lines including an unrelated pre-authentication event. The default run writes under `output/` and yields one high and one medium alert. Browse the reviewed [JSON alerts](sample-reports/alerts.json) and [incident report](sample-reports/incident.md).

Use `--input`, `--output`, `--threshold` and `--window` to tune your run. Offline reporting is the default. To request AI narration, set `OPENAI_API_KEY` through an environment or secret manager, then pass `--ai-model` with an approved model identifier. The Responses API receives only counts and rule settings with `store=False`. An unavailable API leaves the local incident report usable. Review any model-generated text before use. [OpenAI Responses API reference](https://developers.openai.com/api/reference/python/resources/responses/methods/create)

## Development disclosure

OpenAI Codex assisted with implementation, documentation, and test development. Verification used synthetic data and local test doubles. The optional runtime narration path was verified with a mocked API client.
