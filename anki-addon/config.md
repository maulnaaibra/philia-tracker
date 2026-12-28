# Philia Tracker — Konfigurasi Anki Add-on

- `api_url`: URL backend Philia Tracker (default: `https://api.philiatracker.my.id`).
- `api_key`: Opsional. Biarkan kosong untuk menggunakan kunci publik bawaan add-on.
- `update_manifest_url`: URL manifest auto-update (default: `https://philiatracker.my.id/anki-addon/latest.json`).
- `sync_token`: Personal Sync Token yang dibuat dari halaman **Pengaturan / Devices → Philia Tracker Anki Add-on** di `philiatracker.my.id`.
- `auto_sync`: Jika `true`, statistik otomatis disinkronkan saat review / sinkronisasi Anki (dibatasi `sync_interval_minutes`).
- `auto_check_update`: Jika `true`, add-on otomatis memeriksa pembaruan saat Anki dibuka.
- `sync_interval_minutes`: Jeda minimum antar auto-sync (default `15` menit).
- `sync_days_back`: Jumlah hari terakhir yang diikutkan setiap kali sync (default `7`, maks `31`).
- `deck_filter`: Opsional. Filter nama deck (pisahkan dengan koma). Kosongkan untuk menghitung semua deck.
