"""Bangun bank soal latihan (Exercise) untuk web Philia.

Sumber: folder n4-bank-soal (data/N4/*/editorial_N4_*.json + tr/out/*.json).
Output: public/data/jlpt-n4.json (dipakai tab "Latihan" / Exercise).

Jalankan:  python scripts/build-exercise-bank.py "C:\\path\\ke\\n4-bank-soal"
"""

from __future__ import annotations

import html
import json
import re
import sys
from pathlib import Path

DEFAULT_SOURCE = Path(r"C:\Users\mmaul\Documents\Default Project\n4-bank-soal")
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "jlpt-n4.json"

TASKS = {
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

TASK_LABELS = {
    "reading_test": "Cara baca",
    "orthography_test": "Ejaan kanji",
    "vocabulary": "Isi rumpang",
    "paraphrase": "Makna serupa",
    "usage": "Penggunaan kata",
    "grammar": "Tata bahasa",
    "sentence_composition": "Susun kalimat",
    "cloze": "Isian teks",
    "reading": "Pemahaman bacaan",
    "information_retrieval": "Cari informasi",
}

BLOCK_TYPES = {"passage", "table", "notice", "note"}

AUTO_NOTE = {
    "reading_test": "Kata yang digarisbawahi dibaca: {ans}",
    "orthography_test": "Bentuk kanji yang tepat: {ans}",
    "vocabulary": "Kata yang pas untuk mengisi bagian rumpang: {ans}",
    "paraphrase": "Kalimat yang maknanya paling dekat: {ans}",
    "usage": "Pemakaian kata yang paling tepat: {ans}",
    "grammar": "Bentuk yang tepat untuk melengkapi kalimat: {ans}",
    "sentence_composition": "Potongan yang menempati bintang: {ans}",
    "cloze": "Isian yang tepat untuk bagian ini: {ans}",
    "reading": "Jawaban yang sesuai dengan bacaan: {ans}",
    "information_retrieval": "Informasi yang sesuai dengan bacaan: {ans}",
}

MONTHS = {7: "Jul", 12: "Des"}

ALLOWED_TAGS = {"u", "b", "i", "em", "strong", "br", "ruby", "rt", "rb"}


def html_block(value) -> str:
    """Ambil HTML dari struktur editorial ({html: ...} atau string)."""
    if isinstance(value, dict):
        value = value.get("html") or value.get("text") or ""
    if not isinstance(value, str):
        return ""
    return value.strip()


def clean_html(text: str) -> str:
    """Sederhanakan HTML: buang atribut & tag yang tidak dipakai UI."""
    if not text:
        return ""

    text = re.sub(r"<script[\s\S]*?</script>", "", text, flags=re.I)
    text = re.sub(r"<style[\s\S]*?</style>", "", text, flags=re.I)

    def strip_attrs(match: re.Match) -> str:
        closing, tag = match.group(1), match.group(2).lower()
        if tag not in ALLOWED_TAGS:
            return ""
        return f"<{tag}>" if not closing else f"</{tag}>"

    text = re.sub(r"<\s*(/?)\s*([a-zA-Z0-9]+)[^>]*>", strip_attrs, text)
    text = re.sub(r"<br\s*/?>", "<br>", text, flags=re.I)
    # rapikan spasi/newline berlebih
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def plain_text(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text or "")
    return html.unescape(text).strip()


def clean_question(text: str) -> str:
    text = clean_html(text)
    # nomor soal di awal ("8このへやは...") dipisah biar rapi
    text = re.sub(r"^(\d{1,3})\s*", "", text)
    return text.strip()


def exam_label(unit: str) -> str:
    m = re.match(r"^N4_(\d{2})_(\d{4})$", unit)
    if m:
        month = int(m.group(1))
        return f"{MONTHS.get(month, m.group(1))} {m.group(2)}"
    m = re.match(r"^N4_sample_(\d{4})$", unit)
    if m:
        return f"Sample {m.group(1)}"
    m = re.match(r"^N4_workbook_(\d{4})$", unit)
    if m:
        return f"Workbook {m.group(1)}"
    m = re.match(r"^N4_(\d{4})$", unit)
    if m:
        return m.group(1)
    return unit


def load_translations(source: Path) -> dict[str, str]:
    merged: dict[str, str] = {}
    folder = source / "tr" / "out"
    if not folder.exists():
        return merged
    for path in sorted(folder.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            continue
        for item in data:
            key = str(item.get("key", "")).strip()
            text = (item.get("text") or "").strip()
            if key and text:
                merged[key] = text
    return merged


def load_sessions(source: Path) -> list[dict]:
    sessions = []
    for path in sorted((source / "data" / "N4").glob("*/editorial_*.json")):
        try:
            sessions.append(json.loads(path.read_text(encoding="utf-8")))
        except (ValueError, OSError) as err:
            print(f"  ! lewati {path.name}: {err}")
    return sessions


def extract_cards(sessions: list[dict], translations: dict[str, str]) -> list[dict]:
    cards: list[dict] = []
    for session in sessions:
        unit = session["unit"]
        label = exam_label(unit)
        layout = session.get("layout", {}).get("sections", {})
        for section in session["sections"]:
            task = layout.get(section["id"], {}).get("task") or ""
            bucket = TASKS.get(task, "mojigoi")
            passage = ""
            number = 0
            for item in section["items"]:
                itype = item.get("type")
                if itype == "example":
                    continue
                if itype in BLOCK_TYPES:
                    passage = clean_html(html_block(item.get("content")))
                    continue
                if "key" not in item or not item.get("options"):
                    continue
                try:
                    key = int(item["key"])
                except (TypeError, ValueError):
                    continue
                options = [clean_html(html_block(o)) for o in item["options"]][:4]
                if len(options) < 4 or key < 1 or key > len(options):
                    continue
                number += 1
                question = clean_question(html_block(item.get("stem")))
                if not question:
                    continue
                translated = translations.get(f"{unit}|{item.get('id', '')}")
                if translated:
                    translated = re.sub(
                        r"^\s*Kunci\s*:[^\n]*\n?", "", translated, count=1
                    )
                    note = clean_html(translated).replace("\n", "<br>")
                else:
                    raw = clean_html(html_block(item.get("explanation")))
                    note = raw.replace("\n", "<br>")
                if not plain_text(note):
                    auto = AUTO_NOTE.get(task, "Jawaban yang benar: {ans}")
                    note = auto.format(ans=plain_text(options[key - 1]))

                cards.append(
                    {
                        "id": f"{unit}-{item.get('id', '')}",
                        "u": unit,
                        "l": label,
                        "b": bucket,
                        "t": TASK_LABELS.get(task, task or "Latihan"),
                        "n": str(number),
                        "q": question,
                        "p": passage,
                        "o": options,
                        "k": key,
                        "x": note,
                    }
                )
    return cards


def main() -> None:
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    if not (source / "data" / "N4").exists():
        raise SystemExit(f"Sumber tidak ditemukan: {source}")

    sessions = load_sessions(source)
    translations = load_translations(source)
    cards = extract_cards(sessions, translations)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "version": 1,
        "source": "KOMPE JLPT N4 (astraJLPT editorial)",
        "cards": cards,
    }
    OUT.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    counts: dict[str, int] = {}
    for card in cards:
        counts[card["b"]] = counts.get(card["b"], 0) + 1
    print(f"cards={len(cards)} {counts} exams={len(sessions)}")
    print(f"out={OUT} size={OUT.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
