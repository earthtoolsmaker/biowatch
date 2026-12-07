import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultExploreConfiguration,
  exploreConfigurationSchema,
  savedViewConfigurationSchema,
  viewNameSchema
} from '../../src/shared/exploreView.js'

const configuration = (overrides = {}) => ({
  ...defaultExploreConfiguration(null, true),
  species: ['Vulpes vulpes', 'Canis lupus'],
  ...overrides
})

test('workspace initialization is valid but a saved view requires explicit species identities', () => {
  const workspace = defaultExploreConfiguration(null, true)
  assert.equal(exploreConfigurationSchema.safeParse(workspace).success, true)
  assert.equal(savedViewConfigurationSchema.safeParse(workspace).success, false)
  assert.equal(
    savedViewConfigurationSchema.safeParse(configuration({ species: [] })).success,
    false
  )
  assert.equal(
    savedViewConfigurationSchema.safeParse(configuration({ species: [''] })).success,
    false
  )
  assert.equal(
    savedViewConfigurationSchema.safeParse(configuration({ species: ['Absent species'] })).success,
    true
  )
})

test('all supported settings survive JSON serialization without derived result data', () => {
  const input = configuration({
    dateRange: ['2024-06-01T00:00:00.000Z', '2024-06-30T23:59:59.000Z'],
    areaFilter: { north: 60, south: 40, east: 190, west: 170 },
    timeFilter: { mode: 'clock', selection: { kind: 'ranges', ranges: [{ start: 22, end: 5 }] } },
    sequenceGap: 300,
    metric: { counting: 'observations', normalization: 'RAI100' },
    mapClustering: false,
    showMapMarkers: false,
    showFilterCharts: true,
    showThumbnailBboxes: true,
    chartShape: 'xy',
    timelineChartType: 'bar',
    viewMode: 'gallery',
    railVisible: false,
    railWidth: 320,
    mapShare: 0.6,
    timeHeight: 280,
    mapLayer: 'Street Map',
    mapEncoding: 'comparative',
    comparativeMode: 'difference',
    densityScale: 'viridis'
  })
  assert.deepEqual(savedViewConfigurationSchema.parse(JSON.parse(JSON.stringify(input))), input)
  assert.equal(savedViewConfigurationSchema.parse(configuration()).areaFilter, null)
  assert.deepEqual(savedViewConfigurationSchema.parse(configuration()).dateRange, [null, null])
})

for (const sequenceGap of [null, 0, 10, 7200]) {
  test(`preserves the explicit sequence-grouping value ${sequenceGap}`, () => {
    assert.equal(
      savedViewConfigurationSchema.parse(configuration({ sequenceGap })).sequenceGap,
      sequenceGap
    )
  })
}

for (const selection of [
  { kind: 'chips', keys: [] },
  { kind: 'chips', keys: ['dawn', 'dusk'] },
  { kind: 'ranges', ranges: [] },
  {
    kind: 'ranges',
    ranges: [
      { start: 5, end: 7 },
      { start: 18, end: 20 }
    ]
  }
]) {
  test(`preserves hour selection ${JSON.stringify(selection)} with its time basis`, () => {
    for (const mode of ['clock', 'solar']) {
      const timeFilter = { mode, selection }
      assert.deepEqual(
        savedViewConfigurationSchema.parse(configuration({ timeFilter })).timeFilter,
        timeFilter
      )
    }
  })
}

const invalidConfigurations = [
  ['missing configuration version', { version: undefined }],
  ['unsupported configuration version', { version: 2 }],
  ['partially specified dates', { dateRange: ['2024-06-01T00:00:00.000Z', null] }],
  ['reversed dates', { dateRange: ['2024-07-01T00:00:00.000Z', '2024-06-01T00:00:00.000Z'] }],
  ['invalid dates', { dateRange: ['not-a-date', 'not-a-date'] }],
  ['inverted area latitude', { areaFilter: { north: 40, south: 50, east: 3, west: 1 } }],
  ['out-of-range latitude', { areaFilter: { north: 100, south: 40, east: 3, west: 1 } }],
  ['nonfinite area coordinates', { areaFilter: { north: 50, south: 40, east: Infinity, west: 1 } }],
  ['negative sequence gap', { sequenceGap: -1 }],
  ['nonfinite sequence gap', { sequenceGap: NaN }],
  ['invalid metric', { metric: { counting: 'other', normalization: 'none' } }],
  ['invalid time basis', { timeFilter: { mode: 'UTC', selection: { kind: 'chips', keys: [] } } }],
  [
    'unknown period',
    { timeFilter: { mode: 'solar', selection: { kind: 'chips', keys: ['noon'] } } }
  ],
  [
    'out-of-range hour',
    {
      timeFilter: { mode: 'clock', selection: { kind: 'ranges', ranges: [{ start: -1, end: 25 }] } }
    }
  ],
  ['unknown layout', { viewMode: 'table' }],
  ['invalid split proportions', { mapShare: 1.1 }],
  ['undersized species rail', { railWidth: 10 }],
  ['unknown map layer', { mapLayer: 'Other map' }],
  ['unknown encoding', { mapEncoding: 'other' }],
  ['unknown density scale', { densityScale: 'other' }],
  ['result snapshots', { results: [{ count: 10 }] }],
  ['media snapshots', { media: [{ mediaID: 'one' }] }],
  ['saved counts', { counts: { 'Vulpes vulpes': 10 } }],
  ['incidental viewport bounds', { mapBounds: { north: 50, south: 40, east: 3, west: 1 } }],
  ['incidental viewport zoom', { mapZoom: 12 }]
]
for (const [label, overrides] of invalidConfigurations) {
  test(`rejects ${label} at the persistence boundary`, () => {
    assert.equal(savedViewConfigurationSchema.safeParse(configuration(overrides)).success, false)
  })
}

test('validates names, trims whitespace and accepts meaningful Unicode names', () => {
  assert.equal(viewNameSchema.parse('  Renards 🦊  '), 'Renards 🦊')
  assert.equal(viewNameSchema.parse('x'.repeat(120)).length, 120)
  for (const invalid of ['', '   ', 'x'.repeat(121), null, 42]) {
    assert.equal(viewNameSchema.safeParse(invalid).success, false)
  }
})
