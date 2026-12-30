"""Bridge Discord Rich Presence dual-app untuk Philia Tracker Anki Add-on.

Menjalankan HTTP server lokal ringan di 127.0.0.1:8766 (fallback 8767-8770)
dengan auto-switch otomatis antara:
- Philia Tracker (1577000048607105204) saat di luar Reader
- Philia Reader  (1586982843488141324) saat membaca novel di Reader + cover publik

100% Python stdlib — tanpa Node.js, tanpa .env, dan tanpa Discord User Token.
"""

from __future__ import annotations

import atexit
import base64
import ctypes
import hashlib
import json
import os
import re
import signal
import socket
import struct
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, unquote, urlparse

from . import updater

APP_ID = "philia-companion"
PROTOCOL_VERSION = 1
JPOD101_PLACEHOLDER_MD5 = "7e2c2f954ef6051373ba916f000168dc"
JPOD101_PLACEHOLDER_SIZE = 52288


def _is_valid_audio_bytes(data: bytes, reject_jpod_placeholder: bool = False) -> bool:
    if not data or len(data) < 256 or len(data) > 4_000_000:
        return False
    stripped = data.lstrip()
    if not stripped or stripped[0] in (ord("<"), ord("{")):
        return False
    if reject_jpod_placeholder:
        if len(data) == JPOD101_PLACEHOLDER_SIZE:
            return False
        if hashlib.md5(data).hexdigest().lower() == JPOD101_PLACEHOLDER_MD5:
            return False
    return True


def _http_get_bytes(url: str, timeout_sec: float = 6.0) -> Tuple[bytes, str]:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
    )
    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
        ctype = (resp.headers.get("Content-Type") or "audio/mpeg").split(";")[0].strip().lower()
        return resp.read(4_000_001), ctype


def _fetch_audio_payload(
    mode: str, kanji: str = "", kana: str = "", text: str = ""
) -> Dict[str, Any]:
    clean_mode = "sentence" if mode == "sentence" else "word"
    clean_kanji = (kanji or "").strip()
    clean_kana = (kana or clean_kanji).strip()
    clean_text = (text or clean_kana or clean_kanji).strip()[:200]

    candidates: List[Tuple[str, str, bool]] = []
    if clean_mode == "sentence":
        if not clean_text:
            return {"ok": False, "error": "Teks kalimat kosong"}
        q_txt = urllib.parse.quote(clean_text, safe="")
        candidates.append(
            (
                "google-tts",
                f"https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q={q_txt}",
                False,
            )
        )
        candidates.append(
            (
                "philia-tts",
                f"https://audio.philiaspace.my.id/audio?text={q_txt}&speed=1.0",
                False,
            )
        )
    else:
        if not clean_kanji and not clean_kana:
            return {"ok": False, "error": "Kata kosong"}
        qk = urllib.parse.quote(clean_kanji or clean_kana, safe="")
        qr = urllib.parse.quote(clean_kana or clean_kanji, safe="")
        candidates.append(
            (
                "jpod101",
                f"https://assets.languagepod101.com/dictionary/japanese/audiomp3.php?kanji={qk}&kana={qr}",
                True,
            )
        )
        # Philia Audio Dict lookup -> append first valid audio URL dynamically below
        try:
            raw_json, _ = _http_get_bytes(
                f"https://audio.philiaspace.my.id/?term={qk}&reading={qr}", timeout_sec=4.0
            )
            parsed = json.loads(raw_json.decode("utf-8", errors="replace"))
            for item in (parsed.get("audioSources") or []):
                u = str((item or {}).get("url") or "").strip()
                if u.startswith(("https://", "http://")):
                    src_name = str((item or {}).get("name") or "philia-audio").strip()
                    candidates.append((src_name, u, False))
                    break
        except Exception:
            pass
        candidates.append(
            (
                "google-tts",
                f"https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q={qr}",
                False,
            )
        )

    last_err = "Audio tidak tersedia"
    for source_name, url, reject_jpod in candidates:
        try:
            raw, ctype = _http_get_bytes(url, timeout_sec=6.0)
            if not _is_valid_audio_bytes(raw, reject_jpod_placeholder=reject_jpod):
                last_err = f"{source_name}: placeholder/invalid ({len(raw)} B)"
                continue
            digest = hashlib.md5(raw).hexdigest().lower()
            mime = ctype if ctype.startswith(("audio/", "video/")) else "audio/mpeg"
            return {
                "ok": True,
                "source": source_name,
                "mimeType": mime,
                "byteLength": len(raw),
                "md5": digest,
                "data": base64.b64encode(raw).decode("ascii"),
            }
        except Exception as exc:
            last_err = f"{source_name}: {exc}"
    return {"ok": False, "error": last_err}
TRACKER_CLIENT_ID = "1577000048607105204"
READER_CLIENT_ID = "1586982843488141324"
ANKI_CLIENT_ID = "745326655395856514"
TRACKER_LOGO_URL = "https://philiatracker.my.id/philia-tracker-logo.png"
READER_LOGO_URL = "https://philiatracker.my.id/icons/rpc-reading.png"
ANKI_LOGO_URL = "https://philiatracker.my.id/anki.png"
LEGACY_LOGO_URL = "https://philiatracker.my.id/philia-reader-logo.png"
LEGACY_READER_LOGO_URL = "https://philiatracker.my.id/philia-reader-icon.png"
VALID_ACTIVITY_TYPES = (0, 2, 3, 5)
VALID_IMAGE_MODES = ("cover", "logo", "alternate")
MODE_SWITCH_DEBOUNCE_SEC = 1.2
CLIENT_SWITCH_COOLDOWN_SEC = 0.5

PRIORITY_ORDER: Dict[str, int] = {
    "reader": 1,
    "watch": 2,
    "audio": 3,
    "youtube": 4,
    "anki": 5,
    "tracker": 6,
}
SLOT_TTL_SEC: Dict[str, float] = {
    "reader": 180.0,
    "watch": 180.0,
    "audio": 180.0,
    "youtube": 60.0,
    "anki": 60.0,
    "tracker": 180.0,
}
SOURCE_LABELS: Dict[str, str] = {
    "reader": "Philia Reader",
    "watch": "Video Immersion",
    "audio": "Audio Immersion",
    "youtube": "External YouTube",
    "anki": "Anki",
    "tracker": "Philia Tracker",
}
ORIGIN_NAMES: Dict[str, str] = {
    "reader": "philia-reader",
    "watch": "philia-video",
    "audio": "philia-audio",
    "youtube": "external-youtube",
    "extension-youtube": "external-youtube",
    "anki": "philia-anki",
    "tracker": "philia-tracker",
}


def _normalize_image_mode(raw_val: Any) -> str:
    if isinstance(raw_val, str):
        s = raw_val.strip().lower()
        if s in VALID_IMAGE_MODES:
            return s
    return "cover"


def _extract_chapter(raw: Dict[str, Any]) -> Optional[int]:
    val = raw.get("chapter")
    if isinstance(val, (int, float)) and not isinstance(val, bool) and val > 0:
        return int(val)
    state_str = str(raw.get("state") or "")
    m = re.search(r"\bBab\s+(\d+)\b", state_str, flags=re.IGNORECASE)
    if m:
        try:
            n = int(m.group(1))
            if n > 0:
                return n
        except Exception:
            pass
    return None


def _normalize_ts_ms(raw_val: Any) -> int:
    if isinstance(raw_val, bool) or raw_val is None:
        return 0
    try:
        iv = int(raw_val)
        if iv <= 0:
            return 0
        return iv if iv >= 1_000_000_000_000 else iv * 1000
    except Exception:
        return 0


def _load_saved_rpc_config() -> Dict[str, Any]:
    try:
        from aqt import mw  # type: ignore

        if mw is not None:
            cfg = mw.addonManager.getConfig(__package__) or {}
            img_raw = cfg.get("rpc_image_mode") or cfg.get("discord_rpc_image_mode")
            return {
                "image_mode": _normalize_image_mode(img_raw),
                "voice_priority": bool(cfg.get("rpc_voice_priority", True)),
                "anki_only_review": bool(cfg.get("rpc_anki_only_review", True)),
                "updated_at_ms": _normalize_ts_ms(cfg.get("rpc_config_updated_at")),
            }
    except Exception:
        pass
    return {
        "image_mode": "cover",
        "voice_priority": True,
        "anki_only_review": True,
        "updated_at_ms": 0,
    }


def _save_rpc_config(
    image_mode: str,
    voice_priority: bool,
    anki_only_review: bool,
    updated_at_ms: int,
) -> None:
    clean_img = _normalize_image_mode(image_mode)
    clean_voice = bool(voice_priority)
    clean_anki_only = bool(anki_only_review)
    clean_ts = _normalize_ts_ms(updated_at_ms)

    def _write() -> None:
        try:
            from aqt import mw  # type: ignore

            if mw is None:
                return
            cfg = mw.addonManager.getConfig(__package__) or {}
            cfg["rpc_image_mode"] = clean_img
            cfg["discord_rpc_image_mode"] = clean_img
            cfg["rpc_voice_priority"] = clean_voice
            cfg["rpc_anki_only_review"] = clean_anki_only
            cfg["rpc_config_updated_at"] = clean_ts
            mw.addonManager.writeConfig(__package__, cfg)
        except Exception:
            pass

    try:
        from aqt import mw  # type: ignore

        if mw is not None and getattr(mw, "taskman", None) is not None:
            mw.taskman.run_on_main(_write)
            return
    except Exception:
        pass
    _write()


def _logo_url_for_mode(app_mode: str) -> str:
    if app_mode == "anki":
        return ANKI_LOGO_URL
    return TRACKER_LOGO_URL if app_mode == "tracker" else READER_LOGO_URL


def _normalize_activity_type(raw_val: Any) -> int:
    if isinstance(raw_val, bool) or raw_val is None:
        return 0
    try:
        iv = int(raw_val)
    except Exception:
        return 0
    return iv if iv in VALID_ACTIVITY_TYPES else 0


def _is_mode_logo_url(url: Optional[str]) -> bool:
    if not url:
        return False
    return url in (TRACKER_LOGO_URL, READER_LOGO_URL, LEGACY_LOGO_URL, LEGACY_READER_LOGO_URL)


def _normalize_source(body: Dict[str, Any], raw_activity: Dict[str, Any], app_mode: str) -> str:
    raw_src = raw_activity.get("source") or body.get("source") or ""
    if isinstance(raw_src, str):
        s = raw_src.strip().lower()
        if s in ("reader", "watch", "audio", "anki", "tracker", "youtube", "extension-youtube"):
            return s
    if app_mode == "reader":
        return "reader"
    act_type = _normalize_activity_type(
        raw_activity.get("activityType") if raw_activity.get("activityType") is not None else raw_activity.get("type")
    )
    if act_type == 2:
        return "audio"
    if act_type == 3:
        return "watch"
    return "tracker"


def _resolve_cover_and_small(
    raw: Dict[str, Any], app_mode: str
) -> Tuple[Optional[str], str]:
    mode_logo = _logo_url_for_mode(app_mode)
    cover = _sanitize_cover_url(raw.get("coverUrl"))
    if not cover:
        cand = _sanitize_cover_url(raw.get("largeImage") or raw.get("largeImageKey"))
        if cand and not _is_mode_logo_url(cand):
            cover = cand
    if app_mode == "reader":
        return cover, READER_LOGO_URL
    if app_mode == "anki":
        small_cand = _sanitize_cover_url(raw.get("smallImage") or raw.get("smallImageKey"))
        return cover or ANKI_LOGO_URL, (
            small_cand
            if (small_cand and small_cand not in (LEGACY_LOGO_URL, LEGACY_READER_LOGO_URL))
            else TRACKER_LOGO_URL
        )
    small_cand = _sanitize_cover_url(raw.get("smallImage") or raw.get("smallImageKey"))
    small_url = (
        small_cand
        if (small_cand and small_cand not in (LEGACY_LOGO_URL, LEGACY_READER_LOGO_URL))
        else mode_logo
    )
    return cover, small_url

BIND_HOST = "127.0.0.1"
CANDIDATE_PORTS = (8766, 8767, 8768, 8769, 8770)
LOCK_FILE_PATH = os.path.join(tempfile.gettempdir(), "philia-discord-rpc-bridge.lock.json")
WATCHDOG_INTERVAL_SEC = 10.0


def _is_pid_alive(pid: int) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return False
    if os.name == "nt":
        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        STILL_ACTIVE = 259
        try:
            kernel32 = ctypes.windll.kernel32  # type: ignore[attr-defined]
            handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
            if not handle:
                return False
            try:
                exit_code = ctypes.c_ulong(0)
                if kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code)):
                    return int(exit_code.value) == STILL_ACTIVE
                return True
            finally:
                kernel32.CloseHandle(handle)
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except OSError:
        return False


def _read_lockfile() -> Optional[Dict[str, Any]]:
    try:
        if not os.path.exists(LOCK_FILE_PATH):
            return None
        with open(LOCK_FILE_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _write_lockfile(port: int, kind: str = "anki-addon", version: str = "") -> None:
    payload = {
        "pid": os.getpid(),
        "kind": kind,
        "port": int(port),
        "version": version or updater.get_running_version(),
        "startedAt": int(time.time()),
    }
    tmp_path = f"{LOCK_FILE_PATH}.{os.getpid()}.tmp"
    try:
        with open(tmp_path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh)
        os.replace(tmp_path, LOCK_FILE_PATH)
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except OSError:
            pass


def _release_lockfile() -> None:
    data = _read_lockfile()
    if data and int(data.get("pid") or 0) == os.getpid():
        try:
            os.remove(LOCK_FILE_PATH)
        except OSError:
            pass


def _is_lock_owned_by_self() -> bool:
    data = _read_lockfile()
    if not data:
        return True
    owner_pid = int(data.get("pid") or 0)
    if owner_pid <= 0 or owner_pid == os.getpid():
        return True
    return not _is_pid_alive(owner_pid)


def _request_graceful_shutdown(port: int, new_kind: str = "anki-addon") -> bool:
    if port not in CANDIDATE_PORTS:
        return False
    body = json.dumps(
        {"reason": "single-instance-takeover", "newPid": os.getpid(), "newKind": new_kind}
    ).encode("utf-8")
    try:
        req = urllib.request.Request(
            f"http://{BIND_HOST}:{port}/v1/shutdown",
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=1.2) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False


def _acquire_single_instance_lock() -> None:
    data = _read_lockfile()
    if not data:
        return
    old_pid = int(data.get("pid") or 0)
    old_port = int(data.get("port") or 0)
    old_kind = str(data.get("kind") or "").strip().lower()
    if old_pid <= 0 or old_pid == os.getpid() or not _is_pid_alive(old_pid):
        return
    if old_port in CANDIDATE_PORTS:
        _request_graceful_shutdown(old_port, "anki-addon")
        deadline = time.time() + 1.0
        while time.time() < deadline:
            cur = _read_lockfile()
            if not cur or int(cur.get("pid") or 0) != old_pid or not _is_pid_alive(old_pid):
                return
            time.sleep(0.15)
    # Never kill Anki Desktop itself; only terminate stale standalone node-bridge daemons
    if old_kind == "node-bridge" and _is_pid_alive(old_pid):
        try:
            os.kill(old_pid, signal.SIGTERM)
            time.sleep(0.35)
        except Exception:
            pass
STALE_ACTIVITY_SEC = 180.0
MAX_BODY_BYTES = 32 * 1024

EXACT_ALLOWED_ORIGINS = {
    "https://philiatracker.my.id",
    "https://www.philiatracker.my.id",
}

OP_HANDSHAKE = 0
OP_FRAME = 1


def _is_allowed_origin(origin: str) -> bool:
    if not origin:
        return True
    norm = origin.strip().lower()
    if norm in EXACT_ALLOWED_ORIGINS:
        return True
    try:
        parsed = urlparse(norm)
        if parsed.scheme not in ("http", "https"):
            return False
        return parsed.hostname in ("localhost", "127.0.0.1")
    except Exception:
        return False


def _clamp_text(value: Any, fallback: str, max_len: int = 128) -> str:
    if not isinstance(value, str):
        return fallback
    trimmed = value.strip()
    if not trimmed:
        return fallback
    if len(trimmed) > max_len:
        return trimmed[: max_len - 1] + "…"
    return trimmed


def _sanitize_cover_url(value: Any) -> Optional[str]:
    if not isinstance(value, str):
        return None
    trimmed = value.strip()
    if not trimmed or len(trimmed) > 256:
        return None
    if not trimmed.lower().startswith("https://") or " " in trimmed:
        return None
    try:
        parsed = urlparse(trimmed)
        host = (parsed.hostname or "").strip().lower()
        if parsed.scheme != "https" or not host:
            return None
        if host in ("localhost", "127.0.0.1", "0.0.0.0", "::1") or host.endswith(".local"):
            return None
        return trimmed
    except Exception:
        return None


def _normalize_timestamp_sec(value: Any) -> Optional[int]:
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return None
    if value <= 0:
        return None
    if value > 1e12:
        return int(value // 1000)
    return int(value)


def _unix_socket_candidates() -> List[str]:
    bases: List[str] = []
    for env_key in ("XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"):
        val = os.environ.get(env_key)
        if val:
            bases.append(val)
    bases.append("/tmp")

    seen = set()
    candidates: List[str] = []
    for base in bases:
        for sub in ("", "app/com.discordapp.Discord", "snap.discord"):
            folder = os.path.join(base, sub) if sub else base
            for idx in range(10):
                path = os.path.join(folder, f"discord-ipc-{idx}")
                if path not in seen:
                    seen.add(path)
                    candidates.append(path)
    return candidates


def _normalize_app_mode(body: Dict[str, Any], raw_activity: Dict[str, Any]) -> str:
    raw_source = str(raw_activity.get("source") or body.get("source") or "").strip().lower()
    mode = body.get("appMode")
    if not isinstance(mode, str) or not mode.strip():
        mode = raw_activity.get("appMode")
    mode_str = mode.strip().lower() if isinstance(mode, str) else ""
    if mode_str == "anki" or raw_source == "anki":
        return "anki"
    if mode_str == "tracker":
        return "tracker"
    return "reader"


def _client_id_for_mode(app_mode: str) -> str:
    if app_mode == "anki":
        return ANKI_CLIENT_ID
    return TRACKER_CLIENT_ID if app_mode == "tracker" else READER_CLIENT_ID


class DiscordIpcClient:
    """Minimal zero-dependency Discord Desktop IPC client with dual App ID switching."""

    def __init__(self, client_id: str) -> None:
        self._client_id = client_id
        self._active_client_id: Optional[str] = None
        self._lock = threading.RLock()
        self._pipe: Any = None
        self._sock: Optional[socket.socket] = None
        self._state = "discord_not_running"
        self._last_error: Optional[str] = None
        self._last_connect_attempt = 0.0

    def status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "state": self._state,
                "activeClientId": self._active_client_id,
                "lastError": self._last_error,
            }

    def active_client_id(self) -> Optional[str]:
        with self._lock:
            return self._active_client_id

    def is_connected(self) -> bool:
        with self._lock:
            return self._is_connected()

    def _is_connected(self) -> bool:
        return self._pipe is not None or self._sock is not None

    def _close_unlocked(self) -> None:
        if self._pipe is not None:
            try:
                self._pipe.close()
            except Exception:
                pass
            self._pipe = None
        if self._sock is not None:
            try:
                self._sock.close()
            except Exception:
                pass
            self._sock = None
        self._active_client_id = None

    def close(self) -> None:
        with self._lock:
            self._close_unlocked()
            self._state = "discord_not_running"

    def _send_packet_unlocked(self, op: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        frame = struct.pack("<II", op, len(raw)) + raw
        if self._pipe is not None:
            self._pipe.write(frame)
            self._pipe.flush()
        elif self._sock is not None:
            self._sock.sendall(frame)
        else:
            raise OSError("Discord IPC not connected")

    def _read_packet_unlocked(self) -> Tuple[int, Dict[str, Any]]:
        def read_exact(n: int) -> bytes:
            chunks = bytearray()
            while len(chunks) < n:
                need = n - len(chunks)
                if self._pipe is not None:
                    part = self._pipe.read(need)
                elif self._sock is not None:
                    part = self._sock.recv(need)
                else:
                    raise OSError("Discord IPC closed")
                if not part:
                    raise OSError("Discord IPC EOF")
                chunks.extend(part)
            return bytes(chunks)

        header = read_exact(8)
        op, length = struct.unpack("<II", header)
        if length > 1024 * 1024:
            raise OSError("Discord IPC frame too large")
        body = read_exact(length)
        try:
            data = json.loads(body.decode("utf-8", errors="replace"))
        except Exception:
            data = {}
        return op, data if isinstance(data, dict) else {}

    def _try_connect_unlocked(self) -> bool:
        if sys.platform == "win32":
            for idx in range(10):
                pipe_path = rf"\\.\pipe\discord-ipc-{idx}"
                try:
                    handle = open(pipe_path, "r+b", buffering=0)
                except OSError:
                    continue
                self._pipe = handle
                try:
                    self._send_packet_unlocked(
                        OP_HANDSHAKE, {"v": 1, "client_id": self._client_id}
                    )
                    op, data = self._read_packet_unlocked()
                    if op == OP_FRAME and data.get("evt") == "ERROR":
                        self._close_unlocked()
                        self._state = "rpc_error"
                        self._last_error = str(
                            (data.get("data") or {}).get("message")
                            or "Discord handshake rejected"
                        )
                        return False
                    self._state = "ready"
                    self._active_client_id = self._client_id
                    self._last_error = None
                    return True
                except Exception as exc:
                    self._close_unlocked()
                    self._last_error = str(exc)
            self._state = "discord_not_running"
            self._last_error = None
            return False

        for sock_path in _unix_socket_candidates():
            if not os.path.exists(sock_path):
                continue
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            sock.settimeout(2.0)
            try:
                sock.connect(sock_path)
            except OSError:
                sock.close()
                continue
            self._sock = sock
            try:
                self._send_packet_unlocked(
                    OP_HANDSHAKE, {"v": 1, "client_id": self._client_id}
                )
                op, data = self._read_packet_unlocked()
                if op == OP_FRAME and data.get("evt") == "ERROR":
                    self._close_unlocked()
                    self._state = "rpc_error"
                    self._last_error = str(
                        (data.get("data") or {}).get("message")
                        or "Discord handshake rejected"
                    )
                    return False
                self._state = "ready"
                self._active_client_id = self._client_id
                self._last_error = None
                return True
            except Exception as exc:
                self._close_unlocked()
                self._last_error = str(exc)
        self._state = "discord_not_running"
        self._last_error = None
        return False

    def ensure_connected(self, force: bool = False) -> bool:
        with self._lock:
            if self._is_connected():
                return True
            now = time.time()
            if not force and now - self._last_connect_attempt < 3.0:
                return False
            self._last_connect_attempt = now
            return self._try_connect_unlocked()

    def _set_activity_unlocked(self, activity: Optional[Dict[str, Any]]) -> bool:
        payload = {
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": os.getpid(),
                "activity": activity,
            },
            "nonce": str(uuid.uuid4()),
        }
        try:
            self._send_packet_unlocked(OP_FRAME, payload)
            op, resp = self._read_packet_unlocked()
            if op == OP_FRAME and resp.get("evt") == "ERROR":
                self._state = "rpc_error"
                self._last_error = str(
                    (resp.get("data") or {}).get("message")
                    or "Discord rejected activity update"
                )
                return False
            self._state = "ready"
            self._last_error = None
            return True
        except Exception as exc:
            self._close_unlocked()
            self._state = "discord_not_running"
            self._last_error = str(exc)
            return False

    def set_activity(self, activity: Optional[Dict[str, Any]]) -> bool:
        with self._lock:
            if not self._is_connected() and not self.ensure_connected(force=True):
                return False
            return self._set_activity_unlocked(activity)

    def switch_and_set_activity(
        self, target_client_id: str, activity: Optional[Dict[str, Any]]
    ) -> bool:
        with self._lock:
            if self._is_connected() and self._active_client_id != target_client_id:
                try:
                    self._set_activity_unlocked(None)
                except Exception:
                    pass
                self._close_unlocked()
                time.sleep(CLIENT_SWITCH_COOLDOWN_SEC)
                self._client_id = target_client_id
                self._last_connect_attempt = time.time()
                if not self._try_connect_unlocked():
                    return False
            elif not self._is_connected():
                self._client_id = target_client_id
                self._last_connect_attempt = time.time()
                if not self._try_connect_unlocked():
                    return False
            return self._set_activity_unlocked(activity)


class PresenceState:
    def __init__(self, ipc: DiscordIpcClient) -> None:
        self._ipc = ipc
        self._lock = threading.RLock()
        self._slots: Dict[str, Dict[str, Any]] = {}
        saved_cfg = _load_saved_rpc_config()
        self._voice_priority: bool = bool(saved_cfg.get("voice_priority", True))
        self._image_mode: str = _normalize_image_mode(saved_cfg.get("image_mode"))
        self._anki_only_review: bool = bool(saved_cfg.get("anki_only_review", True))
        self._config_updated_at: int = _normalize_ts_ms(saved_cfg.get("updated_at_ms"))
        self._alt_choice_by_key: Dict[str, bool] = {}
        self._alt_next_use_logo: bool = False
        self._activity_log: List[Dict[str, Any]] = []
        self._last_logged_active_key: Optional[Tuple[str, str]] = None
        self._active_source: Optional[str] = None
        self._session_id: Optional[str] = None
        self._current_raw: Optional[Dict[str, Any]] = None
        self._last_heartbeat = 0.0
        self._switch_timer: Optional[threading.Timer] = None
        self._switch_gen = 0
        self._switching = False
        self.port = CANDIDATE_PORTS[0]

    def _record_event_unlocked(self, origin: str, action: str, detail: str) -> None:
        clean_detail = str(detail or "")[:120]
        self._activity_log.append(
            {
                "ts": int(time.time()),
                "source": origin,
                "action": action,
                "detail": clean_detail,
            }
        )
        if len(self._activity_log) > 20:
            self._activity_log = self._activity_log[-20:]
        try:
            print(
                f"[Philia RPC] {action} source={origin} detail={clean_detail[:100]}",
                flush=True,
            )
        except Exception:
            pass

    def _exclusive_lock_unlocked(self) -> Optional[str]:
        if "reader" in self._slots:
            return "philia-reader"
        if "watch" in self._slots:
            return "philia-video"
        return None

    def _cancel_switch_timer_unlocked(self) -> None:
        if self._switch_timer is not None:
            try:
                self._switch_timer.cancel()
            except Exception:
                pass
            self._switch_timer = None
        self._switch_gen += 1
        self._switching = False

    def _purge_expired_unlocked(self, now: float) -> bool:
        removed = False
        expired_keys = [
            src
            for src, entry in self._slots.items()
            if (now - float(entry.get("updatedAt") or 0.0)) > SLOT_TTL_SEC.get(src, STALE_ACTIVITY_SEC)
        ]
        for key in expired_keys:
            self._slots.pop(key, None)
            removed = True
        return removed

    def _resolve_winner_unlocked(self, now: float) -> Tuple[Optional[str], Optional[Dict[str, Any]]]:
        self._purge_expired_unlocked(now)
        if not self._slots:
            return None, None
        winner_src = min(
            self._slots.keys(),
            key=lambda s: PRIORITY_ORDER.get(s, 99),
        )
        entry = self._slots[winner_src]
        return winner_src, dict(entry["data"])

    def _resolve_use_logo_unlocked(
        self, raw: Dict[str, Any], cover_url: Optional[str]
    ) -> bool:
        source = str(raw.get("source") or raw.get("appMode") or "reader").strip().lower()
        if source == "anki" and cover_url:
            return False
        if not cover_url:
            return True
        if self._image_mode == "logo":
            return True
        if self._image_mode == "cover":
            return False
        chap = _extract_chapter(raw)
        if source == "reader" and chap is not None and chap > 0:
            return (chap % 2) == 0
        key = f"{source}:{(str(raw.get('details') or raw.get('title') or '')).strip().lower()}"
        if key not in self._alt_choice_by_key:
            if len(self._alt_choice_by_key) >= 64:
                first_key = next(iter(self._alt_choice_by_key))
                self._alt_choice_by_key.pop(first_key, None)
            self._alt_choice_by_key[key] = self._alt_next_use_logo
            self._alt_next_use_logo = not self._alt_next_use_logo
        return self._alt_choice_by_key[key]

    def _to_discord_activity(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        raw_mode = str(raw.get("appMode") or "").strip().lower()
        source = str(raw.get("source") or raw_mode or "reader").strip().lower()
        if raw_mode == "anki" or source == "anki":
            app_mode = "anki"
        elif raw_mode == "tracker":
            app_mode = "tracker"
        else:
            app_mode = "reader"
        brand_label = (
            "Anki"
            if app_mode == "anki"
            else ("Philia Tracker" if app_mode == "tracker" else "Philia Reader")
        )
        base_type = _normalize_activity_type(
            raw.get("activityType") if raw.get("activityType") is not None else raw.get("type")
        )
        if self._voice_priority and source in ("reader", "watch"):
            activity_type = 0
        elif not self._voice_priority and source in ("reader", "watch"):
            activity_type = 3
        else:
            activity_type = base_type

        details = _clamp_text(raw.get("details") or raw.get("title"), brand_label)
        state_preview = str(raw.get("state") or "")
        paused = bool(raw.get("paused") or raw.get("trackerPaused")) or ("paused" in state_preview.lower())
        default_state = (
            "Reviewing cards"
            if app_mode == "anki"
            else (
                "Tracking Immersion"
                if app_mode == "tracker"
                else ("Paused" if paused else "Membaca")
            )
        )
        state = _clamp_text(raw.get("state"), default_state)
        cover_url, small_url = _resolve_cover_and_small(raw, app_mode)
        if app_mode == "anki" or source == "anki":
            cover_url = cover_url or ANKI_LOGO_URL
            small_url = TRACKER_LOGO_URL
        use_logo = self._resolve_use_logo_unlocked(raw, cover_url)

        logo_url = _logo_url_for_mode(app_mode)
        if app_mode == "reader":
            raw_large_text = str(raw.get("largeText") or raw.get("largeImageText") or "").strip()
            if not raw_large_text:
                raw_large_text = f"Philia Reader · {details}"
            elif not raw_large_text.lower().startswith("philia reader"):
                raw_large_text = f"Philia Reader · {raw_large_text}"
            large_text = _clamp_text(raw_large_text, "Philia Reader")
            small_text = _clamp_text(
                raw.get("smallText") or raw.get("smallImageText"),
                "Membaca di Philia Reader",
            )
            assets: Dict[str, str] = {
                "large_image": READER_LOGO_URL if use_logo else (cover_url or READER_LOGO_URL),
                "large_text": large_text,
            }
            if not use_logo and cover_url:
                assets["small_image"] = READER_LOGO_URL
                assets["small_text"] = small_text
        else:
            large_text = _clamp_text(
                raw.get("largeText") or raw.get("largeImageText"),
                details if cover_url else brand_label,
            )
            small_text = _clamp_text(
                raw.get("smallText") or raw.get("smallImageText"),
                brand_label,
            )
            assets = {
                "large_image": logo_url if use_logo else (cover_url or logo_url),
                "large_text": large_text,
            }
            if not use_logo and (cover_url or activity_type == 3):
                assets["small_image"] = small_url
                assets["small_text"] = small_text

        act: Dict[str, Any] = {
            "type": activity_type,
            "details": details,
            "state": state,
            "assets": assets,
        }
        if not paused:
            start_ts = _normalize_timestamp_sec(
                raw.get("startTimestamp") or raw.get("timerStartedAtUnix")
            )
            if start_ts is not None:
                act["timestamps"] = {"start": start_ts}
        return act

    def _run_debounced_switch(self, gen: int) -> None:
        with self._lock:
            if gen != self._switch_gen:
                return
            self._switch_timer = None
            raw = dict(self._current_raw) if self._current_raw else None
            if not raw:
                self._switching = False
                return
            target_client_id = _client_id_for_mode(raw.get("appMode", "reader"))
            discord_act = self._to_discord_activity(raw)
        try:
            self._ipc.switch_and_set_activity(target_client_id, discord_act)
        finally:
            with self._lock:
                if gen == self._switch_gen:
                    self._switching = False

    def _apply_winner_unlocked(self, now: float) -> Tuple[bool, Optional[threading.Timer], Optional[str], Optional[Dict[str, Any]], bool]:
        winner_src, winner_data = self._resolve_winner_unlocked(now)
        if not winner_src or not winner_data:
            self._cancel_switch_timer_unlocked()
            self._active_source = None
            self._session_id = None
            self._current_raw = None
            self._last_heartbeat = 0.0
            self._last_logged_active_key = None
            return False, None, None, None, True

        self._active_source = winner_src
        self._current_raw = winner_data
        self._last_heartbeat = float(self._slots[winner_src].get("updatedAt") or now)
        self._session_id = self._slots[winner_src].get("sessionId")
        origin = ORIGIN_NAMES.get(winner_src, winner_src)
        detail = str(winner_data.get("details") or winner_data.get("title") or "")
        active_key = (origin, detail)
        if active_key != self._last_logged_active_key:
            self._last_logged_active_key = active_key
            self._record_event_unlocked(origin, "active", detail)
        target_client_id = _client_id_for_mode(winner_data.get("appMode", "reader"))
        discord_act = self._to_discord_activity(winner_data)

        active_cid = self._ipc.active_client_id()
        if (
            self._ipc.is_connected()
            and active_cid is not None
            and active_cid != target_client_id
        ):
            self._cancel_switch_timer_unlocked()
            if winner_src in ("reader", "watch"):
                # Bypass debounce when Philia Reader or Video Immersion takes lock so old activity clears immediately
                return False, None, target_client_id, discord_act, False
            gen = self._switch_gen
            self._switching = True
            timer = threading.Timer(
                MODE_SWITCH_DEBOUNCE_SEC, self._run_debounced_switch, args=(gen,)
            )
            timer.daemon = True
            self._switch_timer = timer
            return True, timer, None, None, False

        self._cancel_switch_timer_unlocked()
        return False, None, target_client_id, discord_act, False

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            now = time.time()
            self._purge_expired_unlocked(now)
            if not self._current_raw or not self._active_source:
                return {
                    "active": False,
                    "sessionId": None,
                    "appMode": None,
                    "activeSource": None,
                    "activeOrigin": None,
                    "activeLabel": "Idle",
                    "exclusiveLock": None,
                    "detectedSources": [],
                    "voicePriority": self._voice_priority,
                    "imageMode": self._image_mode,
                    "activityType": 0,
                    "targetClientId": None,
                    "switching": self._switching,
                    "title": None,
                    "details": None,
                    "state": None,
                    "coverUrl": None,
                    "largeImage": None,
                    "largeText": None,
                    "smallImage": None,
                    "smallText": None,
                    "staleTtlSeconds": int(STALE_ACTIVITY_SEC),
                    "heartbeatAgeSeconds": None,
                }
            raw_mode = str(self._current_raw.get("appMode") or "").strip().lower()
            source = self._active_source
            if raw_mode == "anki" or source == "anki":
                app_mode = "anki"
            elif raw_mode == "tracker":
                app_mode = "tracker"
            else:
                app_mode = "reader"
            active_label = SOURCE_LABELS.get(source, "Philia Tracker")
            brand_label = (
                "Anki"
                if app_mode == "anki"
                else ("Philia Tracker" if app_mode == "tracker" else "Philia Reader")
            )
            base_type = _normalize_activity_type(
                self._current_raw.get("activityType")
                if self._current_raw.get("activityType") is not None
                else self._current_raw.get("type")
            )
            if self._voice_priority and source in ("reader", "watch"):
                activity_type = 0
            elif not self._voice_priority and source in ("reader", "watch"):
                activity_type = 3
            else:
                activity_type = base_type
            cover_url, small_url = _resolve_cover_and_small(self._current_raw, app_mode)
            use_logo = self._resolve_use_logo_unlocked(self._current_raw, cover_url)
            details = self._current_raw.get("details") or self._current_raw.get("title")
            large_text = _clamp_text(
                self._current_raw.get("largeText") or self._current_raw.get("largeImageText"),
                details if cover_url else brand_label,
            )
            small_text = _clamp_text(
                self._current_raw.get("smallText") or self._current_raw.get("smallImageText"),
                "Membaca di Philia Reader" if app_mode == "reader" else brand_label,
            )
            return {
                "active": True,
                "sessionId": self._session_id,
                "appMode": app_mode,
                "activeSource": source,
                "activeOrigin": ORIGIN_NAMES.get(source, source),
                "activeLabel": active_label,
                "exclusiveLock": self._exclusive_lock_unlocked(),
                "detectedSources": sorted({ORIGIN_NAMES.get(k, k) for k in self._slots.keys()}),
                "voicePriority": self._voice_priority,
                "imageMode": self._image_mode,
                "activityType": activity_type,
                "targetClientId": _client_id_for_mode(app_mode),
                "switching": self._switching,
                "title": self._current_raw.get("title") or details,
                "details": details,
                "state": self._current_raw.get("state"),
                "paused": bool(self._current_raw.get("paused")),
                "startTimestamp": None
                if self._current_raw.get("paused")
                else self._current_raw.get("startTimestamp"),
                "coverUrl": cover_url,
                "largeImage": _logo_url_for_mode(app_mode) if use_logo else (cover_url or _logo_url_for_mode(app_mode)),
                "largeText": large_text,
                "smallImage": None if use_logo else (
                    READER_LOGO_URL if app_mode == "reader" else (
                        small_url if (cover_url or activity_type == 3) else None
                    )
                ),
                "smallText": small_text,
                "updatedAtUnix": int(self._last_heartbeat),
                "staleTtlSeconds": int(SLOT_TTL_SEC.get(source, STALE_ACTIVITY_SEC)),
                "heartbeatAgeSeconds": int(max(0, now - self._last_heartbeat))
                if self._last_heartbeat > 0
                else None,
            }

    def active_sources_list(self) -> List[Dict[str, Any]]:
        with self._lock:
            now = time.time()
            self._purge_expired_unlocked(now)
            ordered = sorted(
                self._slots.keys(),
                key=lambda s: PRIORITY_ORDER.get(s, 99),
            )
            my_pid = os.getpid()
            out: List[Dict[str, Any]] = []
            for src in ordered:
                entry = self._slots[src]
                data = entry.get("data") or {}
                cid = _client_id_for_mode(str(data.get("appMode") or "reader"))
                out.append(
                    {
                        "source": ORIGIN_NAMES.get(src, src),
                        "slot": src,
                        "label": SOURCE_LABELS.get(src, "Philia Tracker"),
                        "title": data.get("title") or data.get("details"),
                        "pid": my_pid,
                        "clientId": cid,
                        "client_id": cid,
                        "active": src == self._active_source,
                        "paused": bool(data.get("paused")),
                        "updatedAt": int(entry.get("updatedAt") or 0),
                    }
                )
            return out

    def health_payload(self, force_probe: bool = False) -> Dict[str, Any]:
        self._ipc.ensure_connected(force=force_probe)
        pairing = {
            "paired": False,
            "hasSyncToken": False,
            "accountLabel": None,
            "lastSyncedAt": None,
            "lastSyncSummary": None,
            "lastReviewedCards": 0,
            "lastNewCards": 0,
            "lastDurationMinutes": 0,
            "lastSyncedDays": 0,
            "pendingQueueCount": 0,
        }
        try:
            from . import ui as _addon_ui

            pairing = _addon_ui.get_pairing_status()
        except Exception:
            pass
        snap = self.snapshot()
        sources = self.active_sources_list()
        return {
            "ok": True,
            "app": APP_ID,
            "protocol": PROTOCOL_VERSION,
            "version": updater.get_running_version(),
            "pendingRestartVersion": updater.get_pending_restart_version(),
            "kind": "anki-addon",
            "pid": os.getpid(),
            "lockFile": LOCK_FILE_PATH,
            "port": self.port,
            "voicePriority": self._voice_priority,
            "rpc_voice_priority": self._voice_priority,
            "imageMode": self._image_mode,
            "rpc_image_mode": self._image_mode,
            "ankiOnlyReview": self._anki_only_review,
            "rpc_anki_only_review": self._anki_only_review,
            "rpcConfigUpdatedAt": self._config_updated_at,
            "rpc_config_updated_at": self._config_updated_at,
            "activeSource": snap.get("activeSource"),
            "activeOrigin": snap.get("activeOrigin"),
            "activeLabel": snap.get("activeLabel"),
            "exclusiveLock": snap.get("exclusiveLock"),
            "detectedSources": snap.get("detectedSources", []),
            "active_sources": sources,
            "activeSources": sources,
            "activityLog": list(self._activity_log[-20:]),
            "paired": bool(pairing.get("paired")),
            "hasSyncToken": bool(pairing.get("hasSyncToken")),
            "accountLabel": pairing.get("accountLabel"),
            "lastSyncedAt": pairing.get("lastSyncedAt"),
            "lastSyncSummary": pairing.get("lastSyncSummary"),
            "lastReviewedCards": int(pairing.get("lastReviewedCards") or 0),
            "lastNewCards": int(pairing.get("lastNewCards") or 0),
            "lastDurationMinutes": int(pairing.get("lastDurationMinutes") or 0),
            "lastSyncedDays": int(pairing.get("lastSyncedDays") or 0),
            "pendingQueueCount": int(pairing.get("pendingQueueCount") or 0),
            "discord": self._ipc.status(),
            "presence": snap,
        }

    def get_rpc_settings(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "image_mode": self._image_mode,
                "voice_priority": self._voice_priority,
                "anki_only_review": self._anki_only_review,
                "updated_at_ms": self._config_updated_at,
            }

    def set_config(self, body: Dict[str, Any], persist: bool = True) -> None:
        has_voice = "voicePriority" in body or "rpc_voice_priority" in body
        has_image = "imageMode" in body or "rpc_image_mode" in body
        has_anki_only = "ankiOnlyReview" in body or "rpc_anki_only_review" in body
        if not has_voice and not has_image and not has_anki_only:
            return
        incoming_ts = _normalize_ts_ms(
            body.get("rpcConfigUpdatedAt")
            if body.get("rpcConfigUpdatedAt") is not None
            else (
                body.get("rpc_config_updated_at")
                if body.get("rpc_config_updated_at") is not None
                else body.get("updatedAtMs")
            )
        )
        now_ms = int(time.time() * 1000)
        with self._lock:
            if incoming_ts > 0 and self._config_updated_at > 0 and incoming_ts < self._config_updated_at:
                return
            if has_voice:
                raw_voice = (
                    body.get("voicePriority")
                    if "voicePriority" in body
                    else body.get("rpc_voice_priority")
                )
                self._voice_priority = bool(raw_voice)
            if has_image:
                raw_img = (
                    body.get("imageMode")
                    if "imageMode" in body
                    else body.get("rpc_image_mode")
                )
                self._image_mode = _normalize_image_mode(raw_img)
            if has_anki_only:
                raw_ao = (
                    body.get("ankiOnlyReview")
                    if "ankiOnlyReview" in body
                    else body.get("rpc_anki_only_review")
                )
                self._anki_only_review = bool(raw_ao)
                if self._anki_only_review:
                    anki_entry = self._slots.get("anki")
                    if anki_entry is not None:
                        st_txt = str((anki_entry.get("data") or {}).get("state") or "")
                        if "browsing" in st_txt.lower():
                            self._slots.pop("anki", None)
            self._config_updated_at = max(incoming_ts, now_ms) if incoming_ts <= 0 else incoming_ts
            saved_img = self._image_mode
            saved_voice = self._voice_priority
            saved_anki_only = self._anki_only_review
            saved_ts = self._config_updated_at
            should_debounce, timer, target_cid, discord_act, should_clear = (
                self._apply_winner_unlocked(time.time())
            )
        if persist:
            _save_rpc_config(saved_img, saved_voice, saved_anki_only, saved_ts)
        if should_clear:
            self._ipc.set_activity(None)
        elif should_debounce and timer is not None:
            timer.start()
        elif target_cid and discord_act is not None:
            self._ipc.switch_and_set_activity(target_cid, discord_act)

    def update(self, body: Dict[str, Any]) -> None:
        raw_activity = body.get("activity") if isinstance(body.get("activity"), dict) else body
        has_voice = "voicePriority" in body or "rpc_voice_priority" in body
        has_image = "imageMode" in body or "rpc_image_mode" in body
        if has_voice or has_image:
            incoming_ts = _normalize_ts_ms(
                body.get("rpcConfigUpdatedAt")
                if body.get("rpcConfigUpdatedAt") is not None
                else body.get("rpc_config_updated_at")
            )
            with self._lock:
                # Never let routine web heartbeats clobber a newer change made in Anki
                if self._config_updated_at == 0 or incoming_ts >= self._config_updated_at:
                    if has_voice:
                        raw_voice = (
                            body.get("voicePriority")
                            if "voicePriority" in body
                            else body.get("rpc_voice_priority")
                        )
                        self._voice_priority = bool(raw_voice)
                    if has_image:
                        raw_img = (
                            body.get("imageMode")
                            if "imageMode" in body
                            else body.get("rpc_image_mode")
                        )
                        self._image_mode = _normalize_image_mode(raw_img)
                    if incoming_ts > self._config_updated_at:
                        self._config_updated_at = incoming_ts
        if body.get("enabled") is False:
            self.clear()
            return
        app_mode = _normalize_app_mode(body, raw_activity)
        raw_source = _normalize_source(body, raw_activity, app_mode)
        origin = ORIGIN_NAMES.get(raw_source, raw_source)
        now = time.time()
        force_clear_prev = False

        with self._lock:
            self._purge_expired_unlocked(now)
            prev_active = self._active_source
            reader_active = "reader" in self._slots
            video_active = "watch" in self._slots
            # Strict exclusive lock: keep external YouTube distinct from Philia Video Immersion
            if raw_source in ("youtube", "extension-youtube"):
                if reader_active:
                    self._record_event_unlocked("external-youtube", "dropped", "locked-by-philia-reader")
                    return
                if video_active:
                    self._record_event_unlocked("external-youtube", "dropped", "locked-by-philia-video")
                    return
                source = "youtube"
            elif raw_source == "watch" and reader_active:
                self._record_event_unlocked("philia-video", "dropped", "locked-by-philia-reader")
                return
            else:
                source = raw_source

            if source not in PRIORITY_ORDER:
                source = "reader" if app_mode == "reader" else "tracker"

            if source == "reader":
                for competing in ("watch", "youtube", "extension-youtube", "anki"):
                    if self._slots.pop(competing, None) is not None:
                        self._record_event_unlocked(
                            "philia-reader",
                            "evicted",
                            f"cleared {ORIGIN_NAMES.get(competing, competing)}",
                        )
                if prev_active in ("watch", "youtube", "extension-youtube", "anki", "tracker"):
                    force_clear_prev = True
            elif source == "watch":
                for competing in ("youtube", "extension-youtube", "anki"):
                    if self._slots.pop(competing, None) is not None:
                        self._record_event_unlocked(
                            "philia-video",
                            "evicted",
                            f"cleared {ORIGIN_NAMES.get(competing, competing)}",
                        )
                if prev_active in ("youtube", "extension-youtube"):
                    force_clear_prev = True

        brand_label = "Philia Tracker" if app_mode == "tracker" else "Philia Reader"
        session_id = body.get("sessionId")
        raw_act_type = (
            raw_activity.get("activityType")
            if raw_activity.get("activityType") is not None
            else (
                raw_activity.get("type")
                if raw_activity.get("type") is not None
                else body.get("activityType", body.get("type"))
            )
        )
        cover_url, small_url = _resolve_cover_and_small(raw_activity, app_mode)
        details = _clamp_text(
            raw_activity.get("details") or raw_activity.get("title"),
            brand_label,
        )
        state_str = _clamp_text(
            raw_activity.get("state"),
            "Tracking Immersion" if app_mode == "tracker" else "Membaca",
        )
        is_paused = bool(
            raw_activity.get("paused") or raw_activity.get("trackerPaused")
        ) or ("paused" in state_str.lower())
        normalized = {
            "appMode": app_mode,
            "source": source,
            "activityType": _normalize_activity_type(raw_act_type),
            "title": _clamp_text(
                raw_activity.get("title")
                or raw_activity.get("bookTitle")
                or raw_activity.get("details"),
                brand_label,
            ),
            "details": details,
            "state": state_str,
            "chapter": _extract_chapter(raw_activity),
            "coverUrl": cover_url,
            "largeImage": cover_url or _logo_url_for_mode(app_mode),
            "largeText": _clamp_text(
                raw_activity.get("largeText") or raw_activity.get("largeImageText"),
                f"Philia Reader · {details}" if app_mode == "reader" else (details if cover_url else brand_label),
            ),
            "smallImage": READER_LOGO_URL if app_mode == "reader" else small_url,
            "smallText": _clamp_text(
                raw_activity.get("smallText") or raw_activity.get("smallImageText"),
                "Membaca di Philia Reader" if app_mode == "reader" else brand_label,
            ),
            "paused": is_paused,
            "startTimestamp": None
            if is_paused
            else _normalize_timestamp_sec(
                raw_activity.get("startTimestamp")
                or raw_activity.get("timerStartedAtUnix")
            ),
        }
        with self._lock:
            self._slots[source] = {
                "data": normalized,
                "sessionId": str(session_id) if session_id else None,
                "updatedAt": now,
            }
            should_debounce, timer, target_cid, discord_act, should_clear = (
                self._apply_winner_unlocked(now)
            )
        if force_clear_prev and not should_clear:
            try:
                self._ipc.set_activity(None)
            except Exception:
                pass
        if should_clear:
            self._ipc.set_activity(None)
        elif should_debounce and timer is not None:
            timer.start()
        elif target_cid and discord_act is not None:
            self._ipc.switch_and_set_activity(target_cid, discord_act)

    def reset_timer(self, body: Dict[str, Any]) -> None:
        now_sec = _normalize_timestamp_sec(body.get("updatedAtUnix")) or int(time.time())
        with self._lock:
            if not self._current_raw or self._current_raw.get("paused"):
                return
            self._current_raw["startTimestamp"] = now_sec
            if self._active_source and self._active_source in self._slots:
                self._slots[self._active_source]["data"]["startTimestamp"] = now_sec
                self._slots[self._active_source]["updatedAt"] = time.time()
            self._last_heartbeat = time.time()
            target_client_id = _client_id_for_mode(
                self._current_raw.get("appMode", "reader")
            )
            discord_act = self._to_discord_activity(self._current_raw)
            if self._switching:
                return
        self._ipc.switch_and_set_activity(target_client_id, discord_act)

    def clear(self, session_id: Optional[str] = None, source: Optional[str] = None) -> None:
        with self._lock:
            norm_src = source.strip().lower() if isinstance(source, str) and source.strip() else None
            if norm_src:
                removed_any = False
                if norm_src in ("youtube", "extension-youtube"):
                    for k in ("youtube", "extension-youtube"):
                        entry = self._slots.get(k)
                        if entry is None:
                            continue
                        if not session_id or not entry.get("sessionId") or entry.get("sessionId") == session_id:
                            self._slots.pop(k, None)
                            removed_any = True
                else:
                    entry = self._slots.get(norm_src)
                    if entry is not None:
                        if not session_id or not entry.get("sessionId") or entry.get("sessionId") == session_id:
                            self._slots.pop(norm_src, None)
                            removed_any = True
                if removed_any:
                    self._record_event_unlocked(
                        ORIGIN_NAMES.get(norm_src, norm_src),
                        "cleared",
                        session_id or "manual",
                    )
            elif session_id:
                to_drop = [
                    s for s, e in self._slots.items() if e.get("sessionId") == session_id
                ]
                for s in to_drop:
                    self._slots.pop(s, None)
                    self._record_event_unlocked(
                        ORIGIN_NAMES.get(s, s),
                        "cleared",
                        session_id,
                    )
            else:
                if self._slots:
                    self._record_event_unlocked("all", "cleared", "reset")
                self._slots.clear()

            should_debounce, timer, target_cid, discord_act, should_clear = (
                self._apply_winner_unlocked(time.time())
            )
        if should_clear:
            self._ipc.set_activity(None)
        elif should_debounce and timer is not None:
            timer.start()
        elif target_cid and discord_act is not None:
            self._ipc.switch_and_set_activity(target_cid, discord_act)

    def clear_if_stale(self) -> None:
        now = time.time()
        should_clear = False
        reassert_target: Optional[str] = None
        reassert_act: Optional[Dict[str, Any]] = None
        should_debounce = False
        timer: Optional[threading.Timer] = None
        with self._lock:
            removed = self._purge_expired_unlocked(now)
            if removed:
                should_debounce, timer, reassert_target, reassert_act, should_clear = (
                    self._apply_winner_unlocked(now)
                )
            elif (
                self._current_raw is not None
                and not self._switching
                and not self._ipc.is_connected()
            ):
                reassert_target = _client_id_for_mode(
                    self._current_raw.get("appMode", "reader")
                )
                reassert_act = self._to_discord_activity(self._current_raw)
        if should_clear:
            self._ipc.set_activity(None)
        elif should_debounce and timer is not None:
            timer.start()
        elif reassert_target and reassert_act is not None:
            self._ipc.switch_and_set_activity(reassert_target, reassert_act)


def _make_handler(state: PresenceState):
    class CompanionHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return

        def _set_cors(self) -> None:
            origin = self.headers.get("Origin", "")
            self.send_header("Vary", "Origin, Access-Control-Request-Private-Network")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header(
                "Access-Control-Allow-Headers",
                "Content-Type, Authorization, X-Philia-Companion-Protocol",
            )
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")
            if origin and _is_allowed_origin(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
            elif not origin:
                self.send_header("Access-Control-Allow-Origin", "*")

        def _send_json(self, code: int, payload: Dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self._set_cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _check_origin(self) -> bool:
            origin = self.headers.get("Origin", "")
            if origin and not _is_allowed_origin(origin):
                self._send_json(403, {"ok": False, "error": "Origin not allowed"})
                return False
            return True

        def _read_json(self) -> Optional[Dict[str, Any]]:
            length_str = self.headers.get("Content-Length", "0")
            try:
                length = int(length_str)
            except ValueError:
                return None
            if length < 0 or length > MAX_BODY_BYTES:
                return None
            if length == 0:
                return {}
            raw = self.rfile.read(length)
            try:
                parsed = json.loads(raw.decode("utf-8", errors="replace"))
                return parsed if isinstance(parsed, dict) else {}
            except Exception:
                return None

        def do_OPTIONS(self) -> None:
            if not self._check_origin():
                return
            self.send_response(204)
            self._set_cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:
            if not self._check_origin():
                return
            parsed = urlparse(self.path)
            path = parsed.path.rstrip("/") or "/"
            if path in ("/", "/status", "/v1/status", "/v1/health", "/health"):
                self._send_json(200, state.health_payload(force_probe=True))
                return
            if path in ("/v1/audio", "/audio"):
                qs = parse_qs(parsed.query)
                mode = (qs.get("mode", ["word"])[0] or "word").strip().lower()
                kanji = (qs.get("kanji", [""])[0] or "").strip()
                kana = (qs.get("kana", [""])[0] or "").strip()
                text = (qs.get("text", [""])[0] or "").strip()
                res = _fetch_audio_payload(mode, kanji=kanji, kana=kana, text=text)
                self._send_json(200 if res.get("ok") else 404, res)
                return
            self._send_json(404, {"ok": False, "error": "Not found"})

        def do_POST(self) -> None:
            if not self._check_origin():
                return
            path = urlparse(self.path).path.rstrip("/") or "/"
            body = self._read_json()
            if body is None:
                self._send_json(400, {"ok": False, "error": "Invalid JSON body"})
                return

            if path in ("/v1/presence", "/presence"):
                state.update(body)
                self._send_json(200, state.health_payload(force_probe=False))
                return
            if path in ("/v1/config", "/config"):
                state.set_config(body)
                self._send_json(200, state.health_payload(force_probe=False))
                return
            if path == "/v1/presence/reset-timer":
                state.reset_timer(body)
                self._send_json(200, state.health_payload(force_probe=False))
                return
            if path in ("/v1/presence/clear", "/clear"):
                state.clear(body.get("sessionId"), body.get("source"))
                self._send_json(200, state.health_payload(force_probe=False))
                return
            if path in ("/v1/pair", "/pair"):
                sync_token = str(body.get("syncToken") or "").strip()
                api_base_url = str(body.get("apiBaseUrl") or "").strip()
                account_label = str(body.get("accountLabel") or "").strip()
                user_id = str(body.get("userId") or "").strip()
                if not sync_token:
                    self._send_json(400, {"ok": False, "error": "syncToken wajib diisi"})
                    return
                try:
                    from . import ui as _addon_ui

                    res = _addon_ui.pair_from_web(
                        sync_token=sync_token,
                        api_base_url=api_base_url,
                        account_label=account_label,
                        user_id=user_id,
                    )
                    res["version"] = updater.get_local_version()
                    self._send_json(200 if res.get("ok") else 400, res)
                except Exception as exc:
                    self._send_json(500, {"ok": False, "error": str(exc)})
                return
            if path in ("/v1/sync-now", "/sync-now"):
                try:
                    from . import ui as _addon_ui

                    res = _addon_ui.sync_now_from_web()
                    self._send_json(200 if res.get("ok") else 400, res)
                except Exception as exc:
                    self._send_json(500, {"ok": False, "error": str(exc)})
                return
            if path in ("/v1/update", "/update"):
                try:
                    from . import ui as _addon_ui

                    res = _addon_ui.update_now_from_web()
                    self._send_json(200 if res.get("ok") else 400, res)
                except Exception as exc:
                    self._send_json(500, {"ok": False, "error": str(exc)})
                return

            if path in ("/v1/shutdown", "/shutdown"):
                new_pid = int(body.get("newPid") or 0) if isinstance(body.get("newPid"), (int, float)) else 0
                if new_pid == os.getpid():
                    self._send_json(200, {"ok": True, "stopping": False, "pid": os.getpid()})
                    return
                self._send_json(200, {"ok": True, "stopping": True, "pid": os.getpid()})
                threading.Thread(target=stop, daemon=True).start()
                return

            self._send_json(404, {"ok": False, "error": "Not found"})

        def do_DELETE(self) -> None:
            if not self._check_origin():
                return
            parsed = urlparse(self.path)
            path = parsed.path
            qs = parse_qs(parsed.query)
            source = (qs.get("source", [""])[0] or "").strip() or None
            if path.startswith("/v1/presence/"):
                session_id = unquote(path[len("/v1/presence/") :]).strip()
                state.clear(session_id or None, source)
                self._send_json(200, state.health_payload(force_probe=False))
                return
            self._send_json(404, {"ok": False, "error": "Not found"})

    return CompanionHandler


class _CompanionRuntime:
    def __init__(self) -> None:
        self.ipc = DiscordIpcClient(TRACKER_CLIENT_ID)
        self.state = PresenceState(self.ipc)
        self.server: Optional[ThreadingHTTPServer] = None
        self._stop_event = threading.Event()
        self._watchdog_thread: Optional[threading.Thread] = None
        self._server_thread: Optional[threading.Thread] = None

    def start(self) -> bool:
        if self.server is not None:
            return True
        _acquire_single_instance_lock()
        handler = _make_handler(self.state)
        for port in CANDIDATE_PORTS:
            try:
                srv = ThreadingHTTPServer((BIND_HOST, port), handler)
                srv.daemon_threads = True
                self.server = srv
                self.state.port = port
                break
            except OSError:
                continue
        if self.server is None:
            return False

        _write_lockfile(self.state.port, "anki-addon", updater.get_running_version())
        self._stop_event.clear()
        self._server_thread = threading.Thread(
            target=self.server.serve_forever,
            name="philia-discord-rpc-http",
            daemon=True,
        )
        self._server_thread.start()

        self._watchdog_thread = threading.Thread(
            target=self._watchdog_loop,
            name="philia-discord-rpc-watchdog",
            daemon=True,
        )
        self._watchdog_thread.start()
        return True

    def _watchdog_loop(self) -> None:
        while not self._stop_event.wait(WATCHDOG_INTERVAL_SEC):
            if not _is_lock_owned_by_self():
                try:
                    print("[Philia RPC] step-down: lockfile owned by newer bridge instance", flush=True)
                except Exception:
                    pass
                threading.Thread(target=stop, daemon=True).start()
                return
            try:
                self.state.clear_if_stale()
            except Exception:
                pass

    def stop(self) -> None:
        self._stop_event.set()
        try:
            self.state.clear()
        except Exception:
            pass
        if self.server is not None:
            try:
                self.server.shutdown()
                self.server.server_close()
            except Exception:
                pass
            self.server = None
        self.ipc.close()
        _release_lockfile()


_RUNTIME_LOCK = threading.Lock()
_RUNTIME: Optional[_CompanionRuntime] = None
_ATEXIT_REGISTERED = False


def is_running() -> bool:
    with _RUNTIME_LOCK:
        return _RUNTIME is not None and _RUNTIME.server is not None


def get_port() -> Optional[int]:
    with _RUNTIME_LOCK:
        if _RUNTIME is None or _RUNTIME.server is None:
            return None
        return _RUNTIME.state.port


def start() -> bool:
    global _RUNTIME, _ATEXIT_REGISTERED
    with _RUNTIME_LOCK:
        if _RUNTIME is not None and _RUNTIME.server is not None:
            return True
        runtime = _CompanionRuntime()
        if not runtime.start():
            return False
        _RUNTIME = runtime
        if not _ATEXIT_REGISTERED:
            atexit.register(stop)
            _ATEXIT_REGISTERED = True
        return True


def stop() -> None:
    global _RUNTIME
    with _RUNTIME_LOCK:
        runtime = _RUNTIME
        _RUNTIME = None
    if runtime is not None:
        runtime.stop()


def set_enabled(enabled: bool) -> bool:
    if enabled:
        return start()
    stop()
    return True


def report_anki_review(deck_name: str = "") -> None:
    """Register/refresh Anki RPC slot ONLY during active card review."""
    with _RUNTIME_LOCK:
        runtime = _RUNTIME
    if runtime is None:
        return
    clean_deck = (deck_name or "").strip()[:100]
    details_label = clean_deck if clean_deck else "Reviewing cards"
    try:
        runtime.state.update(
            {
                "appMode": "anki",
                "source": "anki",
                "sessionId": "anki-review",
                "activity": {
                    "appMode": "anki",
                    "source": "anki",
                    "activityType": 0,
                    "title": "Anki",
                    "details": details_label,
                    "state": "Reviewing cards",
                    "startTimestamp": int(time.time()),
                    "coverUrl": ANKI_LOGO_URL,
                    "largeImage": ANKI_LOGO_URL,
                    "largeText": f"Anki · {clean_deck}" if clean_deck else "Anki",
                    "smallImage": TRACKER_LOGO_URL,
                    "smallText": "Philia Tracker",
                },
            }
        )
    except Exception:
        pass


def get_rpc_settings() -> Dict[str, Any]:
    """Return live runtime RPC settings if running, else saved add-on config."""
    with _RUNTIME_LOCK:
        runtime = _RUNTIME
    if runtime is not None:
        return runtime.state.get_rpc_settings()
    return _load_saved_rpc_config()


def apply_rpc_settings(
    image_mode: str,
    voice_priority: bool,
    anki_only_review: bool,
    updated_at_ms: int,
) -> bool:
    """Push RPC settings live to the built-in bridge, or best-effort to an external local bridge."""
    payload = {
        "imageMode": _normalize_image_mode(image_mode),
        "rpc_image_mode": _normalize_image_mode(image_mode),
        "voicePriority": bool(voice_priority),
        "rpc_voice_priority": bool(voice_priority),
        "ankiOnlyReview": bool(anki_only_review),
        "rpc_anki_only_review": bool(anki_only_review),
        "rpcConfigUpdatedAt": _normalize_ts_ms(updated_at_ms),
        "rpc_config_updated_at": _normalize_ts_ms(updated_at_ms),
    }
    with _RUNTIME_LOCK:
        runtime = _RUNTIME
    if runtime is not None and runtime.server is not None:
        runtime.state.set_config(payload, persist=False)
        return True

    def _push_external() -> None:
        raw = json.dumps(payload).encode("utf-8")
        for port in CANDIDATE_PORTS:
            try:
                req = urllib.request.Request(
                    f"http://{BIND_HOST}:{port}/v1/config",
                    data=raw,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=1.0) as resp:
                    if 200 <= resp.status < 300:
                        return
            except Exception:
                continue

    threading.Thread(target=_push_external, daemon=True).start()
    return False


def report_anki_browsing() -> None:
    """Register lightweight Anki browsing status ONLY when rpc_anki_only_review is False."""
    with _RUNTIME_LOCK:
        runtime = _RUNTIME
    if runtime is None:
        return
    if runtime.state.get_rpc_settings().get("anki_only_review", True):
        return
    try:
        runtime.state.update(
            {
                "appMode": "tracker",
                "source": "anki",
                "sessionId": "anki-review",
                "activity": {
                    "appMode": "tracker",
                    "source": "anki",
                    "activityType": 0,
                    "title": "Anki",
                    "details": "Anki",
                    "state": "Browsing decks",
                    "largeImage": TRACKER_LOGO_URL,
                    "largeText": "Philia Tracker · Anki",
                    "smallImage": TRACKER_LOGO_URL,
                    "smallText": "Philia Tracker",
                },
            }
        )
    except Exception:
        pass


TEST_RPC_COVER_URL = "https://philiatracker.my.id/anki.png"
_TEST_RPC_CHAPTER = 0


def send_test_rpc(image_mode: str, voice_priority: bool) -> Tuple[bool, str]:
    """Send a one-shot test presence payload to the local RPC bridge."""
    global _TEST_RPC_CHAPTER
    clean_mode = _normalize_image_mode(image_mode)
    clean_voice = bool(voice_priority)
    _TEST_RPC_CHAPTER += 1
    chap = _TEST_RPC_CHAPTER
    now_sec = int(time.time())
    now_ms = int(time.time() * 1000)
    mode_desc = f"{clean_mode} · {'Playing' if clean_voice else 'Watching'}"

    payload: Dict[str, Any] = {
        "appMode": "reader",
        "source": "reader",
        "sessionId": "anki-rpc-test",
        "voicePriority": clean_voice,
        "rpc_voice_priority": clean_voice,
        "imageMode": clean_mode,
        "rpc_image_mode": clean_mode,
        "rpcConfigUpdatedAt": now_ms,
        "rpc_config_updated_at": now_ms,
        "activityType": 0 if clean_voice else 3,
        "enabled": True,
        "activity": {
            "appMode": "reader",
            "source": "reader",
            "activityType": 0 if clean_voice else 3,
            "title": "Tes RPC — Philia Reader",
            "details": "Tes RPC — Philia Reader",
            "state": f"Membaca · Bab {chap}/12 (Uji Coba)",
            "chapter": chap,
            "coverUrl": TEST_RPC_COVER_URL,
            "startTimestamp": now_sec,
            "largeText": "Philia Reader · Uji Coba RPC",
            "smallText": "Philia Reader",
        },
    }

    with _RUNTIME_LOCK:
        runtime = _RUNTIME
    if runtime is not None and runtime.server is not None:
        try:
            runtime.state.set_config(
                {
                    "voicePriority": clean_voice,
                    "rpc_voice_priority": clean_voice,
                    "imageMode": clean_mode,
                    "rpc_image_mode": clean_mode,
                    "rpcConfigUpdatedAt": now_ms,
                    "rpc_config_updated_at": now_ms,
                },
                persist=False,
            )
            runtime.state.update(payload)
            st = runtime.ipc.status()
            port = runtime.state.port
            if st.get("state") == "ready":
                return True, f"Terkirim ke bridge (127.0.0.1:{port}) · {mode_desc}"
            return (
                True,
                f"Terkirim ke bridge (127.0.0.1:{port}) · {mode_desc} · Discord belum terbuka",
            )
        except Exception:
            return False, "Bridge tidak aktif — cek daemon lokal"

    raw = json.dumps(payload).encode("utf-8")
    for port in CANDIDATE_PORTS:
        try:
            req = urllib.request.Request(
                f"http://{BIND_HOST}:{port}/v1/presence",
                data=raw,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=1.2) as resp:
                if 200 <= resp.status < 300:
                    return True, f"Terkirim ke bridge (127.0.0.1:{port}) · {mode_desc}"
        except Exception:
            continue
    return False, "Bridge tidak aktif — cek daemon lokal"


def clear_anki_activity() -> None:
    """Immediately drop Anki slot when user leaves card review or goes idle."""
    with _RUNTIME_LOCK:
        runtime = _RUNTIME
    if runtime is None:
        return
    try:
        runtime.state.clear(session_id="anki-review", source="anki")
    except Exception:
        pass
