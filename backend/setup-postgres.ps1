$ErrorActionPreference = 'Stop'
$psql = 'C:\Program Files\PostgreSQL\19\bin\psql.exe'
if (-not (Test-Path -LiteralPath $psql)) { throw 'PostgreSQL psql.exe was not found. Set the psql path in this script.' }
$pgpass = Join-Path $PSScriptRoot '.pgpass-admin'
if (-not (Test-Path -LiteralPath $pgpass)) { throw 'Create backend/.pgpass-admin before running setup.' }
$env:PGPASSFILE = $pgpass

function Invoke-AdminSql([string]$database, [string]$sql) {
  $sql | & $psql -X -w -v ON_ERROR_STOP=1 -h localhost -p 5432 -U postgres -d $database -f - | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "PostgreSQL setup failed in database $database" }
}

function Get-AdminValue([string]$sql) {
  $value = & $psql -X -w -tA -h localhost -p 5432 -U postgres -d postgres -c $sql
  if ($LASTEXITCODE -ne 0) { throw 'Could not query PostgreSQL as postgres' }
  return ($value | Out-String).Trim()
}

function New-Password {
  $bytes = New-Object byte[] 48
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

$appExists = Get-AdminValue "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eventhub_app')"
$migratorExists = Get-AdminValue "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eventhub_migrator')"
$appEnv = Join-Path $PSScriptRoot '.env'
$migrationEnv = Join-Path $PSScriptRoot '.env.migration'
if ($appExists -eq 't' -and -not (Test-Path -LiteralPath $appEnv)) { throw 'eventhub_app already exists, but backend/.env is missing. Supply its password without resetting the role.' }
if ($migratorExists -eq 't' -and -not (Test-Path -LiteralPath $migrationEnv)) { throw 'eventhub_migrator already exists, but backend/.env.migration is missing. Supply its password without resetting the role.' }

$utf8 = New-Object System.Text.UTF8Encoding($false)
if ($appExists -eq 'f') {
  $password = New-Password
  Invoke-AdminSql 'postgres' "CREATE ROLE eventhub_app LOGIN PASSWORD '$password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;"
  [IO.File]::WriteAllText($appEnv, "DB_HOST=localhost`nDB_PORT=5432`nDB_NAME=eventhub`nDB_USER=eventhub_app`nDB_PASSWORD=$password`nBOOKING_HOLD_MINUTES=10`n", $utf8)
  Write-Output 'Created eventhub_app and backend/.env.'
}
if ($migratorExists -eq 'f') {
  $password = New-Password
  Invoke-AdminSql 'postgres' "CREATE ROLE eventhub_migrator LOGIN PASSWORD '$password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;"
  [IO.File]::WriteAllText($migrationEnv, "DB_MIGRATION_USER=eventhub_migrator`nDB_MIGRATION_PASSWORD=$password`n", $utf8)
  Write-Output 'Created eventhub_migrator and backend/.env.migration.'
}

$databaseExists = Get-AdminValue "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname='eventhub')"
if ($databaseExists -eq 'f') {
  & $psql -X -w -v ON_ERROR_STOP=1 -h localhost -p 5432 -U postgres -d postgres -c 'CREATE DATABASE eventhub OWNER eventhub_migrator' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not create eventhub database' }
  Write-Output 'Created eventhub database.'
}
Invoke-AdminSql 'postgres' 'GRANT CONNECT ON DATABASE eventhub TO eventhub_app, eventhub_migrator;'
Invoke-AdminSql 'eventhub' @'
GRANT USAGE ON SCHEMA public TO eventhub_app;
GRANT USAGE, CREATE ON SCHEMA public TO eventhub_migrator;
ALTER DEFAULT PRIVILEGES FOR ROLE eventhub_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO eventhub_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO eventhub_app;
DO $$ BEGIN
  IF to_regclass('public.migrations') IS NOT NULL THEN
    REVOKE ALL PRIVILEGES ON TABLE migrations FROM eventhub_app;
  END IF;
  IF to_regclass('public.event_updates') IS NOT NULL THEN
    REVOKE UPDATE, DELETE ON TABLE event_updates FROM eventhub_app;
  END IF;
END $$;
'@
Write-Output 'Database roles and grants are ready. No existing rows were changed.'
