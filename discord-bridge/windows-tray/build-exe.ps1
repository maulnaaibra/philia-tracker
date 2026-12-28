$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..')).Path
$logoPng = Join-Path $repoRoot 'public\philia-reader-logo.png'
$icoPath = Join-Path $scriptDir 'philia-reader.ico'
$csPath = Join-Path $scriptDir 'PhiliaDiscordCompanion.cs'
$outExe = Join-Path $repoRoot 'public\downloads\Philia-Discord-Companion.exe'

Write-Host "[1/3] Generating multi-size ICO..."
python3 -c "
from PIL import Image
im = Image.open(r'$($logoPng -replace '\\', '/')').convert('RGBA')
im.save(r'$($icoPath -replace '\\', '/')', format='ICO', sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
print('ICO OK')
"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[2/3] Locating csc.exe..."
$csc = Get-ChildItem "$env:WINDIR\Microsoft.NET\Framework64\v4.0*\csc.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
if (-not $csc) {
  $csc = Get-ChildItem "$env:WINDIR\Microsoft.NET\Framework\v4.0*\csc.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $csc) {
  throw ".NET Framework csc.exe not found"
}
Write-Host "Using: $csc"

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $outExe) | Out-Null

Write-Host "[3/3] Compiling Philia-Discord-Companion.exe..."
& $csc /nologo /target:winexe /optimize+ /platform:anycpu `
  "/win32icon:$icoPath" `
  /r:System.dll `
  /r:System.Drawing.dll `
  /r:System.Windows.Forms.dll `
  /r:System.Web.Extensions.dll `
  "/out:$outExe" `
  "$csPath"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$size = (Get-Item $outExe).Length
Write-Host "BUILD SUCCESS: $outExe ($size bytes)"
