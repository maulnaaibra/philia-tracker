# Backup database Supabase ke PC Windows (PowerShell).

Param(
  [string]$BackupDir = "$env:USERPROFILE\philia-backup",
  [int]$KeepDays = 14
)

$ErrorActionPreference = "Stop"

# Simpan connection string sebagai environment variable (sekali):
#   setx SUPABASE_DB_URL "postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
$dbUrl = $env:SUPABASE_DB_URL
if (-not $dbUrl) {
  Write-Host "SUPABASE_DB_URL belum diset." -ForegroundColor Yellow
  Write-Host "Jalankan sekali:  setx SUPABASE_DB_URL \"postgresql://...\"  lalu buka terminal baru."
  exit 1
}

$pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue)?.Source
if (-not $pgDump) {
  Write-Host "pg_dump tidak ditemukan. Install PostgreSQL client dulu (winget install PostgreSQL.PostgreSQL)." -ForegroundColor Yellow
  exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$out = Join-Path $BackupDir "philia-$stamp.sql"

Write-Host "[backup] mulai $stamp"
& $pgDump $dbUrl --no-owner --no-privileges --no-comments --schema=public --file $out
if ($LASTEXITCODE -ne 0) { throw "pg_dump gagal" }

# kompres
$gz = "$out.gz"
$in = [IO.File]::OpenRead($out)
$outStream = [IO.File]::Create($gz)
$gzip = New-Object System.IO.Compression.GZipStream($outStream, [IO.Compression.CompressionLevel]::Optimal)
$in.CopyTo($gzip)
$gzip.Dispose(); $outStream.Dispose(); $in.Dispose()
Remove-Item $out -Force

# retensi
Get-ChildItem $BackupDir -Filter "philia-*.sql.gz" |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } |
  Remove-Item -Force

$sizeMb = [Math]::Round((Get-Item $gz).Length / 1MB, 1)
Write-Host "[backup] selesai: $gz ($sizeMb MB)"
