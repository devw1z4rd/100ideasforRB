[CmdletBinding(SupportsShouldProcess)]
param([switch]$DryRun)
. "$PSScriptRoot/scripts/production.ps1"

$plan = Get-ProductionPlan
$revision = Invoke-ReleaseGit rev-parse HEAD
if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Invalid HEAD' }
Write-Host "ecogomel.by frontend: $($plan.current) -> $revision"
if (Invoke-ReleaseGit status --porcelain -- front) { throw 'Commit frontend changes before deployment.' }
if (Invoke-ReleaseGit diff --name-only $plan.current $revision -- back bot Caddyfile) {
    throw 'Backend, bot or Caddy changes require a separate release.'
}
if (!$DryRun) {
    if ($revision -eq $plan.current) { Write-Host 'Already deployed.'; return }
    $upstream = Invoke-ReleaseGit rev-parse --abbrev-ref --symbolic-full-name '@{u}'
    if ($upstream -notlike 'origin/*') { throw 'Track a branch on origin first.' }
    $remote = Invoke-ReleaseGit ls-remote --exit-code origin "refs/heads/$($upstream.Substring(7))"
    if (($remote -split '\s+')[0] -ne $revision) { throw 'HEAD differs from origin. Check git status and push first.' }
    Invoke-ReleaseGit merge-base --is-ancestor $plan.current $revision
    if (!$PSCmdlet.ShouldProcess('ecogomel.by', "Deploy frontend $revision")) { return }
}

$id = [guid]::NewGuid().ToString('N')
$work = Join-Path $Repo "build/release-$id"
$archive = Join-Path $work 'site.tgz'
$tar = "$env:WINDIR\System32\tar.exe"
$settings = @{
    VITE_SITE_URL='https://ecogomel.by'
    VITE_PB_URL='/'
    VITE_UMAMI_WEBSITE_ID=$plan.website
    VITE_UMAMI_ENDPOINT='/metrics/send'
}
$original = @{}
New-Item -ItemType Directory -Path $work | Out-Null
try {
    # Build exactly the committed tree, excluding local env files and untracked material.
    Invoke-ReleaseGit archive --format=tar "--output=$work/source.tar" $revision front
    & $tar -xf "$work/source.tar" -C $work
    if ($LASTEXITCODE) { throw 'Source extraction failed' }
    Push-Location "$work/front"
    try {
        npm.cmd ci --prefer-offline --no-fund --no-audit
        if ($LASTEXITCODE) { throw 'npm ci failed' }
        npm.cmd test -- --maxWorkers=2
        if ($LASTEXITCODE) { throw 'Tests failed' }
        foreach ($name in $settings.Keys) {
            $original[$name] = [Environment]::GetEnvironmentVariable($name)
            [Environment]::SetEnvironmentVariable($name, $settings[$name])
        }
        npm.cmd run build
        if ($LASTEXITCODE) { throw 'Build failed' }
        & $tar -czf $archive -C dist .
        if ($LASTEXITCODE) { throw 'Packaging failed' }
    } finally {
        Pop-Location
        foreach ($name in $original.Keys) { [Environment]::SetEnvironmentVariable($name, $original[$name]) }
    }
    $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host "SHA256 $digest"
    if ($DryRun) { Write-Host 'Dry run complete. Nothing uploaded.'; return }
    & $Scp @Connection $archive "${Server}:/root/eco-$id.tgz"
    if ($LASTEXITCODE) { throw 'Upload failed' }
    Invoke-Production "deploy $($plan.current) $revision $id $digest"
} finally {
    $resolved = (Resolve-Path -LiteralPath $work).Path
    if ($resolved -eq (Join-Path $Repo "build\release-$id")) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
