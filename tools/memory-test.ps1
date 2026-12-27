# Compares Spotify's memory while songs are skipped: with all of Real Vinyl, then without some of its parts, then without it.
# It restarts Spotify each time, skips songs by itself, and always puts Real Vinyl back at the end.
#   -Only all,none   runs just these. The others are in $parts below.
param([string[]]$Only = @("all", "noturn", "noback", "none"), [int]$Skips = 15, [int]$Every = 4, [int]$Settle = 60)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
$out = Join-Path ([IO.Path]::GetTempPath()) "real-vinyl-memory.txt"
Add-Type -Name Keys -Namespace RealVinyl -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr window, uint message, System.IntPtr from, System.IntPtr command);
'@
$NEXT = 11; $PLAY = 46 # Windows' own commands for media: next song, and play, which never pauses

function Get-Window { Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
# While a song plays, Spotify's window is named after it
function Get-Song { $title = "$((Get-Window).MainWindowTitle)"; if ($title -match " - ") { $title } }
# Straight to Spotify's window, so no other player reacts
function Send-Command($command) {
  $window = Get-Window
  if ($window) { [void][RealVinyl.Keys]::PostMessage($window.MainWindowHandle, 0x319, $window.MainWindowHandle, [IntPtr]($command * 65536)) }
}
function Send-NextKey {
  [RealVinyl.Keys]::keybd_event(0xB0, 0, 0, [UIntPtr]::Zero)
  [RealVinyl.Keys]::keybd_event(0xB0, 0, 2, [UIntPtr]::Zero)
}
function Wait-For($seconds, $test) {
  for ($s = 0; $s -lt $seconds; $s++) { if (& $test) { return $true }; Start-Sleep 1 }
  $false
}
function Start-Music {
  for ($try = 0; $try -lt 4; $try++) {
    if (Get-Song) { return }
    Send-Command $PLAY
    if (Wait-For 8 { Get-Song }) { return }
  }
  [console]::Beep(800, 400)
  Read-Host "Press play on a long playlist in Spotify, then press Enter here" | Out-Null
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
function Write-Row($name, $when) {
  $m = Measure-Spotify
  $all = ($m.Values | Measure-Object -Sum).Sum
  $line = "{0,-9} {1,-14} {2,7:N0} {3,9:N0} {4,6:N0} {5,6:N0} {6,7:N0}" -f $name, $when, $m.window, $m.graphics, $m.main, $m.other, $all
  Write-Host $line
  $script:lines += $line
}
# What each run leaves out
$parts = @{
  all    = ""
  noturn = "turn"                # the record stands still
  noback = "back"                # no album colors in the background
  ahead  = "ahead"               # albums from the queue, downloads and the ones played most aren't prepared
  photos = "ahead photos"        # the same, and nothing is looked up: made-up records only
  motion = "ahead photos motion" # the same, and no turning and no background
}
function Install-With($leftOut) {
  $code = [IO.File]::ReadAllText((Join-Path $root "real-vinyl.js"))
  $code = $code.Replace('const LEFT_OUT = ""', "const LEFT_OUT = `"$leftOut`"")
  [IO.File]::WriteAllText((Join-Path $env:APPDATA "spicetify/Extensions/real-vinyl.js"), $code)
}
function Invoke-Run($name) {
  spicetify apply | Out-Null
  Start-Sleep 5
  if (-not (Get-Window)) { spicetify restart | Out-Null }
  if (-not (Wait-For 90 { Get-Window })) { throw "Spotify didn't open." }
  Start-Sleep 15
  Start-Music
  Start-Sleep $Settle
  Write-Row $name "start"
  $songs = @{}
  for ($i = 1; $i -le $Skips; $i++) {
    $before = Get-Song
    if ($script:byKey) { Send-NextKey } else {
      Send-Command $NEXT
      # Should Spotify not listen to that, the keyboard's key does the same
      if ($i -eq 1 -and $before -and -not (Wait-For 6 { (Get-Song) -and (Get-Song) -ne $before })) { $script:byKey = $true; Send-NextKey }
    }
    Start-Sleep $Every
    $now = Get-Song
    if ($now) { $songs[$now] = 1 }
    if ($i % 5 -eq 0) { Write-Row $name "$i skips" }
  }
  Start-Sleep 45
  Write-Row $name "45 s later"
  $script:lines += "$name`: $($songs.Count) different songs seen"
  Write-Host $script:lines[-1]
}

$byKey = $false
$lines = @("MB        when            window  graphics   main  other     all")
$version = (Select-String -Path (Join-Path $root "real-vinyl.js") -Pattern 'const VERSION = "(\w+)"').Matches[0].Groups[1].Value
$Only = @($Only -split ",")
Write-Host "This takes about $([math]::Ceiling($Only.Count * ($Settle + $Skips * $Every + 85) / 60)) minutes and restarts Spotify $($Only.Count) times. It beeps if it needs you to press play.`n"
Write-Host $lines[0]
$gone = $false
try {
  foreach ($name in $Only) {
    if ($name -eq "none") {
      spicetify config extensions real-vinyl.js- | Out-Null
      $gone = $true
    } else { Install-With $parts[$name] }
    Invoke-Run $name
    if ($gone) { spicetify config extensions real-vinyl.js | Out-Null; $gone = $false }
  }
} finally {
  # All of it back, also after an error or Ctrl+C
  Install-With ""
  if ($gone) { spicetify config extensions real-vinyl.js | Out-Null }
  spicetify apply | Out-Null
  $lines += "Real Vinyl $version, $Skips skips, one every $Every s"
  $lines | Set-Content $out
  $lines | Set-Clipboard
}
Write-Host "`nDone. The result is copied, so paste it with Ctrl+V. All of Real Vinyl is on again."
