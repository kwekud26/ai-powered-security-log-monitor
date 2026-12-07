# Security policy

SentinelWatch is an educational SOC workspace using fictional telemetry. Review findings as leads. The web app has no real response, arbitrary uploads, external integrations, or network probing. Use the preserved CLI only with explicitly authorized local telemetry.

Report vulnerabilities privately using GitHub’s private vulnerability reporting if available. Include the affected version, impact, and a concise description. Keep secrets, customer information, and real logs out of reports.

## Boundaries

- SQLite holds isolated, expiring browser sessions. The database uses hashed session tokens, parameterized queries, and atomic updates. Signed-out users receive isolated anonymous workspaces.
- Writes require bounded JSON, validate fields, apply same-origin checks, and enforce per-session limits. The hosted profile uses Secure, HttpOnly, SameSite cookies. Its application policy denies browser embedding and restricts asset origins.
- Reports are rendered in memory, have size and concurrency limits, and use allowlisted filenames. CSV output guards formula prefixes. Case notes remain in the current session and may be included in reports. Use fictional text.
- The original optional AI narration remains CLI-only and requires explicit opt-in. Its input is aggregate counts and rule settings. The bundled web deployment needs no AI keys.
- Short-lived, single-process demo storage, fixture-only coverage, and limited audit retention are deliberate demo constraints. The application is not a production SIEM.
