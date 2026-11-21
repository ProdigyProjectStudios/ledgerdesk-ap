"""Regression coverage for duplicate file references and visible extraction failures."""

import json
import tempfile
import unittest
import zipfile
from unittest.mock import patch
from pathlib import Path

import pymupdf

from pipeline.attachments import read_pdf, run


class AttachmentTests(unittest.TestCase):
    def test_multiple_invoice_headers_keep_later_invoices_in_a_packet(self):
        with pymupdf.open() as pdf:
            for number in ["INV-1001", "INV-1002", "INV-1003"]:
                page = pdf.new_page()
                page.insert_text(
                    (40, 60), f"INVOICE  {number}\nInvoice total USD 18.00"
                )
            payload = pdf.tobytes()
        with patch("pipeline.attachments.MAX_TEXT", 68):
            result = read_pdf(payload, use_ocr=False)
        self.assertIn("INV-1003", result["text"])
        self.assertEqual(result["status"], "read")

    def test_duplicate_ids_keep_separate_evidence_and_a_corrupt_pdf_is_visible(self):
        with pymupdf.open() as pdf:
            pdf.new_page().insert_text((40, 60), "Invoice #A1009 | Total due USD 18.00")
            pdf.new_page()  # Exported invoices commonly have a trailing blank page.
            payload = pdf.tobytes()

        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            archive, output = base / "test.zip", base / "out.jsonl"
            with zipfile.ZipFile(archive, "w") as bundle:
                bundle.writestr("fil_a__invoice.pdf", payload)
                bundle.writestr("fil_b__resent.pdf", payload)
                bundle.writestr("fil_c__damaged.pdf", b"%PDF-corrupt")
                bundle.writestr("fil_d__unlabeled", b'{"emoji":"ok"}')
            run(archive, output, workers=1, use_ocr=False)
            rows = {
                row["id"]: row
                for row in map(json.loads, output.read_text().splitlines())
            }

        self.assertEqual(set(rows), {"fil_a", "fil_b", "fil_c", "fil_d"})
        self.assertEqual(rows["fil_a"]["sha256"], rows["fil_b"]["sha256"])
        self.assertEqual(rows["fil_b"]["filename"], "resent.pdf")
        self.assertIn("USD 18.00", rows["fil_b"]["text"])
        self.assertEqual(rows["fil_a"]["status"], "read")
        self.assertEqual(rows["fil_c"]["status"], "unreadable")
        self.assertTrue(rows["fil_c"]["reason"])
        self.assertEqual(rows["fil_d"]["method"], "json")


if __name__ == "__main__":
    unittest.main()
