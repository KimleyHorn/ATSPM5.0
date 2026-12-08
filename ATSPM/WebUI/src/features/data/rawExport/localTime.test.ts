import {
  localDayStartUtc,
  localEventTimestamp,
  localizeExportData,
  signalTimeZone,
} from './localTime'

describe('signal-local exports', () => {
  const zone = signalTimeZone({ latitude: 33.15, longitude: -96.83 })

  it('looks up the signal time zone and observes daylight saving time', () => {
    expect(zone).toBe('America/Chicago')
    expect(localEventTimestamp('2026-01-01T12:00:00.1234567', zone)).toBe(
      '2026-01-01T06:00:00.1234567-06:00'
    )
    expect(localEventTimestamp('2026-07-01T12:00:00Z', zone)).toBe(
      '2026-07-01T07:00:00-05:00'
    )
  })

  it('queries the full local day across a daylight-saving transition', () => {
    expect(localDayStartUtc(new Date(2026, 2, 8), zone).toISOString()).toBe(
      '2026-03-08T06:00:00.000Z'
    )
    expect(localDayStartUtc(new Date(2026, 2, 9), zone).toISOString()).toBe(
      '2026-03-09T05:00:00.000Z'
    )
    expect(localEventTimestamp('2026-11-01T06:30:00Z', zone)).toBe(
      '2026-11-01T01:30:00-05:00'
    )
    expect(localEventTimestamp('2026-11-01T07:30:00Z', zone)).toBe(
      '2026-11-01T01:30:00-06:00'
    )
  })

  it('filters adjacent-day events and converts exported values', () => {
    const start = localDayStartUtc(new Date(2026, 0, 1), zone)
    const end = localDayStartUtc(new Date(2026, 0, 2), zone)
    const data = [
      {
        data: [
          { timestamp: '2026-01-01T05:59:59Z' },
          { timestamp: '2026-01-01T06:00:00Z' },
          { timestamp: '2026-01-02T06:00:00Z' },
        ],
      },
    ]
    expect(localizeExportData(data, zone, start, end)[0].data).toEqual([
      { timestamp: '2026-01-01T00:00:00-06:00' },
    ])
  })

  it('rejects missing coordinates', () => {
    expect(() => signalTimeZone({ latitude: 0, longitude: 0 })).toThrow(
      'coordinates'
    )
  })
})
