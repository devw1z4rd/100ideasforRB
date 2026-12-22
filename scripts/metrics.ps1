param([ValidateRange(1,2160)][int]$Hours = 24)
. "$PSScriptRoot/production.ps1"
& $Ssh @Connection $Server "runuser -u ecopb -- python3 -B /opt/eco-ops/monitor.py $Hours"
if ($LASTEXITCODE) { throw 'Monitoring report failed' }
