import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "tests/fixtures/providers"


def run_audit(inputs=FIXTURES):
    return subprocess.run(
        [sys.executable, str(ROOT / "scripts/audit_providers.py"),
         "--inputs", str(inputs), "--as-of", "2026-11-18"],
        text=True, capture_output=True,
    )


class ProviderAuditTest(unittest.TestCase):
    def test_joins_dated_usd_quotes_to_current_assets_and_preserves_precision(self):
        run = run_audit()
        self.assertEqual(run.returncode, 0, run.stderr)
        report = json.loads(run.stdout)
        self.assertEqual(report["counts"], {"fiat": 2, "crypto": 1, "total": 3})
        assets = {asset["code"]: asset for asset in report["assets"]}
        self.assertEqual(set(assets), {"USD", "JPY", "BTC"})
        self.assertEqual(assets["JPY"]["minorUnits"], 0)
        self.assertIsNone(assets["BTC"]["minorUnits"])
        self.assertEqual(assets["BTC"]["usdRate"], "0.0000154700")
        self.assertEqual(assets["BTC"]["observedOn"], "2026-11-17")
        self.assertEqual(assets["BTC"]["sourceSymbol"], "BTC")
        self.assertEqual(assets["BTC"]["publicationFrom"], "2010-07-18")
        self.assertEqual(assets["BTC"]["publicationThrough"], "2026-11-17")

    def test_counts_distinct_provider_ids_and_explains_unqualified_assets(self):
        with TemporaryDirectory() as directory:
            inputs = Path(directory)
            shutil.copytree(FIXTURES, inputs, dirs_exist_ok=True)
            metadata = json.loads((inputs / "currencies.json").read_text())
            rates = json.loads((inputs / "rates.json").read_text())
            for code, kind, name, symbol in [
                ("CNH", "currency", "Offshore Yuan", "¥"),
                ("XAU", "metal", "Gold", "Au"),
                ("XFD", "currency", "Example Fund", "XFD"),
                ("COIN-A", "crypto", "First Coin", "COIN"),
                ("COIN-B", "crypto", "Second Coin", "COIN"),
                ("DUP", "crypto", "Two Assets Share This ID", "DUP"),
            ]:
                metadata.append(dict(metadata[-1], iso_code=code, type=kind, name=name, symbol=symbol))
                rates.append(dict(rates[0], quote=code))
            metadata.append(dict(metadata[-1], name="Another Asset With The Same ID"))
            (inputs / "currencies.json").write_text(json.dumps(metadata))
            (inputs / "rates.json").write_text(json.dumps(rates))
            report = json.loads(run_audit(inputs).stdout)
        self.assertEqual(report["counts"], {"fiat": 2, "crypto": 3, "total": 5})
        self.assertEqual([asset["sourceSymbol"] for asset in report["assets"] if asset["name"].endswith("Coin")],
                         ["COIN-A", "COIN-B"])
        excluded = {row["code"]: row["reason"] for row in report["excluded"]}
        self.assertEqual(excluded, {
            "CNH": "outside current non-fund ISO currency list",
            "DUP": "ambiguous provider identifier",
            "XAU": "unsupported asset type",
            "XFD": "outside current non-fund ISO currency list",
        })

    def test_hourly_candidates_require_a_matching_iso_or_reviewed_coin_identity(self):
        with TemporaryDirectory() as directory:
            inputs = Path(directory)
            shutil.copytree(FIXTURES, inputs, dirs_exist_ok=True)
            for bitcoin_name, candidate in [("Bitcoin", "BTC"), ("Different Coin", None)]:
                with self.subTest(bitcoin_name=bitcoin_name):
                    (inputs / "oxr-currencies.json").write_text(json.dumps({"USD": "US Dollar", "BTC": bitcoin_name}))
                    report = json.loads(run_audit(inputs).stdout)
                    assets = {row["code"]: row for row in report["assets"]}
                    self.assertEqual(assets["USD"]["oxrCandidateSymbol"], "USD")
                    self.assertEqual(assets["BTC"]["oxrCandidateSymbol"], candidate)
                    self.assertIsNone(assets["JPY"]["oxrCandidateSymbol"])
                    self.assertEqual(report["counts"]["total"], 3)

    def test_only_positive_current_dated_usd_quotes_qualify(self):
        with TemporaryDirectory() as directory:
            inputs = Path(directory)
            shutil.copytree(FIXTURES, inputs, dirs_exist_ok=True)
            rates = json.loads((inputs / "rates.json").read_text())
            for patch in [
                {"base": "EUR"}, {"rate": -1}, {"rate": 0}, {"rate": True},
                {"rate": "1.5"}, {"rate": None}, {"rate": float("inf")},
                {"date": "2026-11-01"}, {"date": "2026-11-19"},
                {"date": "2026-02-31"}, {"date": "2026-11-17T09:00:00Z"},
            ]:
                with self.subTest(patch=patch):
                    (inputs / "rates.json").write_text(json.dumps([dict(rates[0], **patch), *rates[1:]]))
                    report = json.loads(run_audit(inputs).stdout)
                    self.assertEqual(report["counts"]["total"], 2)
                    self.assertEqual([row["code"] for row in report["excluded"]], ["JPY"])

    def test_an_invalid_matrix_fails_without_echoing_provider_bodies(self):
        with TemporaryDirectory() as directory:
            inputs = Path(directory)
            shutil.copytree(FIXTURES, inputs, dirs_exist_ok=True)
            rates = json.loads((inputs / "rates.json").read_text())
            for payload in [
                rates[:-1], [*rates[:-1], dict(rates[-1], rate=2)], [*rates, rates[-1]],
                {"error": "private-response-marker"}, [{"quote": "private-response-marker!"}],
            ]:
                with self.subTest(payload_type=type(payload).__name__):
                    (inputs / "rates.json").write_text(json.dumps(payload))
                    run = run_audit(inputs)
                    self.assertNotEqual(run.returncode, 0)
                    self.assertEqual(run.stdout, "")
                    self.assertNotIn("private-response-marker", run.stderr)
                    self.assertNotIn("Traceback", run.stderr)

    def test_provider_error_envelope_cannot_replace_the_hourly_candidate_list(self):
        with TemporaryDirectory() as directory:
            inputs = Path(directory)
            shutil.copytree(FIXTURES, inputs, dirs_exist_ok=True)
            (inputs / "oxr-currencies.json").write_text('{"error":"private-response-marker"}')
            run = run_audit(inputs)
        self.assertNotEqual(run.returncode, 0)
        self.assertEqual(run.stdout, "")
        self.assertNotIn("private-response-marker", run.stderr)
