#!/usr/bin/env python3
"""Compare sanitized Auth snapshots without printing identity values.

CSV header: user_id,google_subject_sha256,email_sha256,email_verified,is_admin
Never commit real snapshots. Emails/provider subjects must be hashed locally.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import uuid
from pathlib import Path

REQUIRED = {"user_id", "google_subject_sha256", "email_sha256", "email_verified", "is_admin"}
HEX256 = re.compile(r"^[0-9a-f]{64}$")


def _bool(value: str, field: str) -> bool:
    if value.lower() not in {"true", "false"}:
        raise ValueError(f"invalid boolean in {field}")
    return value.lower() == "true"


def load_snapshot(path: str | Path) -> tuple[dict[str, dict[str, str]], int, int]:
    rows: dict[str, dict[str, str]] = {}
    duplicate_users = 0
    with open(path, newline="", encoding="utf-8") as stream:
        reader = csv.DictReader(stream)
        if not reader.fieldnames or not REQUIRED.issubset(reader.fieldnames):
            raise ValueError("CSV is missing required columns")
        for row in reader:
            user_id = str(uuid.UUID(row["user_id"]))
            if user_id in rows:
                duplicate_users += 1
                continue
            for key in ("google_subject_sha256", "email_sha256"):
                if row[key] and not HEX256.fullmatch(row[key]):
                    raise ValueError(f"invalid SHA-256 value in {key}")
            _bool(row["email_verified"], "email_verified")
            _bool(row["is_admin"], "is_admin")
            rows[user_id] = row
    subjects = [r["google_subject_sha256"] for r in rows.values() if r["google_subject_sha256"]]
    duplicate_subjects = len(subjects) - len(set(subjects))
    return rows, duplicate_users, duplicate_subjects


def compare(legacy_path: str | Path, central_path: str | Path) -> dict[str, object]:
    legacy, legacy_dup_users, legacy_dup_subjects = load_snapshot(legacy_path)
    central, central_dup_users, central_dup_subjects = load_snapshot(central_path)
    overlap = legacy.keys() & central.keys()
    report = {
        "legacy_users": len(legacy),
        "central_users": len(central),
        "matched_user_ids": len(overlap),
        "missing_from_central": len(legacy.keys() - central.keys()),
        "missing_from_legacy": len(central.keys() - legacy.keys()),
        "duplicate_user_rows": legacy_dup_users + central_dup_users,
        "duplicate_google_subjects": legacy_dup_subjects + central_dup_subjects,
        "google_subject_mismatches": sum(
            legacy[uid]["google_subject_sha256"] != central[uid]["google_subject_sha256"]
            for uid in overlap
        ),
        "email_hash_mismatches": sum(
            legacy[uid]["email_sha256"] != central[uid]["email_sha256"]
            for uid in overlap
        ),
        "email_verified_mismatches": sum(
            _bool(legacy[uid]["email_verified"], "email_verified")
            != _bool(central[uid]["email_verified"], "email_verified")
            for uid in overlap
        ),
        "admin_mismatches": sum(
            _bool(legacy[uid]["is_admin"], "is_admin")
            != _bool(central[uid]["is_admin"], "is_admin")
            for uid in overlap
        ),
    }
    blocking = ("missing_from_central", "missing_from_legacy", "duplicate_user_rows", "duplicate_google_subjects", "google_subject_mismatches", "email_hash_mismatches", "email_verified_mismatches", "admin_mismatches")
    report["passed"] = not any(report[key] for key in blocking)
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("legacy_csv")
    parser.add_argument("central_csv")
    args = parser.parse_args()
    try:
        report = compare(args.legacy_csv, args.central_csv)
    except (OSError, ValueError, csv.Error) as exc:
        print(json.dumps({"passed": False, "error": str(exc)}, ensure_ascii=False))
        return 2
    print(json.dumps(report, ensure_ascii=False, sort_keys=True))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
