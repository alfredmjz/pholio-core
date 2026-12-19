# Run with a direct owner connection in the PG* environment. Never reset the database.
param([switch]$Local)
$ErrorActionPreference="Stop"
$testPort = if ($Local -and $env:GITHUB_ACTIONS -ne "true") { "15491" } else { "55432" }
$isolated = ($Local -or $env:GITHUB_ACTIONS -eq "true") -and $env:PGHOST -eq "127.0.0.1" -and $env:PGPORT -eq $testPort -and $env:PGDATABASE -eq "pholio_ci"
$dev = $env:PGHOST -eq "ep-odd-field-aqllhkho.c-8.us-east-1.aws.neon.tech" -and $env:PGDATABASE -eq "neondb" -and $env:PGSSLMODE -eq "verify-full"
if (!$isolated -and ($Local -or !$dev)) { throw "Requires the verified test endpoint" }
$env:PGCLIENTENCODING="UTF8"
$OutputEncoding=[Text.UTF8Encoding]::new($false)
$checks=0
foreach($test in Get-ChildItem "$PSScriptRoot/../supabase/tests/*.test.sql"){
    $sql=[IO.File]::ReadAllText($test.FullName)
    if ($sql -notmatch '(?m)^BEGIN;' -or $sql -notmatch '(?m)^ROLLBACK;' -or $sql -match '(?im)^\s*(COMMIT|END TRANSACTION)\b') { throw "Expected a rollback test" }
    # Compatibility columns and test grants exist only inside this file's transaction.
    $sql=$sql.Replace("BEGIN;", @"
BEGIN;
CREATE SCHEMA IF NOT EXISTS extensions;
SET LOCAL search_path=public,extensions;
SET LOCAL client_min_messages=warning;
GRANT USAGE ON SCHEMA extensions TO authenticated,service_role;
GRANT authenticated,service_role TO neondb_owner;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS instance_id uuid, ADD COLUMN IF NOT EXISTS aud text, ADD COLUMN IF NOT EXISTS role text;
"@)
    if ($Local) { $sql=$sql.Replace("CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;", "") }
    $rows=$sql | psql -X -w -Atq -v ON_ERROR_STOP=1
    $plan=$rows | Select-String '^1\.\.(\d+)$'
    $success=@($rows | Select-String '^ok \d+').Count
    if ($LASTEXITCODE -or !$plan -or ($rows -match '^not ok') -or $success -ne [int]$plan.Matches[0].Groups[1].Value) { throw "Failed $($test.Name)" }
    $checks+=$success
    Write-Output "$($test.Name) passed $success"
}
if (!$checks) { throw "No database assertions ran" }
Write-Output "Total assertions passed $checks"
