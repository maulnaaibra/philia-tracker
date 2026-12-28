"""Philia Tracker Official Anki Add-on.

Menyinkronkan statistik review harian, kartu baru, durasi belajar, dan streak
Anki ke Self-Hosted Supabase Philia Tracker menggunakan Personal Sync Token,
dengan fitur Auto-Update SHA-256 langsung dari dalam Anki.
"""

from __future__ import annotations

from aqt import gui_hooks, mw

from . import ui


def _on_profile_did_open() -> None:
    ui.install_menu()
    ui.check_for_updates(manual=False)


def _on_state_did_change(new_state: str, old_state: str) -> None:
    if old_state == "review" and new_state != "review":
        ui.run_sync(manual=False)


def _on_reviewer_did_answer_card(_reviewer, _card, _ease) -> None:
    ui.run_sync(manual=False)


def _on_sync_did_finish() -> None:
    ui.run_sync(manual=False)


def _register() -> None:
    mw.addonManager.setConfigAction(__name__, ui.open_settings_dialog)
    gui_hooks.profile_did_open.append(_on_profile_did_open)
    gui_hooks.state_did_change.append(_on_state_did_change)
    gui_hooks.reviewer_did_answer_card.append(_on_reviewer_did_answer_card)
    gui_hooks.sync_did_finish.append(_on_sync_did_finish)


_register()
