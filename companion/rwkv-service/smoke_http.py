"""Smoke test HTTP: /health, /sync, /query dengan riwayat sintetis."""

from __future__ import annotations

import json
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:42510"

CARDS = [
    {"card_id": 11, "note_id": 101, "deck_id": 1, "preset_id": 1},
    {"card_id": 12, "note_id": 102, "deck_id": 1, "preset_id": 1},
]


def post(path: str, payload: dict) -> dict:
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", "replace")
        raise SystemExit(f"{path} -> HTTP {err.code}: {body}") from None


def main() -> None:
    with urllib.request.urlopen(BASE + "/health", timeout=10) as res:
        print("health:", json.loads(res.read().decode("utf-8")))

    rows = []
    day = 0
    for card in CARDS:
        for rating, elapsed in [(3, 0), (3, 1), (3, 3), (3, 8)]:
            rows.append(
                {
                    **card,
                    "day_offset": day,
                    "elapsed_days": elapsed,
                    "elapsed_seconds": elapsed * 86400,
                    "duration": 7.5,
                    "state": 0 if day == 0 else 2,
                    "rating": rating,
                }
            )
            day += 1

    print("sync:", post("/sync", {"userId": "smoke", "rows": rows}))

    queries = [
        {
            **card,
            "day_offset": 7,
            "elapsed_days": 10,
            "elapsed_seconds": 10 * 86400,
            "duration": 0,
            "state": 2,
            "rating": 0,
        }
        for card in CARDS
    ]
    result = post("/query", {"userId": "smoke", "rows": queries})
    print("query:", result)
    for score in result["scores"]:
        assert 0.0 <= score <= 1.0
    print("OK")


if __name__ == "__main__":
    main()
