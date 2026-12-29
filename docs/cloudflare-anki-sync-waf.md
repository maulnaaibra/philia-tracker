# Perbaikan Cloudflare Error 1010 (`HTTP 403`) pada Sync Philia Anki Add-on

## Akar Masalah
Sebelum `v1.3.6`, fungsi `post_sync_payload()` di `anki-addon/sync.py` menggunakan `urllib.request.Request` tanpa header `User-Agent`, sehingga Python otomatis mengirim:

```text
User-Agent: Python-urllib/3.x
```

Cloudflare **Browser Integrity Check (BIC)** pada domain `api.philiatracker.my.id` memblokir `Python-urllib/*` dengan respons:

```text
HTTP 403 — Error 1010: Access denied
```

## Perbaikan di Sisi Klien Add-on (`v1.3.6`)
1. **`anki-addon/sync.py`**
   - Menambahkan header `User-Agent` eksplisit:
     `Mozilla/5.0 (Windows NT 10.0; Win64; x64) PhiliaTrackerAnkiAddon/<version> (+https://philiatracker.my.id)`
   - Menambahkan `Accept: application/json`, `Accept-Language: id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7`, `Content-Type: application/json; charset=utf-8`, dan `X-Client-Info: philia-anki-addon/<version>`.
   - Memvalidasi keberadaan `anon_key` lebih awal sebelum mengirim request (`apikey` + `Authorization: Bearer <anon_key>`).
   - Menaikkan `SYNC_TIMEOUT_SEC` dari `12` ke `15` detik.
   - Menambahkan retry terbatas (`max_attempts = 2` saat `timeout_sec > 4.0`, jeda `1.0s`) **hanya** untuk error jaringan sementara atau HTTP transient (`429`, `500`, `502`, `503`, `504`). Error `400`, `401`, `403`, dan `invalid_token` **tidak** di-retry.
   - Deteksi khusus respons HTTP `403` yang memuat `1010`, `cloudflare`, atau `access denied` agar pesan error jelas bagi pengguna.
2. **`anki-addon/updater.py`**
   - Menyeragamkan header `User-Agent`, `Accept`, dan `Accept-Language` lewat helper `_build_updater_headers()` saat mengunduh `latest.json` dan paket `.ankiaddon`.

## Aturan Cloudflare WAF / Exception yang Perlu Dicek
Meskipun header klien `v1.3.6` sudah lolos BIC Cloudflare, tetap disarankan menyiapkan pengecualian resmi di Cloudflare Dashboard untuk subdomain API agar klien non-browser (Anki Desktop, macOS/Linux, atau versi Python lain) tidak pernah terblokir di kemudian hari:

### 1. Security → WAF → Custom Rules (Skip Rule)
Buat rule khusus untuk endpoint sinkronisasi Anki:
- **Rule name:** `Allow Philia Anki Add-on Sync`
- **Expression:**
  ```text
  (http.host eq "api.philiatracker.my.id" and http.request.uri.path eq "/rest/v1/rpc/anki_addon_sync" and http.request.method eq "POST")
  ```
- **Action:** **Skip**
  - Centang **Browser Integrity Check**
  - Centang **Security Level** / **Super Bot Fight Mode** (jika diaktifkan)
  - Biarkan **DDoS Protection** dan **Rate Limiting** tetap aktif.

### 2. Configuration Rules → Browser Integrity Check (Alternatif untuk Host API)
Jika API Supabase Self-Hosted (`api.philiatracker.my.id`) juga diakses dari CLI/desktop lain:
- Match: `http.host eq "api.philiatracker.my.id"`
- Setting: **Browser Integrity Check = Off** (tetap **On** untuk domain web utama `philiatracker.my.id`).

### 3. Security → Bots (Bot Fight Mode / Super Bot Fight Mode)
Pastikan tidak memblokir request non-browser ke `/rest/v1/rpc/*` yang membawa header `apikey` valid.

### 4. Security → WAF → Rate Limiting Rules (Rekomendasi)
Karena BIC di-skip pada endpoint sync, pasang batas laju yang wajar:
- Path: `/rest/v1/rpc/anki_addon_sync` pada `api.philiatracker.my.id`
- Threshold: maks **30 request / 1 menit** per IP → Action: `Block` / `Managed Challenge`.

## Verifikasi Cepat
Jalankan dari terminal untuk memastikan request mencapai Supabase PostgREST (bukan HTTP 403 / Error 1010):

```powershell
py -c "import urllib.request, urllib.error; req=urllib.request.Request('https://api.philiatracker.my.id/rest/v1/rpc/anki_addon_sync', data=b'{}', headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) PhiliaTrackerAnkiAddon/1.3.6 (+https://philiatracker.my.id)','Content-Type':'application/json','Accept':'application/json'}, method='POST');
try: print(urllib.request.urlopen(req,timeout=8).status)
except urllib.error.HTTPError as e: print('HTTP', e.code, e.read(160))"
```

Respons yang diharapkan tanpa API key adalah `HTTP 401 ("No API key found in request")` — artinya Cloudflare sudah meloloskan request ke backend. Dengan `anon_key` + `sync_token` valid, backend akan merespons `HTTP 200` (`{"ok": true, ...}`).
