"""Sinkronisasi statistik review harian Anki -> Philia Tracker (Self-Hosted Supabase RPC).

Fitur utama:
- Pembacaan SQLite `revlog` per tanggal lokal & nama deck utama (batas AFK 60s/kartu).
- Payload idempotent (`logged_date`, `dedupe_key`) agar backend melakukan UPSERT tanpa duplikat.
- Antrean offline lokal (`user_files/pending_sync.json`) dengan retry exponential backoff diam-diam.
- Flush aman dengan timeout singkat saat Anki ditutup (`profile_will_close`).
"""

from __future__ import annotations

import datetime
import json
import os
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, List, Optional, Tuple

DEFAULT_API_URL = "https://api.philiatracker.my.id"
DEFAULT_ANON_KEY = "__PHILIA_PUBLIC_ANON_KEY__"
SYNC_TIMEOUT_SEC = 15
TRANSIENT_HTTP_CODES = (429, 500, 502, 503, 504)
MAX_DAYS_BACK = 31
MAX_CARD_MS = 60000  # Anti-AFK cap: maks 60 detik aktif per kartu
BACKOFF_STEPS_SEC = (30.0, 60.0, 120.0, 300.0, 600.0)

_ADDON_DIR = os.path.dirname(os.path.abspath(__file__))
_QUEUE_DIR = os.path.join(_ADDON_DIR, "user_files")
_QUEUE_FILE = os.path.join(_QUEUE_DIR, "pending_sync.json")

_sync_lock = threading.Lock()
_queue_lock = threading.Lock()
_sync_in_flight = False
_last_auto_sync_ts = 0.0
_last_attempt_ts = 0.0
_retry_count = 0
_next_retry_ts = 0.0
_last_revlog_cursor = 0


def _effective_anon_key(cfg: Dict[str, Any]) -> str:
    override = str(cfg.get("api_key") or "").strip()
    if override:
        return override
    if DEFAULT_ANON_KEY and not DEFAULT_ANON_KEY.startswith("__PHILIA_"):
        return DEFAULT_ANON_KEY
    return ""


def _get_addon_version() -> str:
    try:
        from . import updater

        return str(updater.get_running_version() or "1.3.6").strip()
    except Exception:
        return "1.3.6"


def _build_user_agent(version: Optional[str] = None) -> str:
    ver = version or _get_addon_version()
    return f"Mozilla/5.0 (Windows NT 10.0; Win64; x64) PhiliaTrackerAnkiAddon/{ver} (+https://philiatracker.my.id)"


def _parse_deck_filters(raw_filter: str) -> List[str]:
    return [part.strip().lower() for part in str(raw_filter or "").split(",") if part.strip()]


def _load_deck_maps(col: Any) -> Tuple[Dict[int, Tuple[int, str]], Dict[str, int]]:
    """Petakan did -> (top_deck_id, top_deck_name) serta top_deck_name -> top_deck_id."""
    id_to_top: Dict[int, Tuple[int, str]] = {}
    name_to_id: Dict[str, int] = {}
    try:
        items = list(col.decks.all_names_and_ids())
    except Exception:
        return id_to_top, name_to_id

    # Pass 1: record top-level deck IDs
    for item in items:
        name = str(getattr(item, "name", "") or "").strip()
        did = int(getattr(item, "id", 0) or 0)
        if not name or not did:
            continue
        if "::" not in name:
            name_to_id[name] = did

    # Pass 2: map every deck & subdeck to its clean top-level deck
    for item in items:
        name = str(getattr(item, "name", "") or "").strip()
        did = int(getattr(item, "id", 0) or 0)
        if not name or not did:
            continue
        top_name = name.split("::", 1)[0].strip()
        top_id = name_to_id.get(top_name, did)
        name_to_id.setdefault(top_name, top_id)
        id_to_top[did] = (top_id, top_name)
    return id_to_top, name_to_id


def _resolve_filtered_deck_ids(
    col: Any,
    filters: List[str],
    id_to_top: Dict[int, Tuple[int, str]],
) -> Tuple[Optional[List[int]], str]:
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
            top = id_to_top.get(did, (did, name.split("::", 1)[0].strip()))[1]
            if top and top not in matched_names:
                matched_names.append(top)
    if not matched_ids:
        return [], ", ".join(filters)[:80]
    return matched_ids, ", ".join(matched_names)[:80]


def _read_pending_queue_unlocked() -> Dict[str, Any]:
    if not os.path.exists(_QUEUE_FILE):
        return {"days": {}, "streak": 0, "updated_at": ""}
    try:
        with open(_QUEUE_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            return {"days": {}, "streak": 0, "updated_at": ""}
        days = data.get("days")
        if not isinstance(days, dict):
            days = {}
        return {
            "days": days,
            "streak": int(data.get("streak") or 0),
            "updated_at": str(data.get("updated_at") or ""),
        }
    except Exception:
        return {"days": {}, "streak": 0, "updated_at": ""}


def _write_pending_queue_unlocked(state: Dict[str, Any]) -> None:
    try:
        os.makedirs(_QUEUE_DIR, exist_ok=True)
        tmp = _QUEUE_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False)
        os.replace(tmp, _QUEUE_FILE)
    except Exception:
        pass


def get_pending_queue_count() -> int:
    with _queue_lock:
        state = _read_pending_queue_unlocked()
        return len(state.get("days") or {})


def load_pending_queue() -> Tuple[List[Dict[str, Any]], int]:
    with _queue_lock:
        state = _read_pending_queue_unlocked()
        days_map = state.get("days") or {}
        days = [days_map[k] for k in sorted(days_map.keys()) if isinstance(days_map[k], dict)]
        return days, int(state.get("streak") or 0)


def enqueue_pending_sync(days: List[Dict[str, Any]], streak: int) -> None:
    if not days:
        return
    with _queue_lock:
        state = _read_pending_queue_unlocked()
        days_map = dict(state.get("days") or {})
        for row in days:
            date_key = str(row.get("logged_date") or "").strip()
            if date_key:
                days_map[date_key] = row
        # Keep only the 31 most recent dates in offline queue
        if len(days_map) > MAX_DAYS_BACK:
            for old_key in sorted(days_map.keys())[:-MAX_DAYS_BACK]:
                days_map.pop(old_key, None)
        state["days"] = days_map
        state["streak"] = max(int(streak or 0), int(state.get("streak") or 0))
        state["updated_at"] = datetime.datetime.now().isoformat(timespec="seconds")
        _write_pending_queue_unlocked(state)


def clear_pending_queue() -> None:
    with _queue_lock:
        try:
            if os.path.exists(_QUEUE_FILE):
                os.remove(_QUEUE_FILE)
        except Exception:
            pass


def reset_backoff() -> None:
    global _retry_count, _next_retry_ts
    _retry_count = 0
    _next_retry_ts = 0.0


def _schedule_backoff() -> None:
    global _retry_count, _next_retry_ts
    idx = min(_retry_count, len(BACKOFF_STEPS_SEC) - 1)
    delay = BACKOFF_STEPS_SEC[idx]
    _retry_count += 1
    _next_retry_ts = time.time() + delay


def should_retry_now() -> bool:
    return get_pending_queue_count() > 0 and time.time() >= _next_retry_ts


def get_last_sync_ts() -> float:
    return _last_auto_sync_ts


def _merge_days(
    queued_days: List[Dict[str, Any]],
    fresh_days: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    by_date: Dict[str, Dict[str, Any]] = {}
    for row in queued_days:
        key = str(row.get("logged_date") or "").strip()
        if key:
            by_date[key] = row
    for row in fresh_days:
        key = str(row.get("logged_date") or "").strip()
        if key:
            by_date[key] = row
    keys = sorted(by_date.keys())[-MAX_DAYS_BACK:]
    return [by_date[k] for k in keys]


def collect_anki_stats(
    col: Any,
    days_back: int = 7,
    deck_filter: str = "",
) -> Tuple[List[Dict[str, Any]], int]:
    """Kumpulkan statistik harian & streak dari database Anki (WAJIB dipanggil di main thread)."""
    global _last_revlog_cursor

    days_back = max(1, min(MAX_DAYS_BACK, int(days_back or 7)))
    id_to_top, _ = _load_deck_maps(col)
    filters = _parse_deck_filters(deck_filter)
    deck_ids, filter_deck_label = _resolve_filtered_deck_ids(col, filters, id_to_top)
    if deck_ids is not None and len(deck_ids) == 0:
        return [], 0

    try:
        day_cutoff = int(col.sched.day_cutoff)
    except Exception:
        today_local = datetime.date.today()
        tomorrow = today_local + datetime.timedelta(days=1)
        day_cutoff = int(datetime.datetime.combine(tomorrow, datetime.time.min).timestamp())

    today_start_sec = day_cutoff - 86400
    today_date = datetime.date.fromtimestamp(max(0, today_start_sec + 43200))
    window_start_ms = (today_start_sec - (days_back - 1) * 86400) * 1000
    streak_start_ms = (today_start_sec - 365 * 86400) * 1000

    did_join = ""
    did_where = " WHERE r.id >= ?"
    did_params: List[Any] = []
    if deck_ids is not None:
        placeholders = ",".join("?" for _ in deck_ids)
        did_join = " JOIN cards c ON c.id = r.cid "
        did_where = f" WHERE c.did IN ({placeholders}) AND r.id >= ?"
        did_params = list(deck_ids)

    # 1) Active days for streak
    streak_sql = f"SELECT r.id FROM revlog r{did_join}{did_where}"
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

    # 2) Reviews, active duration (60s AFK cap), and deck breakdown inside sync window
    if deck_ids is not None:
        placeholders = ",".join("?" for _ in deck_ids)
        rev_sql = (
            f"SELECT r.id, r.time, c.did FROM revlog r "
            f"JOIN cards c ON c.id = r.cid "
            f"WHERE c.did IN ({placeholders}) AND r.id >= ?"
        )
        rev_params: List[Any] = [*deck_ids, window_start_ms]
    else:
        rev_sql = (
            "SELECT r.id, r.time, c.did FROM revlog r "
            "LEFT JOIN cards c ON c.id = r.cid "
            "WHERE r.id >= ?"
        )
        rev_params = [window_start_ms]

    reviews_by_date: Dict[datetime.date, int] = {}
    ms_by_date: Dict[datetime.date, int] = {}
    deck_stats_by_date: Dict[datetime.date, Dict[int, Dict[str, Any]]] = {}
    max_seen_ms = _last_revlog_cursor

    for rid_ms, dur_ms, raw_did in col.db.execute(rev_sql, *rev_params):
        rid_int = int(rid_ms or 0)
        if rid_int > max_seen_ms:
            max_seen_ms = rid_int
        sec = rid_int // 1000
        offset_days = (sec - today_start_sec) // 86400
        if offset_days < -(days_back - 1) or offset_days > 1:
            continue
        d = today_date + datetime.timedelta(days=int(offset_days))
        capped_ms = max(0, min(MAX_CARD_MS, int(dur_ms or 0)))

        reviews_by_date[d] = reviews_by_date.get(d, 0) + 1
        ms_by_date[d] = ms_by_date.get(d, 0) + capped_ms

        did_int = int(raw_did or 0)
        top_id, top_name = id_to_top.get(did_int, (did_int or 0, "Umum"))
        per_date = deck_stats_by_date.setdefault(d, {})
        bucket = per_date.get(top_id)
        if bucket is None:
            per_date[top_id] = {"deck_id": top_id, "deck_name": top_name, "reviews": 1, "ms": capped_ms}
        else:
            bucket["reviews"] += 1
            bucket["ms"] += capped_ms

    _last_revlog_cursor = max_seen_ms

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

    # Build 1 idempotent daily payload per date (compatible with server UPSERT RPC)
    days: List[Dict[str, Any]] = []
    all_dates = sorted(set(reviews_by_date.keys()) | set(new_cards_by_date.keys()))
    for d in all_dates:
        rev_count = reviews_by_date.get(d, 0)
        new_count = new_cards_by_date.get(d, 0)
        total_ms = ms_by_date.get(d, 0)
        dur_min = max(1, round(total_ms / 60000.0)) if (rev_count > 0 or new_count > 0) else 0
        if rev_count <= 0 and new_count <= 0 and dur_min <= 0:
            continue

        deck_buckets = sorted(
            (deck_stats_by_date.get(d) or {}).values(),
            key=lambda b: (-int(b["reviews"]), str(b["deck_name"])),
        )
        primary_deck_id = int(deck_buckets[0]["deck_id"]) if deck_buckets else 0
        if filter_deck_label:
            day_deck_label = filter_deck_label
        else:
            unique_names: List[str] = []
            for b in deck_buckets:
                nm = str(b["deck_name"] or "").strip()
                if nm and nm not in unique_names:
                    unique_names.append(nm)
            day_deck_label = ", ".join(unique_names)[:80]

        decks_summary = [
            {
                "deck_id": int(b["deck_id"]),
                "deck_name": str(b["deck_name"])[:60],
                "reviews": int(b["reviews"]),
                "duration_minutes": max(1, round(int(b["ms"]) / 60000.0)),
            }
            for b in deck_buckets[:10]
        ]

        days.append(
            {
                "logged_date": d.isoformat(),
                "dedupe_key": f"anki:{d.isoformat()}:{primary_deck_id}",
                "reviews": rev_count,
                "new_cards": new_count,
                "duration_minutes": dur_min,
                "deck_label": day_deck_label,
                "decks": decks_summary,
            }
        )

    return days, streak


def post_sync_payload(
    api_url: str,
    anon_key: str,
    sync_token: str,
    days: List[Dict[str, Any]],
    streak: int,
    timeout_sec: float = SYNC_TIMEOUT_SEC,
) -> Dict[str, Any]:
    if not str(anon_key or "").strip():
        raise RuntimeError(
            "API key publik tidak tersedia di add-on. Unduh ulang versi terbaru atau isi api_key di config."
        )

    clean_key = str(anon_key).strip()
    ver = _get_addon_version()
    endpoint = api_url.rstrip("/") + "/rest/v1/rpc/anki_addon_sync"
    body = json.dumps(
        {
            "p_token": sync_token.strip(),
            "p_days": days,
            "p_streak": int(streak),
        }
    ).encode("utf-8")

    headers = {
        "User-Agent": _build_user_agent(ver),
        "Content-Type": "application/json; charset=utf-8",
        "Accept": "application/json",
        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
        "X-Client-Info": f"philia-anki-addon/{ver}",
        "apikey": clean_key,
        "Authorization": f"Bearer {clean_key}",
    }

    max_attempts = 2 if timeout_sec > 4.0 else 1
    data: Any = None
    for attempt in range(1, max_attempts + 1):
        req = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                raw = resp.read(256 * 1024).decode("utf-8", errors="replace")
                data = json.loads(raw) if raw.strip() else {}
            break
        except urllib.error.HTTPError as exc:
            err_body = ""
            try:
                err_body = exc.read(4096).decode("utf-8", errors="replace")
            except Exception:
                pass
            if exc.code in TRANSIENT_HTTP_CODES and attempt < max_attempts:
                time.sleep(1.0)
                continue
            low_body = err_body.lower()
            if exc.code == 403 and (
                "1010" in err_body
                or "cloudflare" in low_body
                or "access denied" in low_body
            ):
                raise RuntimeError(
                    "HTTP 403 (Cloudflare Error 1010): Permintaan diblokir Browser Integrity Check Cloudflare. "
                    "Perbarui add-on ke versi terbaru atau periksa WAF exception untuk api.philiatracker.my.id."
                ) from exc
            raise RuntimeError(f"HTTP {exc.code}: {err_body[:180] or exc.reason}") from exc
        except urllib.error.URLError as exc:
            if attempt < max_attempts:
                time.sleep(1.0)
                continue
            raise RuntimeError(f"Tidak bisa terhubung ke server: {exc.reason}") from exc

    if not isinstance(data, dict):
        raise RuntimeError("Respons server tidak valid.")
    if data.get("ok") is not True:
        code = str(data.get("error") or "sync_failed")
        if code == "invalid_token":
            raise RuntimeError("Sync Token tidak valid atau sudah dicabut. Hubungkan ulang di halaman Devices.")
        raise RuntimeError(f"Sinkronisasi gagal: {code}")
    return data


def _build_summary_stats(
    days: List[Dict[str, Any]],
    streak: int,
    res: Dict[str, Any],
) -> Tuple[str, Dict[str, int]]:
    today_iso = datetime.date.today().isoformat()
    today_row = next((d for d in days if d.get("logged_date") == today_iso), None)
    target = today_row or (days[-1] if days else None)
    if target:
        revs = int(target.get("reviews") or 0)
        news = int(target.get("new_cards") or 0)
        mins = int(target.get("duration_minutes") or 0)
        summary = f"{revs} review · {news} baru · {mins} mnt · streak {streak} hari"
        meta = {
            "reviews": revs,
            "new_cards": news,
            "duration_minutes": mins,
            "synced_days": int(res.get("synced_days") or len(days)),
        }
    else:
        summary = f"{res.get('synced_days', len(days))} hari tersinkron · streak {streak} hari"
        meta = {
            "reviews": 0,
            "new_cards": 0,
            "duration_minutes": 0,
            "synced_days": int(res.get("synced_days") or len(days)),
        }
    return summary, meta


def trigger_sync(
    col: Any,
    cfg: Dict[str, Any],
    manual: bool,
    on_done: Callable[[bool, str, Optional[Dict[str, Any]]], None],
    force: bool = False,
    min_gap_sec: float = 0.0,
) -> bool:
    """Mulai sinkronisasi di background thread. Return False jika di-skip (throttle/busy/no token)."""
    global _sync_in_flight, _last_auto_sync_ts, _last_attempt_ts

    token = str(cfg.get("sync_token") or "").strip()
    if not token:
        if manual or force:
            on_done(False, "Sync Token belum terhubung. Buka web Philia → Devices → Hubungkan Anki Otomatis.", None)
        return False

    now = time.time()
    if not manual:
        if not bool(cfg.get("auto_sync", True)):
            return False
        if force:
            if min_gap_sec > 0 and (now - _last_attempt_ts) < min_gap_sec:
                return False
        else:
            interval_min = max(1, int(cfg.get("sync_interval_minutes") or 5))
            if (now - _last_auto_sync_ts) < interval_min * 60:
                return False

    with _sync_lock:
        if _sync_in_flight:
            if manual:
                on_done(False, "Sinkronisasi sedang berjalan, mohon tunggu sebentar.", None)
            return False
        _sync_in_flight = True
        _last_attempt_ts = now

    try:
        fresh_days, fresh_streak = collect_anki_stats(
            col,
            days_back=int(cfg.get("sync_days_back") or 7),
            deck_filter=str(cfg.get("deck_filter") or ""),
        )
    except Exception as exc:
        with _sync_lock:
            _sync_in_flight = False
        if manual:
            on_done(False, f"Gagal membaca statistik Anki: {exc}", None)
        return False

    queued_days, queued_streak = load_pending_queue()
    days = _merge_days(queued_days, fresh_days)
    streak = max(fresh_streak, queued_streak)

    if not days:
        with _sync_lock:
            _sync_in_flight = False
        _last_auto_sync_ts = time.time()
        clear_pending_queue()
        reset_backoff()
        if manual:
            on_done(True, "Belum ada review Anki dalam periode sync yang dipilih.", {"synced_days": 0, "streak": streak})
        return True

    api_url = str(cfg.get("api_url") or DEFAULT_API_URL).strip() or DEFAULT_API_URL
    anon_key = _effective_anon_key(cfg)

    def _worker() -> None:
        global _sync_in_flight, _last_auto_sync_ts
        try:
            res = post_sync_payload(api_url, anon_key, token, days, streak)
            _last_auto_sync_ts = time.time()
            clear_pending_queue()
            reset_backoff()
            summary, stats_meta = _build_summary_stats(days, streak, res)
            enriched = dict(res)
            enriched["_stats"] = stats_meta
            on_done(True, summary, enriched)
        except Exception as exc:
            msg = str(exc)
            # Only enqueue offline/transient errors; never loop invalid tokens forever
            if "invalid_token" not in msg.lower() and "tidak valid" not in msg.lower():
                enqueue_pending_sync(days, streak)
                _schedule_backoff()
            on_done(False, msg, None)
        finally:
            with _sync_lock:
                _sync_in_flight = False

    thread = threading.Thread(target=_worker, name="PhiliaTrackerAnkiSync", daemon=True)
    thread.start()
    return True


def flush_on_close(col: Any, cfg: Dict[str, Any], timeout_sec: float = 3.0) -> None:
    """Flush singkat saat profil Anki ditutup; simpan ke antrean lokal jika sedang offline."""
    token = str(cfg.get("sync_token") or "").strip()
    if not token or not bool(cfg.get("auto_sync", True)) or col is None:
        return
    try:
        fresh_days, fresh_streak = collect_anki_stats(
            col,
            days_back=2,
            deck_filter=str(cfg.get("deck_filter") or ""),
        )
    except Exception:
        return

    queued_days, queued_streak = load_pending_queue()
    days = _merge_days(queued_days, fresh_days)
    streak = max(fresh_streak, queued_streak)
    if not days:
        return

    api_url = str(cfg.get("api_url") or DEFAULT_API_URL).strip() or DEFAULT_API_URL
    anon_key = _effective_anon_key(cfg)
    try:
        post_sync_payload(api_url, anon_key, token, days, streak, timeout_sec=timeout_sec)
        clear_pending_queue()
        reset_backoff()
    except Exception as exc:
        if "invalid_token" not in str(exc).lower() and "tidak valid" not in str(exc).lower():
            enqueue_pending_sync(days, streak)
