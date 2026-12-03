#!/usr/bin/env bash
# Backup harian database Supabase (schema public + auth) ke .sql.gz.
# Setelah selesai, kirim ringkasan ke WhatsApp bot lewat folder notify.

set -Eeuo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$DIR/.env" ]; then
  # shellcheck disable=SC1091
  set -a; . "$DIR/.env"; set +a
fi

: "${SUPABASE_DB_URL:?SUPABASE_DB_URL belum diisi di .env}"
BACKUP_DIR="${BACKUP_DIR:-$DIR/dumps}"
KEEP_DAYS="${KEEP_DAYS:-14}"
WA_NOTIFY_DIR="${WA_NOTIFY_DIR:-/home/ibra/hori-bot/data/notify}"

mkdir -p "$BACKUP_DIR"

notify() {
  local text="$1"
  mkdir -p "$WA_NOTIFY_DIR" 2>/dev/null || return 0
  local payload
  payload=$(python3 -c 'import json,sys; print(json.dumps({"text": sys.argv[1]}))' "$text")
  printf '%s' "$payload" > "$WA_NOTIFY_DIR/backup-$(date +%s%N).json" || true
}

on_error() {
  notify "❌ Backup Supabase GAGAL pada $(date '+%d %b %Y %H:%M').
Cek log: ~/philia-backup dan systemctl status philia-backup.service"
}
trap on_error ERR

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/philia-$STAMP.sql.gz"

echo "[backup] mulai $STAMP"

pg_dump "$SUPABASE_DB_URL" \
  --no-owner --no-privileges --no-comments \
  --schema=public \
  | gzip -9 > "$OUT"

SIZE="$(du -h "$OUT" | cut -f1)"
echo "[backup] selesai: $OUT ($SIZE)"

AUTH_OUT="$BACKUP_DIR/auth-$STAMP.sql.gz"
AUTH_INFO="auth: dilewati"
if pg_dump "$SUPABASE_DB_URL" --no-owner --no-privileges --data-only \
  --table=auth.users --table=auth.identities 2>/dev/null | gzip -9 > "$AUTH_OUT"; then
  AUTH_INFO="auth: $(du -h "$AUTH_OUT" | cut -f1)"
  echo "[backup] $AUTH_INFO"
else
  rm -f "$AUTH_OUT"
  echo "[backup] auth dilewati (role tidak diizinkan)"
fi

find "$BACKUP_DIR" -name 'philia-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name 'auth-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

TOTAL_FILES="$(ls -1 "$BACKUP_DIR" | wc -l)"
DISK_FREE="$(df -h "$BACKUP_DIR" | awk 'NR==2 {print $4}')"
echo "[backup] total: $TOTAL_FILES file, retensi ${KEEP_DAYS} hari"

notify "✅ Backup Supabase selesai
• philia-$STAMP.sql.gz ($SIZE)
• $AUTH_INFO
• total $TOTAL_FILES file (retensi ${KEEP_DAYS} hari)
• disk kosong: $DISK_FREE

Disimpan di server, bukan laptop."
