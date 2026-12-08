$repo = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$target = Join-Path $repo 'start-rehoboam.cmd'
$icon = Join-Path $repo 'apps\ui\public\favicon.ico'

if (-not (Test-Path $target)) {
  Write-Host "start-rehoboam.cmd not found next to this script." -ForegroundColor Red
  exit 1
}

$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut((Join-Path $desktop 'Rehoboam.lnk'))
$link.TargetPath = $target
$link.WorkingDirectory = $repo
$link.Description = 'Rehoboam UI - drop data onto the ring'
if (Test-Path $icon) { $link.IconLocation = "$icon,0" }
$link.Save()

Write-Host "Created: $(Join-Path $desktop 'Rehoboam.lnk')" -ForegroundColor Green
