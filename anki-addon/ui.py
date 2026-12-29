"""Antarmuka menu & dialog Qt (kompatibel Qt6 & Qt5) untuk Philia Tracker Anki Add-on."""

from __future__ import annotations

import datetime
import threading
import time
from typing import Any, Callable, Dict

from aqt import mw
from aqt.qt import (
    QAction,
    QCheckBox,
    QComboBox,
    QDialog,
    QFormLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMenu,
    QMessageBox,
    QPushButton,
    QSpinBox,
    QTimer,
    QVBoxLayout,
)
from aqt.utils import tooltip

from . import discord_rpc, sync, updater

ADDON_KEY = __name__.split(".")[0]

_submenu: QMenu | None = None
_status_action: QAction | None = None
_discord_rpc_action: QAction | None = None
_bg_timer: QTimer | None = None


def _q_echo_mode(show: bool) -> Any:
    echo_enum = getattr(QLineEdit, "EchoMode", None)
    if echo_enum is not None:
        return echo_enum.Normal if show else echo_enum.Password
    return QLineEdit.Normal if show else QLineEdit.Password


def _q_dialog_accepted() -> int:
    code_enum = getattr(QDialog, "DialogCode", None)
    if code_enum is not None:
        return int(code_enum.Accepted)
    return int(QDialog.Accepted)


def load_config() -> Dict[str, Any]:
    defaults: Dict[str, Any] = {
        "api_url": sync.DEFAULT_API_URL,
        "api_key": "",
        "update_manifest_url": updater.DEFAULT_UPDATE_MANIFEST_URL,
        "sync_token": "",
        "user_id": "",
        "account_label": "",
        "auto_sync": True,
        "auto_check_update": True,
        "discord_rpc_enabled": True,
        "discord_rpc_image_mode": "cover",
        "rpc_image_mode": "cover",
        "rpc_voice_priority": True,
        "rpc_anki_only_review": True,
        "rpc_config_updated_at": 0,
        "sync_interval_minutes": 5,
        "sync_days_back": 7,
        "deck_filter": "",
        "last_sync_at": "",
        "last_sync_summary": "",
        "last_sync_cards": 0,
        "last_sync_new_cards": 0,
        "last_sync_minutes": 0,
        "last_sync_days": 0,
    }
    raw = mw.addonManager.getConfig(ADDON_KEY)
    if isinstance(raw, dict):
        defaults.update(raw)
        if "rpc_image_mode" not in raw and raw.get("discord_rpc_image_mode"):
            defaults["rpc_image_mode"] = raw.get("discord_rpc_image_mode")
    return defaults


def save_config(cfg: Dict[str, Any]) -> None:
    mw.addonManager.writeConfig(ADDON_KEY, cfg)
    refresh_status_label(cfg)


def apply_discord_rpc_setting(cfg: Dict[str, Any] | None = None) -> None:
    c = cfg if cfg is not None else load_config()
    enabled = bool(c.get("discord_rpc_enabled", True))
    discord_rpc.set_enabled(enabled)
    if _discord_rpc_action is not None:
        _discord_rpc_action.blockSignals(True)
        _discord_rpc_action.setChecked(enabled)
        _discord_rpc_action.blockSignals(False)
    refresh_status_label(c)


def _on_toggle_discord_rpc(checked: bool) -> None:
    latest = load_config()
    latest["discord_rpc_enabled"] = bool(checked)
    save_config(latest)
    ok = discord_rpc.set_enabled(bool(checked))
    refresh_status_label(latest)
    if checked:
        if ok:
            port = discord_rpc.get_port()
            tooltip(f"Philia Tracker: Discord RPC aktif di port {port}")
        else:
            QMessageBox.warning(
                mw,
                "Philia Tracker — Discord RPC",
                "Tidak dapat membuka port lokal 8766–8770. Tutup companion Discord lain lalu coba lagi.",
            )
    else:
        tooltip("Philia Tracker: Discord RPC dinonaktifkan")


def refresh_status_label(cfg: Dict[str, Any] | None = None) -> None:
    if _status_action is None:
        return
    c = cfg if cfg is not None else load_config()
    pending_ver = updater.get_pending_restart_version()
    if pending_ver:
        _status_action.setText(f"Update siap (v{pending_ver} · restart Anki)")
        return
    ver = updater.get_running_version()
    port = discord_rpc.get_port()
    rpc_part = f"RPC :{port}" if port else ("RPC off" if not c.get("discord_rpc_enabled", True) else "RPC wait")
    last_at = str(c.get("last_sync_at") or "").strip()
    if last_at:
        _status_action.setText(f"v{ver} · {rpc_part} · Sync: {last_at}")
    else:
        _status_action.setText(f"v{ver} · {rpc_part} · Belum sync")


def get_pairing_status() -> Dict[str, Any]:
    """Kembalikan status pairing tanpa pernah mengekspos sync_token mentah."""
    try:
        cfg = load_config()
    except Exception:
        return {
            "paired": False,
            "hasSyncToken": False,
            "accountLabel": None,
            "lastSyncedAt": None,
            "lastSyncSummary": None,
            "lastReviewedCards": 0,
            "lastNewCards": 0,
            "lastDurationMinutes": 0,
            "lastSyncedDays": 0,
            "pendingQueueCount": sync.get_pending_queue_count(),
        }
    token = str(cfg.get("sync_token") or "").strip()
    last_at = str(cfg.get("last_sync_at") or "").strip() or None
    last_sum = str(cfg.get("last_sync_summary") or "").strip() or None
    acc_lbl = str(cfg.get("account_label") or "").strip() or None
    return {
        "paired": bool(token),
        "hasSyncToken": bool(token),
        "accountLabel": acc_lbl,
        "lastSyncedAt": last_at,
        "lastSyncSummary": last_sum,
        "lastReviewedCards": int(cfg.get("last_sync_cards") or 0),
        "lastNewCards": int(cfg.get("last_sync_new_cards") or 0),
        "lastDurationMinutes": int(cfg.get("last_sync_minutes") or 0),
        "lastSyncedDays": int(cfg.get("last_sync_days") or 0),
        "pendingQueueCount": sync.get_pending_queue_count(),
        "pendingRestartVersion": updater.get_pending_restart_version(),
    }


def _apply_sync_success_to_config(message: str, data: Any) -> Dict[str, Any]:
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    latest = load_config()
    latest["last_sync_at"] = now_str
    latest["last_sync_summary"] = message
    stats = data.get("_stats") if isinstance(data, dict) else None
    if isinstance(stats, dict):
        latest["last_sync_cards"] = int(stats.get("reviews") or 0)
        latest["last_sync_new_cards"] = int(stats.get("new_cards") or 0)
        latest["last_sync_minutes"] = int(stats.get("duration_minutes") or 0)
        latest["last_sync_days"] = int(stats.get("synced_days") or 0)
    save_config(latest)
    return latest


def pair_from_web(
    sync_token: str,
    api_base_url: str = "",
    account_label: str = "",
    user_id: str = "",
) -> Dict[str, Any]:
    """Simpan token pairing dari web (main thread) dan picu 1x sync di background."""
    token = str(sync_token or "").strip()
    if not token or len(token) < 8:
        return {"ok": False, "error": "Token tidak valid."}

    clean_api = str(api_base_url or "").strip().rstrip("/")
    clean_label = str(account_label or "").strip()[:80]
    clean_uid = str(user_id or "").strip()[:64]
    done = threading.Event()
    result: Dict[str, Any] = {"ok": False, "error": "Timeout menyimpan konfigurasi."}

    def _save_on_main() -> None:
        try:
            latest = load_config()
            latest["sync_token"] = token
            if clean_uid:
                latest["user_id"] = clean_uid
            if clean_api.startswith("https://"):
                latest["api_url"] = clean_api
            if clean_label:
                latest["account_label"] = clean_label
            save_config(latest)
            sync.reset_backoff()
            result.clear()
            result.update(
                {
                    "ok": True,
                    "paired": True,
                    "hasSyncToken": True,
                    "accountLabel": str(latest.get("account_label") or "").strip() or None,
                    "lastSyncedAt": str(latest.get("last_sync_at") or "").strip() or None,
                    "lastSyncSummary": str(latest.get("last_sync_summary") or "").strip() or None,
                    "lastReviewedCards": int(latest.get("last_sync_cards") or 0),
                    "lastNewCards": int(latest.get("last_sync_new_cards") or 0),
                    "lastDurationMinutes": int(latest.get("last_sync_minutes") or 0),
                    "pendingQueueCount": sync.get_pending_queue_count(),
                }
            )
            # Trigger immediate background sync after pairing
            if getattr(mw, "col", None):
                run_sync(manual=False, force=True, min_gap_sec=0.0)
        except Exception as exc:
            result.clear()
            result.update({"ok": False, "error": str(exc)})
        finally:
            done.set()

    mw.taskman.run_on_main(_save_on_main)
    done.wait(timeout=5.0)
    return result


def sync_now_from_web() -> Dict[str, Any]:
    """Picu sinkronisasi statistik Anki dari web (dipanggil dari thread HTTP)."""
    status = get_pairing_status()
    if not status.get("paired"):
        return {
            "ok": False,
            "paired": False,
            "hasSyncToken": False,
            "error": "Add-on belum terhubung ke akun Philia.",
        }

    done = threading.Event()
    result: Dict[str, Any] = {
        "ok": False,
        "paired": True,
        "hasSyncToken": True,
        "error": "Sinkronisasi melebihi batas waktu.",
    }

    def _start_on_main() -> None:
        if not getattr(mw, "col", None):
            result.clear()
            result.update(
                {
                    "ok": False,
                    "paired": True,
                    "hasSyncToken": True,
                    "error": "Buka profil Anki terlebih dahulu.",
                }
            )
            done.set()
            return

        cfg = load_config()

        def _on_done(ok: bool, message: str, data: Any) -> None:
            def _finish_main() -> None:
                if ok:
                    latest = _apply_sync_success_to_config(message, data)
                else:
                    latest = load_config()
                result.clear()
                result.update(
                    {
                        "ok": ok,
                        "paired": True,
                        "hasSyncToken": True,
                        "message": message,
                        "lastSyncedAt": str(latest.get("last_sync_at") or "").strip() or None,
                        "lastSyncSummary": str(latest.get("last_sync_summary") or "").strip() or None,
                        "lastReviewedCards": int(latest.get("last_sync_cards") or 0),
                        "lastNewCards": int(latest.get("last_sync_new_cards") or 0),
                        "lastDurationMinutes": int(latest.get("last_sync_minutes") or 0),
                        "pendingQueueCount": sync.get_pending_queue_count(),
                        **({} if ok else {"error": message}),
                    }
                )
                done.set()

            mw.taskman.run_on_main(_finish_main)

        started = sync.trigger_sync(mw.col, cfg, manual=False, force=True, min_gap_sec=0.0, on_done=_on_done)
        if not started and not done.is_set():
            result.clear()
            result.update(
                {
                    "ok": False,
                    "paired": True,
                    "hasSyncToken": True,
                    "error": "Sinkronisasi tidak dapat dimulai.",
                }
            )
            done.set()

    mw.taskman.run_on_main(_start_on_main)
    done.wait(timeout=15.0)
    return result


def run_sync(manual: bool, force: bool = False, min_gap_sec: float = 0.0) -> None:
    if not getattr(mw, "col", None):
        if manual:
            tooltip("Buka profil Anki terlebih dahulu.")
        return
    cfg = load_config()

    def _on_done(ok: bool, message: str, data: Any) -> None:
        def _apply_main() -> None:
            if ok:
                _apply_sync_success_to_config(message, data)
                if manual:
                    tooltip(f"Philia Tracker: Sync berhasil ({message})")
            else:
                if manual:
                    QMessageBox.warning(mw, "Philia Tracker — Sync Gagal", message)

        mw.taskman.run_on_main(_apply_main)

    sync.trigger_sync(
        mw.col,
        cfg,
        manual=manual,
        on_done=_on_done,
        force=force,
        min_gap_sec=min_gap_sec,
    )


def _on_bg_timer_tick() -> None:
    if not getattr(mw, "col", None):
        return
    try:
        # 1) Retry offline queue quietly with exponential backoff
        if sync.should_retry_now():
            run_sync(manual=False, force=True, min_gap_sec=25.0)
            return
        # 2) Periodic 5-minute sync while actively reviewing
        if getattr(mw, "state", "") == "review":
            run_sync(manual=False, force=False)
    except Exception:
        pass


def start_background_timers() -> None:
    global _bg_timer
    if _bg_timer is not None:
        if not _bg_timer.isActive():
            _bg_timer.start(60_000)
        return
    timer = QTimer(mw)
    timer.setInterval(60_000)
    timer.timeout.connect(_on_bg_timer_tick)
    timer.start()
    _bg_timer = timer


def stop_background_timers() -> None:
    global _bg_timer
    if _bg_timer is not None:
        try:
            _bg_timer.stop()
            _bg_timer.deleteLater()
        except Exception:
            pass
        _bg_timer = None


def flush_sync_on_close() -> None:
    if not getattr(mw, "col", None):
        return
    try:
        sync.flush_on_close(mw.col, load_config(), timeout_sec=3.0)
    except Exception:
        pass


def update_now_from_web() -> Dict[str, Any]:
    """Cek dan pasang update SHA-256 langsung saat dipicu dari halaman Devices web."""
    running_ver = updater.get_running_version()
    pending_ver = updater.get_pending_restart_version()
    if pending_ver:
        return {
            "ok": True,
            "updated": True,
            "needsRestart": True,
            "previousVersion": running_ver,
            "version": pending_ver,
            "pendingRestartVersion": pending_ver,
            "message": f"Pembaruan v{pending_ver} sudah terpasang. Restart Anki untuk menerapkan.",
        }

    manifest_url = updater.DEFAULT_UPDATE_MANIFEST_URL
    try:
        cfg = load_config()
        manifest_url = str(cfg.get("update_manifest_url") or manifest_url).strip()
    except Exception:
        pass

    try:
        manifest = updater.fetch_latest_manifest(manifest_url)
    except Exception as exc:
        return {"ok": False, "updated": False, "version": running_ver, "error": f"Gagal memeriksa update: {exc}"}

    remote_ver = str(manifest.get("version") or "").strip()
    changelog = str(manifest.get("changelog") or "").strip()
    if not remote_ver or not updater.is_newer_version(remote_ver, running_ver):
        return {
            "ok": True,
            "updated": False,
            "needsRestart": False,
            "version": running_ver,
            "latestVersion": remote_ver or running_ver,
            "changelog": changelog,
            "message": f"Sudah versi terbaru (v{running_ver}).",
        }

    try:
        installed_ver = updater.apply_update_from_manifest(manifest)
    except Exception as exc:
        return {
            "ok": False,
            "updated": False,
            "version": running_ver,
            "error": str(exc),
        }

    try:
        mw.taskman.run_on_main(lambda: refresh_status_label())
    except Exception:
        pass

    return {
        "ok": True,
        "updated": True,
        "needsRestart": True,
        "previousVersion": running_ver,
        "version": installed_ver,
        "pendingRestartVersion": installed_ver,
        "changelog": changelog,
        "message": f"Berhasil diperbarui ke v{installed_ver}. Restart Anki untuk menerapkan.",
    }


def prompt_update_dialog(local_ver: str, remote_ver: str, manifest: Dict[str, Any]) -> None:
    changelog = str(manifest.get("changelog") or "Pembaruan performa dan perbaikan bug.").strip()
    dlg = QDialog(mw)
    dlg.setWindowTitle("Update Tersedia — Philia Tracker")
    dlg.setMinimumWidth(420)

    layout = QVBoxLayout(dlg)
    title = QLabel(f"<b>Versi baru Philia Tracker Add-on tersedia: v{remote_ver}</b>")
    title.setWordWrap(True)
    layout.addWidget(title)

    sub = QLabel(f"Versi terpasang saat ini: v{local_ver}")
    layout.addWidget(sub)

    notes = QLabel(f"<b>Catatan perubahan:</b><br>{changelog}")
    notes.setWordWrap(True)
    layout.addWidget(notes)

    status_lbl = QLabel("")
    status_lbl.setWordWrap(True)
    layout.addWidget(status_lbl)

    btn_row = QHBoxLayout()
    btn_later = QPushButton("Nanti")
    btn_now = QPushButton("Update Sekarang")
    btn_now.setDefault(True)
    btn_row.addStretch(1)
    btn_row.addWidget(btn_later)
    btn_row.addWidget(btn_now)
    layout.addLayout(btn_row)

    btn_later.clicked.connect(dlg.reject)

    def _start_update() -> None:
        btn_now.setEnabled(False)
        btn_later.setEnabled(False)
        btn_now.setText("Mengunduh…")
        status_lbl.setText("Mengunduh & memverifikasi integritas SHA-256…")

        def _on_ok(installed_ver: str) -> None:
            def _ui() -> None:
                dlg.accept()
                QMessageBox.information(
                    mw,
                    "Philia Tracker — Update Berhasil",
                    f"Philia Tracker Add-on berhasil diupdate ke v{installed_ver}. "
                    "Silakan restart Anki untuk menerapkan pembaruan.",
                )

            mw.taskman.run_on_main(_ui)

        def _on_err(err_msg: str) -> None:
            def _ui() -> None:
                btn_now.setEnabled(True)
                btn_later.setEnabled(True)
                btn_now.setText("Update Sekarang")
                status_lbl.setText(f"Gagal update: {err_msg}")
                QMessageBox.warning(
                    mw,
                    "Philia Tracker — Update Gagal",
                    f"Update dibatalkan dan add-on tetap aman:\n\n{err_msg}",
                )

            mw.taskman.run_on_main(_ui)

        updater.apply_update_async(manifest, _on_ok, _on_err)

    btn_now.clicked.connect(_start_update)
    dlg.exec() if hasattr(dlg, "exec") else dlg.exec_()


def check_for_updates(manual: bool = False) -> None:
    cfg = load_config()
    if not manual and not bool(cfg.get("auto_check_update", True)):
        return
    manifest_url = str(cfg.get("update_manifest_url") or updater.DEFAULT_UPDATE_MANIFEST_URL).strip()

    def _on_available(local_ver: str, remote_ver: str, manifest: Dict[str, Any]) -> None:
        mw.taskman.run_on_main(lambda: prompt_update_dialog(local_ver, remote_ver, manifest))

    def _on_up_to_date(local_ver: str) -> None:
        mw.taskman.run_on_main(
            lambda: QMessageBox.information(
                mw,
                "Philia Tracker — Sudah Terbaru",
                f"Philia Tracker Add-on sudah versi terbaru (v{local_ver}).",
            )
        )

    def _on_error(err_msg: str) -> None:
        mw.taskman.run_on_main(
            lambda: QMessageBox.warning(
                mw,
                "Philia Tracker — Cek Update Gagal",
                f"Tidak dapat memeriksa pembaruan:\n\n{err_msg}",
            )
        )

    updater.check_for_update_async(
        manifest_url=manifest_url,
        manual=manual,
        on_update_available=_on_available,
        on_up_to_date=_on_up_to_date,
        on_error=_on_error,
    )


def open_settings_dialog() -> None:
    cfg = load_config()
    dlg = QDialog(mw)
    dlg.setWindowTitle("Pengaturan Philia Tracker Add-on")
    dlg.setMinimumWidth(460)

    root = QVBoxLayout(dlg)
    ver = updater.get_local_version()
    header = QLabel(
        f"<b>Philia Tracker Add-on v{ver}</b><br>"
        f"Sync terakhir: {cfg.get('last_sync_at') or 'Belum pernah'}"
        + (f" ({cfg.get('last_sync_summary')})" if cfg.get("last_sync_summary") else "")
    )
    header.setWordWrap(True)
    root.addWidget(header)

    form = QFormLayout()

    token_row = QHBoxLayout()
    token_edit = QLineEdit(str(cfg.get("sync_token") or ""))
    token_edit.setPlaceholderText("Tempel Personal Sync Token dari philiatracker.my.id")
    token_edit.setEchoMode(_q_echo_mode(False))
    toggle_btn = QPushButton("Lihat")
    toggle_btn.setCheckable(True)
    toggle_btn.toggled.connect(
        lambda checked: (
            token_edit.setEchoMode(_q_echo_mode(checked)),
            toggle_btn.setText("Tutup" if checked else "Lihat"),
        )
    )
    token_row.addWidget(token_edit, 1)
    token_row.addWidget(toggle_btn)
    form.addRow("Sync Token:", token_row)

    deck_edit = QLineEdit(str(cfg.get("deck_filter") or ""))
    deck_edit.setPlaceholderText("Kosong = semua deck (pisahkan koma)")
    form.addRow("Filter Deck:", deck_edit)

    api_edit = QLineEdit(str(cfg.get("api_url") or sync.DEFAULT_API_URL))
    form.addRow("API URL:", api_edit)

    auto_sync_cb = QCheckBox("Sync otomatis saat selesai review / Anki sync")
    auto_sync_cb.setChecked(bool(cfg.get("auto_sync", True)))
    form.addRow("", auto_sync_cb)

    interval_spin = QSpinBox()
    interval_spin.setRange(1, 180)
    interval_spin.setSuffix(" menit")
    interval_spin.setValue(max(1, int(cfg.get("sync_interval_minutes") or 15)))
    form.addRow("Jeda Auto-Sync:", interval_spin)

    days_spin = QSpinBox()
    days_spin.setRange(1, 31)
    days_spin.setSuffix(" hari")
    days_spin.setValue(max(1, min(31, int(cfg.get("sync_days_back") or 7))))
    form.addRow("Rentang Sync:", days_spin)

    auto_upd_cb = QCheckBox("Cek update otomatis saat Anki dibuka")
    auto_upd_cb.setChecked(bool(cfg.get("auto_check_update", True)))
    form.addRow("", auto_upd_cb)

    rpc_cb = QCheckBox("Aktifkan Discord Rich Presence (Philia Reader ↔ Philia Tracker)")
    rpc_cb.setChecked(bool(cfg.get("discord_rpc_enabled", True)))
    form.addRow("", rpc_cb)

    root.addLayout(form)

    btns = QHBoxLayout()
    btn_save_sync = QPushButton("Simpan & Sync Sekarang")
    btn_save = QPushButton("Simpan")
    btn_cancel = QPushButton("Batal")
    btns.addStretch(1)
    btns.addWidget(btn_cancel)
    btns.addWidget(btn_save)
    btns.addWidget(btn_save_sync)
    root.addLayout(btns)

    def _persist() -> None:
        latest = load_config()
        latest["sync_token"] = token_edit.text().strip()
        latest["deck_filter"] = deck_edit.text().strip()
        latest["api_url"] = api_edit.text().strip() or sync.DEFAULT_API_URL
        latest["auto_sync"] = auto_sync_cb.isChecked()
        latest["sync_interval_minutes"] = interval_spin.value()
        latest["sync_days_back"] = days_spin.value()
        latest["auto_check_update"] = auto_upd_cb.isChecked()
        latest["discord_rpc_enabled"] = rpc_cb.isChecked()
        save_config(latest)
        apply_discord_rpc_setting(latest)

    btn_cancel.clicked.connect(dlg.reject)
    btn_save.clicked.connect(lambda: (_persist(), dlg.accept()))
    btn_save_sync.clicked.connect(lambda: (_persist(), dlg.accept(), run_sync(manual=True)))

    res = dlg.exec() if hasattr(dlg, "exec") else dlg.exec_()
    _ = (res == _q_dialog_accepted())


def open_rpc_settings_dialog() -> None:
    cfg = load_config()
    live = discord_rpc.get_rpc_settings()
    cfg_ts = int(cfg.get("rpc_config_updated_at") or 0)
    live_ts = int(live.get("updated_at_ms") or 0)
    if live_ts > cfg_ts:
        current_mode = str(live.get("image_mode") or "cover")
        current_voice = bool(live.get("voice_priority", True))
        current_anki_only = bool(live.get("anki_only_review", True))
    else:
        current_mode = str(cfg.get("rpc_image_mode") or cfg.get("discord_rpc_image_mode") or "cover")
        current_voice = bool(cfg.get("rpc_voice_priority", True))
        current_anki_only = bool(cfg.get("rpc_anki_only_review", True))

    dlg = QDialog(mw)
    dlg.setWindowTitle("Pengaturan Discord RPC — Philia Tracker")
    dlg.setMinimumWidth(440)

    root = QVBoxLayout(dlg)
    form = QFormLayout()

    mode_combo = QComboBox()
    mode_options = [
        ("Cover / Thumbnail", "cover"),
        ("Logo Philia", "logo"),
        ("Bergantian per sesi/bab", "alternate"),
    ]
    selected_idx = 0
    for idx, (label, value) in enumerate(mode_options):
        mode_combo.addItem(label, value)
        if value == current_mode:
            selected_idx = idx
    mode_combo.setCurrentIndex(selected_idx)
    form.addRow("Mode Gambar RPC:", mode_combo)

    voice_cb = QCheckBox("Prioritas Voice Channel (Playing; nonaktif = Watching)")
    voice_cb.setChecked(current_voice)
    form.addRow("", voice_cb)

    anki_only_cb = QCheckBox("Anki hanya tampil saat Review (clear saat idle di Deck Browser)")
    anki_only_cb.setChecked(current_anki_only)
    form.addRow("", anki_only_cb)

    root.addLayout(form)

    port = discord_rpc.get_port()
    if port:
        status_text = f"Bridge lokal aktif di 127.0.0.1:{port} — perubahan langsung diterapkan."
    else:
        status_text = "Bridge lokal belum aktif — tersimpan dan berlaku saat RPC diaktifkan / Anki direstart."
    status_lbl = QLabel(status_text)
    status_lbl.setWordWrap(True)
    root.addWidget(status_lbl)

    test_status_lbl = QLabel("")
    test_status_lbl.setWordWrap(True)
    root.addWidget(test_status_lbl)

    btns = QHBoxLayout()
    btn_test = QPushButton("Tes RPC Sekarang")
    btn_cancel = QPushButton("Batal")
    btn_save = QPushButton("Simpan")
    btn_save.setDefault(True)
    btns.addWidget(btn_test)
    btns.addStretch(1)
    btns.addWidget(btn_cancel)
    btns.addWidget(btn_save)
    root.addLayout(btns)

    def _run_rpc_test() -> None:
        selected_mode = str(mode_combo.currentData() or "cover")
        voice_val = voice_cb.isChecked()
        btn_test.setEnabled(False)
        btn_test.setText("Menguji…")
        test_status_lbl.setStyleSheet("")
        test_status_lbl.setText("Mengirim payload uji coba ke bridge lokal…")

        def _worker() -> None:
            ok, msg = discord_rpc.send_test_rpc(selected_mode, voice_val)

            def _finish_ui() -> None:
                try:
                    if not dlg.isVisible():
                        return
                    btn_test.setEnabled(True)
                    btn_test.setText("Tes RPC Sekarang")
                    color = "#16a34a" if ok else "#dc2626"
                    test_status_lbl.setStyleSheet(f"color: {color};")
                    test_status_lbl.setText(msg)
                except RuntimeError:
                    pass

            mw.taskman.run_on_main(_finish_ui)

        threading.Thread(target=_worker, daemon=True).start()

    def _persist_rpc() -> None:
        selected_mode = str(mode_combo.currentData() or "cover")
        voice_val = voice_cb.isChecked()
        anki_only_val = anki_only_cb.isChecked()
        now_ms = int(time.time() * 1000)
        latest = load_config()
        latest["rpc_image_mode"] = selected_mode
        latest["discord_rpc_image_mode"] = selected_mode
        latest["rpc_voice_priority"] = voice_val
        latest["rpc_anki_only_review"] = anki_only_val
        latest["rpc_config_updated_at"] = now_ms
        save_config(latest)
        applied = discord_rpc.apply_rpc_settings(
            image_mode=selected_mode,
            voice_priority=voice_val,
            anki_only_review=anki_only_val,
            updated_at_ms=now_ms,
        )
        if getattr(mw, "state", "") != "review":
            if anki_only_val:
                discord_rpc.clear_anki_activity()
            else:
                discord_rpc.report_anki_browsing()
        if applied:
            tooltip("Philia Tracker: Pengaturan RPC diperbarui langsung.")
        else:
            tooltip("Philia Tracker: Pengaturan RPC disimpan (restart/aktifkan RPC untuk menerapkan).")

    btn_test.clicked.connect(_run_rpc_test)
    btn_cancel.clicked.connect(dlg.reject)
    btn_save.clicked.connect(lambda: (_persist_rpc(), dlg.accept()))

    res = dlg.exec() if hasattr(dlg, "exec") else dlg.exec_()
    _ = (res == _q_dialog_accepted())


def install_menu() -> None:
    global _submenu, _status_action, _discord_rpc_action
    if _submenu is not None:
        refresh_status_label()
        return

    menu = QMenu("Philia Tracker", mw)
    _submenu = menu

    act_settings = QAction("Pengaturan & Token…", mw)
    act_settings.triggered.connect(open_settings_dialog)
    menu.addAction(act_settings)

    act_rpc_settings = QAction("Pengaturan RPC…", mw)
    act_rpc_settings.triggered.connect(open_rpc_settings_dialog)
    menu.addAction(act_rpc_settings)

    act_sync = QAction("Sync Sekarang", mw)
    act_sync.triggered.connect(lambda: run_sync(manual=True))
    menu.addAction(act_sync)

    act_rpc = QAction("Discord Rich Presence (Port 8766)", mw)
    act_rpc.setCheckable(True)
    act_rpc.setChecked(bool(load_config().get("discord_rpc_enabled", True)))
    act_rpc.triggered.connect(_on_toggle_discord_rpc)
    _discord_rpc_action = act_rpc
    menu.addAction(act_rpc)

    act_update = QAction("Cek Update Add-on", mw)
    act_update.triggered.connect(lambda: check_for_updates(manual=True))
    menu.addAction(act_update)

    menu.addSeparator()
    status_act = QAction("", mw)
    status_act.setEnabled(False)
    _status_action = status_act
    menu.addAction(status_act)
    refresh_status_label()

    mw.form.menuTools.addMenu(menu)
