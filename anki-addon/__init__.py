"""Philia Tracker Official Anki Add-on (All-in-One).

Menyinkronkan statistik review harian, kartu baru, durasi belajar, dan streak
Anki ke Self-Hosted Supabase Philia Tracker menggunakan Personal Sync Token,
menjalankan bridge Discord Rich Presence dual-app (Philia Reader <-> Philia Tracker),
serta menyediakan Auto-Update SHA-256 langsung dari dalam Anki.
"""

from __future__ import annotations

from aqt import gui_hooks, mw

from . import discord_rpc, ui


def _on_profile_did_open() -> None:
    ui.install_menu()
    ui.apply_discord_rpc_setting()
    ui.check_for_updates(manual=False)


def _on_profile_will_close() -> None:
    discord_rpc.stop()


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
        # Never hold Discord RPC / Voice Channel while browsing decks or idle
        discord_rpc.clear_anki_activity()
    if old_state == "review" and new_state != "review":
        ui.run_sync(manual=False)


def _on_reviewer_did_show_question(_card) -> None:
    discord_rpc.report_anki_review(_current_deck_name())


def _on_reviewer_did_answer_card(_reviewer, _card, _ease) -> None:
    discord_rpc.report_anki_review(_current_deck_name())
    ui.run_sync(manual=False)


def _on_sync_did_finish() -> None:
    ui.run_sync(manual=False)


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
