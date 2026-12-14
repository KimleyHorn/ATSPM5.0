import type { GridApiCommunity } from '@mui/x-data-grid'
import { render } from '@testing-library/react'
import DetectorsInfo from './detectorsInfo'

let mockGridApi: GridApiCommunity

jest.mock('@/api/config', () => ({
  useGetDetectionType: () => ({ data: { value: [] } }),
  useGetLocationType: () => ({ data: { value: [] } }),
}))

jest.mock('../editDetector/DetectionTypesCell', () => ({
  __esModule: true,
  default: () => null,
}))

// Keep the real grid and CSV exporter; expose its API to read the download text.
jest.mock('@mui/x-data-grid', () => {
  const actual = jest.requireActual('@mui/x-data-grid')
  const React = jest.requireActual('react')
  return {
    ...actual,
    DataGrid: (props: any) => {
      const apiRef = actual.useGridApiRef()
      React.useEffect(() => {
        mockGridApi = apiRef.current
      })
      return React.createElement(actual.DataGrid, { ...props, apiRef })
    },
  }
})

describe('detector configuration CSV export', () => {
  it.each([
    [
      'one type',
      [{ description: 'Stop Bar Presence', abbreviation: 'SBP' }],
      'Stop Bar Presence',
    ],
    [
      'multiple types',
      [
        { description: 'Stop Bar Presence', abbreviation: 'SBP' },
        { description: 'Advanced Count', abbreviation: 'AC' },
      ],
      'Stop Bar Presence; Advanced Count',
    ],
    ['no types', [], ''],
    ['missing types', undefined, ''],
    ['null types', null, ''],
    ['missing description', [{ abbreviation: 'SBP' }], 'SBP'],
    ['blank description', [{ description: '  ', abbreviation: 'AC' }], 'AC'],
    [
      'CSV punctuation',
      [{ description: 'Count, "advanced"', abbreviation: 'AC' }],
      '"Count, ""advanced"""',
    ],
  ])('exports %s as readable text', (_label, detectionTypes, expected) => {
    render(
      <DetectorsInfo
        location={
          {
            approaches: [
              { detectors: [{ id: 1, detectorChannel: 1, detectionTypes }] },
            ],
          } as any
        }
      />
    )

    const csv = mockGridApi.getDataAsCsv({ fields: ['detectionTypes'] })
    expect(csv).toBe(`Detection Types\r\n${expected}`.trim())
    expect(csv).not.toContain('[object Object]')
  })
})
