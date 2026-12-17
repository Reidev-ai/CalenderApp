param(
    [Parameter(Mandatory = $true)][string]$InstallDirectory,
    [ValidateSet('Calender DADS 2', 'Calender')][string]$Product = 'Calender'
)

$ErrorActionPreference = 'Stop'
$partial = $null

function Assert-AppClosed {
    if (@(Get-Process -Name $Product -ErrorAction SilentlyContinue).Count -gt 0) {
        throw 'APP_RUNNING'
    }
}

function Get-CalendarFileHash([string]$Path) {
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try {
        $stream = [IO.File]::OpenRead($Path)
        try {
            return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
        } finally {
            $stream.Dispose()
        }
    } finally {
        $algorithm.Dispose()
    }
}

function Get-Snapshot([string]$Root, [string]$Relative = '') {
    $path = if ($Relative) { Join-Path $Root $Relative } else { $Root }
    foreach ($entry in @(Get-ChildItem -LiteralPath $path -Force | Sort-Object Name)) {
        if (($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw 'Links in user data cannot be backed up safely.'
        }
        $name = if ($Relative) { "$Relative/$($entry.Name)" } else { $entry.Name }
        if ($entry.PSIsContainer) {
            [PSCustomObject]@{ path = $name; kind = 'directory' }
            Get-Snapshot $Root $name
        } else {
            [PSCustomObject]@{ path = $name; kind = 'file'; size = $entry.Length; sha256 = (Get-CalendarFileHash $entry.FullName) }
        }
    }
}

function Assert-Separate([string]$First, [string]$Second) {
    $a = [IO.Path]::GetFullPath($First).TrimEnd([IO.Path]::DirectorySeparatorChar)
    $b = [IO.Path]::GetFullPath($Second).TrimEnd([IO.Path]::DirectorySeparatorChar)
    if ($a.Equals($b, [StringComparison]::OrdinalIgnoreCase) -or
        $a.StartsWith($b + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or
        $b.StartsWith($a + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The installation and data directories must be separate.'
    }
}

try {
    if (-not $env:APPDATA) { throw 'APPDATA is unavailable.' }
    $source = Join-Path $env:APPDATA $Product
    $backupRoot = Join-Path $env:APPDATA ($Product + "-backups")
    Assert-Separate $InstallDirectory $source
    Assert-Separate $InstallDirectory $backupRoot
    $ancestor = [IO.Path]::GetFullPath($InstallDirectory)
    while ($ancestor) {
        if (Test-Path -LiteralPath $ancestor) {
            $info = Get-Item -LiteralPath $ancestor -Force
            if (-not $info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                throw 'The installation directory cannot contain links.'
            }
        }
        $ancestor = Split-Path -Parent $ancestor
    }
    if (Test-Path -LiteralPath $backupRoot) {
        $info = Get-Item -LiteralPath $backupRoot -Force
        if (-not $info.PSIsContainer -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Invalid backup directory.'
        }
    }

    # Wait for the app's queued saves to finish; never force-kill an open editor.
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    while (@(Get-Process -Name $Product -ErrorAction SilentlyContinue).Count -gt 0 -and [DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 250
    }
    Assert-AppClosed
    if (-not (Test-Path -LiteralPath $source)) { Write-Output 'No existing user data.'; exit 0 }
    $sourceInfo = Get-Item -LiteralPath $source -Force
    if (-not $sourceInfo.PSIsContainer -or ($sourceInfo.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Invalid user data directory.'
    }
    $createdAt = [DateTime]::UtcNow.ToString('o')
    $name = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH-mm-ss-fffZ') + '-' + [Guid]::NewGuid().ToString()
    $partial = Join-Path $backupRoot ('.partial-' + $name)
    $completed = Join-Path $backupRoot $name
    [IO.Directory]::CreateDirectory($partial) | Out-Null
    $data = Join-Path $partial 'data'
    [IO.Directory]::CreateDirectory($data) | Out-Null
    $before = @(Get-Snapshot $source)
    foreach ($entry in $before) {
        $target = Join-Path $data $entry.path
        if ($entry.kind -eq 'directory') { [IO.Directory]::CreateDirectory($target) | Out-Null; continue }
        [IO.File]::Copy((Join-Path $source $entry.path), $target, $false)
        $handle = [IO.File]::Open($target, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::Read)
        try { $handle.Flush($true) } finally { $handle.Dispose() }
        if ((Get-CalendarFileHash $target) -ne $entry.sha256) {
            throw 'Backup verification failed.'
        }
    }
    Assert-AppClosed
    $after = @(Get-Snapshot $source)
    if ((ConvertTo-Json -InputObject $before -Depth 6 -Compress) -cne (ConvertTo-Json -InputObject $after -Depth 6 -Compress)) {
        throw 'User data changed during backup.'
    }
    $manifest = @{ version = 1; createdAt = $createdAt; scope = 'user-data'; files = $before }
    $json = ConvertTo-Json -InputObject $manifest -Depth 6
    $manifestPath = Join-Path $partial 'backup-manifest.json'
    [IO.File]::WriteAllText($manifestPath, $json, (New-Object Text.UTF8Encoding($false)))
    $handle = [IO.File]::Open($manifestPath, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::Read)
    try { $handle.Flush($true) } finally { $handle.Dispose() }
    Assert-AppClosed
    [IO.Directory]::Move($partial, $completed)
    Write-Output ('Backup saved: ' + $completed)
    exit 0
} catch {
    if ($partial -and (Test-Path -LiteralPath $partial)) {
        Remove-Item -LiteralPath $partial -Recurse -Force -ErrorAction SilentlyContinue
    }
    if ($_.Exception.Message -eq 'APP_RUNNING') { exit 20 }
    Write-Output ('Data protection failed: ' + $_.Exception.Message)
    Write-Output 'The existing application and user data have not been replaced.'
    exit 21
}
