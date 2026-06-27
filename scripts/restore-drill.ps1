param(
  [Parameter(Mandatory = $true)][string]$BackupFile,
  [Parameter(Mandatory = $true)][string]$RestoreDrillDatabaseUrl
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path -LiteralPath $BackupFile)) { throw "Backup file does not exist: $BackupFile" }
$databaseName = ([Uri]$RestoreDrillDatabaseUrl).AbsolutePath.TrimStart("/")
if (-not $databaseName.StartsWith("ibms_restore_drill_")) {
  throw "Restore drill database name must start with ibms_restore_drill_. This prevents accidental restoration over a live database."
}

Write-Host "[restore-drill] Restoring backup into disposable database $databaseName"
pg_restore --exit-on-error --no-owner --no-privileges --clean --if-exists --dbname $RestoreDrillDatabaseUrl $BackupFile
$env:NODE_ENV = "production"
$env:DATABASE_MODE = "postgres"
$env:DATABASE_URL = $RestoreDrillDatabaseUrl
npm run db:validate-integrity
if ($LASTEXITCODE -ne 0) { throw "Restore drill integrity validation failed." }
Write-Host "[restore-drill] Restore and integrity validation passed. Drop the disposable database after recording the drill outcome."
