
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from monitor import ai_note, analyze, main, markdown, parse_line


def log(second, outcome="Failed", method="password", account="ops", ip="192.0.2.42"):
    return (f"2026-11-01T00:00:{second:02}Z host.example sshd[42]: {outcome} {method} "
            f"for {account} from {ip} port 50000 ssh2")


class MonitorTests(unittest.TestCase):
    def test_ipv6_normalizes_and_validates(self):
        self.assertEqual(parse_line(log(1, ip="::ffff:c000:22a")).ip, "192.0.2.42")
        self.assertIsNone(parse_line(log(1, ip="300.0.0.1")))
        self.assertIsNone(parse_line(log(1).replace("50000", "65536")))

    def test_inclusive_boundary_and_out_of_order_input(self):
        result = analyze([log(10), log(0), "unrelated"], 2, 10)
        self.assertEqual(len(result["alerts"]), 1)
        self.assertEqual(result["unparsed_lines"], 1)
        self.assertEqual(result["alerts"][0]["mitre_attack"]["id"], "T1110.001")

    def test_expired_attempt_and_public_key_failure(self):
        result = analyze([log(0), log(9, method="publickey"), log(11)], 2, 10)
        self.assertEqual(result["alerts"], [])

    def test_different_principals_and_sources_do_not_merge(self):
        result = analyze([log(0), log(1, account="backup"), log(2, ip="192.0.2.1")], 2, 10)
        self.assertFalse(result["alerts"])

    def test_one_alert_per_threshold_crossing_and_success_upgrade(self):
        result = analyze([log(0), log(1), log(2), log(3, "Accepted"), log(20), log(21)], 2, 10)
        self.assertEqual([alert["severity"] for alert in result["alerts"]], ["high", "medium"])
        self.assertEqual(result["alerts"][0]["peak_failures_in_window"], 3)
        self.assertIn("Correlated login", markdown(result))

    def test_late_success_does_not_upgrade(self):
        report = analyze([log(0), log(1), log(11, "Accepted")], 2, 10)
        self.assertEqual(report["alerts"][0]["severity"], "medium")

    def test_minimized_ai_payload_and_literal_markdown(self):
        client = Mock()
        client.responses.create.return_value.output_text = " <a>draft</a> "
        report = analyze([log(0), log(1)], 2)
        note = ai_note(report, "unit-test-model", client)
        request = client.responses.create.call_args.kwargs
        self.assertIs(request["store"], False)
        for private in ("192.0.2.42", "host.example", "ops"):
            self.assertNotIn(private, request["input"])
        self.assertIn("    <a>draft</a>", markdown(report, note))

    def test_offline_cli_never_constructs_openai_client(self):
        with TemporaryDirectory() as directory, patch("openai.OpenAI") as client:
            self.assertEqual(main(["--offline", "--output", directory]), 0)
            self.assertTrue((Path(directory) / "alerts.json").is_file())
            self.assertTrue((Path(directory) / "incident.md").is_file())
            client.assert_not_called()

    def test_ai_api_error_keeps_local_reports(self):
        from openai import OpenAIError

        with TemporaryDirectory() as directory, patch("openai.OpenAI") as client:
            client.side_effect = OpenAIError("simulated failure")
            self.assertEqual(main(["--ai-model", "unit-test-model", "--output", directory]), 0)
            self.assertIn("unavailable", (Path(directory) / "alerts.json").read_text(encoding="utf-8"))
