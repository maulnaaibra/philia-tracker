"""Scrape bank soal astraJLPT (per level & per tahun) untuk tab Latihan.

Sumber PDF ada di `astraJLPT-pdf/` (di laptop), tapi PDF-nya *tidak memuat
kunci jawaban*. Halaman `/papers/<exam>.html` di astra.philiaspace.my.id
adalah versi interaktif dari PDF yang sama dan memuat `data-key` (kunci),
jadi kunci diambil dari sana.

Output: public/data/jlpt-<level>.json
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

BASE = "https://astra.philiaspace.my.id"
ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "data"


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "philia-scrape"})
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read().decode("utf-8", "replace")


class TextExtractor(HTMLParser):
    """Ambil teks, buang elemen sr-only (duplikat aksesibilitas)."""

    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []
        self.skip = 0
        self.pending_br = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get("class") or "").split()
        if "sr-only" in classes:
            self.skip += 1
            return
        if self.skip:
            return
        if tag == "u" or "underline" in classes:
            self.parts.append("[[u]]")
        elif tag == "br":
            self.parts.append("\n")
        elif tag in ("p", "div", "li", "tr"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if self.skip:
            self.skip -= 1
            return
        if tag == "u":
            self.parts.append("[[/u]]")
        elif tag in ("p", "div", "li", "tr"):
            self.parts.append("\n")

    def handle_data(self, data):
        if self.skip:
            return
        self.parts.append(data)

    def text(self) -> str:
        raw = "".join(self.parts)
        raw = raw.replace("\u00a0", " ")
        lines = [re.sub(r"\s+", " ", line).strip() for line in raw.splitlines()]
        return "\n".join(line for line in lines if line).strip()


def clean_html(fragment: str) -> str:
    parser = TextExtractor()
    parser.feed(fragment)
    parser.close()
    return parser.text()


ARTICLE_RE = re.compile(
    r'<article class="question[^"]*"(?P<attrs>[^>]*)>(?P<body>.*?)</article>',
    re.S,
)
SECTION_RE = re.compile(
    r'<section class="exam-section[^"]*"(?P<attrs>[^>]*)>', re.S
)
ATTR_RE = re.compile(r'data-([a-z-]+)="([^"]*)"')

TASK_BUCKET = {
    "reading_test": "mojigoi",
    "orthography_test": "mojigoi",
    "vocabulary": "mojigoi",
    "paraphrase": "mojigoi",
    "usage": "mojigoi",
    "grammar": "bunpou",
    "sentence_composition": "bunpou",
    "cloze": "bunpou",
    "reading": "dokkai",
    "information_retrieval": "dokkai",
}
STEM_RE = re.compile(r'<div class="question-content"[^>]*>(?P<html>.*?)</div>', re.S)
OPTION_RE = re.compile(
    r'<label class="option"[^>]*>.*?</label>', re.S
)
OPTION_TEXT_RE = re.compile(
    r'<span class="option-text">(?P<html>.*?)</span>', re.S
)


def parse_paper(html: str) -> list[dict]:
    items = []
    for match in ARTICLE_RE.finditer(html):
        attrs = dict(ATTR_RE.findall(match.group("attrs")))
        if attrs.get("gradable") != "true":
            continue
        body = match.group("body")
        stem = STEM_RE.search(body)
        if not stem:
            continue
        # task dari <section class="exam-section" data-task="..."> terdekat sebelumnya
        task = ""
        for section in SECTION_RE.finditer(html, 0, match.start()):
            section_attrs = dict(ATTR_RE.findall(section.group("attrs")))
            task = section_attrs.get("task", task)
        options = []
        for opt in OPTION_RE.finditer(body):
            text = OPTION_TEXT_RE.search(opt.group(0))
            if text:
                options.append(clean_html(text.group("html")))
        if len(options) != 4:
            continue
        try:
            key = int(attrs.get("key") or 0)
        except ValueError:
            continue
        if key < 1 or key > 4:
            continue
        qid = attrs.get("question-id") or ""
        items.append(
            {
                "id": qid,
                "stem": clean_html(stem.group("html")),
                "options": options,
                "key": key,
                "section": qid.split("-")[0] if "-" in qid else "misc",
                "task": task,
                "bucket": TASK_BUCKET.get(task, "mojigoi"),
            }
        )
    return items


LEVEL_RE = re.compile(r"^N([1-5])_")
EXAM_RE = re.compile(r"^N(?P<level>[1-5])_(?P<rest>.+)$")


def exam_meta(name: str) -> dict:
    m = EXAM_RE.match(name)
    level = f"N{m.group('level')}" if m else "N?"
    rest = m.group("rest") if m else name
    year_match = re.search(r"(\d{4})", rest)
    year = year_match.group(1) if year_match else ""
    month = ""
    if "_07_" in rest:
        month = "07"
    elif "_12_" in rest:
        month = "12"
    kind = "ujian"
    if "workbook" in rest:
        kind = "workbook"
    elif "sample" in rest:
        kind = "sample"
    label = " ".join(
        part
        for part in [
            year,
            {"07": "Jul", "12": "Des"}.get(month, ""),
            "Workbook" if kind == "workbook" else ("Sample" if kind == "sample" else ""),
        ]
        if part
    )
    return {
        "exam": name,
        "level": level,
        "year": year,
        "month": month,
        "kind": kind,
        "label": label or name,
    }


def list_papers(level: str) -> list[str]:
    html = fetch(f"{BASE}/levels/{level}.html")
    links = re.findall(r'href="\.\./papers/([^"]+\.html)"', html)
    seen: list[str] = []
    for link in links:
        if link not in seen:
            seen.append(link)
    return seen


def main() -> None:
    levels = sys.argv[1:] or ["N5", "N4", "N3", "N2", "N1"]
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for level in levels:
        papers = list_papers(level)
        cards = []
        for paper in papers:
            name = paper.replace(".html", "")
            meta = exam_meta(name)
            try:
                html = fetch(f"{BASE}/papers/{paper}")
            except Exception as exc:
                print(f"  ! {paper}: {exc}")
                continue
            items = parse_paper(html)
            for index, item in enumerate(items, start=1):
                cards.append(
                    {
                        "id": f"{name}-{item['id'] or index}",
                        **meta,
                        "section": item["section"],
                        "bucket": item["bucket"],
                        "task": item["task"],
                        "no": index,
                        "q": item["stem"],
                        "o": item["options"],
                        "k": item["key"],
                    }
                )
            print(f"  {paper}: {len(items)} soal")

        payload = {
            "version": 2,
            "level": level,
            "source": "astraJLPT PDF papers (astra.philiaspace.my.id)",
            "cards": cards,
        }
        out = OUT_DIR / f"jlpt-{level.lower()}.json"
        out.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        print(f"{level}: {len(cards)} kartu -> {out.name} ({out.stat().st_size/1024:.0f} KB)")


if __name__ == "__main__":
    main()
