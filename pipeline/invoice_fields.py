"""Extract invoice fields from document text. Every non-null field retains its source cue."""

import re
from datetime import date

MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
DATE = (
    r"(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2})"
    r"|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[A-Za-z]*\.?[ ]+\d{1,2},?[ ]+\d{4})"
)
NUMBER = r"(?=[\w/‐‑–-]{1,50}\b)(?=[\w/‐‑–-]*\d)[A-Za-z0-9][\w/‐‑–-]{0,49}"
MONEY = r"(?:(?:USD|CAD|EUR|GBP|AUD)\s*)?(?:[$€£]\s*)?-?\d[\d,]*(?:\.\d{2})(?!\d)"
BREAK = r"[\s:*#]*"


def iso_date(value):
    parts = re.split(r"[-/]", value)
    try:
        if len(parts) == 3:
            a, b, c = map(int, parts)
            if len(parts[0]) == 4:
                return date(a, b, c).isoformat()
            return date(2000 + c if c < 100 else c, a, b).isoformat()
        month, day, year = value.replace(",", "").split()
        return date(
            int(year), MONTHS.index(month[:3].lower()) + 1, int(day)
        ).isoformat()
    except (ValueError, OverflowError):
        return None


def fields(text, filename=""):
    """Use US dates and USD for an unqualified dollar symbol in this US dataset.

    `total` prefers invoice face value. Some delivery invoices only publish a
    balance; its precise source label is preserved and any such fallback is
    suppressed if the document shows a nonzero payment or credit applied.
    """
    text = str(text or "").replace("\xa0", " ").replace("\r", "").replace("\u200b", "")
    text = re.sub(r"\n[ \t]*\n(?:[ \t]*\n)*", "\n", text)
    result = dict.fromkeys(["number", "date", "due", "total", "currency", "vendor"])
    evidence = {}
    result["evidence"] = evidence

    def save(key, value, cue, raw=None):
        if value is None or result[key] is not None:
            return
        result[key] = value
        evidence[key] = f"{cue}: {raw if raw is not None else value}"[:120]

    def capture(key, regex, cue, source=text, group=1):
        if result[key] is not None:
            return
        match = re.search(regex, source, re.I | re.M)
        if match:
            value = match.group(group).strip().strip("*:,; ")
            if not value:
                return
            if key in ("date", "due"):
                save(key, iso_date(value), cue, value)
            elif key == "number":
                if not re.fullmatch(DATE, value, re.I):
                    save(key, value, cue)
            elif key == "vendor":
                if (
                    len(value) <= 90
                    and "@" not in value
                    and "http" not in value.lower()
                ):
                    save(key, value, cue)

    def total(regex, cue):
        if result["total"] is not None:
            return
        match = re.search(regex, text, re.I | re.M)
        if not match:
            return
        raw = match.group(1)
        value = float(re.search(r"-?\d[\d,]*\.\d{2}", raw)[0].replace(",", ""))
        save("total", value, cue, raw.strip())
        token = re.search(r"(USD|CAD|EUR|GBP|AUD)|([$€£])", raw, re.I)
        if not token:
            token = re.search(r"\b(USD|CAD|EUR|GBP|AUD)\b", match[0], re.I)
        if token:
            code = token[0].upper()
            if code == "$":
                explicit = re.search(
                    r"\b(?:TOTAL|CURRENCY)\s*:?\s*(USD|CAD|AUD)\b", text, re.I
                )
                code = explicit[1].upper() if explicit else "USD"
            save("currency", {"€": "EUR", "£": "GBP"}.get(code, code), cue, raw.strip())

    # Prefer vendor invoice IDs explicitly labelled by the document, over
    # distributor purchase orders, shipment numbers and internal BILL aliases.
    capture(
        "number",
        rf"\binvoice\s*(?:no\.?|number|#)\s*[:#*]*\s*({NUMBER})\b",
        "Invoice number",
    )
    capture("date", rf"\binvoice date{BREAK}({DATE})\b", "Invoice date")
    capture("date", rf"^\s*Issued{BREAK}({DATE})\b", "Issued")
    if re.search(r"\bINVOICE #", text[:700], re.I):
        capture(
            "date",
            rf"(?<!Due )(?<!Ship )(?<!Due  )\bDATE[ \t]+({DATE})(?:[ \t]*$)",
            "Invoice heading date",
            text[:700],
        )
    capture(
        "due",
        rf"\b(?:invoice due date|due date|payment due){BREAK}({DATE})\b",
        "Due date",
    )
    capture("vendor", r"\bFrom:\s*\*?\s*(.{2,90}?),?\s*Delivered by:", "From")
    # Combined shipping manifest and invoice. Use the brand contact and leave
    # issue date empty when the document only establishes a departure time.
    if re.search(r"\bTRANSFERRING DISTRIBUTOR\b", text, re.I):
        capture(
            "vendor",
            r"^\s*Contact[ \t]{2,}([^\n]{2,90})$",
            "Manifest contact",
            text[:1600],
        )

    if "Shipper Information" in text and "Sales Order #" in text:
        capture(
            "number",
            r"^\s*(SO[- ]?\d{4,})\s+(?:License|Address)",
            "Sales order on invoice",
        )
        capture("date", rf"^\s*({DATE})\s+Remittance Address", "Invoice header date")
        capture(
            "vendor",
            r"Shipper Information[^\n]*?Business Name\s+([^\n]+)",
            "Shipper business name",
        )

    if "Kiva Sales & Service" in text[:400]:
        capture("number", rf"^\s*{DATE}\s+(X-\d+)\b", "Invoice column")
        capture("date", rf"^\s*({DATE})\s+X-\d+", "Date column")
        save("vendor", "Kiva Sales & Service", "Document heading")

    if "Trillium Facility Solutions" in text[:350]:
        row = re.search(
            rf"^\s*({DATE})\s+[^\n]*?\s+({DATE})\s+(\d+)\b", text, re.I | re.M
        )
        if row:
            save("number", row[3], "Invoice # column")
            save("date", iso_date(row[1]), "Date column", row[1])
            save("due", iso_date(row[2]), "Due Date column", row[2])
        save("vendor", "Trillium Facility Solutions", "Document heading")

    if "INVC-IRO/" in text and re.search(r"Warehouse Address", text[:1400], re.I):
        capture(
            "vendor",
            r"(Ironworks Collective(?:,)? Inc\.?)",
            "Warehouse issuer",
            text[:1800],
        )
        total(rf"\bTotal Units:\s*[\d.,]+[ \t]+Total[ \t]+({MONEY})", "Invoice total")

    if re.search(r"Northwest Confections California,? LLC", text[:1000], re.I):
        capture(
            "number", rf"\bOrder Number{BREAK}({NUMBER})", "Order number on invoice"
        )
        if re.search(r"SHIP DATE[ \t]+DUE DATE", text, re.I):
            capture(
                "due", rf"\bNet\s+\d+\s+Days\s+{DATE}\s+({DATE})", "Due date column"
            )
        else:
            capture(
                "due", rf"\bNet\s+\d+\s+Days\s+({DATE})\s+{DATE}", "Due date column"
            )
        total(rf"\bAmount Due USD\s*:\s*({MONEY})", "Amount due USD")
        capture(
            "vendor", r"(Northwest Confections California,? LLC)", "Document heading"
        )
        # Invoice and order dates have distinct meanings. Only an explicit issue
        # date belongs in date when the sales invoice labels its date Order Date.

    if re.search(r"\bSunderstorm\b", text, re.I):
        capture(
            "date",
            rf"\bInvoice Date\s*\n[^\n]{{0,120}}\n\s*({DATE})\b",
            "Invoice date column",
        )
        capture(
            "vendor",
            r"(?:Checks to|Beneficiary Name):\s*(Sunderstorm[^\n]{0,48}?\b(?:LLC|Inc\.?))",
            "Payee",
        )

    if "OMNI Security Services" in text[:260]:
        row = re.search(rf"({DATE})[ \t]+(\d{{2}}-\d+)\s*$", text, re.M)
        if row:
            save("date", iso_date(row[1]), "Date column", row[1])
            save("number", row[2], "Invoice # column")
        capture(
            "vendor", r"(OMNI Security Services,? Incorporated)", "Document heading"
        )
        total(rf"^\s*({MONEY})[ \t]+Total\s*$", "Total")

    if "LeafLink" in text and "Payable To:" in text:
        capture("number", r"^\s*Order #\s*(\d+)\s*$", "Order # on invoice")
        capture("date", rf"^\s*Created\s+({DATE})", "Invoice created")
        capture(
            "vendor",
            r"^.*Order From:[^\n]*?Payable To:[^\n]*\n[ \t]*[^\n]+?[ \t]{2,}([^\n]+)$",
            "Payable To column",
        )

    # Vendor-bearing form fields, the issuing name in a document heading, or
    # the accounting platform's own filename may establish the issuer.
    capture(
        "vendor",
        r"Ship To\s*:\s*Invoice From\s*:\s*\n[ \t]*[^\n]+?[ \t]{2,}([^\n]+)$",
        "Invoice From column",
    )
    capture(
        "vendor",
        r"^\s*FROM[ \t]{2,}BILL TO\s*\n[ \t]*([^\n]+?)[ \t]{2,}[^\n]+$",
        "From column",
    )
    capture(
        "vendor",
        r"^\s*Beneficiary Name:\s*([A-Za-z][\w &.,'-]{2,70}?)\s*$",
        "Beneficiary",
    )
    capture(
        "vendor",
        r"^\s*([^\n]{2,72}?)[ \t]{2,}INVOICE[ \t]*$",
        "Invoice heading",
        text[:300],
    )
    if result["vendor"] is None:
        vendor_file = re.search(
            r"_from_(.+?)(?:_\(\d+\)| \(\d+\)|_\d{3,})?\.pdf$", filename, re.I
        )
        if vendor_file:
            name = re.sub(r"_+", " ", vendor_file[1]).strip()
            if name and len(name) <= 90:
                save("vendor", name, "Issuer in filename")
    capture(
        "number",
        rf"\bInvoice\s+((?:INV[-/]?\d[\w/-]*|SO-?\d+))\b",
        "Invoice identifier",
        text[:600],
    )
    capture(
        "number",
        rf"^(?:Wyld (?:Sales )?Invoice |invoice[-_])({NUMBER})\.pdf$",
        "Invoice filename",
        filename,
    )
    total(
        rf"\b(?:invoice total|grand total|total invoice amount|invoice amount|total order balance)\s*[:*]?\s*({MONEY})",
        "Invoice total",
    )
    total(
        rf"(?<!sub )(?<!sub-)\btotal\s*(?:USD|EUR|GBP|CAD|AUD)?[ \t]*:[ \t]*({MONEY})",
        "Total",
    )
    total(
        rf"^[ \t]*Total[ \t]+((?:USD|CAD|EUR|GBP|AUD)?\s*[$€£]?\s*-?\d[\d,]*\.\d{{2}})\s*$",
        "Total",
    )
    total(rf"\bTOTAL\s+(USD\s+[$]?\s*\d[\d,]*\.\d{{2}})", "Total USD")
    if re.search(r"\bDelivered by:", text, re.I):
        total(rf"\bAmount{BREAK}({MONEY})", "Invoice amount")
    if not re.search(
        r"\b(?:paid|credits applied|payments received)\s*:?\s*\$?\s*(?!0+\.00\b)\d[\d,]*\.\d{{2}}",
        text,
        re.I,
    ):
        total(
            rf"\b(?:total balance due|total amount due|total due|balance due|amount due)\s*[:*]?\s*({MONEY})",
            "Amount due",
        )
    return result


# This recurring bundled layout begins each new invoice with its full identifier.
# Divide by those headings so one customer's amount cannot populate another's row.
BUNDLED_HEADER = re.compile(r"^[ \t]*INVOICE[ \t]+(INVC-IRO/[\d/]+)\b", re.M | re.I)


def invoice_records(text, filename=""):
    """Return one record per recognizable invoice in this attachment."""
    matches = list(BUNDLED_HEADER.finditer(text or ""))
    if len(matches) < 2:
        return [fields(text, filename)]
    sections = {}
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        sections.setdefault(match[1], []).append(text[match.start() : end])
    return [fields("\n".join(pages), filename) for pages in sections.values()]
