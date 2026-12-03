"""Self-test: replay riwayat sintetis lalu query R (tanpa HTTP)."""

from __future__ import annotations

import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

import torch  # noqa: E402
from rwkv_inference.process import RwkvInferenceProcess  # noqa: E402

MODEL = ROOT / "model" / "RWKV_trained_on_5000_10000.pth"

CARDS = [
    {"card_id": 11, "note_id": 101, "deck_id": 1, "preset_id": 1},
    {"card_id": 12, "note_id": 102, "deck_id": 1, "preset_id": 1},
    {"card_id": 13, "note_id": 103, "deck_id": 2, "preset_id": 1},
]


def build_rows():
    rows = []
    day = 0
    for card in CARDS:
        for reps, (rating, elapsed_days) in enumerate(
            [(3, 0), (3, 1), (3, 3), (3, 8)], start=1
        ):
            rows.append(
                {
                    **card,
                    "day_offset": day,
                    "elapsed_days": elapsed_days,
                    "elapsed_seconds": elapsed_days * 86400,
                    "duration": 7.5,
                    "state": 0 if reps == 1 else 2,
                    "rating": rating,
                }
            )
            day += 1
    return rows


def main() -> None:
    if not MODEL.exists():
        raise SystemExit(f"model tidak ada: {MODEL}")

    t0 = time.time()
    proc = RwkvInferenceProcess(
        model_path=MODEL, device=torch.device("cpu"), dtype=torch.float32
    )
    print(f"model dimuat dalam {time.time() - t0:.2f}s")

    rows = build_rows()
    t1 = time.time()
    for row in rows:
        proc.process_row(row)
    print(f"replay {len(rows)} review dalam {time.time() - t1:.2f}s")

    queries = []
    for card in CARDS:
        queries.append(
            {
                **card,
                "day_offset": rows[-1]["day_offset"],
                "elapsed_days": 10,
                "elapsed_seconds": 10 * 86400,
                "duration": 0,
                "state": 2,
                "rating": 0,
            }
        )
    t2 = time.time()
    scores = proc.imm_predict_many(queries)
    print(f"query {len(queries)} kartu dalam {time.time() - t2:.2f}s")

    for card, score in zip(CARDS, scores):
        value = float(score)
        print(f"card {card['card_id']}: R={value:.4f}")
        assert 0.0 <= value <= 1.0, "skor harus 0..1"

    print("OK")


if __name__ == "__main__":
    main()
