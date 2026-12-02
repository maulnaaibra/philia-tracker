# Philia Tracker - Setup AnkiConnect otomatis
# Menambahkan origin web Philia ke AnkiConnect, lalu restart Anki.
$ErrorActionPreference = "Stop"

$addon = Join-Path $env:APPDATA "Anki2\addons21\2055492159"
$origins = @(
  "http://localhost",
  "http://127.0.0.1:5180",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5199",
  "https://philiatracker.my.id",
  "https://www.philiatracker.my.id"
)

Write-Host "=== Philia Tracker - Setup AnkiConnect ===" -ForegroundColor Cyan

if (-not (Test-Path $addon)) {
  Write-Host ""
  Write-Host "AnkiConnect belum terpasang." -ForegroundColor Yellow
  Write-Host "1. Buka Anki -> Tools -> Add-ons -> Get Add-ons"
  Write-Host "2. Masukkan kode: 2055492159"
  Write-Host "3. Restart Anki, lalu jalankan file ini lagi."
  Write-Host ""
  Read-Host "Tekan Enter untuk keluar"
  exit 1
}

function Update-AnkiJson($path, [bool]$isMeta) {
  if (-not (Test-Path $path)) { return }
  $raw = Get-Content $path -Raw -Encoding UTF8
  $json = $raw | ConvertFrom-Json
  if ($isMeta) {
    if (-not $json.config) {
      $json | Add-Member -NotePropertyName config -NotePropertyValue ([pscustomobject]@{}) -Force
    }
    $json.config | Add-Member -NotePropertyName webCorsOriginList -NotePropertyValue $origins -Force
    $json.config | Add-Member -NotePropertyName ignoreOriginList -NotePropertyValue @(
      "https://philiatracker.my.id",
      "https://www.philiatracker.my.id"
    ) -Force
  } else {
    $json | Add-Member -NotePropertyName webCorsOriginList -NotePropertyValue $origins -Force
    $json | Add-Member -NotePropertyName ignoreOriginList -NotePropertyValue @(
      "https://philiatracker.my.id",
      "https://www.philiatracker.my.id"
    ) -Force
  }
  $json | ConvertTo-Json -Depth 8 | Set-Content -Path $path -Encoding UTF8
}

Update-AnkiJson (Join-Path $addon "config.json") $false
Update-AnkiJson (Join-Path $addon "meta.json") $true

Write-Host "Origin Philia berhasil ditambahkan." -ForegroundColor Green

$anki = Get-Process -Name Anki -ErrorAction SilentlyContinue
if ($anki) {
  Write-Host "Restart Anki..."
  $anki | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}

$ankiExe = Join-Path $env:LOCALAPPDATA "Programs\Anki\anki.exe"
if (Test-Path $ankiExe) {
  Start-Process -FilePath $ankiExe
  Write-Host "Anki dibuka kembali." -ForegroundColor Green
} else {
  Write-Host "Buka Anki secara manual." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Selesai. Buka web -> Devices -> Test Koneksi." -ForegroundColor Cyan
Read-Host "Tekan Enter untuk menutup"
