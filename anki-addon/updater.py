"""Auto-updater aman berbasis SemVer + SHA-256 untuk Philia Tracker Anki Add-on."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from typing import Any, Callable, Dict, Optional, Tuple
from urllib.parse import urlparse

ADDON_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_UPDATE_MANIFEST_URL = "https://philiatracker.my.id/anki-addon/latest.json"
DEFAULT_VERSION = "1.0.0"
MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024  # 10 MB safety cap
MANIFEST_TIMEOUT_SEC = 8
DOWNLOAD_TIMEOUT_SEC = 20

PROTECTED_TOP_LEVEL = {"meta.json", "user_files", "__pycache__"}
REQUIRED_ENTRIES = {"__init__.py", "manifest.json"}
SHA256_RE = re.compile(r"^[0-9a-fA-F]{64}$")


_pending_restart_version: Optional[str] = None
_BOOT_VERSION: Optional[str] = None


def get_local_version() -> str:
    manifest_path = os.path.join(ADDON_DIR, "manifest.json")
    try:
        with open(manifest_path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        ver = str(data.get("human_version") or data.get("version") or "").strip()
        if ver:
            return ver
    except Exception:
        pass
    return DEFAULT_VERSION


_BOOT_VERSION = get_local_version()


def get_running_version() -> str:
    return _BOOT_VERSION or get_local_version()


def get_pending_restart_version() -> Optional[str]:
    return _pending_restart_version


def _with_cache_bust(url: str) -> str:
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}t={int(time.time())}"


def _build_updater_headers(accept: str) -> Dict[str, str]:
    ver = get_running_version()
    return {
        "User-Agent": f"Mozilla/5.0 (Windows NT 10.0; Win64; x64) PhiliaTrackerAnkiAddon/{ver} (+https://philiatracker.my.id)",
        "Accept": accept,
        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache",
    }


def parse_semver(raw: str) -> Tuple[int, int, int]:
    cleaned = str(raw or "").strip().lstrip("vV")
    core = cleaned.split("-", 1)[0].split("+", 1)[0]
    parts = core.split(".")
    nums = []
    for i in range(3):
        if i < len(parts):
            m = re.match(r"^(\d+)", parts[i].strip())
            nums.append(int(m.group(1)) if m else 0)
        else:
            nums.append(0)
    return (nums[0], nums[1], nums[2])


def is_newer_version(remote_version: str, local_version: str) -> bool:
    return parse_semver(remote_version) > parse_semver(local_version)


def _is_safe_https_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
        return parsed.scheme == "https" and bool(parsed.hostname)
    except Exception:
        return False


def _validate_zip_members(zf: zipfile.ZipFile) -> list[str]:
    valid_members: list[str] = []
    seen_top: set[str] = set()
    for info in zf.infolist():
        name = info.filename.replace("\\", "/")
        if not name or name.endswith("/"):
            continue
        if name.startswith("/") or name.startswith("\\"):
            raise ValueError(f"Path absolut ditolak di dalam zip: {name}")
        if re.match(r"^[A-Za-z]:", name):
            raise ValueError(f"Drive path ditolak di dalam zip: {name}")
        parts = [p for p in name.split("/") if p]
        if any(p == ".." for p in parts):
            raise ValueError(f"Path traversal ditolak di dalam zip: {name}")
        # Reject Unix symlink entries
        unix_mode = (info.external_attr >> 16) & 0o170000
        if unix_mode == 0o120000:
            raise ValueError(f"Symlink ditolak di dalam zip: {name}")
        top = parts[0]
        if top in PROTECTED_TOP_LEVEL or name.endswith(".pyc"):
            continue
        seen_top.add(top)
        valid_members.append(info.filename)

    missing = REQUIRED_ENTRIES - seen_top
    if missing:
        raise ValueError(
            "Arsip update tidak lengkap (hilang: " + ", ".join(sorted(missing)) + ")"
        )
    return valid_members


def _compute_sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest().lower()


def _copy_addon_code_backup(target_dir: str, backup_dir: str) -> None:
    os.makedirs(backup_dir, exist_ok=True)
    for entry in os.listdir(target_dir):
        if entry in PROTECTED_TOP_LEVEL:
            continue
        src = os.path.join(target_dir, entry)
        dst = os.path.join(backup_dir, entry)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        elif os.path.isfile(src):
            shutil.copy2(src, dst)


def _restore_addon_code_backup(backup_dir: str, target_dir: str) -> None:
    # Remove non-protected entries written during failed update
    for entry in os.listdir(target_dir):
        if entry in PROTECTED_TOP_LEVEL:
            continue
        path = os.path.join(target_dir, entry)
        if os.path.isdir(path):
            shutil.rmtree(path, ignore_errors=True)
        else:
            try:
                os.remove(path)
            except OSError:
                pass
    # Restore original files from backup
    for entry in os.listdir(backup_dir):
        src = os.path.join(backup_dir, entry)
        dst = os.path.join(target_dir, entry)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        elif os.path.isfile(src):
            shutil.copy2(src, dst)


def fetch_latest_manifest(manifest_url: str, timeout: int = MANIFEST_TIMEOUT_SEC) -> Dict[str, Any]:
    if not _is_safe_https_url(manifest_url):
        raise ValueError("URL manifest update harus HTTPS.")
    req = urllib.request.Request(
        _with_cache_bust(manifest_url),
        headers=_build_updater_headers("application/json"),
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read(256 * 1024)
    data = json.loads(raw.decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Format latest.json tidak valid.")
    return data


def apply_update_from_manifest(
    manifest: Dict[str, Any],
    target_dir: str = ADDON_DIR,
) -> str:
    new_version = str(manifest.get("version") or "").strip()
    download_url = str(manifest.get("download_url") or "").strip()
    expected_sha = str(manifest.get("sha256") or "").strip().lower()

    if not new_version:
        raise ValueError("Versi di latest.json kosong.")
    if not _is_safe_https_url(download_url):
        raise ValueError("download_url harus HTTPS.")
    if not SHA256_RE.match(expected_sha):
        raise ValueError("sha256 di latest.json tidak valid.")

    tmp_root = tempfile.mkdtemp(prefix="philia_anki_upd_")
    backup_dir = os.path.join(tmp_root, "backup")
    stage_dir = os.path.join(tmp_root, "stage")
    zip_path = os.path.join(tmp_root, "update.ankiaddon")
    os.makedirs(stage_dir, exist_ok=True)

    backup_created = False
    try:
        req = urllib.request.Request(
            _with_cache_bust(download_url),
            headers=_build_updater_headers("application/octet-stream, */*"),
            method="GET",
        )
        total = 0
        with urllib.request.urlopen(req, timeout=DOWNLOAD_TIMEOUT_SEC) as resp, open(
            zip_path, "wb"
        ) as out:
            while True:
                chunk = resp.read(65536)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_DOWNLOAD_BYTES:
                    raise ValueError("Ukuran file update melebihi batas 10 MB.")
                out.write(chunk)

        actual_sha = _compute_sha256(zip_path)
        if actual_sha != expected_sha:
            raise ValueError(
                f"Integritas file gagal (sha256 tidak cocok: {actual_sha[:12]}… != {expected_sha[:12]}…)."
            )

        stage_abs = os.path.abspath(stage_dir)
        with zipfile.ZipFile(zip_path, "r") as zf:
            members = _validate_zip_members(zf)
            for member in members:
                rel = member.replace("\\", "/").lstrip("/")
                dest = os.path.abspath(os.path.join(stage_abs, rel))
                if not (dest == stage_abs or dest.startswith(stage_abs + os.sep)):
                    raise ValueError(f"Target ekstraksi tidak aman: {member}")
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                with zf.open(member, "r") as src_f, open(dest, "wb") as dst_f:
                    shutil.copyfileobj(src_f, dst_f)

        # Backup current code (excluding meta.json & user_files)
        _copy_addon_code_backup(target_dir, backup_dir)
        backup_created = True

        # Replace non-protected files from stage into target_dir
        target_abs = os.path.abspath(target_dir)
        for root, _, files in os.walk(stage_abs):
            rel_root = os.path.relpath(root, stage_abs)
            for fname in files:
                rel_path = fname if rel_root == "." else os.path.join(rel_root, fname)
                top = rel_path.split(os.sep, 1)[0]
                if top in PROTECTED_TOP_LEVEL:
                    continue
                src_f = os.path.join(root, fname)
                dst_f = os.path.join(target_abs, rel_path)
                os.makedirs(os.path.dirname(dst_f), exist_ok=True)
                shutil.copy2(src_f, dst_f)

        global _pending_restart_version
        _pending_restart_version = new_version
        return new_version
    except Exception:
        if backup_created:
            try:
                _restore_addon_code_backup(backup_dir, target_dir)
            except Exception:
                pass
        raise
    finally:
        shutil.rmtree(tmp_root, ignore_errors=True)


def check_for_update_async(
    manifest_url: str,
    manual: bool,
    on_update_available: Callable[[str, str, Dict[str, Any]], None],
    on_up_to_date: Optional[Callable[[str], None]] = None,
    on_error: Optional[Callable[[str], None]] = None,
) -> None:
    def _worker() -> None:
        local_ver = get_running_version()
        try:
            manifest = fetch_latest_manifest(manifest_url or DEFAULT_UPDATE_MANIFEST_URL)
            remote_ver = str(manifest.get("version") or "").strip()
            if remote_ver and is_newer_version(remote_ver, local_ver):
                on_update_available(local_ver, remote_ver, manifest)
            elif manual and on_up_to_date:
                on_up_to_date(local_ver)
        except Exception as exc:
            if manual and on_error:
                on_error(str(exc))

    thread = threading.Thread(target=_worker, name="PhiliaAddonUpdateCheck", daemon=True)
    thread.start()


def apply_update_async(
    manifest: Dict[str, Any],
    on_success: Callable[[str], None],
    on_error: Callable[[str], None],
) -> None:
    def _worker() -> None:
        try:
            installed_ver = apply_update_from_manifest(manifest, ADDON_DIR)
            on_success(installed_ver)
        except Exception as exc:
            on_error(str(exc))

    thread = threading.Thread(target=_worker, name="PhiliaAddonUpdateApply", daemon=True)
    thread.start()
