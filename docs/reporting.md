# Reporting

Open Reports from the sidebar or use a shortcut from the executive or investigation workspace. Choose one of eight report types, the format, optional fictional title and organization, and report sections. Preview the selection before generating the document. The builder uses the current filters and case data.

| Type | Intended use |
| --- | --- |
| Executive Security Summary | Metrics, priorities and management context |
| SOC Operations Report | Activity, detections and source health |
| Incident Investigation Report | Incident status, evidence, notes and recommendations |
| Threat Detection Report | Rule matches, severities and evidence |
| Authentication Security Report | Authentication counts and detections |
| MITRE ATT&CK Coverage Report | Implemented, observed and uncovered techniques |
| Security Event Analysis | Filtered event records and source context |
| Comprehensive Security Assessment | Combined operational and investigation evidence |

PDF is selected by default. Word provides the editable document. CSV and JSON exports provide structured data. Long documents show selected excerpts from long tables and label the row limit. Data exports retain the selected rows. The Log Explorer can export selected event IDs without changing the report workspace.

Files are generated in memory and restricted to 2 MiB. The public process serializes report generation and applies a short interval between downloads. The PDF typeface has limited Unicode support. Use Word or UTF-8 data formats when broader glyph coverage is needed.

Sample reports use the synthetic baseline. [PDF](reports/sentinelwatch-comprehensive.pdf) · [Word](reports/sentinelwatch-comprehensive.docx)
