param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath,
  [string]$DatabaseUrl = $env:DATABASE_URL
)

$ErrorActionPreference = "Stop"

if (-not $DatabaseUrl) {
  throw "DATABASE_URL is required. Pass -DatabaseUrl or set the DATABASE_URL environment variable."
}

if (-not (Test-Path -LiteralPath $BackupPath)) {
  throw "Backup file not found: $BackupPath"
}

if (-not (Get-Command pg_restore -ErrorAction SilentlyContinue)) {
  throw "pg_restore was not found. Install PostgreSQL client tools on this machine."
}

pg_restore --clean --if-exists --no-owner --no-acl --dbname="$DatabaseUrl" "$BackupPath"
Write-Host "Restore completed from: $BackupPath"
