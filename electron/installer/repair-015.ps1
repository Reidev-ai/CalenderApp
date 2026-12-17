param([Parameter(Mandatory)][string]$InstallDirectory)
$ErrorActionPreference = 'Stop'
try {
    $guid = '1b73eb81-5007-579d-8468-f2aab7b2a1a5'
    $reg = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$guid" -ErrorAction SilentlyContinue
    if (!$reg -or $reg.DisplayName -ne 'Calender 0.1.5') { exit 0 }
    $dir = (Get-ItemProperty "HKCU:\Software\$guid").InstallLocation
    $old = Join-Path $dir 'Uninstall Calender.exe'
    if ($dir -ne $InstallDirectory -or $reg.UninstallString -ne ('"' + $old + '" /currentuser')) { exit 0 }
    if ((Get-FileHash -LiteralPath $old).Hash -ne 'F712B49EEFAA4864857226CB4DA1F2BE86FD358C6A5C10CE95355BEFAA1DD7A6') { exit 0 }
    if ((Get-FileHash -LiteralPath (Join-Path $dir 'Calender.exe')).Hash -ne 'DC97A77B4078979743AFC416E6E057923B92ECBA8C88CDFF4964D844E9652327') { throw 'Unexpected application' }
    if (Get-Process -Name Calender -ErrorAction SilentlyContinue) { throw 'App running' }
    $replacement = Join-Path $PSScriptRoot 'replacement.exe'
    $stage = Join-Path $dir ([IO.Path]::GetRandomFileName())
    [IO.File]::Copy($replacement, $stage)
    if ((Get-FileHash -LiteralPath $stage).Hash -ne (Get-FileHash -LiteralPath $replacement).Hash) { throw 'Copy error' }
    [IO.File]::Replace($stage, $old, (Join-Path $PSScriptRoot 'original-015.exe'))
    exit 0
} catch { Write-Output $_.Exception.Message; exit 23 }
