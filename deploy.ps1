[CmdletBinding(SupportsShouldProcess)]
param([switch]$DryRun, [switch]$ApplyMigrations)
. "$PSScriptRoot/scripts/production.ps1"

$plan = Get-ProductionPlan
$revision = Invoke-ReleaseGit rev-parse HEAD
if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Invalid HEAD' }
Write-Host "ecogomel.by: $($plan.current) -> $revision"
$parts = @(Get-ReleaseParts $plan.current $revision)
if (!$parts.Count) {
    if (!$DryRun) { Write-Host 'No runtime changes to deploy.'; return }
    $parts = @('site')
}
Write-Host "Components: $($parts -join ', ')"
if (Invoke-ReleaseGit status --porcelain -- front back/pb_hooks back/pb_migrations back/seed bot/eco_bot bot/requirements.txt Caddyfile) {
    throw 'Commit runtime changes before deployment.'
}
if ($parts -contains 'migrations') {
    Write-Warning 'New PocketBase migrations will run after an offline backup. Code rollback does not undo schema changes.'
    Invoke-ReleaseGit diff --name-status $plan.current $revision -- back/pb_migrations
    if (!$ApplyMigrations -and !$DryRun -and !$WhatIfPreference) {
        throw 'Review the migrations, then explicitly opt in with .\deploy.ps1 -ApplyMigrations'
    }
}
if ($parts -contains 'seed') { Write-Warning 'Seed source files will be updated. No database import will run.' }
if (!$DryRun) {
    $upstream = Invoke-ReleaseGit rev-parse --abbrev-ref --symbolic-full-name '@{u}'
    if ($upstream -notlike 'origin/*') { throw 'Track a branch on origin first.' }
    $remote = Invoke-ReleaseGit ls-remote --exit-code origin "refs/heads/$($upstream.Substring(7))"
    if (($remote -split '\s+')[0] -ne $revision) { throw 'HEAD differs from origin. Check git status and push first.' }
    Invoke-ReleaseGit merge-base --is-ancestor $plan.current $revision
    if (!$PSCmdlet.ShouldProcess('ecogomel.by', "Deploy $($parts -join ', ') at $revision")) { return }
}

$id = [guid]::NewGuid().ToString('N')
$work = Join-Path $Repo "build/release-$id"
$archive = Join-Path $work 'release.tgz'
$bundle = Join-Path $work 'bundle'
$tar = "$env:WINDIR\System32\tar.exe"
$settings = @{
    VITE_SITE_URL='https://ecogomel.by'
    VITE_PB_URL='/'
    VITE_UMAMI_WEBSITE_ID=$plan.website
    VITE_UMAMI_ENDPOINT='/metrics/send'
}
$original = @{}
New-Item -ItemType Directory -Path $bundle | Out-Null
try {
    $paths = @($parts | ForEach-Object { $ReleasePaths[$_] }) + @('scripts', 'back/tests', 'back/pb_hooks', 'back/seed', 'bot/tests', 'bot/eco_bot', 'bot/requirements.txt')
    Invoke-ReleaseGit archive --format=tar "--output=$work/source.tar" $revision @paths
    & $tar -xf "$work/source.tar" -C $work
    if ($LASTEXITCODE) { throw 'Source extraction failed' }
    Push-Location $work
    try {
        python.exe -B -m unittest discover -s scripts
        if ($LASTEXITCODE) { throw 'Release or monitoring tests failed' }
        node --test --test-concurrency=1 back/tests/air.test.mjs back/tests/fireHistory.test.mjs back/tests/firms.test.mjs back/tests/logging.test.mjs back/tests/mapLayers.test.mjs back/tests/radiation.test.mjs back/tests/sourceStatus.test.mjs
        if ($LASTEXITCODE) { throw 'PocketBase unit tests failed' }
        if ($parts -contains 'bot' -or $parts -contains 'requirements') {
            # Use an isolated environment for the exact release dependencies.
            python.exe -m venv test-env
            if ($LASTEXITCODE) { throw 'Could not create bot test environment' }
            & "$work/test-env/Scripts/python.exe" -m pip install -r bot/requirements.txt
            if ($LASTEXITCODE) { throw 'Could not install bot dependencies' }
            Push-Location bot
            try {
                & "$work/test-env/Scripts/python.exe" -B -m unittest discover -s tests
                if ($LASTEXITCODE) { throw 'Bot tests failed' }
            } finally { Pop-Location }
        }
    } finally { Pop-Location }
    if ($parts -contains 'site') {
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
        } finally {
            Pop-Location
            foreach ($name in $original.Keys) { [Environment]::SetEnvironmentVariable($name, $original[$name]) }
        }
    }
    foreach ($part in $parts) {
        $path = if ($part -eq 'site') { 'front/dist' } else { $ReleasePaths[$part] }
        Copy-Item -LiteralPath (Join-Path $work $path) -Destination (Join-Path $bundle $part) -Recurse
        if ($part -in 'hooks','migrations') {
            foreach ($file in (Get-ChildItem -LiteralPath "$bundle/$part" -Recurse -Filter '*.js' -File)) {
                & node --check $file.FullName
                if ($LASTEXITCODE) { throw "Invalid JavaScript: $($file.Name)" }
            }
        }
    }
    & $tar -czf $archive -C $bundle @parts
    if ($LASTEXITCODE) { throw 'Packaging failed' }
    $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host "SHA256 $digest"
    if ($DryRun) {
        if (Get-Command python.exe -ErrorAction SilentlyContinue) {
            & python.exe -B "$Repo/scripts/production.py" check $archive $digest $plan.website @parts
            if ($LASTEXITCODE) { throw 'Bundle validation failed' }
        }
        Write-Host 'Dry run complete. Nothing uploaded.'
        return
    }
    & $Scp @Connection $archive "${Server}:/root/eco-$id.tgz"
    if ($LASTEXITCODE) { throw 'Upload failed' }
    Invoke-Production "deploy $($plan.current) $revision $id $digest $($parts -join ' ')"
} finally {
    $resolved = (Resolve-Path -LiteralPath $work).Path
    if ($resolved -eq (Join-Path $Repo "build\release-$id")) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
