"""Score reviewed invoice fields using attachment IDs and normalized value fingerprints."""

import argparse
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.invoice_fields import fields


def fingerprint(key, value):
    if value is None:
        return ""
    if key == "total":
        value = format(Decimal(str(value)), ".2f")
    value = re.sub(r"[^a-z0-9]", "", str(value).lower())
    return hashlib.sha256(f"{key}:{value}".encode()).hexdigest()


def score(cache, reference):
    with reference.open() as f:
        expected = {r.pop("id"): r for r in csv.DictReader(f)}
    correct, present, matched, returned, absent, false_fills = (
        Counter() for _ in range(6)
    )
    seen = set()
    with cache.open() as f:
        for line in f:
            doc = json.loads(line)
            if doc["id"] not in expected or doc["id"] in seen:
                continue
            seen.add(doc["id"])
            predicted = fields(doc["text"], doc["filename"])
            for key, truth in expected[doc["id"]].items():
                actual = fingerprint(key, predicted[key])
                correct[key] += actual == truth
                present[key] += bool(truth)
                returned[key] += bool(actual)
                matched[key] += bool(truth) and actual == truth
                absent[key] += not truth
                false_fills[key] += not truth and bool(actual)
    if seen != expected.keys():
        raise ValueError(
            f"Cache missing {len(expected.keys() - seen)} reviewed documents"
        )
    return {
        "documents": len(seen),
        "fields": {
            k: {
                "correct": correct[k],
                "expected_present": present[k],
                "returned": returned[k],
                "correct_present": matched[k],
                "expected_absent": absent[k],
                "unexpected_fills": false_fills[k],
            }
            for k in next(iter(expected.values()))
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    parser.add_argument(
        "--reference",
        type=Path,
        default=Path(__file__).with_name("invoice_holdout.csv"),
    )
    args = parser.parse_args()
    print(json.dumps(score(args.cache, args.reference), indent=2))
