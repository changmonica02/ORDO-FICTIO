import csv
import hashlib
import tempfile
import unittest
from pathlib import Path

from compare_identity_snapshots import compare

A = "11111111-1111-4111-8111-111111111111"
B = "22222222-2222-4222-8222-222222222222"
SUB_A = hashlib.sha256(b"google-sub-a").hexdigest()
SUB_B = hashlib.sha256(b"google-sub-b").hexdigest()
MAIL_A = hashlib.sha256(b"a@example.invalid").hexdigest()


def write_csv(path: Path, rows):
    with path.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=[
            "user_id", "google_subject_sha256", "email_sha256", "email_verified", "is_admin"
        ])
        writer.writeheader()
        writer.writerows(rows)


def row(user_id=A, subject=SUB_A, email=MAIL_A, verified="true", admin="false"):
    return {
        "user_id": user_id,
        "google_subject_sha256": subject,
        "email_sha256": email,
        "email_verified": verified,
        "is_admin": admin,
    }


class SnapshotComparisonTests(unittest.TestCase):
    def run_case(self, left, right):
        with tempfile.TemporaryDirectory() as temp:
            legacy = Path(temp) / "legacy.csv"
            central = Path(temp) / "central.csv"
            write_csv(legacy, left)
            write_csv(central, right)
            return compare(legacy, central)

    def test_identical_snapshot_passes(self):
        result = self.run_case([row()], [row()])
        self.assertTrue(result["passed"])
        self.assertEqual(result["matched_user_ids"], 1)

    def test_missing_uuid_fails(self):
        result = self.run_case([row()], [])
        self.assertFalse(result["passed"])
        self.assertEqual(result["missing_from_central"], 1)

    def test_google_subject_mismatch_fails_even_if_email_same(self):
        result = self.run_case([row()], [row(subject=SUB_B)])
        self.assertFalse(result["passed"])
        self.assertEqual(result["google_subject_mismatches"], 1)

    def test_admin_mismatch_fails(self):
        result = self.run_case([row(admin="true")], [row(admin="false")])
        self.assertFalse(result["passed"])
        self.assertEqual(result["admin_mismatches"], 1)

    def test_email_verified_mismatch_fails(self):
        result = self.run_case([row(verified="false")], [row(verified="true")])
        self.assertFalse(result["passed"])
        self.assertEqual(result["email_verified_mismatches"], 1)

    def test_duplicate_subject_across_uuids_fails(self):
        result = self.run_case([row(), row(user_id=B, subject=SUB_A)], [
            row(), row(user_id=B, subject=SUB_A)
        ])
        self.assertFalse(result["passed"])
        self.assertGreater(result["duplicate_google_subjects"], 0)

    def test_report_never_contains_uuid_or_hash(self):
        result = self.run_case([row()], [row()])
        rendered = str(result)
        for secret_like in (A, SUB_A, MAIL_A):
            self.assertNotIn(secret_like, rendered)


if __name__ == "__main__":
    unittest.main()
