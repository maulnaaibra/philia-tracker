# Auto backup Supabase

## Cara kerja

`pg_dump` mengambil seluruh schema `public` (tabel + RPC + policy) dari database
Supabase, dikompres `.sql.gz`, disimpan per tanggal, dan file lama dihapus
otomatis setelah `KEEP_DAYS` hari.

Cara paling sederhana & gratis: jalankan di **server rumah** tiap hari
(systemd timer) — server sudah nyala 24 jam.

## Setup di server rumah

```bash
sudo apt install -y postgresql-client
mkdir -p ~/philia-backup
# salin backup-supabase.sh + backup-supabase.env.example ke ~/philia-backup
cd ~/philia-backup
cp backup-supabase.env.example .env
nano .env          # isi SUPABASE_DB_URL (password database)
chmod 600 .env
./backup-supabase.sh
```

Ambil `SUPABASE_DB_URL` dari: **Supabase Dashboard → Project Settings →
Database → Connection string → URI**, lalu ganti `[YOUR-PASSWORD]` dengan
password database (bukan anon key).

## Jadwal harian (systemd)

`/etc/systemd/system/philia-backup.service`

```ini
[Unit]
Description=Backup Supabase Philia
After=network-online.target

[Service]
Type=oneshot
User=ibra
WorkingDirectory=/home/ibra/philia-backup
ExecStart=/home/ibra/philia-backup/backup-supabase.sh
```

`/etc/systemd/system/philia-backup.timer`

```ini
[Unit]
Description=Backup Supabase harian

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now philia-backup.timer
systemctl list-timers philia-backup.timer
```

## Restore

```bash
gunzip -c dumps/philia-20261203-033000.sql.gz | psql "$SUPABASE_DB_URL"
```

Hati-hati: restore menimpa objek yang namanya sama. Untuk uji coba, restore ke
project Supabase lain dulu.

## Catatan

- Backup **storage** (foto/video feed, avatar) tidak ikut `pg_dump` — file
  disimpan di Supabase Storage. Kalau perlu, mirror bucket publik pakai `rclone`
  atau unduh manual dari dashboard.
- Paket Supabase **Pro** punya backup otomatis harian + PITR; kalau budget ada,
  itu lebih aman daripada script sendiri.
- Jangan commit file `.env` (berisi password database).
