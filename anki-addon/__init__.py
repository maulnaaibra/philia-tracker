"""Philia Tracker Official Anki Add-on (All-in-One).

Menyinkronkan statistik review harian, kartu baru, durasi belajar, dan streak
Anki ke Self-Hosted Supabase Philia Tracker menggunakan pairing otomatis 1-klik,
mendukung riwayat AnkiDroid/AnkiWeb (sync_did_finish), antrean offline retry,
bridge Discord Rich Presence dual-app (review-only untuk Anki), serta Auto-Update SHA-256.
"""

from __future__ import annotations

from aqt import gui_hooks, mw
from aqt.qt import QTimer

from . import discord_rpc, ui


def _on_profile_did_open() -> None:
    ui.install_menu()
    ui.apply_discord_rpc_setting()
    ui.start_background_timers()
    # Verifikasi & sync diam-diam setelah Anki selesai membuka UI utama
    QTimer.singleShot(2500, lambda: ui.run_sync(manual=False, force=True, min_gap_sec=5.0))
    ui.check_for_updates(manual=False)


def _on_profile_will_close() -> None:
    ui.stop_background_timers()
    discord_rpc.clear_anki_activity()
    discord_rpc.stop()
    ui.flush_sync_on_close()


def _current_deck_name() -> str:
    try:
        deck = mw.col.decks.current() if getattr(mw, "col", None) else None
        if isinstance(deck, dict):
            return str(deck.get("name") or "").strip()
    except Exception:
        pass
    return ""


def _on_state_did_change(new_state: str, old_state: str) -> None:
    if new_state == "review":
        discord_rpc.report_anki_review(_current_deck_name())
    else:
        cfg = ui.load_config()
        if bool(cfg.get("rpc_anki_only_review", True)):
            discord_rpc.clear_anki_activity()
        else:
            discord_rpc.report_anki_browsing()
    if old_state == "review" and new_state != "review":
        ui.run_sync(manual=False, force=True, min_gap_sec=8.0)


def _on_reviewer_did_show_question(_card) -> None:
    discord_rpc.report_anki_review(_current_deck_name())


def _on_reviewer_did_answer_card(_reviewer, _card, _ease) -> None:
    discord_rpc.report_anki_review(_current_deck_name())
    # Periodik (default tiap 5 menit selama aktif review)
    ui.run_sync(manual=False, force=False)


def _on_sync_did_finish() -> None:
    # Tangkap review dari AnkiDroid / iOS setelah sinkron AnkiWeb selesai
    ui.run_sync(manual=False, force=True, min_gap_sec=5.0)


def _register() -> None:
    mw.addonManager.setConfigAction(__name__, ui.open_settings_dialog)
    gui_hooks.profile_did_open.append(_on_profile_did_open)
    gui_hooks.profile_will_close.append(_on_profile_will_close)
    gui_hooks.state_did_change.append(_on_state_did_change)
    gui_hooks.reviewer_did_answer_card.append(_on_reviewer_did_answer_card)
    if hasattr(gui_hooks, "reviewer_did_show_question"):
        gui_hooks.reviewer_did_show_question.append(_on_reviewer_did_show_question)
    gui_hooks.sync_did_finish.append(_on_sync_did_finish)


_register()
