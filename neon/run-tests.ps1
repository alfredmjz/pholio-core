# Provision natively for developers. Only the CI job can supply a prestarted container.
param([switch]$Smoke, [switch]$CIContainer)
if ($CIContainer -and ($env:GITHUB_ACTIONS -ne "true" -or !$env:PHOLIO_CI_PASSWORD)) {
    throw "The container runner requires the isolated CI job"
}
$ErrorActionPreference = "Stop"
$OutputEncoding = [Text.UTF8Encoding]::new($false)
Set-Location "$PSScriptRoot/../src"

bun ../scripts/migrations.mjs
if ($LASTEXITCODE) { throw "Migration check failed before setup" }

function Invoke-TestSql([string]$Sql) {
    $Sql | psql -X -w -qAt -v ON_ERROR_STOP=1
    if ($LASTEXITCODE) { throw "Test database setup failed" }
}

function Install-TestTap {
    if ((Invoke-TestSql "SELECT 1 FROM pg_available_extensions WHERE name='pgtap'") -eq '1') {
        Invoke-TestSql "CREATE SCHEMA extensions; CREATE EXTENSION pgtap WITH SCHEMA extensions;"
        return
    }
    # Windows packages often omit pgTAP. Load its SQL only into this temporary database.
    Add-Type -AssemblyName System.IO.Compression
    $zip = Join-Path ([IO.Path]::GetTempPath()) "pholio-pgtap-1.3.3.zip"
    if (!(Test-Path -LiteralPath $zip)) {
        Invoke-WebRequest -UseBasicParsing https://api.pgxn.org/dist/pgtap/1.3.3/pgtap-1.3.3.zip -OutFile $zip
    }
    $bytes = [IO.File]::ReadAllBytes($zip)
    $hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace("-","")
    if ($hash -ne "64F38F994D92435A7277327EF153E9CD1531FA8E0990E7D6C06DDA448C7D41F3") {
        throw "Invalid pgTAP archive. Remove $zip and retry."
    }
    $archive = [IO.Compression.ZipArchive]::new([IO.MemoryStream]::new($bytes))
    try {
        $reader = [IO.StreamReader]::new($archive.GetEntry("pgtap-1.3.3/sql/pgtap.sql.in").Open())
        $sql = $reader.ReadToEnd().Replace("__VERSION__", "1.3").Replace("__OS__", [Environment]::OSVersion.Platform.ToString())
        Invoke-TestSql "CREATE SCHEMA extensions; SET search_path=extensions; SET client_min_messages=warning; $sql"
    } finally { $archive.Dispose() }
}

# Do not inherit libpq service, host, credentials or other connection overrides.
Get-ChildItem Env: | Where-Object { $_.Name -cmatch '^PG[A-Z_]+$' } | ForEach-Object {
    [Environment]::SetEnvironmentVariable($_.Name, $null)
}
$env:PGHOST = "127.0.0.1"
$env:PGPORT = if ($env:GITHUB_ACTIONS -eq "true") { "55432" } else { "15491" }
$env:PGDATABASE = "pholio_ci"
$env:PGUSER = "postgres"
$env:PGPASSWORD = [guid]::NewGuid().ToString("N")
$env:PGCLIENTENCODING = "UTF8"
$env:PGOPTIONS = "-c client_min_messages=warning"
$started = $false
$dir = $null
$mail = $null
try {
    if ($CIContainer) {
        $env:PGPASSWORD = $env:PHOLIO_CI_PASSWORD
        $env:PHOLIO_CI_PASSWORD = $null
    } else {
        $base = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
        $name = "pholio-test-" + [guid]::NewGuid().ToString("N")
        $dir = (New-Item -ItemType Directory -Path (Join-Path $base $name)).FullName
        [IO.File]::WriteAllText("$dir/password", $env:PGPASSWORD)
        initdb -D "$dir/data" -U postgres -A scram-sha-256 --pwfile="$dir/password" --encoding=UTF8 --locale=C | Out-Null
        if ($LASTEXITCODE) { throw "Could not initialize temporary PostgreSQL" }
        pg_ctl start -D "$dir/data" -l "$dir/server.log" -o "-h 127.0.0.1 -p $env:PGPORT" -w
        if ($LASTEXITCODE) { Get-Content "$dir/server.log" -Tail 6; throw "Could not start temporary PostgreSQL on port $env:PGPORT" }
        $started = $true
        createdb -w pholio_ci
        if ($LASTEXITCODE) { throw "Could not create test database" }
    }
    Invoke-TestSql "CREATE ROLE neondb_owner;"
    psql -X -w -q -v ON_ERROR_STOP=1 -f "$PSScriptRoot/install.sql"
    if ($LASTEXITCODE) { throw "Could not install Pholio schema" }
    Install-TestTap
    & "$PSScriptRoot/test-db.ps1" -Local
    if ($Smoke -or $CIContainer) {
        $password = [guid]::NewGuid().ToString("N")
        Invoke-TestSql "ALTER ROLE pholio_gateway LOGIN PASSWORD '$password'; ALTER ROLE pholio_identity LOGIN PASSWORD '$password';"
        $env:PHOLIO_REMINDER_FIXTURE = $password
        try {
            bun scripts/test-reminder-delivery.ts
            if ($LASTEXITCODE) { throw "Reminder delivery tests failed" }
        } finally { $env:PHOLIO_REMINDER_FIXTURE = $null }
        $env:PGPASSWORD = $null
        $env:PGOPTIONS = $null
        $env:PGUSER = $null
        $env:PHOLIO_TEST_PROJECT = "local-ci"
        $env:PHOLIO_DIRECT = "true"
        $env:POSTGREST_URL = "http://127.0.0.1:55875"
        $env:PGRST_DB_URI = "postgres://pholio_gateway:$password@127.0.0.1:$env:PGPORT/pholio_ci"
        $env:IDENTITY_DATABASE_URL = "postgres://pholio_identity:$password@127.0.0.1:$env:PGPORT/pholio_ci"
        $env:HANDSHAKE_LOCAL_FIXTURE = "true"
        $env:HANDSHAKE_ORIGIN = "http://127.0.0.1:15492"
        $env:HANDSHAKE_SYNC_KEY = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
        $env:DEMO_SESSION_SECRET = [guid]::NewGuid().ToString("N")
        $env:NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3100"
        $env:E2E_REUSE_SERVER = $null
        # Browser tests stub the PushManager and never contact a push provider.
        $env:VAPID_PUBLIC_KEY = "browser-fixture"
        $env:VAPID_PRIVATE_KEY = "browser-fixture"
        $env:VAPID_SUBJECT = "mailto:test@pholio.test"
        $options = @{ FilePath="bun"; ArgumentList="scripts/neon-mail.ts"; PassThru=$true }
        if ($env:OS -eq "Windows_NT") { $options.WindowStyle = "Hidden" }
        $mail = Start-Process @options
        if ($CIContainer) { bun run e2e } else { bun run e2e:smoke --workers=3 }
        if ($LASTEXITCODE -or $mail.HasExited) { throw "Browser tests or local mail server failed" }
    }
} finally {
    if ($mail -and !$mail.HasExited) { $mail.Kill() }
    if ($started) {
        pg_ctl stop -D "$dir/data" -m fast -w
        if ($LASTEXITCODE) { throw "Could not stop temporary PostgreSQL at $dir" }
    }
    if ($dir -and (Resolve-Path -LiteralPath $dir).Path -eq (Join-Path $base $name)) {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}
