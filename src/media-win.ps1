# Tejbot Assistent: reads what is playing right now from the Windows media controls
# (title, artist, position and a small cover picture). Prints one JSON line every 2 seconds.
# Sends nothing to the internet. (ASCII only on purpose.)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) {
  $task = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait(5000) | Out-Null
  $task.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
Add-Type -AssemblyName System.Drawing

# small square JPEG (200 px) of the cover as base64; empty when the player gives none
function Get-Cover($p) {
  try {
    if (-not $p.Thumbnail) { return '' }
    $rs = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($rs)
    $img = [System.Drawing.Image]::FromStream($net)
    $side = [Math]::Min($img.Width, $img.Height)
    $bmp = New-Object System.Drawing.Bitmap 200, 200
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $dst = New-Object System.Drawing.Rectangle 0, 0, 200, 200
    $g.DrawImage($img, $dst, [int](($img.Width - $side) / 2), [int](($img.Height - $side) / 2), $side, $side, [System.Drawing.GraphicsUnit]::Pixel)
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $b64 = [Convert]::ToBase64String($ms.ToArray())
    $g.Dispose(); $bmp.Dispose(); $img.Dispose(); $ms.Dispose(); $net.Dispose()
    return $b64
  } catch { return '' }
}
$coverKey = ''
$coverData = ''
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$browsers = 'chrome', 'msedge', 'firefox', 'opera', 'brave', 'vivaldi'
while ($true) {
  $list = @()
  try {
    foreach ($s in $mgr.GetSessions()) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $status = [string]$s.GetPlaybackInfo().PlaybackStatus
      $item = @{ app = [string]$s.SourceAppUserModelId; title = [string]$p.Title; artist = [string]$p.Artist; status = $status }
      try {
        $tl = $s.GetTimelineProperties()
        $dur = ($tl.EndTime - $tl.StartTime).TotalSeconds
        if ($dur -gt 0) {
          $pos = $tl.Position.TotalSeconds
          if ($status -eq 'Playing') { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
          $item.dur = [Math]::Round($dur, 1)
          $item.pos = [Math]::Round([Math]::Min([Math]::Max($pos, 0), $dur), 1)
        }
      } catch { }
      if ($status -eq 'Playing' -and $p.Title) {
        # the cover is read once per track (not every 2 seconds)
        $key = [string]$s.SourceAppUserModelId + '|' + [string]$p.Title + '|' + [string]$p.Artist
        if ($key -ne $coverKey) { $coverKey = $key; $coverData = Get-Cover $p }
        if ($coverKey -eq $key -and $coverData) { $item.cover = $coverData }
      }
      $list += $item
    }
  } catch { }
  # browser window titles: used to tell YouTube from SoundCloud
  $windows = @(Get-Process -Name $browsers | Where-Object { $_.MainWindowTitle } | ForEach-Object { $_.MainWindowTitle })
  @{ sessions = @($list); windows = $windows } | ConvertTo-Json -Compress -Depth 4
  Start-Sleep -Seconds 2
}
