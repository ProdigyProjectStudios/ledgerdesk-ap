"""Build a read-only evidence index. Raw inputs and all derived data stay outside source control."""

import argparse
import csv
import gzip
import json
import os
import re
from collections import Counter, defaultdict
from pathlib import Path
from classify import INVOICE, STMT, CHASE, PAID, OTHER, fallback, signal, stage
from sources import messages, compact, excerpt
from invoice_fields import fields, invoice_records
from semantic import semantic_index

INTERNAL = {"eaze.com", "stachs.co", "greendragon.com"}
ALIASES = {
    "leafly": "Leafly",
    "fpl": "Florida Power & Light",
    "jetty": "Jetty Extracts",
    "claybourne": "Claybourne",
    "ci distribution": "Claybourne",
    "punch distribution": "Punch Distribution",
    "punchedibles": "Punch Distribution",
    "nabis": "Nabis",
    "mammoth": "Mammoth Distribution",
    "kivaconfections": "Kiva Confections",
    "republicservices": "Republic Services",
    "republic services": "Republic Services",
    "figma": "Figma",
    "govdocs": "GovDocs",
    "outfront": "OUTFRONT Media",
    "cannabiotix": "Cannabiotix",
    "sunderstorm": "Sunderstorm",
    "connectedca": "Connected Cannabis",
    "nwconfections": "Northwest Confections",
}
INTERMEDIARY = re.compile(
    r"intuit|quickbooks|bill\.com|zendesk|invoicecloud|stripe\.com|gmail\.com|outlook\.com|netsuite|salesforce",
    re.I,
)


def vendor(row):
    domain = row["handle"].lower().partition("@")[2].strip(" >")
    name = row["sender"].strip()
    internal = domain in INTERNAL
    text = row["body"]
    if internal:
        forwarded = re.search(
            r"(?im)^\s*[*> ]*from:\s*([^\n<]{2,90})\s*<\s*[^@\s]+@([^>\s]+)", text
        )
        if forwarded:
            name, domain = forwarded[1].strip(" '*"), forwarded[2].lower()
        else:
            name, domain = "", ""
    creditor = re.search(r"(?i)owed to (.{3,65})$", row["subject"])
    lookup = (creditor[1] if creditor else "") + " " + domain + " " + name
    if internal or creditor:
        lookup += " " + row["subject"]
    for key, canonical in ALIASES.items():
        if re.search(r"(?<![a-z])" + re.escape(key), lookup, re.I):
            return canonical
    if domain and domain not in INTERNAL and not INTERMEDIARY.search(domain):
        # Group individual staff by company rather than by personal display name.
        stem = domain.split(".")[-2] if "." in domain else domain
        return stem.upper() if len(stem) < 4 else stem.capitalize()
    if name and not re.search(
        r"(?i)^accounts payable|^ap inquiries|^brands$|@|^accounts receivable$", name
    ):
        return compact(re.split(r"(?i)\s+via\s", name)[0])[:66]
    return "Unresolved vendor"


REF = re.compile(
    r"(?i)\b(?:invoice(?:s|\s*(?:number|no\.?))?|inv\.?|bill number)\s*(?:\#|:|no\.|number)?\s*([a-z]{0,8}[-_ ]?\d[a-z0-9_\-]{2,25})\b"
)
CODE = re.compile(r"(?i)\b(INV[-#_]?\d{3,16}|(?:EAZ|CI|CA)[-_]?\d{4,14})\b")


def valid_ref(value):
    val = value.strip(" .:-#").upper()
    if not re.fullmatch(r"[A-Z0-9_-]{3,28}", val) or not any(c.isdigit() for c in val):
        return None
    return val


def refs(text):
    seq = [m[1].replace(" ", "") for m in REF.finditer(text)] + CODE.findall(text)
    return list(dict.fromkeys(v for x in seq if (v := valid_ref(x))))[:45]


def norm(s):
    return re.sub(r"[^A-Z0-9]", "", s.upper())


def proof(text, typ):
    patterns = {
        CHASE: r"final notice|past[ -]due|overdue|outstanding balance|pay(?:ment)? reminder|transferred to collections|payment status",
        PAID: r"payment confirmation|payment.{0,20}received|remittance",
        INVOICE: r"invoice (?:no|number|#)|invoice.{0,24}\d|balance due",
        STMT: r"statement",
    }
    clean = compact(re.sub(r"<?https?://[^\s<>]+>?", "", text, flags=re.I))
    m = re.search(patterns.get(typ, r"(?!)"), clean, re.I)
    pos = max(0, m.start() - 65) if m else 0
    return excerpt(clean[pos : pos + 550])


def build(sql, cache, refpath):
    docs_by_id = {}
    if cache:
        with open(cache) as f:
            for line in f:
                d = json.loads(line)
                docs_by_id[d["id"]] = d
    output, docs, training, ambiguous = [], {}, [], []
    for row in messages(sql):
        text, subject = row["body"], row["subject"]
        org = vendor(row)
        files, issues = [], set()
        for item in row["attachments"]:
            fid = item["id"]
            files.append(fid)
            if fid in docs:
                continue
            name = item["filename"]
            raw = docs_by_id.get(fid, {})
            status = raw.get("status", "missing" if cache else "not processed")
            content = raw.get("text", "")
            typ, rule = signal(name, content, document=True)
            inline = bool(item.get("metadata", {}).get("is_inline"))
            if not typ:
                typ = OTHER
                rule = "Inline image" if inline else "Uncertain type"
            doc = {
                "id": fid,
                "m": row["id"],
                "name": excerpt(name, 125),
                "type": typ,
                "status": status,
                "method": raw.get("method", ""),
                "why": rule,
                "sha256": raw.get("sha256"),
                "reason": excerpt(raw.get("reason") or "", 145),
                "inline": inline,
            }
            if typ == INVOICE and content:
                records = invoice_records(content, name)
                for record in records:
                    record["evidence"] = {
                        k: excerpt(str(v), 155)
                        for k, v in (record.get("evidence") or {}).items()
                        if v
                    }
                if records:
                    doc["fields"] = records[0]
                if len(records) > 1:
                    doc["invoices"] = records
            docs[fid] = doc
        typ, rule = signal(subject, text)
        invdocs = [docs[f] for f in files if docs[f]["type"] == INVOICE]
        if (not typ or typ == OTHER and rule == "Operational notice") and invdocs:
            typ, rule = INVOICE, "Invoice attachment"
        if not typ and any(docs[f]["type"] == STMT for f in files):
            typ, rule = STMT, "Statement attachment"
        feat = (subject + " ") * 3 + compact(text)[:650]
        if typ:
            training.append((feat, typ))
        else:
            ambiguous.append((len(output), feat, text))
        current = {
            "id": row["id"],
            "thread": row["thread"],
            "date": row["date"],
            "vendor": org,
            "subject": excerpt(subject, 190),
            "type": typ,
            "why": rule,
            "quote": proof(text, typ),
            "files": files,
            "issues": [],
            "direct": row["inbound"]
            and row["handle"].lower().partition("@")[2] not in INTERNAL
            and not re.match(r"(?i)^\s*(FW|FWD):", subject),
            "refs": (
                refs(subject + "\n" + text[:7500])
                if typ in [INVOICE, CHASE, STMT]
                else []
            ),
            "stage": (
                (stage(subject + " " + text[:1100]) or "Reminder")
                if typ == CHASE
                else None
            ),
        }
        if typ == INVOICE and (not invdocs or refs(subject)):
            current["fields"] = fields(subject + "\n" + text[:18000])
            current["fields"]["evidence"] = {
                k: excerpt(str(v), 155)
                for k, v in (current["fields"].get("evidence") or {}).items()
                if v
            }
        if not text.strip():
            issues.add("Empty message body")
        if org == "Unresolved vendor" and typ in (INVOICE, CHASE, STMT):
            issues.add("Vendor unresolved")
        for d in (docs[f] for f in files):
            if d["status"] != "read":
                issues.add(
                    ("Inline asset" if d["inline"] else "Attachment")
                    + " · "
                    + d["status"]
                )
            if d["why"] == "Uncertain type":
                issues.add("Attachment type uncertain")
            if d["type"] == INVOICE and not all(
                (d.get("fields") or {}).get(k) is not None for k in ["number", "total"]
            ):
                issues.add("Invoice fields incomplete")
        current["issues"] = sorted(issues)
        output.append(current)
    model = fallback(training)
    if ambiguous:
        probs = (
            model.predict_proba([x[1] for x in ambiguous])
            if model
            else [None] * len(ambiguous)
        )
        for (i, _, raw_text), p in zip(ambiguous, probs):
            r = output[i]
            confidence = float(max(p)) if p is not None else 0
            r["type"] = str(model.classes_[p.argmax()]) if confidence >= 0.68 else OTHER
            r["why"] = "Lexical model" if confidence >= 0.68 else "Uncertain type"
            if confidence < 0.80:
                r["issues"].append("Message type uncertain")
            if r["type"] == CHASE:
                r["stage"] = stage(r["subject"] + " " + r["quote"]) or "Reminder"
            if r["type"] in (INVOICE, CHASE):
                r["refs"] = refs(r["subject"] + " " + raw_text[:7500])
                r["quote"] = proof(raw_text, r["type"])
            if r["type"] == INVOICE and not any(
                docs[f]["type"] == INVOICE for f in r["files"]
            ):
                r["fields"] = fields(r["subject"] + "\n" + raw_text[:18000])
                r["fields"]["evidence"] = {
                    k: excerpt(str(v), 155)
                    for k, v in r["fields"]["evidence"].items()
                    if v
                }
    source = defaultdict(list)
    for r in output:
        for f in r["files"]:
            d = docs[f]
            for record in d.get("invoices", [d.get("fields") or {}]):
                n = record.get("number")
                if d["type"] == INVOICE and n:
                    source[norm(n)].append((r["vendor"], r["id"], f))
        if r["type"] == INVOICE:
            nums = (
                [r["fields"]["number"]]
                if r.get("fields", {}).get("number")
                else refs(r["subject"])
            )
            for n in nums:
                source[norm(n)].append((r["vendor"], r["id"], None))
            if not r["files"] and not all(
                (r.get("fields") or {}).get(k) is not None for k in ["number", "total"]
            ):
                r["issues"].append("Invoice fields incomplete")
    by_id = {r["id"]: r for r in output}
    for r in output:
        if r["type"] != CHASE:
            continue
        links = []
        for n in r["refs"]:
            candidates = source.get(norm(n), [])
            local = list(
                dict.fromkeys(
                    (m, f)
                    for v, m, f in candidates
                    if v == r["vendor"] and v != "Unresolved vendor"
                )
            )
            if local:
                m, f = min(
                    local,
                    key=lambda hit: (
                        by_id[hit[0]]["date"] > r["date"],
                        not hit[1],
                        by_id[hit[0]]["date"],
                        hit[0],
                    ),
                )
                timing = (
                    "Attached to this chase"
                    if m == r["id"]
                    else (
                        "Earlier in the inbox"
                        if by_id[m]["date"] < r["date"]
                        else (
                            "Received later"
                            if by_id[m]["date"] > r["date"]
                            else "Received the same day"
                        )
                    )
                )
                links.append(
                    {"ref": n, "state": "Located", "m": m, "f": f, "timing": timing}
                )
            elif candidates:
                links.append({"ref": n, "state": "Vendor conflict"})
            else:
                links.append({"ref": n, "state": "No source located"})
        r["matches"] = links
    by_id = {r["id"]: r for r in output}
    scored = []
    if refpath and Path(refpath).exists():
        with open(refpath) as f:
            for gold in csv.DictReader(f):
                predicted = by_id[gold["frontapp_message_id"]]["type"]
                scored.append([gold["frontapp_message_id"], gold["label"], predicted])
    output.sort(key=lambda r: (r["date"], r["id"]))
    report = None
    holdout = Path(__file__).resolve().parents[1] / "evaluation" / "invoice_holdout.csv"
    if cache and holdout.exists():
        import sys

        sys.path.insert(0, str(holdout.parent))
        from score_fields import score

        if all(row["id"] in docs_by_id for row in csv.DictReader(holdout.open())):
            scores = score(Path(cache), holdout)
            n = scores["documents"] * len(scores["fields"])
            total = scores["fields"]["total"]
            report = {
                "correct": sum(x["correct"] for x in scores["fields"].values()),
                "n": n,
                "description": f"Correct field decisions on {scores['documents']} independently reviewed readable PDFs, including empty fields. {total['correct_present']} of {total['expected_present']} known invoice totals recovered. Scanned-only PDFs were outside this holdout.",
                "details": scores,
            }
    return {
        "messages": output,
        "semantic": semantic_index(output),
        "fieldsEval": report,
        "docs": docs,
        "eval": scored,
        "model": {
            "seeds": len(training),
            "inferred": len(ambiguous),
            "filesSupplied": len(docs_by_id),
            "archiveOnly": len(set(docs_by_id) - set(docs)),
        },
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("sql")
    p.add_argument("--cache")
    p.add_argument("--reference", default="evaluation/reference.csv")
    p.add_argument("--output", default="dist/corpus.json.gz")
    args = p.parse_args()
    corpus = build(args.sql, args.cache, args.reference)
    path = Path(args.output)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_bytes(
        gzip.compress(
            json.dumps(
                corpus, ensure_ascii=False, separators=(",", ":"), allow_nan=False
            ).encode(),
            mtime=0,
        )
    )
    os.replace(temp, path)
    print(
        len(corpus["messages"]),
        "emails;",
        len(corpus["docs"]),
        "file references;",
        path.stat().st_size,
        "compressed bytes",
    )
