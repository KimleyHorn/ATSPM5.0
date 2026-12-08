import { format } from 'date-fns'
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'
import tzLookup from 'tz-lookup'

export function signalTimeZone(location: {
  latitude?: number | null
  longitude?: number | null
  locationIdentifier?: string | null
}): string {
  const { latitude, longitude, locationIdentifier } = location
  if (
    latitude == null ||
    longitude == null ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    throw new Error(
      `Valid coordinates are required for location ${locationIdentifier ?? ''}.`
    )
  }
  return tzLookup(latitude, longitude)
}

export function localDayStartUtc(date: Date, timeZone: string): Date {
  return fromZonedTime(`${format(date, 'yyyy-MM-dd')}T00:00:00`, timeZone)
}

export function localEventTimestamp(
  timestamp: string,
  timeZone: string
): string {
  // Event logs are stored in UTC; some APIs omit the UTC suffix.
  const utc = /(?:Z|[+-]\d\d:\d\d)$/i.test(timestamp)
    ? timestamp
    : `${timestamp}Z`
  const fraction = timestamp.match(/\.\d+/)?.[0] ?? ''
  return `${formatInTimeZone(utc, timeZone, "yyyy-MM-dd'T'HH:mm:ss")}${fraction}${formatInTimeZone(utc, timeZone, 'XXX')}`
}

export function utcEventMillis(timestamp: string): number {
  return Date.parse(
    /(?:Z|[+-]\d\d:\d\d)$/i.test(timestamp) ? timestamp : `${timestamp}Z`
  )
}

export function localizeExportData<
  T extends { start?: string; end?: string; data?: any[] | null },
>(data: T[], timeZone: string, start: Date, end: Date): T[] {
  const localize = (item: any) => {
    const copy = { ...item }
    for (const key of ['timestamp', 'start', 'end']) {
      if (typeof copy[key] === 'string')
        copy[key] = localEventTimestamp(copy[key], timeZone)
    }
    return copy
  }
  return data.map((block) => ({
    ...localize(block),
    data: (block.data ?? [])
      .filter((item) => {
        const timestamp = item.timestamp ?? item.start
        if (
          typeof timestamp !== 'string' ||
          Number.isNaN(utcEventMillis(timestamp))
        ) {
          throw new Error(
            'The export contains a record without a valid timestamp.'
          )
        }
        const instant = utcEventMillis(timestamp)
        return instant >= start.getTime() && instant < end.getTime()
      })
      .map(localize),
  }))
}
