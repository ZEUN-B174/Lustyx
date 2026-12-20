<#
.SYNOPSIS
    Global installer and uninstaller for Lustyx (.lx) on Windows.

.DESCRIPTION
    Downloads the standalone lustyx-windows-x64.exe from GitHub Releases
    (with SHA-256 verification), installs lustyx.exe into
    %LOCALAPPDATA%\Lustyx\bin, and registers the directory in
    the current user's PATH.

.EXAMPLE
    irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex

.EXAMPLE
    $env:LUSTYX_VERSION = "v1.2.3"
    irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex

.EXAMPLE
    .\install.ps1 -FromLocal .\dist\lustyx.exe

.EXAMPLE
    .\install.ps1 -Uninstall
#>
param(
    [string]$Version = $(if ($env:LUSTYX_VERSION) { $env:LUSTYX_VERSION } else { 'latest' }),
    [string]$InstallDir = $(if ($env:LUSTYX_INSTALL_DIR) { $env:LUSTYX_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Lustyx\bin' }),
    [string]$FromLocal = $(if ($env:LUSTYX_FROM_LOCAL) { $env:LUSTYX_FROM_LOCAL } else { '' }),
    [string]$Repo = $(if ($env:LUSTYX_REPO) { $env:LUSTYX_REPO } else { 'ZEUN-B174/Lustyx' }),
    [switch]$NoPath,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

if (-not $Uninstall -and $env:LUSTYX_UNINSTALL -match '^(1|true|yes)$') {
    $Uninstall = $true
}
if (-not $NoPath -and $env:LUSTYX_NO_PATH -match '^(1|true|yes)$') {
    $NoPath = $true
}

function Format-PathEntry {
    param([string]$Entry)
    if ([string]::IsNullOrWhiteSpace($Entry)) { return '' }
    return $Entry.Trim().TrimEnd('\')
}

function Get-UserPathEntries {
    $raw = [Environment]::GetEnvironmentVariable('Path', 'User')
    if ([string]::IsNullOrEmpty($raw)) { return @() }
    return @($raw -split ';' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
}

function Add-ToUserPath {
    param([string]$Dir)
    $normDir = Format-PathEntry $Dir
    $entries = Get-UserPathEntries
    $exists = $false
    foreach ($entry in $entries) {
        if ((Format-PathEntry $entry) -ieq $normDir) {
            $exists = $true
            break
        }
    }
    if (-not $exists) {
        $newPath = ($entries + $Dir) -join ';'
        [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
        Write-Host "[Lustyx] Added to User PATH: $Dir"
    }

    $procEntries = @($env:Path -split ';' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    $procExists = $false
    foreach ($entry in $procEntries) {
        if ((Format-PathEntry $entry) -ieq $normDir) {
            $procExists = $true
            break
        }
    }
    if (-not $procExists) {
        $env:Path = "$env:Path;$Dir"
    }
}

function Remove-FromUserPath {
    param([string]$Dir)
    $normDir = Format-PathEntry $Dir
    $entries = Get-UserPathEntries
    $kept = @($entries | Where-Object { (Format-PathEntry $_) -ine $normDir })
    if ($kept.Count -ne $entries.Count) {
        [Environment]::SetEnvironmentVariable('Path', ($kept -join ';'), 'User')
        Write-Host "[Lustyx] Removed from User PATH: $Dir"
    }

    $procEntries = @($env:Path -split ';' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    $procKept = @($procEntries | Where-Object { (Format-PathEntry $_) -ine $normDir })
    $env:Path = $procKept -join ';'
}

if ($Uninstall) {
    $exePath = Join-Path $InstallDir 'lustyx.exe'
    if (Test-Path -LiteralPath $exePath) {
        Remove-Item -LiteralPath $exePath -Force
        Write-Host "[Lustyx] Removed: $exePath"
    }
    if (-not $NoPath) {
        Remove-FromUserPath -Dir $InstallDir
    }

    if ($env:LOCALAPPDATA) {
        $cacheDir = Join-Path $env:LOCALAPPDATA 'Lustyx\cache'
        if (Test-Path -LiteralPath $cacheDir) {
            Remove-Item -LiteralPath $cacheDir -Recurse -Force
            Write-Host "[Lustyx] Removed cache: $cacheDir"
        }
    }

    if ((Test-Path -LiteralPath $InstallDir) -and (@(Get-ChildItem -LiteralPath $InstallDir -Force).Count -eq 0)) {
        Remove-Item -LiteralPath $InstallDir -Force
        $parentDir = Split-Path -Parent $InstallDir
        if ($parentDir -and (Split-Path -Leaf $parentDir) -ieq 'Lustyx' -and (Test-Path -LiteralPath $parentDir) -and (@(Get-ChildItem -LiteralPath $parentDir -Force).Count -eq 0)) {
            Remove-Item -LiteralPath $parentDir -Force
        }
    }
    Write-Host '[Lustyx] Uninstall complete.'
    return
}

$assetName = 'lustyx-windows-x64.exe'
$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("lustyx-install-" + [System.Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null

try {
    $stagedExe = Join-Path $tempRoot 'lustyx.exe'

    if (-not [string]::IsNullOrWhiteSpace($FromLocal)) {
        if (-not (Test-Path -LiteralPath $FromLocal)) {
            throw "Local executable not found: $FromLocal"
        }
        Write-Host "[Lustyx] Installing from local binary: $FromLocal"
        Copy-Item -LiteralPath $FromLocal -Destination $stagedExe -Force
    } else {
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        } catch {
            # Ignore on newer .NET runtimes where TLS is OS-managed
        }

        if ($Version -eq 'latest') {
            $baseUrl = "https://github.com/$Repo/releases/latest/download"
        } else {
            $baseUrl = "https://github.com/$Repo/releases/download/$Version"
        }

        $exeUrl = "$baseUrl/$assetName"
        $sumsUrl = "$baseUrl/SHA256SUMS.txt"
        $sumsFile = Join-Path $tempRoot 'SHA256SUMS.txt'

        Write-Host "[Lustyx] Downloading $assetName ($Version)..."
        Invoke-WebRequest -Uri $exeUrl -OutFile $stagedExe -UseBasicParsing

        Write-Host '[Lustyx] Verifying SHA-256 checksum...'
        Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsFile -UseBasicParsing

        $expectedHash = $null
        foreach ($line in Get-Content -LiteralPath $sumsFile) {
            if ($line -match '^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$') {
                if ($Matches[2] -eq $assetName) {
                    $expectedHash = $Matches[1].ToLowerInvariant()
                    break
                }
            }
        }
        if (-not $expectedHash) {
            throw "Checksum entry for '$assetName' not found in SHA256SUMS.txt."
        }

        $actualHash = (Get-FileHash -LiteralPath $stagedExe -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualHash -ne $expectedHash) {
            throw "SHA-256 mismatch for $assetName (expected $expectedHash, got $actualHash)."
        }
        Write-Host '[Lustyx] Checksum verified.'
    }

    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

    $destExe = Join-Path $InstallDir 'lustyx.exe'

    if (Test-Path -LiteralPath $destExe) {
        Remove-Item -LiteralPath $destExe -Force
    }

    Move-Item -LiteralPath $stagedExe -Destination $destExe -Force

    if ($env:LOCALAPPDATA) {
        $cacheDir = Join-Path $env:LOCALAPPDATA 'Lustyx\cache'
        if (Test-Path -LiteralPath $cacheDir) {
            Remove-Item -LiteralPath $cacheDir -Recurse -Force -ErrorAction SilentlyContinue
            if (-not (Test-Path -LiteralPath $cacheDir)) {
                Write-Host "[Lustyx] Cleared previous runtime cache: $cacheDir"
            }
        }
    }

    if (-not $NoPath) {
        Add-ToUserPath -Dir $InstallDir
    }

    Write-Host ''
    Write-Host '[Lustyx] Installation complete!'
    Write-Host "  Binary : $destExe"
    Write-Host ''
    Write-Host 'Try running (open a new terminal if another window does not see it yet):'
    Write-Host '  lustyx --version'
    Write-Host '  lustyx --help'
    Write-Host '  lustyx'
    Write-Host '  lustyx hello.lx'
} finally {
    if (Test-Path -LiteralPath $tempRoot) {
        Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}
