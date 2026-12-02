"""Philia Tracker - AnkiConnect auto-setup.

Add-on ini cuma melakukan satu hal: mendaftarkan origin web Philia Tracker
(https://philiatracker.my.id) ke daftar izin AnkiConnect, supaya browser bisa
memanggil AnkiConnect tanpa perlu edit config manual.

Cara pakai: Tools -> Add-ons -> Install from file... -> pilih file .ankiaddon
lalu restart Anki.
"""

from __future__ import annotations

import json
import pathlib

ADDON_TITLE = "Philia Tracker"
ANKI_CONNECT_CODE = "2055492159"

ORIGINS = [
    "http://localhost",
    "http://127.0.0.1:5180",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5199",
    "https://philiatracker.my.id",
    "https://www.philiatracker.my.id",
]

IGNORE_ORIGINS = [
    "https://philiatracker.my.id",
    "https://www.philiatracker.my.id",
]


def _addons_root() -> pathlib.Path:
    return pathlib.Path(__file__).resolve().parent.parent


def _read_json(path: pathlib.Path):
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except Exception:
        return None


def _write_json(path: pathlib.Path, data) -> None:
    path.write_text(
        json.dumps(data, indent=4, ensure_ascii=False), encoding="utf-8"
    )


def _looks_like_anki_connect(folder: pathlib.Path) -> bool:
    if not folder.is_dir():
        return False
    if folder.name == ANKI_CONNECT_CODE:
        return True
    cfg = _read_json(folder / "config.json")
    if isinstance(cfg, dict) and "webCorsOriginList" in cfg:
        return True
    for name in ("AnkiConnect.py", "web.py", "__init__.py"):
        target = folder / name
        if not target.is_file():
            continue
        try:
            text = target.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        if "webCorsOriginList" in text or "class AnkiConnect" in text:
            return True
    return False


def _merge(current, wanted):
    merged = [item for item in (current or []) if isinstance(item, str)]
    for item in wanted:
        if item not in merged:
            merged.append(item)
    return merged


def _patch(folder: pathlib.Path) -> bool:
    """Tambahkan origin Philia ke config AnkiConnect. True kalau berubah."""
    changed = False

    cfg_path = folder / "config.json"
    cfg = _read_json(cfg_path)
    if isinstance(cfg, dict):
        before = json.dumps(cfg, sort_keys=True)
        cfg["webCorsOriginList"] = _merge(
            cfg.get("webCorsOriginList"), ORIGINS
        )
        cfg["ignoreOriginList"] = _merge(
            cfg.get("ignoreOriginList"), IGNORE_ORIGINS
        )
        if json.dumps(cfg, sort_keys=True) != before:
            _write_json(cfg_path, cfg)
            changed = True

    meta_path = folder / "meta.json"
    meta = _read_json(meta_path)
    if isinstance(meta, dict):
        before = json.dumps(meta, sort_keys=True)
        conf = meta.get("config")
        if not isinstance(conf, dict):
            conf = {}
        conf["webCorsOriginList"] = _merge(
            conf.get("webCorsOriginList"), ORIGINS
        )
        conf["ignoreOriginList"] = _merge(
            conf.get("ignoreOriginList"), IGNORE_ORIGINS
        )
        meta["config"] = conf
        if json.dumps(meta, sort_keys=True) != before:
            _write_json(meta_path, meta)
            changed = True

    return changed


def _show(title: str, text: str) -> None:
    try:
        from aqt import mw
        from aqt.qt import QMessageBox

        box = QMessageBox(mw)
        box.setWindowTitle(title)
        box.setText(text)
        box.setIcon(QMessageBox.Icon.Information)
        box.exec()
    except Exception:
        try:
            from aqt.utils import showInfo

            showInfo(text, title=title)
        except Exception:
            print(f"[{ADDON_TITLE}] {text}")


def _run() -> None:
    root = _addons_root()
    targets = []
    try:
        for entry in root.iterdir():
            if entry.name == pathlib.Path(__file__).resolve().parent.name:
                continue
            if _looks_like_anki_connect(entry):
                targets.append(entry)
    except Exception:
        pass

    if not targets:
        _show(
            f"{ADDON_TITLE} - Setup",
            "AnkiConnect belum terpasang.\n\n"
            "1. Buka Tools -> Add-ons -> Get Add-ons...\n"
            f"2. Masukkan kode: {ANKI_CONNECT_CODE}\n"
            "3. Restart Anki.\n"
            "4. Install file setup ini sekali lagi.\n\n"
            "Setelah itu buka web Philia -> Devices -> Test Koneksi.",
        )
        return

    changed = False
    for folder in targets:
        try:
            if _patch(folder):
                changed = True
        except Exception:
            continue

    if changed:
        _show(
            f"{ADDON_TITLE} - Setup selesai",
            "Izin web Philia sudah dipasang ke AnkiConnect.\n\n"
            "Sekarang tutup Anki lalu buka lagi (restart), "
            "kemudian buka web Philia -> Devices -> Test Koneksi.",
        )
    else:
        _show(
            f"{ADDON_TITLE} - Setup",
            "Izin web Philia sudah ada di AnkiConnect.\n\n"
            "Kalau Test Koneksi masih gagal, restart Anki sekali lagi "
            "dan pastikan tidak ada aplikasi lain yang memakai port 8765.",
        )


try:
    _run()
except Exception as exc:  # pragma: no cover - jangan sampai bikin Anki gagal buka
    print(f"[{ADDON_TITLE}] setup error: {exc}")
