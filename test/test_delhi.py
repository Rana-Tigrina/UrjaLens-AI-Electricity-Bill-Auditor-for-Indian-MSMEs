import json
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from urjalens.api import app
from urjalens.intake import proposed_fields


class DelhiAuditTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.demo = self.client.get("/api/demo").json()

    def audit(self, **overrides):
        return self.client.post("/api/audit", json={"bill": {**self.demo, **overrides}})

    def test_demo_arithmetic_and_citations(self):
        response = self.audit()
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual([line["delta_paise"] for line in result["lines"]], [75000, 0, 0, 0])
        self.assertEqual([item.get("saving_paise") for item in result["opportunities"]], [93000, 375000, None, 399737, None])
        self.assertEqual(result["opportunities"][2]["value"], "12.6 kVAr")
        self.assertEqual(result["opportunities"][4]["value"], "2544.5 kg CO₂")
        self.assertIn("₹750.00", result["complaint"])
        self.assertIn("cgrf", [note["id"] for note in result["explanations"]])

    def test_tariff_limits_and_optional_tod(self):
        for changes in (
            {"reviewed": False}, {"utility": "Other"}, {"contract_kva": "44.99"},
            {"normal_kvah": "2200"}, {"shift_kvah": "1200"},
            {"start": "2026-08-02"},
        ):
            with self.subTest(changes=changes):
                self.assertEqual(self.audit(**changes).status_code, 422)
        winter = self.audit(start="2026-11-01", end="2026-11-30", peak_kvah=None,
                            offpeak_kvah=None, normal_kvah=None, billed_tod=None, shift_kvah=None)
        self.assertEqual(winter.status_code, 200)
        self.assertNotIn("tod", [line["id"] for line in winter.json()["lines"]])

    def test_excess_and_below_expected_do_not_mask_each_other(self):
        result = self.audit(measured_kva="64", billed_fixed="16000", billed_excess="350", billed_energy="32000").json()
        self.assertEqual([line["delta_paise"] for line in result["lines"]], [-55000, 0, 5000, 0])
        self.assertIn("Excess demand", result["complaint"])
        self.assertNotIn("Base energy", result["complaint"])

    def test_gemini_only_receives_public_sources(self):
        with patch("urjalens.workflow.generated_explanations") as generated:
            generated.side_effect = lambda public: dict.fromkeys(public, "This is an explanation of the source.")
            result = self.client.post("/api/audit", json={"bill": self.demo, "use_gemini": True}).json()
            self.assertEqual(result["explanation_mode"], "Gemini-assisted summaries")
            self.assertEqual(result["lines"][0]["expected_paise"], 3_255_000)
            payload = json.dumps(generated.call_args.args[0])
            self.assertNotIn("2026-08", payload)
            self.assertNotIn("33300", payload)

    def test_upload_rejects_unknown_format(self):
        response = self.client.post("/api/extract", files={"file": ("bill.pdf", b"Not a PDF")})
        self.assertEqual(response.status_code, 422)

    def test_extraction_leaves_conflicts_for_review(self):
        result = proposed_fields([
            (1, "Metered Energy: 4,200 kVAh"), (2, "Metered Energy: 4,300 kVAh"),
            (2, "Maximum Demand: 36 kVA"), (1, "Net ToD Adjustment: INR -155"),
        ])
        self.assertEqual(result["conflicts"], ["total_kvah"])
        self.assertEqual(result["fields"]["measured_kva"]["page"], 2)
        self.assertEqual(result["fields"]["billed_tod"]["value"], "-155")
        self.assertNotIn("total_kvah", result["fields"])
        self.assertTrue(Path("public/urjalens-delhi-demo.pdf").read_bytes().startswith(b"%PDF-"))


if __name__ == "__main__":
    unittest.main()
