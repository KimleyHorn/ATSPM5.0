using Microsoft.EntityFrameworkCore;
using Utah.Udot.Atspm.Data;
using Utah.Udot.Atspm.Data.Enums;
using Utah.Udot.Atspm.Data.Models;
using Utah.Udot.Atspm.Data.Models.EventLogModels;

var configConnection = Environment.GetEnvironmentVariable("ATSPM_TEST_CONFIG_CONNECTION");
var eventConnection = Environment.GetEnvironmentVariable("ATSPM_TEST_EVENT_CONNECTION");
if (string.IsNullOrWhiteSpace(configConnection) || string.IsNullOrWhiteSpace(eventConnection))
    throw new InvalidOperationException("Set ATSPM_TEST_CONFIG_CONNECTION and ATSPM_TEST_EVENT_CONNECTION to the test databases.");

await using var config = new ConfigContext(new DbContextOptionsBuilder<ConfigContext>().UseSqlServer(configConnection).Options);
await using var events = new EventLogContext(new DbContextOptionsBuilder<EventLogContext>().UseSqlServer(eventConnection).Options);

// Do not overwrite any existing user data; the fixture has reserved identifiers.
var ids = new[] { "TZTEST001", "TZTEST002" };
if (await config.Locations.AnyAsync(x => ids.Contains(x.LocationIdentifier)) ||
    await events.CompressedEvents.AnyAsync(x => ids.Contains(x.LocationIdentifier)))
    throw new InvalidOperationException("Fixture identifiers already exist. Use a fresh test database.");

var type = await config.LocationTypes.FirstOrDefaultAsync(x => x.Name == "Intersection");
if (type == null)
{
    type = new LocationType { Name = "Intersection", Icon = "" };
    config.LocationTypes.Add(type);
}
var deviceConfig = new DeviceConfiguration {
    Description = "Time zone export fixture", Notes = "Test data only", Protocol = TransportProtocols.Ftp,
    Port = 21, Path = "/", Query = Array.Empty<string>(), Decoders = Array.Empty<string>(),
    ConnectionProperties = new Dictionary<string, object>(), UserName = "", Password = ""
};
var fixtures = new[] {
    (Id: ids[0], Name: "Frisco", Latitude: 33.15, Longitude: -96.83),
    (Id: ids[1], Name: "Salt Lake City", Latitude: 40.76, Longitude: -111.89)
};
foreach (var fixture in fixtures)
{
    var location = new Location {
        LocationIdentifier = fixture.Id, PrimaryName = fixture.Name, SecondaryName = "Test intersection",
        Latitude = fixture.Latitude, Longitude = fixture.Longitude, ChartEnabled = true,
        Note = "Time zone export fixture", Start = new DateTime(2020, 1, 1),
        VersionAction = LocationVersionActions.New, LocationType = type
    };
    location.Devices.Add(new Device {
        DeviceIdentifier = fixture.Id, Ipaddress = "127.0.0.1", DeviceStatus = DeviceStatus.Active,
        DeviceType = DeviceTypes.SignalController, LoggingEnabled = false, DeviceConfiguration = deviceConfig,
        DeviceProperties = new Dictionary<string, object>(), Notes = "Test only"
    });
    config.Locations.Add(location);
}
await config.SaveChangesAsync();

foreach (var fixture in fixtures)
{
    var deviceId = await config.Devices.Where(x => x.DeviceIdentifier == fixture.Id).Select(x => x.Id).SingleAsync();
    // UTC events surrounding both 2026 US daylight-saving transitions and local midnight.
    var times = new[] {
        "2026-03-08T05:59:59", "2026-03-08T06:00:00", "2026-03-08T07:00:00",
        "2026-03-08T08:30:00", "2026-03-09T04:59:59", "2026-03-09T05:00:00",
        "2026-11-01T06:30:00", "2026-11-01T07:30:00", "2026-11-01T08:30:00"
    }.Select(DateTime.Parse).ToArray();
    foreach (var group in times.GroupBy(t => new DateTime(t.Year, t.Month, t.Day, t.Hour, 0, 0)))
    {
        events.IndiannaEvents.Add(new CompressedEventLogs<IndianaEvent> {
            LocationIdentifier = fixture.Id, DeviceId = deviceId, DataType = typeof(IndianaEvent),
            Start = group.Key, End = group.Key.AddHours(1),
            Data = group.Select((time, index) => new IndianaEvent {
                LocationIdentifier = fixture.Id, Timestamp = time, EventCode = 1, EventParam = (short)(index + 1)
            }).ToList()
        });
    }
}
await events.SaveChangesAsync();
Console.WriteLine("Seeded TZTEST001 (America/Chicago) and TZTEST002 (America/Denver), including DST boundary events.");
