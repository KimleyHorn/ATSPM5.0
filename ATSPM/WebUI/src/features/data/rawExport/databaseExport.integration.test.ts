/** @jest-environment node */
import { formatData } from '@/features/data/utils'
import { writeFileSync } from 'fs'
import { join } from 'path'
import {
  localDayStartUtc,
  localizeExportData,
  signalTimeZone,
} from './localTime'

const endpoint = process.env.ATSPM_TEST_DATA_URL
const token = process.env.ATSPM_TEST_TOKEN
const outputDir = process.env.ATSPM_TEST_OUTPUT_DIR
const integration = endpoint && token && outputDir ? describe : describe.skip

integration('SQL Server data export', () => {
  it.each([
    [
      'TZTEST001',
      33.15,
      -96.83,
      2,
      8,
      [
        '2026-03-08T00:00:00-06:00',
        '2026-03-08T01:00:00-06:00',
        '2026-03-08T03:30:00-05:00',
        '2026-03-08T23:59:59-05:00',
      ],
    ],
    [
      'TZTEST001',
      33.15,
      -96.83,
      10,
      1,
      [
        '2026-11-01T01:30:00-05:00',
        '2026-11-01T01:30:00-06:00',
        '2026-11-01T02:30:00-06:00',
      ],
    ],
    [
      'TZTEST002',
      40.76,
      -111.89,
      10,
      1,
      [
        '2026-11-01T00:30:00-06:00',
        '2026-11-01T01:30:00-06:00',
        '2026-11-01T01:30:00-07:00',
      ],
    ],
  ])(
    '%s exports the expected local day',
    async (id, latitude, longitude, month, day, expected) => {
      const zone = signalTimeZone({ latitude, longitude })
      const start = localDayStartUtc(new Date(2026, month, day), zone)
      const end = localDayStartUtc(new Date(2026, month, day + 1), zone)
      const url = new URL(
        `/api/v1/EventLog/GetData/${id}/IndianaEvent`,
        endpoint
      )
      url.searchParams.set('start', start.toISOString().replace('Z', ''))
      url.searchParams.set('end', end.toISOString().replace('Z', ''))
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) throw new Error(`Data API returned ${response.status}`)
      const blocks = localizeExportData(await response.json(), zone, start, end)
      const rows = blocks.flatMap((block: any) => block.data)
      expect(rows.map((row: any) => row.timestamp).sort()).toEqual(
        [...expected].sort()
      )
      const csv = formatData(blocks, 'text/csv') as string
      const json = formatData(blocks, 'application/json') as string
      expect(JSON.parse(json).flatMap((block: any) => block.data)).toHaveLength(
        expected.length
      )
      for (const timestamp of expected)
        expect(csv).toContain(timestamp.replace('T', ' '))
      const filename = `${id}-2026-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      writeFileSync(join(outputDir!, `${filename}.csv`), csv)
      writeFileSync(join(outputDir!, `${filename}.json`), json)
    },
    30000
  )
})
