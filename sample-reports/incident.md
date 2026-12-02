# SSH Authentication Incident Report

- Parsed events: 17
- Unparsed lines: 1
- Rule: 5 failures within 120 seconds
- Alerts: 2

ATT&CK mapping: [T1110.001 Password Guessing](https://attack.mitre.org/techniques/T1110/001/).

## SSH-0001 — High

- Principal: `svc-deploy` on `edge-bastion.lab.example`
- Source: `203.0.113.44`
- First failure: 2026-11-18T09:01:05+00:00
- Threshold reached: 2026-11-18T09:01:45+00:00
- Peak failures in window: 6
- Correlated login: 2026-11-18T09:02:00+00:00 (password)

## SSH-0002 — Medium

- Principal: `archive` on `ops-bastion.lab.example`
- Source: `2001:db8::81`
- First failure: 2026-11-18T09:03:08+00:00
- Threshold reached: 2026-11-18T09:03:48+00:00
- Peak failures in window: 5

## Analyst triage

Confirm the login with the account owner and correlate identity, endpoint and network telemetry. Review approved access paths and preserve relevant evidence. A threshold match alone establishes suspicious activity for investigation.
