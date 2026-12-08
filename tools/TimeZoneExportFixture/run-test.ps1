param(
    [string]$Server = 'phxsql05-vm\KITS_DB_2022',
    [string]$User = 'khasystem',
    [switch]$SkipSeed,
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'output')
)
$ErrorActionPreference = 'Stop'
if (-not $env:ATSPM_TEST_SQL_PASSWORD) { throw 'Set ATSPM_TEST_SQL_PASSWORD in your shell before running this script.' }
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$OutputDirectory = (Resolve-Path $OutputDirectory).Path

function Connection([string]$database) {
    $builder = [System.Data.Common.DbConnectionStringBuilder]::new()
    $builder['Data Source'] = $Server
    $builder['Initial Catalog'] = $database
    $builder['User ID'] = $User
    $builder['Password'] = $env:ATSPM_TEST_SQL_PASSWORD
    $builder['TrustServerCertificate'] = 'True'
    return $builder.ConnectionString
}
foreach ($entry in @(@('ConfigContext','ATSPM_Config'), @('EventLogContext','ATSPM_EventLog'), @('AggregationContext','ATSPM_Aggregation'), @('IdentityContext','ATSPM_Identity'))) {
    [Environment]::SetEnvironmentVariable("ConnectionStrings__$($entry[0])__Provider", 'SqlServer', 'Process')
    [Environment]::SetEnvironmentVariable("ConnectionStrings__$($entry[0])__ConnectionString", (Connection $entry[1]), 'Process')
}
$env:ATSPM_TEST_CONFIG_CONNECTION = Connection 'ATSPM_Config'
$env:ATSPM_TEST_EVENT_CONNECTION = Connection 'ATSPM_EventLog'
if (-not $SkipSeed) {
    & dotnet run --project (Join-Path $PSScriptRoot 'TimeZoneExportFixture.csproj')
    if ($LASTEXITCODE -ne 0) { throw 'Fixture seeding failed.' }
}

# Use an ephemeral signing key only for these localhost test processes.
$keyBytes = [byte[]]::new(32)
[System.Security.Cryptography.RandomNumberGenerator]::Fill($keyBytes)
$env:Jwt__Key = [Convert]::ToBase64String($keyBytes)
$env:Jwt__Issuer = 'atspm-local-export-test'
$env:ASPNETCORE_ENVIRONMENT = 'Production'
$env:CONFIG_URL = 'http://localhost:45100'
$env:DATA_URL = 'http://localhost:45101'
$env:REPORTS_URL = 'http://localhost:45102'
$env:IDENTITY_URL = 'http://localhost:45103'

function Base64Url([byte[]]$bytes) { return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_') }
$header = Base64Url ([Text.Encoding]::UTF8.GetBytes('{"alg":"HS256","typ":"JWT"}'))
$expires = [DateTimeOffset]::UtcNow.AddMinutes(30).ToUnixTimeSeconds()
$payload = Base64Url ([Text.Encoding]::UTF8.GetBytes("{`"iss`":`"$env:Jwt__Issuer`",`"role`":`"Data:View`",`"exp`":$expires}"))
$hmac = [System.Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($env:Jwt__Key))
try { $signature = Base64Url ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$header.$payload"))) } finally { $hmac.Dispose() }
$env:ATSPM_TEST_TOKEN = "$header.$payload.$signature"
$env:ATSPM_TEST_DATA_URL = $env:DATA_URL
$env:ATSPM_TEST_OUTPUT_DIR = $OutputDirectory

$processes = @()
try {
    foreach ($service in @(@('ConfigApi','45100'), @('DataApi','45101'), @('ReportApi','45102'), @('IdentityApi','45103'))) {
        $project = Join-Path $root "Atspm/$($service[0])/$($service[0]).csproj"
        & dotnet build $project --no-restore --nologo '-clp:ErrorsOnly'
        if ($LASTEXITCODE -ne 0) { throw "Build failed: $($service[0])" }
        $env:ASPNETCORE_URLS = "http://localhost:$($service[1])"
        $processes += Start-Process -FilePath 'dotnet' -ArgumentList @('run','--no-build','--no-launch-profile','--project',"`"$project`"") -WorkingDirectory (Split-Path $project) -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $OutputDirectory "$($service[0]).out.log") -RedirectStandardError (Join-Path $OutputDirectory "$($service[0]).err.log")
    }
    $ui = Join-Path $root 'Atspm/WebUI'
    $processes += Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c','npm run dev -- --port 45104') -WorkingDirectory $ui -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $OutputDirectory 'WebUI.out.log') -RedirectStandardError (Join-Path $OutputDirectory 'WebUI.err.log')
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        try {
            $null = Invoke-WebRequest -Uri "$env:DATA_URL/api/v1/EventLog/GetData/TZTEST001/IndianaEvent?start=2026-03-08T06%3A00%3A00&end=2026-03-09T05%3A00%3A00" -Headers @{ Authorization = "Bearer $env:ATSPM_TEST_TOKEN" } -TimeoutSec 2
            $null = Invoke-WebRequest -Uri 'http://localhost:45104/api/get-env' -TimeoutSec 2
            $ready = $true
            break
        } catch { Start-Sleep -Seconds 2 }
    }
    if (-not $ready) { throw "Data API or Web UI did not become ready. See logs in $OutputDirectory." }
    Push-Location $ui
    try {
        & npx jest src/features/data/rawExport/databaseExport.integration.test.ts --runInBand --forceExit
        if ($LASTEXITCODE -ne 0) { throw 'Database export verification failed.' }
    } finally { Pop-Location }
    Write-Host "Export verification passed. CSV and JSON are in $OutputDirectory."
} finally {
    foreach ($process in $processes) { if (-not $process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue } }
    Remove-Item Env:ATSPM_TEST_TOKEN, Env:ATSPM_TEST_CONFIG_CONNECTION, Env:ATSPM_TEST_EVENT_CONNECTION -ErrorAction SilentlyContinue
}
