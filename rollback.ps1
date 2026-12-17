[CmdletBinding(SupportsShouldProcess, ConfirmImpact='High')]
param()
. "$PSScriptRoot/scripts/production.ps1"
$plan = Get-ProductionPlan
if ($plan.previous -cnotmatch '^[0-9a-f]{40}$') { throw 'No matching previous frontend found' }
if ($PSCmdlet.ShouldProcess("ecogomel.by $($plan.current) -> $($plan.previous)", 'Roll back frontend')) {
    Invoke-Production "rollback $($plan.current) $($plan.previous)"
}
