# SentinelWatch design and implementation plan

The repository baseline was main at b3d0880. All nine SSH unit tests passed. The bundled file produced one high and one medium alert. The existing parser, inclusive correlation window, accepted-login escalation, and opt-in aggregate AI narration remain available through the CLI.

React, TypeScript and Vite provide the shell. FastAPI serves the browser and API from one origin. SQLite stores bounded, expiring demo sessions, and the existing SSH detector runs against the same synthetic event stream as the new rules. ReportLab and python-docx produce in-memory artifacts. The initial phases cover the shared shell and typed API, then playback, detection and triage, investigations, analytics and reports, and release verification.

## Visual system

Slate navy #0b1220 frames the workspace. The sidebar is #0d1727, panels are #121e31, and dividers are #26374f. Cyan #53c8f5 identifies controls and event volume. Mint #5cd9b9 identifies healthy data sources. Severity always has a text label. An original signal mark and slate-blue scale distinguish SentinelWatch from QuantumShield’s research interface.

Inter is the main face. Monospace applies to timestamps, addresses, hashes and identifiers. The dashboard aligns a wide time-series panel with a narrower severity panel, then pairs the operations queue with data-source coverage. Use a 4px spacing scale and narrow borders. Native controls, visible focus, keyboard navigation, reduced-motion behavior and chart tables support different workflows.

## Reviewed resources

- [Anthropic Frontend Design](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/frontend-design), Apache-2.0, installed project-locally after reviewing the instructions and license.
- [Microsoft Building Accessible UI](https://github.com/microsoft/a11y-llm-eval/tree/ebc49d67943694396ff9abc860725f0675dd6764/config/skills/building-accessible-ui), MIT, installed project-locally for semantics, focus, contrast, and testing.
- [Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE), ISC with MIT notices for inherited Feather icons. [Inter](https://github.com/rsms/inter/blob/master/LICENSE.txt), SIL OFL 1.1, bundled with Fontsource.
- Reviewed UI UX Pro Max, Vercel Agent Skills, shadcn/ui, Radix, Tremor, TanStack Table, Apache ECharts, Carbon, Elastic UI, and Fluent UI. Native controls and lightweight charts fit the bounded dataset and avoid parallel component systems.
