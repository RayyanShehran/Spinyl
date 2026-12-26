# Compares Spotify's memory while songs are skipped: first without Real Vinyl, then with it.
# It restarts Spotify twice, presses the keyboard's "next song" key, and always puts Real Vinyl back at the end.
param([int]$Skips = 30, [int]$Every = 4, [int]$Settle = 60)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
$out = Join-Path ([IO.Path]::GetTempPath()) "real-vinyl-memory.txt"
Add-Type -Name Keys -Namespace RealVinyl -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);'
$NEXT = 0xB0; $PLAY = 0xB3

function Press($key) {
  [RealVinyl.Keys]::keybd_event($key, 0, 0, [UIntPtr]::Zero)
  [RealVinyl.Keys]::keybd_event($key, 0, 2, [UIntPtr]::Zero)
}
# The same number as in Task Manager, in MB, for each kind of process
function Measure-Spotify {
  $private = @{}
  Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $private[[int]$_.IDProcess] = $_.WorkingSetPrivate }
  $mb = [ordered]@{ window = 0; graphics = 0; main = 0; other = 0 }
  Get-CimInstance Win32_Process -Filter "Name='Spotify.exe'" | ForEach-Object {
    $type = if ("$($_.CommandLine)" -match '--type=([\w-]+)') { $matches[1] } else { "main" }
    $kind = switch ($type) { "renderer" { "window" } "gpu-process" { "graphics" } "main" { "main" } default { "other" } }
    $mb[$kind] += $private[[int]$_.ProcessId] / 1MB
  }
  $mb
}
# While a song plays, Spotify's window is named after it
function Test-Playing { [bool](Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -match " - " }) }
function Write-Row($name, $when) {
  $m = Measure-Spotify
  $all = ($m.Values | Measure-Object -Sum).Sum
  $line = "{0,-9} {1,-14} {2,7:N0} {3,9:N0} {4,6:N0} {5,6:N0} {6,7:N0}" -f $name, $when, $m.window, $m.graphics, $m.main, $m.other, $all
  Write-Host $line
  $script:lines += $line
}
function Invoke-Run($name) {
  spicetify apply | Out-Null
  Start-Sleep 5
  if (-not (Get-Process Spotify -ErrorAction SilentlyContinue)) { spicetify restart | Out-Null }
  Start-Sleep $Settle
  for ($try = 0; $try -lt 3 -and -not (Test-Playing); $try++) { Press $PLAY; Start-Sleep 5 }
  if (-not (Test-Playing)) { throw "No song is playing. Start an album or playlist in Spotify once, then run this again." }
  Write-Row $name "start"
  for ($i = 1; $i -le $Skips; $i++) {
    Press $NEXT
    Start-Sleep $Every
    if ($i % 10 -eq 0) { Write-Row $name "$i skips" }
  }
  Start-Sleep 45
  Write-Row $name "45 s later"
}

$lines = @("MB        when            window  graphics   main  other     all")
$version = (Select-String -Path (Join-Path $root "real-vinyl.js") -Pattern 'const VERSION = "(\w+)"').Matches[0].Groups[1].Value
Write-Host "This takes about $([math]::Ceiling(2 * ($Settle + $Skips * $Every + 60) / 60)) minutes. Leave Spotify open and play nothing else meanwhile.`n"
Write-Host $lines[0]
Copy-Item (Join-Path $root "real-vinyl.js") (Join-Path $env:APPDATA "spicetify/Extensions/") -Force
$finished = $false
try {
  spicetify config extensions real-vinyl.js- | Out-Null
  Invoke-Run "without"
  $finished = $true
} finally {
  spicetify config extensions real-vinyl.js | Out-Null
  if (-not $finished) { spicetify apply | Out-Null } # stopped early: Real Vinyl is back all the same
}
Invoke-Run "with"
$lines += "Real Vinyl $version, $Skips skips, one every $Every s"
$lines | Set-Content $out
$lines | Set-Clipboard
Write-Host "`nDone. The result is copied, so paste it with Ctrl+V. Real Vinyl is on again."
