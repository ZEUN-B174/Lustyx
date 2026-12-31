<#
.SYNOPSIS
    Global installer and uninstaller for Lustyx (.lx) on Windows.

.DESCRIPTION
    Downloads the standalone lustyx-windows-x64.exe from GitHub Releases
    (with SHA-256 verification), installs lustyx.exe into
    %LOCALAPPDATA%\Lustyx\bin, registers the directory in the current user's
    PATH, and optionally configures a persistent LUSTYX_LANG default.

.EXAMPLE
    irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex

.EXAMPLE
    $env:LUSTYX_LANG = "en"
    irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex

.EXAMPLE
    $env:LUSTYX_VERSION = "v0.1.2"
    irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex

.EXAMPLE
    .\install.ps1 -Lang en

.EXAMPLE
    .\install.ps1 -FromLocal .\dist\lustyx.exe

.EXAMPLE
    .\install.ps1 -Uninstall
#>
param(
    [string]$Version = $(if ($env:LUSTYX_VERSION) { $env:LUSTYX_VERSION } else { 'latest' }),
    [string]$InstallDir = $(if ($env:LUSTYX_INSTALL_DIR) { $env:LUSTYX_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Lustyx\bin' }),
    [string]$FromLocal = $(if ($env:LUSTYX_FROM_LOCAL) { $env:LUSTYX_FROM_LOCAL } else { '' }),
    [string]$Lang = $(if ($env:LUSTYX_LANG) { $env:LUSTYX_LANG } else { '' }),
    [string]$Repo = $(if ($env:LUSTYX_REPO) { $env:LUSTYX_REPO } else { 'ZEUN-B174/Lustyx' }),
    [switch]$NoPath,
    [switch]$Uninstall
)

$__prevErrorActionPreference = $ErrorActionPreference
$__prevProgressPreference = $ProgressPreference
try {
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$LangExplicit = $PSBoundParameters.ContainsKey('Lang')

if (-not $Uninstall -and $env:LUSTYX_UNINSTALL -match '^(1|true|yes)$') {
    $Uninstall = $true
}
if (-not $NoPath -and $env:LUSTYX_NO_PATH -match '^(1|true|yes)$') {
    $NoPath = $true
}

$StateRegSubKey = 'Software\Lustyx'
$ManagedLangValueName = 'ScriptManagedLang'

function Resolve-LustyxLang {
    param(
        [string]$Raw,
        [switch]$Explicit
    )
    if ([string]::IsNullOrWhiteSpace($Raw)) {
        if ($Explicit) {
            throw "Unsupported language: '$Raw' (expected 'ko' or 'en')."
        }
        return ''
    }
    $cleaned = $Raw.Trim().ToLowerInvariant().Replace('_', '-')
    $base = ($cleaned -split '-', 2)[0]
    if ($base -in @('ko', 'en')) {
        return $base
    }
    throw "Unsupported language: '$Raw' (expected 'ko' or 'en')."
}

function Send-EnvironmentChange {
    try {
        if (-not ('LustyxInstaller.NativeEnv' -as [type])) {
            Add-Type -Namespace 'LustyxInstaller' -Name 'NativeEnv' -MemberDefinition @'
[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
public static extern IntPtr SendMessageTimeout(
    IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam,
    uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);
'@
        }
        $result = [UIntPtr]::Zero
        [void][LustyxInstaller.NativeEnv]::SendMessageTimeout(
            [IntPtr]0xffff, 0x001A, [UIntPtr]::Zero, 'Environment', 0x0002, 5000, [ref]$result)
    } catch {
        # Best-effort broadcast; new terminals will still pick up the updated environment.
    }
}

function Format-PathEntry {
    param([string]$Entry)
    if ([string]::IsNullOrWhiteSpace($Entry)) { return '' }
    return $Entry.Trim().TrimEnd('\')
}

function Get-UserPathEntries {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $false)
    if ($null -eq $key) { return @() }
    try {
        $raw = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    } finally {
        $key.Close()
    }
    if ([string]::IsNullOrEmpty($raw)) { return @() }
    return @($raw -split ';' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
}

function Set-UserPathEntries {
    param([string[]]$Entries)
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
    if ($null -eq $key) {
        $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
    }
    try {
        $newPath = ($Entries -join ';')
        $key.SetValue('Path', $newPath, [Microsoft.Win32.RegistryValueKind]::ExpandString)
    } finally {
        $key.Close()
    }
    Send-EnvironmentChange
}

function Set-UserLustyxLang {
    param(
        [string]$LangValue,
        [switch]$Explicit
    )
    if ([string]::IsNullOrWhiteSpace($LangValue)) { return $false }

    $existingRegLang = ''
    $envReadKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $false)
    if ($null -ne $envReadKey) {
        try {
            $val = $envReadKey.GetValue('LUSTYX_LANG', $null)
            if ($null -ne $val) { $existingRegLang = [string]$val }
        } finally {
            $envReadKey.Close()
        }
    }

    $managedLang = ''
    $stateReadKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($StateRegSubKey, $false)
    if ($null -ne $stateReadKey) {
        try {
            $val = $stateReadKey.GetValue($ManagedLangValueName, $null)
            if ($null -ne $val) { $managedLang = [string]$val }
        } finally {
            $stateReadKey.Close()
        }
    }

    # If LUSTYX_LANG came only from the inherited environment and matches a manual User env var, leave it unmanaged.
    if (-not $Explicit -and -not [string]::IsNullOrWhiteSpace($existingRegLang) -and [string]::IsNullOrWhiteSpace($managedLang)) {
        $normExisting = $existingRegLang.Trim().ToLowerInvariant().Replace('_', '-').Split('-')[0]
        if ($normExisting -eq $LangValue) {
            return $false
        }
    }

    $envKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
    if ($null -eq $envKey) {
        $envKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
    }
    try {
        $envKey.SetValue('LUSTYX_LANG', $LangValue, [Microsoft.Win32.RegistryValueKind]::String)
    } finally {
        $envKey.Close()
    }

    $stateKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($StateRegSubKey, $true)
    if ($null -eq $stateKey) {
        $stateKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($StateRegSubKey)
    }
    try {
        $stateKey.SetValue($ManagedLangValueName, $LangValue, [Microsoft.Win32.RegistryValueKind]::String)
    } finally {
        $stateKey.Close()
    }

    $env:LUSTYX_LANG = $LangValue
    Send-EnvironmentChange
    Write-Host "[Lustyx] Set User LUSTYX_LANG=$LangValue"
    return $true
}

function Remove-ManagedLustyxLang {
    $stateKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($StateRegSubKey, $true)
    if ($null -eq $stateKey) { return }

    $shouldDeleteStateKey = $false
    try {
        $managedVal = $stateKey.GetValue($ManagedLangValueName, $null)
        if ($null -eq $managedVal) { return }
        $managedLang = [string]$managedVal

        $envKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
        if ($null -ne $envKey) {
            try {
                $existingVal = $envKey.GetValue('LUSTYX_LANG', $null)
                if ($null -ne $existingVal -and ([string]$existingVal).Trim() -ieq $managedLang.Trim()) {
                    $envKey.DeleteValue('LUSTYX_LANG', $false)
                    if ($env:LUSTYX_LANG -and $env:LUSTYX_LANG.Trim() -ieq $managedLang.Trim()) {
                        Remove-Item Env:\LUSTYX_LANG -ErrorAction SilentlyContinue
                    }
                    Send-EnvironmentChange
                    Write-Host "[Lustyx] Removed managed User LUSTYX_LANG ($managedLang)"
                }
            } finally {
                $envKey.Close()
            }
        }

        $stateKey.DeleteValue($ManagedLangValueName, $false)
        if ($stateKey.ValueCount -eq 0 -and $stateKey.SubKeyCount -eq 0) {
            $shouldDeleteStateKey = $true
        }
    } finally {
        $stateKey.Close()
    }

    if ($shouldDeleteStateKey) {
        try {
            [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKey($StateRegSubKey, $false)
        } catch {
            # Ignore if another process recreated values in the meantime.
        }
    }
}

function Test-ConflictingWizardInstalls {
    param([string]$CurrentInstallDir)
    $normCurrent = Format-PathEntry $CurrentInstallDir
    $candidates = @()
    if ($env:LOCALAPPDATA) {
        $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Lustyx\bin\lustyx.exe')
    }
    $pf = if ($env:ProgramFiles) { $env:ProgramFiles } else { [Environment]::GetEnvironmentVariable('ProgramFiles') }
    if ($pf) {
        $candidates += (Join-Path $pf 'Lustyx\bin\lustyx.exe')
    }
    $found = @()
    foreach ($cand in $candidates) {
        $candDir = Format-PathEntry (Split-Path -Parent $cand)
        if ($candDir -ieq $normCurrent) { continue }
        if (Test-Path -LiteralPath $cand -PathType Leaf) {
            $found += $cand
        }
    }
    if ($found.Count -gt 0) {
        Write-Host ''
        Write-Host '[Lustyx] WARNING: Another Lustyx installation (from Windows Setup Wizard) was detected:' -ForegroundColor Yellow
        foreach ($p in $found) {
            Write-Host "  - $p" -ForegroundColor Yellow
        }
        Write-Host '  If you want this script installation to be the only lustyx on PATH,' -ForegroundColor Yellow
        Write-Host '  uninstall the Setup Wizard version via Windows Settings (Apps > Installed apps > Lustyx).' -ForegroundColor Yellow
    }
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
        Set-UserPathEntries -Entries ($entries + $Dir)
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
        Set-UserPathEntries -Entries $kept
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

    Remove-ManagedLustyxLang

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

$NormalizedLang = Resolve-LustyxLang -Raw $Lang -Explicit:$LangExplicit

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
    $tempDest = Join-Path $InstallDir (".lustyx.exe.tmp." + [System.Guid]::NewGuid().ToString('N'))
    $backupExe = $null
    Copy-Item -LiteralPath $stagedExe -Destination $tempDest -Force
    try {
        if (Test-Path -LiteralPath $destExe) {
            $backupExe = Join-Path $InstallDir (".lustyx.exe.old." + [System.Guid]::NewGuid().ToString('N'))
            Move-Item -LiteralPath $destExe -Destination $backupExe -Force
        }
        Move-Item -LiteralPath $tempDest -Destination $destExe -Force
    } catch {
        if ($backupExe -and (Test-Path -LiteralPath $backupExe) -and -not (Test-Path -LiteralPath $destExe)) {
            Move-Item -LiteralPath $backupExe -Destination $destExe -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path -LiteralPath $tempDest) {
            Remove-Item -LiteralPath $tempDest -Force -ErrorAction SilentlyContinue
        }
        throw
    }
    if ($backupExe -and (Test-Path -LiteralPath $backupExe)) {
        Remove-Item -LiteralPath $backupExe -Force -ErrorAction SilentlyContinue
    }

    if ($env:LOCALAPPDATA) {
        $cacheDir = Join-Path $env:LOCALAPPDATA 'Lustyx\cache'
        if (Test-Path -LiteralPath $cacheDir) {
            Remove-Item -LiteralPath $cacheDir -Recurse -Force -ErrorAction SilentlyContinue
            if (-not (Test-Path -LiteralPath $cacheDir)) {
                Write-Host "[Lustyx] Cleared previous runtime cache: $cacheDir"
            } else {
                Write-Host "[Lustyx] WARNING: Could not fully clear previous runtime cache ($cacheDir). Close any running lustyx terminals and delete it if startup feels slow." -ForegroundColor Yellow
            }
        }
    }

    if (-not $NoPath) {
        Add-ToUserPath -Dir $InstallDir
    }

    $LangConfigured = $false
    if (-not [string]::IsNullOrWhiteSpace($NormalizedLang)) {
        $LangConfigured = Set-UserLustyxLang -LangValue $NormalizedLang -Explicit:$LangExplicit
    }

    Test-ConflictingWizardInstalls -CurrentInstallDir $InstallDir

    Write-Host ''
    Write-Host '[Lustyx] Installation complete!'
    Write-Host "  Binary : $destExe"
    if ($LangConfigured) {
        Write-Host "  Lang   : LUSTYX_LANG=$NormalizedLang"
    }
    Write-Host ''
    Write-Host 'Try running (open a new terminal if another window does not see it yet):'
    Write-Host '  lustyx --version'
    Write-Host '  lustyx --help'
    Write-Host '  lustyx --lang en         # Interactive REPL in English (or set LUSTYX_LANG=en)'
    Write-Host '  lustyx --lang en hello.lx'
} finally {
    if (Test-Path -LiteralPath $tempRoot) {
        Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}
} finally {
    $ErrorActionPreference = $__prevErrorActionPreference
    $ProgressPreference = $__prevProgressPreference
}