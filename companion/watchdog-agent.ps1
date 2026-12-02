# Watchdog Philia / ImmersionTrack Companion Agent
# Tugas: pastikan agent di http://127.0.0.1:41937 selalu hidup.
# - Kalau sehat  -> keluar diam-diam (tidak ada log).
# - Kalau mati   -> start node tracker-agent.mjs (hidden, log ke logs\).
# - Kalau hang   -> proses node tracker-agent.mjs dibunuh lalu di-start ulang.
# Dijalankan tiap 5 menit oleh scheduled task "Philia Companion Watchdog".

$ErrorActionPreference = 'Stop'

$AgentDir  = 'C:\Users\mmaul\immersion-vite\companion'
$AgentFile = Join-Path $AgentDir 'tracker-agent.mjs'
$LogDir    = Join-Path $AgentDir 'logs'
$LogFile   = Join-Path $LogDir 'watchdog.log'
$HealthUrl = 'http://127.0.0.1:41937/health'

$Node = 'C:\Program Files\nodejs\node.exe'
if (-not (Test-Path $Node)) {
  $local = Join-Path $AgentDir 'node.exe'
  if (Test-Path $local) { $Node = $local }
  else { $Node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source }
}

if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }

function Write-Log([string]$Message) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Add-Content -Path $LogFile -Value $line -Encoding UTF8
  # jaga ukuran log
  $f = Get-Item $LogFile
  if ($f.Length -gt 1MB) {
    Move-Item $LogFile "$LogFile.old" -Force
  }
}

function Test-AgentHealth {
  try {
    $r = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 4
    return ($r.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Get-AgentProcesses {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*tracker-agent.mjs*' } |
    ForEach-Object {
      $started = $null
      try { $started = $_.CreationDate } catch {}
      [pscustomobject]@{ ProcessId = $_.ProcessId; CreationDate = $started }
    }
}

function Start-Agent {
  if (-not (Test-Path $Node)) { Write-Log 'GAGAL start: node.exe tidak ditemukan'; return }
  if (-not (Test-Path $AgentFile)) { Write-Log "GAGAL start: $AgentFile tidak ada"; return }

  $stampName = Get-Date -Format 'yyyyMMdd-HHmmss'
  $outLog = Join-Path $LogDir ("agent-{0}.log" -f $stampName)
  $errLog = Join-Path $LogDir ("agent-{0}.err.log" -f $stampName)

  Start-Process -FilePath $Node -ArgumentList "`"$AgentFile`"" -WorkingDirectory $AgentDir `
    -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog | Out-Null

  # simpan hanya 10 log terbaru
  Get-ChildItem -Path $LogDir -Filter 'agent-*' -File -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 |
    Remove-Item -Force -ErrorAction SilentlyContinue

  Write-Log "Agent di-start ulang (node: $Node, log: $(Split-Path $outLog -Leaf))"
}

try {
  if (Test-AgentHealth) { exit 0 }

  $procs = @(Get-AgentProcesses)

  if ($procs.Count -eq 0) {
    Write-Log 'Health gagal dan tidak ada proses agent -> start baru.'
    Start-Agent
    exit 0
  }

  # Ada proses tapi tidak merespons. Beri waktu kalau baru saja start (< 90 detik).
  $newest = ($procs | Sort-Object CreationDate -Descending | Select-Object -First 1).CreationDate
  if ($newest -and ((Get-Date) - $newest).TotalSeconds -lt 90) {
    exit 0
  }

  Write-Log ("Agent tidak merespons, bunuh PID: " + (($procs.ProcessId) -join ', '))
  foreach ($p in $procs) {
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch {}
  }
  Start-Sleep -Seconds 2
  Start-Agent
  Start-Sleep -Seconds 6

  if (Test-AgentHealth) { Write-Log 'Agent kembali sehat.' }
  else { Write-Log 'PERINGATAN: agent masih belum sehat setelah restart.' }
} catch {
  try { Write-Log ("ERROR watchdog: " + $_.Exception.Message) } catch {}
  exit 0
}
