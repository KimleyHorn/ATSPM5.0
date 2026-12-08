# SQL Server local-time export fixture

This test uses the ATSPM SQL Server databases named in `run-test.ps1`. The databases must already have ATSPM migrations applied. The script does not delete data or create databases. It inserts two reserved test intersections (`TZTEST001` and `TZTEST002`), devices, a device configuration, and synthetic UTC Indiana events. It refuses to seed when either identifier already exists. The APIs may also record normal usage entries.

From PowerShell, set the SQL password in the current process (do not commit it), then run:

```powershell
$env:ATSPM_TEST_SQL_PASSWORD = Read-Host 'SQL password' -AsSecureString | ConvertFrom-SecureString -AsPlainText
./tools/TimeZoneExportFixture/run-test.ps1
Remove-Item Env:ATSPM_TEST_SQL_PASSWORD
```

Use `-Server` or `-User` to override the defaults. If the fixture has already been inserted, pass `-SkipSeed`. The script builds and starts local API and UI processes, requests fixture data from the Data API with a temporary test token, runs the export formatter, and checks CSV and JSON timestamps for Central and Mountain time and the daylight-saving transitions. It writes the exports and service logs to `output`, then stops the started processes. It exercises the API and export formatting, not a browser click or login flow.
