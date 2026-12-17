$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Server = 'root@87.232.69.134'
$Ssh = "$env:WINDIR\System32\OpenSSH\ssh.exe"
$Scp = "$env:WINDIR\System32\OpenSSH\scp.exe"
$Connection = @('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=10','-i',"$HOME\.ssh\ecogomel")
$ReleasePaths = [ordered]@{
    site='front'
    hooks='back/pb_hooks'
    migrations='back/pb_migrations'
    seed='back/seed'
    bot='bot/eco_bot'
    requirements='bot/requirements.txt'
    caddy='Caddyfile'
}

function Get-ReleaseParts {
    param([string]$Current, [string]$Target)
    $files = @(Invoke-ReleaseGit diff --no-renames --name-only $Current $Target -- front back bot Caddyfile)
    foreach ($part in $ReleasePaths.Keys) {
        $path = $ReleasePaths[$part]
        if ($files -contains $path -or ($files -like "$path/*")) { $part }
    }
}

function Invoke-Production {
    param([string]$Action)
    if ($Action -cnotmatch '^[a-z0-9 ]+$') { throw 'Invalid release arguments' }
    Get-Content -Raw -LiteralPath "$Repo/scripts/production.py" | & $Ssh @Connection $Server "python3 - $Action"
    if ($LASTEXITCODE -ne 0) { throw "Production command failed ($LASTEXITCODE). Check .\status.ps1" }
}

function Get-ProductionPlan {
    $plan = Invoke-Production 'plan' | ConvertFrom-Json
    if ($plan.current -cnotmatch '^[0-9a-f]{40}$' -or $plan.website -cnotmatch '^[0-9a-f-]{36}$') {
        throw 'Invalid production configuration'
    }
    return $plan
}

function Invoke-ReleaseGit {
    & git -C $Repo @args
    if ($LASTEXITCODE -ne 0) { throw "Git command failed: $args" }
}
