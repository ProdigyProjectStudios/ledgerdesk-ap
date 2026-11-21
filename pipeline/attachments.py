"""Read assessment ZIP members without unpacking files or executing their contents.

Usage: python pipeline/attachments.py attachments.zip attachments.jsonl [--ocr]
Requires PyMuPDF, openpyxl and (with --ocr) the English tesseract executable.
Each row carries the Front attachment ID, original name, SHA-256, extracted text,
reader, page count when applicable, and a status explaining any coverage limits.
"""

import argparse
import hashlib
import io
import json
import os
import re
import subprocess
import tempfile
import zipfile
from collections import Counter
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree

import pymupdf

MAX_MEMBER = 32 * 1024 * 1024
MAX_TEXT = 30_000
MAX_PAGES = 40
BUNDLE_PAGES = 100
BUNDLE_TEXT = 200_000
INVOICE_HEADER = re.compile(
    r"(?im)^\s*invoice\s*(?:no\.?|number|#)?[ \t:#]+([a-z0-9][a-z0-9_/-]{2,40})"
)
OCR_PAGES = 3
MAX_SHEET_ROWS = 300
SPACE = re.compile(r"[^\S\n]{3,}")
XML_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def compact(text):
    cleaned = SPACE.sub("  ", text.replace("\r", ""))
    return re.sub(r"\n\s*\n\s*\n+", "\n\n", cleaned).strip()


def outcome(
    text="", method="", status="read", reason="", pages=None, text_limit=MAX_TEXT
):
    text = compact(text)
    if len(text) > text_limit:
        reason = (reason + f" Text limited to {text_limit:,} characters.").strip()
        status = "partial"
    if not text and status in {"read", "partial"}:
        status = "unreadable"
        reason = reason or "Document yielded no readable text."
    return dict(
        text=text[:text_limit], method=method, status=status, reason=reason, pages=pages
    )


def ocr_page(page):
    # Cap pixel area for unusually large pages. Never execute document scripts.
    scale = min(2.2, 2050 / max(page.rect.width, page.rect.height, 1))
    image = page.get_pixmap(
        matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csGRAY
    )
    result = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "3"],
        input=image.tobytes("png"),
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        env={**os.environ, "OMP_THREAD_LIMIT": "1"},
        timeout=16,
        check=True,
    )
    return result.stdout.decode("utf-8", errors="replace")


def needs_ocr(page, text):
    if len(re.sub(r"\W", "", text)) >= 24:
        return False
    if text and not page.get_image_info():
        # Footer-only pages often contain a reference or a payment link.
        return False
    # Exported forms frequently add a final white page. An empty raster needs
    # no fallback. Drawn glyphs and full-page scanned text still get OCR.
    scale = min(0.35, 500 / max(page.rect.width, page.rect.height, 1))
    thumb = page.get_pixmap(
        matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csGRAY
    )
    return min(thumb.samples, default=255) < 230


def read_pdf(data, use_ocr):
    text_parts, gaps = [], []
    ocr_count = 0
    header_refs = set()
    page_limit, text_limit = MAX_PAGES, MAX_TEXT
    with pymupdf.open(stream=data, filetype="pdf") as document:
        pages = document.page_count
        if document.needs_pass:
            return outcome(
                method="pdf",
                status="unreadable",
                reason="Password-protected PDF.",
                pages=pages,
            )
        for index in range(min(BUNDLE_PAGES, pages)):
            if index >= page_limit:
                break
            page = document[index]
            text = page.get_text("text", sort=True).strip()
            # Avoid mistaking scanner watermarks or page numbers for a text layer.
            if needs_ocr(page, text):
                issue = f"page {index + 1} has little or no embedded text"
                if use_ocr and ocr_count < OCR_PAGES:
                    ocr_count += 1
                    try:
                        recognized = ocr_page(page)
                        if len(re.sub(r"\W", "", recognized)) >= 24:
                            text, issue = recognized, ""
                    except (FileNotFoundError, subprocess.SubprocessError) as exc:
                        issue = f"page {index + 1} OCR failed ({type(exc).__name__})"
                if issue:
                    gaps.append(issue)
            # In an invoice packet each fresh invoice header names a different
            # reference. Allow a larger, still bounded budget for those records.
            for ref in INVOICE_HEADER.findall(text[:1400]):
                if any(ch.isdigit() for ch in ref):
                    header_refs.add(ref.upper())
            if len(header_refs) > 1:
                page_limit, text_limit = BUNDLE_PAGES, BUNDLE_TEXT
            text_parts.append(compact(text))
            if sum(map(len, text_parts)) > text_limit:
                if index + 1 < pages:
                    gaps.append(f"read {index + 1} of {pages} pages before text limit")
                break
        if pages > page_limit:
            gaps.append(f"{page_limit}-page limit")
    return outcome(
        "\n\n".join(text_parts),
        "pdf+ocr" if ocr_count else "pdf",
        "partial" if gaps else "read",
        "; ".join(gaps),
        pages,
        text_limit,
    )


def read_office(data, extension):
    with zipfile.ZipFile(io.BytesIO(data)) as doc:
        if (
            len(doc.infolist()) > 2_000
            or sum(m.file_size for m in doc.infolist()) > 80 * 1024**2
        ):
            return outcome(
                method=extension,
                status="skipped",
                reason="Office container exceeds size limit.",
            )
        if extension == "docx":
            root = ElementTree.fromstring(doc.read("word/document.xml"))
            paragraphs = [
                " ".join(p.itertext()).strip() for p in root.iter(XML_NS + "p")
            ]
            return outcome("\n".join(paragraphs), "docx")
    from openpyxl import load_workbook

    book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    lines, truncated = [], False
    try:
        for sheet in book:
            lines.append(sheet.title)
            for index, row in enumerate(sheet.values):
                if index >= MAX_SHEET_ROWS:
                    truncated = True
                    break
                lines.append(" | ".join(str(v) for v in row if v is not None))
                if sum(map(len, lines)) > MAX_TEXT:
                    truncated = True
                    break
            if sum(map(len, lines)) > MAX_TEXT:
                break
    finally:
        book.close()
    return outcome(
        "\n".join(lines),
        "xlsx",
        "partial" if truncated else "read",
        "Spreadsheet row or text limit reached." if truncated else "",
    )


def read_bundle(data, use_ocr):
    # Handle one level of user-provided documents. Never write member paths,
    # chase links, run macros or descend into another archive.
    pieces, issues = [], []
    with zipfile.ZipFile(io.BytesIO(data)) as bundle:
        files = [entry for entry in bundle.infolist() if not entry.is_dir()]
        if len(files) > 30 or sum(entry.file_size for entry in files) > MAX_MEMBER:
            return outcome(
                method="zip",
                status="skipped",
                reason="Inner archive exceeds extraction limit.",
            )
        for item in files:
            name = PurePosixPath(item.filename).name
            extension = PurePosixPath(name).suffix.lower().lstrip(".")
            if extension == "zip":
                issues.append(f"{name}: nested archive depth limit")
                continue
            member = extract(bundle.read(item), extension, use_ocr)
            if member["text"]:
                pieces.append(name + "\n" + member["text"])
            if member["status"] != "read":
                issues.append(f"{name}: {member['reason']}")
            if sum(map(len, pieces)) > MAX_TEXT:
                issues.append("Inner archive text limit reached.")
                break
    return outcome(
        "\n\n".join(pieces), "zip", "partial" if issues else "read", "; ".join(issues)
    )


def extract(data, extension, use_ocr):
    try:
        if data.lstrip()[:5] == b"%PDF-" or extension == "pdf":
            return read_pdf(data, use_ocr)
        for signature, image_type in [
            (b"\x89PNG\r\n\x1a\n", "png"),
            (b"\xff\xd8\xff", "jpeg"),
        ]:
            if not data.startswith(signature):
                continue
            if not use_ocr:
                return outcome(
                    method=image_type, status="unreadable", reason="Image requires OCR."
                )
            with pymupdf.open(stream=data, filetype=image_type) as image:
                return outcome(ocr_page(image[0]), image_type + "+ocr", pages=1)
        if extension == "zip":
            return read_bundle(data, use_ocr)
        if (
            not extension
            and len(data) < 131_072
            and data.lstrip().startswith((b"{", b"["))
        ):
            parsed = json.loads(data)
            return outcome(json.dumps(parsed, ensure_ascii=False, indent=2), "json")
        if extension in {"docx", "xlsx"}:
            # Encrypted OOXML uses an OLE container (rather than a readable ZIP).
            if (
                data.startswith(bytes.fromhex("D0CF11E0A1B11AE1"))
                and "EncryptedPackage".encode("utf-16le") in data
            ):
                return outcome(
                    method=extension,
                    status="unreadable",
                    reason="Password-protected Office document.",
                )
            return read_office(data, extension)
        if extension in {"txt", "csv", "ics"}:
            try:
                text = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = data.decode("cp1252", errors="replace")
            return outcome(text, extension)
        return outcome(
            method=extension or "unknown",
            status="unsupported",
            reason="No configured reader for this format.",
        )
    except Exception as exc:
        # One malformed document must not erase other evidence from the run.
        return outcome(
            method=extension or "unknown",
            status="unreadable",
            reason=f"Reader error ({type(exc).__name__}).",
        )


def run(archive, output, workers, use_ocr):
    output.parent.mkdir(parents=True, exist_ok=True)
    memo, waiting, active, counts = {}, {}, {}, Counter()
    # Stage in the destination directory; reruns leave a complete prior result
    # available to the UI until the replacement is finished.
    temp = tempfile.NamedTemporaryFile(
        "w",
        encoding="utf-8",
        dir=output.parent,
        prefix=output.name + ".",
        suffix=".tmp",
        delete=False,
    )

    def write(meta, result):
        temp.write(json.dumps({**meta, **result}, ensure_ascii=False) + "\n")
        counts[result["status"]] += 1

    def collect():
        done, _ = wait(active, return_when=FIRST_COMPLETED)
        for task in done:
            key = active.pop(task)
            result = task.result()
            memo[key] = result
            for meta in waiting.pop(key):
                write(meta, result)

    try:
        with temp, zipfile.ZipFile(archive) as source, ProcessPoolExecutor(
            workers
        ) as pool:
            for info in source.infolist():
                if info.is_dir():
                    continue
                name = PurePosixPath(info.filename).name
                file_id, sep, filename = name.partition("__")
                meta = dict(
                    id=file_id if sep else name,
                    filename=filename if sep else name,
                    sha256=None,
                )
                if info.file_size > MAX_MEMBER:
                    write(
                        meta,
                        outcome(
                            status="skipped", reason="Member exceeds 32 MiB size limit."
                        ),
                    )
                    continue
                try:
                    data = source.read(info)
                except (
                    RuntimeError,
                    OSError,
                    zipfile.BadZipFile,
                    NotImplementedError,
                ) as exc:
                    write(
                        meta,
                        outcome(
                            status="unreadable",
                            reason=f"ZIP read error ({type(exc).__name__}).",
                        ),
                    )
                    continue
                meta["sha256"] = hashlib.sha256(data).hexdigest()
                extension = PurePosixPath(name).suffix.lower().lstrip(".")
                key = (meta["sha256"], extension)
                if key in memo:
                    write(meta, memo[key])
                elif key in waiting:
                    waiting[key].append(meta)
                else:
                    waiting[key] = [meta]
                    active[pool.submit(extract, data, extension, use_ocr)] = key
                if len(active) >= workers * 2:
                    collect()
            while active:
                collect()
        os.replace(temp.name, output)
    finally:
        Path(temp.name).unlink(missing_ok=True)
    print(json.dumps(counts, sort_keys=True))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--workers", type=int, default=3, choices=range(1, 17))
    parser.add_argument(
        "--ocr", action="store_true", help="OCR up to three low-text pages in each PDF"
    )
    args = parser.parse_args()
    run(args.archive, args.output, args.workers, args.ocr)
