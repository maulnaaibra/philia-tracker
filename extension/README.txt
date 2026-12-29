PHILIA BROWSER EXTENSION v2.7.4 (Chrome / Edge / Brave)

Fungsi:
- Mendeteksi pemutaran video anime (termasuk player iframe di Bettermelon/HiAnime/Miruro/YouTube/Netflix) secara live per tab.
- Deteksi idle otomatis (chrome.idle) agar sesi otomatis dijeda saat kamu AFK atau layar terkunci.
- Auto-sync progres nonton Bettermelon → Philia Tracker: saat video di /watch/<animeId>/<episode> hampir selesai (>=85% durasi atau 20 menit), episode otomatis ditandai selesai di timeline katalog Philia (mis. bm-269 Bleach). Bisa juga ditandai manual dari popup ekstensi ("Tandai Episode Ini Selesai di Philia").
- Menghitung karakter & kata Jepang serta halaman saat membaca manga/novel (Mokuro OCR, Manatan, MangaDex, Yatsu, Ttsu, Syosetu, Kakuyomu).
- Tracking sesi review Anki opsional lewat AnkiConnect (http://127.0.0.1:8765) secara hening saat Anki aktif mereview kartu.
- Menampilkan Floating Live HUD pill yang bisa digeser + tombol Simpan Log 1-klik.
- Jembatan AnkiConnect langsung di browser untuk mining & sinkronisasi kartu tanpa perlu setup CORS manual di Anki Desktop.
- Menyimpan sesi & pending log lokal di browser dan mengirim langsung ke tab Philia Tracker.

Cara pasang:
1. Ekstrak folder ini di tempat permanen (jangan dihapus setelah dipasang).
2. Buka chrome://extensions (atau edge://extensions / brave://extensions).
3. Aktifkan "Developer mode" (kanan atas).
4. Klik "Load unpacked" / "Muat yang belum dikemas".
5. Pilih folder hasil ekstrak (yang berisi manifest.json).
6. Buka https://philiatracker.my.id -> Overview atau Devices.
7. Buka situs anime, YouTube, Netflix, MangaDex, Mokuro, atau Syosetu untuk mulai tracking otomatis. Untuk aplikasi desktop native seperti MPV/VLC, catat sesi manual lewat tombol "+ Catat Sesi".

Catatan:
- Setelah update ke v2.7.4, klik ikon "Reload" di halaman chrome://extensions.
- Episode yang sudah terlanjur ditonton sebelum ekstensi terpasang bisa ditandai manual di timeline katalog Philia.
