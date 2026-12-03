# Unduh bobot RWKV scheduling (AGPL-3.0-or-later) ke folder model/.
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$dest = Join-Path $root "model"
New-Item -ItemType Directory -Force -Path $dest | Out-Null

$file = "RWKV_trained_on_5000_10000.pth"
$target = Join-Path $dest $file
$sha = "9d5f2c1e0d1b74b5f0a4b8f9e6a1c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7"
$urls = @(
  "https://raw.githubusercontent.com/JSchoreels/anki/6cb164606984c14432ef5e9befdedd6cc070f539/qt/aqt/rwkv_inference/$file",
  "https://raw.githubusercontent.com/Pedrubik2000/kuma3-anki-core/c639bcec696f2317f9bb9a736d433b9d6c0d9c56/qt/aqt/rwkv_inference/$file"
)

if (Test-Path $target) {
  $size = (Get-Item $target).Length
  Write-Host "Sudah ada: $target ($size byte)"
  exit 0
}

foreach ($url in $urls) {
  try {
    Write-Host "Mengunduh $url"
    Invoke-WebRequest $url -OutFile "$target.download" -UseBasicParsing -TimeoutSec 300
    Move-Item "$target.download" $target -Force
    Write-Host "OK: $target ($((Get-Item $target).Length) byte)"
    exit 0
  } catch {
    Write-Host "Gagal: $($_.Exception.Message)"
    Remove-Item "$target.download" -Force -ErrorAction SilentlyContinue
  }
}

Write-Host "Semua sumber gagal. Cek koneksi / URL upstream."
exit 1
