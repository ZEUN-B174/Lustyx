<#
.SYNOPSIS
    Installer and uninstaller for the Lustyx (.lx) VS Code extension.

.DESCRIPTION
    Builds a .vsix package from the local lustyx-vscode folder (or downloads
    lustyx-vscode.vsix from GitHub Releases with SHA-256 verification) and
    installs it into VS Code (or a compatible editor CLI such as cursor/windsurf)
    so it stays registered in extensions.json across editor updates.

.EXAMPLE
    .\lustyx-vscode\install.ps1

.EXAMPLE
    .\lustyx-vscode\install.ps1 -BuildOnly

.EXAMPLE
    irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/lustyx-vscode/install.ps1 | iex

.EXAMPLE
    .\lustyx-vscode\install.ps1 -Uninstall
#>
param(
    [string]$Version = $(if ($env:LUSTYX_VERSION) { $env:LUSTYX_VERSION } else { 'latest' }),
    [string]$FromLocal = $(if ($env:LUSTYX_VSIX_LOCAL) { $env:LUSTYX_VSIX_LOCAL } else { '' }),
    [string]$Editor = $(if ($env:LUSTYX_VSCODE_CLI) { $env:LUSTYX_VSCODE_CLI } else { 'code' }),
    [string]$Repo = $(if ($env:LUSTYX_REPO) { $env:LUSTYX_REPO } else { 'ZEUN-B174/Lustyx' }),
    [switch]$FromRelease,
    [switch]$BuildOnly,
    [switch]$KeepLegacyFolder,
    [switch]$Uninstall
)

$__prevErrorActionPreference = $ErrorActionPreference
$__prevProgressPreference = $ProgressPreference
try {
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

if (-not $FromRelease -and $env:LUSTYX_VSIX_FROM_RELEASE -match '^(1|true|yes)$') {
    $FromRelease = $true
}
if (-not $Uninstall -and $env:LUSTYX_UNINSTALL -match '^(1|true|yes)$') {
    $Uninstall = $true
}

$ExtensionId = 'ZEUN.lustyx-lang'
$LegacyExtensionIds = @('lustyx.lustyx-lang', 'ZEUN-B174.lustyx-lang')
$AssetName = 'lustyx-vscode.vsix'

function Resolve-EditorCli {
    param([string]$Name)

    if (-not [string]::IsNullOrWhiteSpace($Name) -and (Test-Path -LiteralPath $Name -PathType Leaf)) {
        return (Resolve-Path -LiteralPath $Name).Path
    }

    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.CommandType -eq 'Alias' -and $cmd.ResolvedCommand) {
        $cmd = $cmd.ResolvedCommand
    }
    if ($cmd -and -not [string]::IsNullOrWhiteSpace($cmd.Source)) {
        return $cmd.Source
    }

    if ($Name -ieq 'code') {
        $candidates = @(
            (Join-Path $env:LOCALAPPDATA 'Programs\Microsoft VS Code\bin\code.cmd'),
            (Join-Path $env:ProgramFiles 'Microsoft VS Code\bin\code.cmd')
        )
        $pf86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
        if ($pf86) {
            $candidates += (Join-Path $pf86 'Microsoft VS Code\bin\code.cmd')
        }
        foreach ($candidate in $candidates) {
            if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
                return $candidate
            }
        }
    }

    throw "Editor CLI '$Name' was not found. Ensure VS Code is installed and '$Name' is on PATH (or pass -Editor <path>)."
}

function Resolve-PythonCommand {
    $candidates = @(
        @{ Exe = 'python'; Prefix = @() },
        @{ Exe = 'py'; Prefix = @('-3') },
        @{ Exe = 'python3'; Prefix = @() }
    )
    $stubFallback = $null
    $prevPyProbePref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        foreach ($cand in $candidates) {
            $all = @(Get-Command $cand.Exe -All -ErrorAction SilentlyContinue)
            foreach ($found in $all) {
                if (-not $found.Source) { continue }
                $isStub = $found.Source -match '[/\\]Microsoft[/\\]WindowsApps[/\\]'
                if ($isStub) {
                    if (-not $stubFallback) {
                        $stubFallback = @{ Exe = $found.Source; Prefix = $cand.Prefix }
                    }
                    continue
                }
                try {
                    & $found.Source @($cand.Prefix) -c "import sys; raise SystemExit(0 if sys.version_info[0] >= 3 else 1)" 2>$null | Out-Null
                } catch {
                    $global:LASTEXITCODE = 1
                }
                if ($LASTEXITCODE -eq 0) {
                    return @{ Exe = $found.Source; Prefix = $cand.Prefix }
                }
            }
        }
        if ($stubFallback) {
            try {
                & $stubFallback.Exe @($stubFallback.Prefix) -c "import sys; raise SystemExit(0 if sys.version_info[0] >= 3 else 1)" 2>$null | Out-Null
            } catch {
                $global:LASTEXITCODE = 1
            }
            if ($LASTEXITCODE -eq 0) {
                return $stubFallback
            }
        }
        return $null
    } finally {
        $ErrorActionPreference = $prevPyProbePref
    }
}

function Remove-LegacyUnpackedFolder {
    param([string]$ResolvedEditorCli)

    if ($KeepLegacyFolder) {
        return
    }

    $leaf = Split-Path -Leaf $ResolvedEditorCli
    if ($leaf -notmatch '^code(\.cmd|\.exe)?$') {
        return
    }

    if (-not $env:USERPROFILE) {
        return
    }

    $legacyDir = Join-Path $env:USERPROFILE '.vscode\extensions\lustyx-vscode'
    if (Test-Path -LiteralPath $legacyDir -PathType Container) {
        Remove-Item -LiteralPath $legacyDir -Recurse -Force
        Write-Host "[Lustyx VS Code] Removed legacy unpacked folder: $legacyDir"
    }
}

$isLocalRepo = $false
if ($PSScriptRoot) {
    $pkgFile = Join-Path $PSScriptRoot 'package.json'
    $builderFile = Join-Path $PSScriptRoot 'build_vsix.py'
    if ((Test-Path -LiteralPath $pkgFile -PathType Leaf) -and (Test-Path -LiteralPath $builderFile -PathType Leaf)) {
        $isLocalRepo = $true
    }
}

if ($Uninstall) {
    $editorCli = Resolve-EditorCli -Name $Editor
    Write-Host "[Lustyx VS Code] Uninstalling $ExtensionId via $editorCli..."
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $editorCli --uninstall-extension $ExtensionId
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPref
    }
    if ($exitCode -ne 0) {
        Write-Host "[Lustyx VS Code] Extension '$ExtensionId' was not installed (or already removed)."
    }
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        foreach ($legacyId in $LegacyExtensionIds) {
            & $editorCli --uninstall-extension $legacyId 2>$null | Out-Null
        }
    } finally {
        $ErrorActionPreference = $prevPref
    }
    Remove-LegacyUnpackedFolder -ResolvedEditorCli $editorCli
    Write-Host '[Lustyx VS Code] Uninstall complete.'
    return
}

if ($BuildOnly) {
    if (-not $isLocalRepo) {
        throw 'BuildOnly requires running from the local lustyx-vscode directory containing package.json and build_vsix.py.'
    }
    $py = Resolve-PythonCommand
    if (-not $py) {
        throw 'Python 3 is required to build the .vsix package.'
    }
    $builderFile = Join-Path $PSScriptRoot 'build_vsix.py'
    $pyArgs = @() + $py.Prefix + @($builderFile)
    $prevPyPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $py.Exe @pyArgs
        $buildExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevPyPref
    }
    if ($buildExit -ne 0) {
        throw "build_vsix.py failed with exit code $buildExit."
    }
    return
}

$editorCli = Resolve-EditorCli -Name $Editor
$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("lustyx-vscode-" + [System.Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null

try {
    $stagedVsix = Join-Path $tempRoot $AssetName

    if (-not [string]::IsNullOrWhiteSpace($FromLocal)) {
        if (-not (Test-Path -LiteralPath $FromLocal -PathType Leaf)) {
            throw "Local .vsix file not found: $FromLocal"
        }
        Write-Host "[Lustyx VS Code] Installing from local .vsix: $FromLocal"
        Copy-Item -LiteralPath $FromLocal -Destination $stagedVsix -Force
    } elseif ($isLocalRepo -and (-not $FromRelease) -and ($Version -eq 'latest')) {
        $py = Resolve-PythonCommand
        if ($py) {
            $builderFile = Join-Path $PSScriptRoot 'build_vsix.py'
            Write-Host '[Lustyx VS Code] Building .vsix from local lustyx-vscode...'
            $pyArgs = @() + $py.Prefix + @($builderFile, '--output', $stagedVsix)
            $prevPyPref = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            try {
                & $py.Exe @pyArgs
                $buildExit = $LASTEXITCODE
            } finally {
                $ErrorActionPreference = $prevPyPref
            }
            if ($buildExit -ne 0) {
                throw "build_vsix.py failed with exit code $buildExit."
            }
        } else {
            $existingVsix = Get-ChildItem -LiteralPath $PSScriptRoot -Filter 'lustyx-lang-*.vsix' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
            if ($existingVsix) {
                Write-Host "[Lustyx VS Code] Python not found; using existing package: $($existingVsix.FullName)"
                Copy-Item -LiteralPath $existingVsix.FullName -Destination $stagedVsix -Force
            } else {
                throw 'Python 3 was not found and no pre-built lustyx-lang-*.vsix exists in lustyx-vscode/. Install Python 3 or pass -FromRelease.'
            }
        }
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

        $vsixUrl = "$baseUrl/$AssetName"
        $sumsUrl = "$baseUrl/SHA256SUMS.txt"
        $sumsFile = Join-Path $tempRoot 'SHA256SUMS.txt'

        Write-Host "[Lustyx VS Code] Downloading $AssetName ($Version)..."
        Invoke-WebRequest -Uri $vsixUrl -OutFile $stagedVsix -UseBasicParsing

        Write-Host '[Lustyx VS Code] Verifying SHA-256 checksum...'
        Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsFile -UseBasicParsing

        $expectedHash = $null
        foreach ($line in Get-Content -LiteralPath $sumsFile) {
            if ($line -match '^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$') {
                if ($Matches[2] -eq $AssetName) {
                    $expectedHash = $Matches[1].ToLowerInvariant()
                    break
                }
            }
        }
        if (-not $expectedHash) {
            throw "Checksum entry for '$AssetName' not found in SHA256SUMS.txt."
        }

        $actualHash = (Get-FileHash -LiteralPath $stagedVsix -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualHash -ne $expectedHash) {
            throw "SHA-256 mismatch for $AssetName (expected $expectedHash, got $actualHash)."
        }
        Write-Host '[Lustyx VS Code] Checksum verified.'
    }

    Write-Host "[Lustyx VS Code] Installing extension via $editorCli..."
    $prevInstPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $editorCli --install-extension $stagedVsix --force
        $instExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevInstPref
    }
    if ($instExit -ne 0) {
        throw "Editor CLI failed to install extension (exit code $instExit)."
    }

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        foreach ($legacyId in $LegacyExtensionIds) {
            & $editorCli --uninstall-extension $legacyId 2>$null | Out-Null
        }
    } finally {
        $ErrorActionPreference = $prevPref
    }

    Remove-LegacyUnpackedFolder -ResolvedEditorCli $editorCli

    Write-Host ''
    Write-Host '[Lustyx VS Code] Installation complete!'
    Write-Host "  Extension : $ExtensionId"
    Write-Host '  Next step : Reload VS Code if open (Ctrl+Shift+P -> Developer: Reload Window)'
} finally {
    if (Test-Path -LiteralPath $tempRoot) {
        Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}
} finally {
    $ErrorActionPreference = $__prevErrorActionPreference
    $ProgressPreference = $__prevProgressPreference
}
