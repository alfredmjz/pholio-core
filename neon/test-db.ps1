# Run with a direct owner connection in the PG* environment. Never reset the database.
$ErrorActionPreference="Stop"
$isolated = $env:GITHUB_ACTIONS -eq "true" -and $env:PGHOST -eq "127.0.0.1" -and $env:PGPORT -eq "55432" -and $env:PGDATABASE -eq "pholio_ci"
$dev = $env:PGHOST -eq "ep-odd-field-aqllhkho.c-8.us-east-1.aws.neon.tech" -and $env:PGDATABASE -eq "neondb" -and $env:PGSSLMODE -eq "verify-full"
if (!$isolated -and !$dev) { throw "Requires the verified test endpoint" }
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
    $rows=$sql | psql -X -w -Atq -v ON_ERROR_STOP=1
    $plan=$rows | Select-String '^1\.\.(\d+)$'
    $success=@($rows | Select-String '^ok \d+').Count
    if ($LASTEXITCODE -or !$plan -or ($rows -match '^not ok') -or $success -ne [int]$plan.Matches[0].Groups[1].Value) { throw "Failed $($test.Name)" }
    $checks+=$success
    Write-Output "$($test.Name) passed $success"
}
Write-Output "Total assertions passed $checks"
