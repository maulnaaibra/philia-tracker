"""Sinkronisasi statistik review harian Anki -> Philia Tracker (Self-Hosted Supabase RPC)."""

from __future__ import annotations

import datetime
import json
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, List, Optional, Tuple

DEFAULT_API_URL = "https://api.philiatracker.my.id"
DEFAULT_ANON_KEY = "__PHILIA_PUBLIC_ANON_KEY__"
SYNC_TIMEOUT_SEC = 12
MAX_DAYS_BACK = 31

_sync_lock = threading.Lock()
_sync_in_flight = False
_last_auto_sync_ts = 0.0
_last_deck_label = ""


def _effective_anon_key(cfg: Dict[str, Any]) -> str:
    override = str(cfg.get("api_key") or "").strip()
    if override:
        return override
    if DEFAULT_ANON_KEY and not DEFAULT_ANON_KEY.startswith("__PHILIA_"):
        return DEFAULT_ANON_KEY
    return ""


def _parse_deck_filters(raw_filter: str) -> List[str]:
    return [part.strip().lower() for part in str(raw_filter or "").split(",") if part.strip()]


def _resolve_filtered_deck_ids(col: Any, filters: List[str]) -> Tuple[Optional[List[int]], str]:
    if not filters:
        return None, ""
    matched_ids: List[int] = []
    matched_names: List[str] = []
    try:
        items = col.decks.all_names_and_ids()
    except Exception:
        return None, ""
    for item in items:
        name = str(getattr(item, "name", "") or "")
        did = int(getattr(item, "id", 0) or 0)
        if not name or not did:
            continue
        low = name.lower()
        if any(f in low for f in filters):
            matched_ids.append(did)
            top = name.split("::", 1)[0]
            if top not in matched_names:
                matched_names.append(top)
    if not matched_ids:
        return [], ", ".join(filters)[:80]
    label = ", ".join(matched_names)[:80]
    return matched_ids, label


def collect_anki_stats(
    col: Any,
    days_back: int = 7,
    deck_filter: str = "",
) -> Tuple[List[Dict[str, Any]], int]:
    """Kumpulkan statistik harian & streak dari database Anki (WAJIB dipanggil di main thread)."""
    days_back = max(1, min(MAX_DAYS_BACK, int(days_back or 7)))
    filters = _parse_deck_filters(deck_filter)
    deck_ids, deck_label = _resolve_filtered_deck_ids(col, filters)
    if deck_ids is not None and len(deck_ids) == 0:
        return [], 0

    now_sec = int(time.time())
    try:
        day_cutoff = int(col.sched.day_cutoff)
    except Exception:
        today_local = datetime.date.today()
        tomorrow = today_local + datetime.timedelta(days=1)
        day_cutoff = int(datetime.datetime.combine(tomorrow, datetime.time.min).timestamp())

    today_start_sec = day_cutoff - 86400
    today_date = datetime.date.fromtimestamp(max(0, today_start_sec + 43200))
    window_start_ms = (today_start_sec - (days_back - 1) * 86400) * 1000
    # Scan up to 365 days back for streak calculation
    streak_start_ms = (today_start_sec - 365 * 86400) * 1000

    did_clause = ""
    did_params: List[Any] = []
    if deck_ids is not None:
        placeholders = ",".join("?" for _ in deck_ids)
        did_clause = f" JOIN cards c ON c.id = r.cid WHERE c.did IN ({placeholders}) "
        did_params = list(deck_ids)

    # 1) Active days for streak
    streak_sql = (
        f"SELECT r.id FROM revlog r {did_clause} "
        + ("AND" if did_clause else "WHERE")
        + " r.id >= ?"
    )
    active_dates: set[datetime.date] = set()
    for (rid_ms,) in col.db.execute(streak_sql, *did_params, streak_start_ms):
        sec = int(rid_ms) // 1000
        offset_days = (sec - today_start_sec) // 86400
        d = today_date + datetime.timedelta(days=int(offset_days))
        active_dates.add(d)

    streak = 0
    cursor = today_date if today_date in active_dates else (today_date - datetime.timedelta(days=1))
    while cursor in active_dates:
        streak += 1
        cursor -= datetime.timedelta(days=1)

    # 2) Reviews & duration inside sync window
    rev_sql = (
        f"SELECT r.id, r.time FROM revlog r {did_clause} "
        + ("AND" if did_clause else "WHERE")
        + " r.id >= ?"
    )
    reviews_by_date: Dict[datetime.date, int] = {}
    ms_by_date: Dict[datetime.date, int] = {}
    for rid_ms, dur_ms in col.db.execute(rev_sql, *did_params, window_start_ms):
        sec = int(rid_ms) // 1000
        offset_days = (sec - today_start_sec) // 86400
        if offset_days < -(days_back - 1) or offset_days > 1:
            continue
        d = today_date + datetime.timedelta(days=int(offset_days))
        reviews_by_date[d] = reviews_by_date.get(d, 0) + 1
        ms_by_date[d] = ms_by_date.get(d, 0) + max(0, min(600000, int(dur_ms or 0)))

    # 3) Newly introduced cards inside sync window (first revlog per cid)
    new_cards_by_date: Dict[datetime.date, int] = {}
    if deck_ids is not None:
        placeholders = ",".join("?" for _ in deck_ids)
        first_sql = (
            f"SELECT MIN(r.id) AS first_id FROM revlog r "
            f"JOIN cards c ON c.id = r.cid "
            f"WHERE c.did IN ({placeholders}) "
            f"GROUP BY r.cid HAVING first_id >= ?"
        )
        first_params: List[Any] = [*deck_ids, window_start_ms]
    else:
        first_sql = (
            "SELECT MIN(id) AS first_id FROM revlog "
            "GROUP BY cid HAVING first_id >= ?"
        )
        first_params = [window_start_ms]

    for (first_ms,) in col.db.execute(first_sql, *first_params):
        sec = int(first_ms) // 1000
        offset_days = (sec - today_start_sec) // 86400
        if offset_days < -(days_back - 1) or offset_days > 1:
            continue
        d = today_date + datetime.timedelta(days=int(offset_days))
        new_cards_by_date[d] = new_cards_by_date.get(d, 0) + 1

    # Build day payloads
    days: List[Dict[str, Any]] = []
    all_dates = sorted(set(reviews_by_date.keys()) | set(new_cards_by_date.keys()))
    for d in all_dates:
        rev_count = reviews_by_date.get(d, 0)
        new_count = new_cards_by_date.get(d, 0)
        dur_min = max(1, round(ms_by_date.get(d, 0) / 60000.0)) if (rev_count > 0 or new_count > 0) else 0
        if rev_count <= 0 and new_count <= 0 and dur_min <= 0:
            continue
        days.append(
            {
                "logged_date": d.isoformat(),
                "reviews": rev_count,
                "new_cards": new_count,
                "duration_minutes": dur_min,
                "deck_label": deck_label,
            }
        )

    _ = now_sec
    return days, streak


def post_sync_payload(
    api_url: str,
    anon_key: str,
    sync_token: str,
    days: List[Dict[str, Any]],
    streak: int,
) -> Dict[str, Any]:
    endpoint = api_url.rstrip("/") + "/rest/v1/rpc/anki_addon_sync"
    body = json.dumps(
        {
            "p_token": sync_token.strip(),
            "p_days": days,
            "p_streak": int(streak),
        }
    ).encode("utf-8")

    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if anon_key:
        headers["apikey"] = anon_key
        headers["Authorization"] = f"Bearer {anon_key}"

    req = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=SYNC_TIMEOUT_SEC) as resp:
            raw = resp.read(256 * 1024).decode("utf-8", errors="replace")
            data = json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as exc:
        err_body = ""
        try:
            err_body = exc.read(4096).decode("utf-8", errors="replace")
        except Exception:
            pass
        raise RuntimeError(f"HTTP {exc.code}: {err_body[:180] or exc.reason}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Tidak bisa terhubung ke server: {exc.reason}") from exc

    if not isinstance(data, dict):
        raise RuntimeError("Respons server tidak valid.")
    if data.get("ok") is not True:
        code = str(data.get("error") or "sync_failed")
        if code == "invalid_token":
            raise RuntimeError("Sync Token tidak valid atau sudah dicabut. Buat token baru di Pengaturan Web.")
        raise RuntimeError(f"Sinkronisasi gagal: {code}")
    return data


def trigger_sync(
    col: Any,
    cfg: Dict[str, Any],
    manual: bool,
    on_done: Callable[[bool, str, Optional[Dict[str, Any]]], None],
    force: bool = False,
) -> bool:
    """Mulai sinkronisasi di background thread. Return False jika di-skip (throttle/busy/no token)."""
    global _sync_in_flight, _last_auto_sync_ts

    token = str(cfg.get("sync_token") or "").strip()
    if not token:
        if manual or force:
            on_done(False, "Sync Token belum diisi. Buka Tools → Philia Tracker → Pengaturan & Token.", None)
        return False

    if not manual and not force:
        if not bool(cfg.get("auto_sync", True)):
            return False
        interval_min = max(1, int(cfg.get("sync_interval_minutes") or 15))
        if (time.time() - _last_auto_sync_ts) < interval_min * 60:
            return False

    with _sync_lock:
        if _sync_in_flight:
            if manual or force:
                on_done(False, "Sinkronisasi sedang berjalan, mohon tunggu sebentar.", None)
            return False
        _sync_in_flight = True

    try:
        days, streak = collect_anki_stats(
            col,
            days_back=int(cfg.get("sync_days_back") or 7),
            deck_filter=str(cfg.get("deck_filter") or ""),
        )
    except Exception as exc:
        with _sync_lock:
            _sync_in_flight = False
        if manual or force:
            on_done(False, f"Gagal membaca statistik Anki: {exc}", None)
        return False

    if not days:
        with _sync_lock:
            _sync_in_flight = False
        _last_auto_sync_ts = time.time()
        if manual or force:
            on_done(True, "Belum ada review Anki dalam periode sync yang dipilih.", {"synced_days": 0, "streak": streak})
        return True

    api_url = str(cfg.get("api_url") or DEFAULT_API_URL).strip() or DEFAULT_API_URL
    anon_key = _effective_anon_key(cfg)

    def _worker() -> None:
        global _sync_in_flight, _last_auto_sync_ts
        try:
            res = post_sync_payload(api_url, anon_key, token, days, streak)
            _last_auto_sync_ts = time.time()
            today_iso = datetime.date.today().isoformat()
            today_row = next((d for d in days if d["logged_date"] == today_iso), None)
            if today_row:
                summary = (
                    f"{today_row['reviews']} review · {today_row['new_cards']} baru · "
                    f"{today_row['duration_minutes']} mnt · streak {streak} hari"
                )
            else:
                summary = f"{res.get('synced_days', len(days))} hari tersinkron · streak {streak} hari"
            on_done(True, summary, res)
        except Exception as exc:
            on_done(False, str(exc), None)
        finally:
            with _sync_lock:
                _sync_in_flight = False

    thread = threading.Thread(target=_worker, name="PhiliaTrackerAnkiSync", daemon=True)
    thread.start()
    return True
