# Philia RWKV Service

Service lokal yang menjalankan **model RWKV scheduling Anki/Fushi** untuk
mengurutkan antrean latihan berdasarkan prediksi peluang ingat (R).

## Asal kode & lisensi

- Inferensi: `qt/aqt/rwkv_inference/` dari
  [JSchoreels/anki](https://github.com/JSchoreels/anki) @ `6cb16460`
  (Anki RWKV), **AGPL-3.0-or-later**, Copyright Ankitects Pty Ltd.
- Bobot `RWKV_trained_on_5000_10000.pth` (2.762.884 parameter, ±11 MB):
  AGPL-3.0-or-later, tidak ikut repo — unduh dengan `fetch_model.ps1`.

Service ini berjalan sebagai proses terpisah dan berkomunikasi lewat HTTP.
Web Philia **tidak menautkan** kode AGPL, jadi web tetap lisensinya sendiri.

## Setup (sekali)

```powershell
cd companion\rwkv-service
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python.exe -m pip install numpy
powershell -ExecutionPolicy Bypass -File .\fetch_model.ps1
```

## Jalankan

```powershell
.\.venv\Scripts\python.exe server.py --port 42510
```

Atau klik `start-service.bat`.

Cek: <http://127.0.0.1:42510/health> → `{"ok": true, ...}`

## Test

```powershell
.\.venv\Scripts\python.exe selftest.py     # langsung ke model
.\.venv\Scripts\python.exe smoke_http.py   # lewat HTTP
```

## Di web

Tab **Latihan** → panel **"Antrean RWKV (opsional)"** → nyalakan switch.
Kalau service hidup, antrean diurutkan dari R terendah dan tiap kartu menampilkan
badge `R xx%`. Kalau service mati, web otomatis pakai FSRS-7 (tidak error).

Catatan: service hanya bisa diakses dari perangkat yang sama (127.0.0.1).
Untuk HP, jalankan service di server dan isi URL-nya di kolom URL RWKV
(butuh HTTPS + CORS; service ini sudah mengirim header CORS).
