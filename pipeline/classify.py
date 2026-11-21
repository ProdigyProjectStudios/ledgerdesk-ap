"""Transparent high-precision signals plus a corpus-trained lexical fallback."""

import re
from collections import Counter
from sklearn.pipeline import make_pipeline
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

INVOICE, STMT, CHASE, PAID, OTHER = (
    "Invoice",
    "Statement",
    "Payment reminder",
    "Remittance",
    "Other",
)


def pattern(s):
    return re.compile(s, re.I)


FINAL = pattern(
    r"final (?:notice|demand|reminder|warning)|disconnect(?:ion|ed)|(?:transferred|sent|refer\w*|placed).{0,35}collection|legal (?:action|proceeding)|collection agency|impact on your business credit|before service termination"
)
ESCALATE = pattern(
    r"(?:second|third|2nd|3rd) (?:notice|request|reminder)|(?:30|45|60|90)\+? days? (?:past due|overdue)|credit hold|service (?:suspension|interruption)|suspend\w* (?:your |the )?(?:account|service)|escalat\w*|collection notice|urgent.{0,30}(?:payment|overdue)"
)
REMIND = pattern(
    r"past[ -]due|overdue|payment (?:reminder|status|follow.up|request)|reminder.{0,34}(?:invoice|payment|bill)|outstanding (?:invoice|payment|balance)|unpaid invoice|(?:status|update) (?:on|of) (?:the |this |our |these )?(?:payment|invoice)|when (?:we can|can we|to) expect payment|delinquen\w*|balance.{0,16}owed|follow(?:ing)?[ -]up.{0,30}(?:payment|outstanding)"
)
REMIT = pattern(
    r"remittance|payment (?:confirmation|receipt|received|was posted|has been (?:sent|received)|processed|advice)|thank you for (?:your |the )?payment|confirm(?:ation of|ing) (?:your )?payment|check (?:has been |was )?(?:mailed|issued)|payment to .{0,36}(?:sent|scheduled)|receipt (?:for|from)|your receipt|you paid"
)
STATEMENT = pattern(r"\bstatement\b|\bstmt\b|aged receivables|aging (?:report|summary)")
INVOICED = pattern(
    r"\binvoices?\b|\binv[._ #:-]*\d|\bbill(?:ing)? (?:notification|statement|document)|\byour (?:new )?bill\b|\bbill is ready\b|sales[ _-]?inv|commercial[ _-]?inv"
)
EXCLUDE = pattern(
    r"certificate of analysis|\bcoa\b|lab (?:report|results)|packing (?:list|slip)|manifest|purchase order|refund policy|shipping confirmation|certificate of insurance|verification code|one.time (?:code|pass)|security (?:alert|vulnerability)|out for delivery|order (?:has been )?shipped|unsubscribe from|promotional offer"
)
DOC_OTHER = pattern(
    r"certificate of analysis|\bcoa\b|manifest|laboratory|cannabinoid profile|packing (?:slip|list)|test results|order confirmation|purchase order\s*(?:no|#)"
)


def stage(text):
    for name, regex in [
        ("Final notice", FINAL),
        ("Escalation", ESCALATE),
        ("Reminder", REMIND),
    ]:
        if regex.search(text):
            return name
    return None


def signal(subject, body, document=False):
    head = subject.replace("_", " ")
    if document:
        title = body[:650].replace("_", " ")
        if DOC_OTHER.search(head) or (
            not INVOICED.search(head)
            and DOC_OTHER.search(title)
            and not re.search(r"(?im)^\s*(?:sales )?invoice\s*$", title)
        ):
            return OTHER, "Document title"
        if STATEMENT.search(head) or STATEMENT.search(title[:180]):
            return STMT, "Statement heading"
        if REMIT.search(head) or REMIT.search(title[:180]):
            return PAID, "Remittance heading"
        if (
            INVOICED.search(head)
            or INVOICED.search(title)
            or pattern(r"invoice\s*(?:number|#|date|total)").search(body[:2500])
        ):
            return INVOICE, "Invoice heading"
        if REMIND.search(head) or FINAL.search(head):
            return CHASE, "Collection notice"
        return None, ""
    if re.search(
        r"(?i)security vulnerability|verification code|one.time (?:code|pass)|reset your password",
        head,
    ):
        return OTHER, "Account notification"
    if stage(head):
        return CHASE, "Collection language in subject"
    if REMIT.search(head):
        return PAID, "Payment confirmation in subject"
    if STATEMENT.search(head):
        return STMT, "Statement in subject"
    if INVOICED.search(head):
        return INVOICE, "Invoice in subject"
    if EXCLUDE.search(head):
        return OTHER, "Operational notice"
    first = body[:1050]
    if REMIND.search(first) or FINAL.search(first):
        return CHASE, "Collection language in message"
    if REMIT.search(first):
        return PAID, "Payment confirmation in message"
    if STATEMENT.search(first[:500]):
        return STMT, "Statement in message"
    if pattern(
        r"(?:attached|enclosed|find|view|new|your|copy of|here is)\s.{0,24}\binvoice\b|invoice\s*(?:number|#|total)"
    ).search(first):
        return INVOICE, "Invoice in message"
    return None, ""


def fallback(examples):
    counts = Counter(label for _, label in examples)
    if len(counts) < 2 or len(examples) < 15:
        return None
    model = make_pipeline(
        TfidfVectorizer(
            ngram_range=(1, 2),
            strip_accents="unicode",
            max_features=20000,
            sublinear_tf=True,
        ),
        LogisticRegression(max_iter=220, C=4, random_state=19),
    )
    model.fit([t for t, _ in examples], [y for _, y in examples])
    return model
