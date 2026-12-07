# Detection rules

| Rule | Evidence | Default | Mapping |
| --- | --- | --- | --- |
| Repeated SSH password failures | Host, account and source share a failure window. A matching accepted login raises severity. | 5 / 120 s | [T1110.001](https://attack.mitre.org/techniques/T1110/001/) |
| Multi-account authentication failures | One source attempts distinct fictional accounts at the identity gateway. | 4 / 120 s | [T1110.003](https://attack.mitre.org/techniques/T1110/003/) context |
| Unusual privileged sign-in | The fixture marks a privileged sign-in outside the approved schedule. | 1 / 300 s | [T1078](https://attack.mitre.org/techniques/T1078/) context |
| Unexpected cloud role changes | Unapproved role grants share source and cloud system. | 2 / 180 s | [T1098.003](https://attack.mitre.org/techniques/T1098/003/) |
| Repeated sensitive API denials | Authorization denials share a source and API system. | 4 / 180 s | Unmapped |
| Restricted outbound transfer | The fictional transfer is marked restricted and at least 20 MiB. | 1 / 300 s | Unmapped |
| Synthetic indicator matched | Exact offline match against a reserved IP, example domain or fixture hash. | 1 / 300 s | Unmapped |

The SSH rule calls the original monitor. The other rules use allowlisted event attributes and bounded time windows. Threshold and window changes apply to the browser session and the matching synthetic evidence is visible. Alerts include investigation guidance without claiming compromise. The app does not execute detection code supplied by users.
