[CmdletBinding(SupportsShouldProcess, ConfirmImpact='High')]
param([switch]$KeepSchema)
. "$PSScriptRoot/scripts/production.ps1"
$plan = Get-ProductionPlan
if ($plan.previous -cnotmatch '^[0-9a-f]{40}$') { throw 'No matching previous release found' }
$action = 'rollback'
if ($plan.parts -contains 'migrations') {
    Write-Warning 'Code rollback leaves the current schema and records in place.'
    if (!$KeepSchema -and !$WhatIfPreference) {
        throw 'Check that the old code works with the new schema, then run .\rollback.ps1 -KeepSchema'
    }
    $action = 'rollbackcode'
}
if ($PSCmdlet.ShouldProcess("ecogomel.by $($plan.current) -> $($plan.previous)", "Roll back code ($($plan.parts -join ', '))")) {
    Invoke-Production "$action $($plan.current) $($plan.previous)"
}
