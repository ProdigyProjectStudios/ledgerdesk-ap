"""Read the whitelisted PostgreSQL COPY table as data. No SQL is executed."""

import html
import json
import re
from html.parser import HTMLParser

ESCAPES = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f", "v": "\v", "\\": "\\"}
ESCAPE = re.compile(r"\\([0-7]{1,3}|x[0-9A-Fa-f]{1,2}|.)", re.S)


def unescape(value):
    def replace(m):
        ch = m[1]
        if ch in ESCAPES:
            return ESCAPES[ch]
        if ch.startswith("x") and len(ch) > 1:
            return chr(int(ch[1:], 16))
        return chr(int(ch, 8)) if ch[0] in "01234567" else ch

    return "" if value == r"\N" else ESCAPE.sub(replace, value)


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.hidden += 1
        if tag in ("br", "div", "p", "tr"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.hidden = max(0, self.hidden - 1)
        if tag in ("p", "td", "div", "tr"):
            self.parts.append(" ")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def messages(path):
    with open(path, encoding="utf-8") as stream:
        for header in stream:
            if header.startswith("COPY frontapp.frontapp_messages ("):
                break
        else:
            raise ValueError("Missing Front message COPY block")
        columns = header.split("(", 1)[1].split(")", 1)[0].split(", ")
        for line in stream:
            if line.rstrip("\r\n") == r"\.":
                return
            raw = dict(zip(columns, line.rstrip("\r\n").split("\t"), strict=True))

            def val(k):
                return unescape(raw[k])

            body = val("body_text").strip()
            if len(body) < 20:
                parser = VisibleText()
                parser.feed(val("body_html"))
                body = "".join(parser.parts).strip() or body
            yield {
                "id": val("frontapp_message_id"),
                "thread": val("conversation_id"),
                "date": val("message_created_at")[:10],
                "subject": html.unescape(val("subject")),
                "sender": val("recipient_from_name"),
                "handle": val("recipient_from_handle"),
                "inbound": val("is_inbound") == "t",
                "body": html.unescape(body),
                "attachments": json.loads(val("attachments") or "[]"),
            }
        raise ValueError("Incomplete COPY block")


def compact(text):
    return re.sub(
        r"\s+",
        " ",
        text.replace("\u200c", "").replace("\u200b", "").replace("\ufeff", ""),
    ).strip()


def excerpt(text, limit=330):
    """Keep short evidence spans and strip links, email addresses and labelled bank details."""
    value = re.sub(r"<?https?://[^\s<>]+>?", " ", text, flags=re.I)
    value = re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", "[email]", value)
    value = re.sub(
        r"(?i)\b(?:IBAN|swift|routing|account|verification code|one.time code|passcode)(?:\s+(?:number|no\.?))?\s*[#:.\- ]*\s*[A-Z0-9][A-Z0-9 \-]{3,28}\d",
        "[redacted]",
        value,
    )
    value = re.sub(
        r"(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)", "[phone]", value
    )
    return compact(value)[:limit]
