# Philia Reader Discord Companion (Anki Add-on)

Add-on ringan **100% Python standar bawaan Anki Desktop** (tanpa dependency `pip` eksternal) untuk menampilkan aktivitas membaca live **Philia Reader** di Discord Desktop — jalan di **Windows, macOS, dan Linux**, tanpa Node.js, tanpa `.env`, dan tanpa Discord User Token.

## Cara Pasang

1. Unduh file **`Philia-DiscordCompanion.ankiaddon`**.
2. Buka **Anki Desktop** → **Tools** → **Add-ons** → **Install from file…** → pilih file `.ankiaddon` tersebut.
3. Restart Anki.
4. Pastikan **Discord Desktop** juga terbuka.
5. Buka **Philia Tracker → Library → Reader** — status `Philia Reader` akan langsung muncul di profil Discord!

## Cara Kerja

- Membuka server HTTP lokal hanya di `127.0.0.1` pada port `8766` (otomatis fallback ke `8767`–`8770` jika terpakai).
- Endpoint kompatibel penuh: `GET /v1/health`, `POST /v1/presence`, `POST /v1/presence/reset-timer`, `DELETE /v1/presence/:sessionId`, dan `POST /v1/presence/clear`.
- Watchdog otomatis membersihkan aktivitas Discord jika browser berhenti mengirim heartbeat lebih dari **45 detik**.
- **Tidak menyentuh** deck, kartu, atau koleksi Anki kamu sama sekali.
