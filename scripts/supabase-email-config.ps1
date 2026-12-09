param(
    [ValidateSet('validate', 'diff', 'push')]
    [string]$Action = 'diff',
    [switch]$UpdateSmtpPassword
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$projectRef = 'wcnbaqxqmtbnmbmjyzfx'
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$stage = Join-Path $tempRoot ('bro-email-config-' + [guid]::NewGuid().ToString('N'))
$exitCode = 1

try {
    if ((Test-Path Env:BRO_AUTH_SMTP_PASSWORD) -and -not $UpdateSmtpPassword) {
        throw 'Use -UpdateSmtpPassword explicitly when supplying BRO_AUTH_SMTP_PASSWORD.'
    }
    if ($UpdateSmtpPassword -and -not $env:BRO_AUTH_SMTP_PASSWORD) {
        throw 'Supply BRO_AUTH_SMTP_PASSWORD securely before requesting a password update.'
    }
    New-Item -ItemType Directory -Path (Join-Path $stage 'supabase') -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $projectRoot 'supabase/email-production.toml') -Destination (Join-Path $stage 'supabase/config.toml')
    Copy-Item -LiteralPath (Join-Path $projectRoot 'supabase/templates') -Destination (Join-Path $stage 'supabase/templates') -Recurse
    # A clean working directory keeps app .env files and local-stack defaults out
    # of the hosted update. The CLI still uses its normal saved account login.
    Push-Location -LiteralPath $stage
    try {
        $cliArgs = @('--yes', 'supabase', 'config', $Action, '--workdir', '.')
        if ($Action -ne 'validate') { $cliArgs += "--remote=$projectRef" }
        if ($Action -eq 'push') { $cliArgs += '--yes' }
        & npx.cmd @cliArgs
        $exitCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
} finally {
    # Verify the absolute target before recursively deleting this temporary copy.
    $resolvedStage = [IO.Path]::GetFullPath($stage)
    $tempPrefix = $tempRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if ($resolvedStage.StartsWith($tempPrefix, [StringComparison]::OrdinalIgnoreCase) -and
        [IO.Path]::GetFileName($resolvedStage).StartsWith('bro-email-config-') -and
        (Test-Path -LiteralPath $resolvedStage)) {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
}
exit $exitCode
