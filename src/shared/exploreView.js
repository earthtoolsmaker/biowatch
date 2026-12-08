import { z } from 'zod'
import { DEFAULT_ANALYSIS_METRIC, COUNTING_VALUES, NORMALIZATION_VALUES } from './analysisMetric.js'
import { defaultTimeFilter } from './timeFilter.js'

const hourRange = z.strictObject({
  start: z.number().min(0).max(24),
  end: z.number().min(0).max(24)
})
const date = z.iso.datetime().nullable()

// A view is a versioned query/display configuration, never a result snapshot.
export const exploreConfigurationSchema = z.strictObject({
  version: z.literal(1),
  species: z.array(z.string().min(1)).nullable(), // null: initialize the ordinary workspace
  dateRange: z
    .tuple([date, date])
    .refine(
      ([start, end]) =>
        (start === null && end === null) || (start !== null && end !== null && start <= end)
    ),
  areaFilter: z
    .strictObject({
      north: z.number().min(-90).max(90),
      south: z.number().min(-90).max(90),
      east: z.number(),
      west: z.number()
    })
    .refine((area) => area.north >= area.south)
    .nullable(),
  timeFilter: z.strictObject({
    mode: z.enum(['clock', 'solar']),
    selection: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('chips'),
        keys: z.array(z.enum(['night', 'dawn', 'day', 'dusk']))
      }),
      z.strictObject({ kind: z.literal('ranges'), ranges: z.array(hourRange) })
    ])
  }),
  sequenceGap: z.number().nonnegative().nullable(),
  metric: z.strictObject({
    counting: z.enum(COUNTING_VALUES),
    normalization: z.enum(NORMALIZATION_VALUES)
  }),
  mapClustering: z.boolean(),
  showMapMarkers: z.boolean(),
  showFilterCharts: z.boolean(),
  showThumbnailBboxes: z.boolean(),
  chartShape: z.enum(['polar', 'xy']),
  timelineChartType: z.enum(['line', 'bar']),
  viewMode: z.enum(['map', 'gallery', 'both']),
  railVisible: z.boolean(),
  railWidth: z.number().min(160).max(10000),
  mapShare: z.number().min(0).max(1),
  timeHeight: z.number().min(96).max(10000),
  mapLayer: z.enum(['Satellite', 'Street Map']),
  mapEncoding: z.enum(['pies', 'graduated', 'heatmap', 'hexbin', 'comparative']),
  comparativeMode: z.enum(['overlap', 'difference']),
  densityScale: z.enum(['warm', 'magma', 'viridis'])
})

export const savedViewConfigurationSchema = exploreConfigurationSchema.extend({
  species: z.array(z.string().min(1)).min(1)
})
export const viewNameSchema = z.string().trim().min(1).max(120)

export function defaultExploreConfiguration(sequenceGap, isWide) {
  return {
    version: 1,
    species: null,
    dateRange: [null, null],
    areaFilter: null,
    timeFilter: defaultTimeFilter(),
    sequenceGap,
    metric: { ...DEFAULT_ANALYSIS_METRIC },
    mapClustering: true,
    showMapMarkers: true,
    showFilterCharts: false,
    showThumbnailBboxes: false,
    chartShape: 'polar',
    timelineChartType: 'line',
    viewMode: isWide ? 'both' : 'map',
    railVisible: isWide,
    railWidth: 280,
    mapShare: 0.5,
    timeHeight: 240,
    mapLayer: 'Satellite',
    mapEncoding: 'pies',
    comparativeMode: 'overlap',
    densityScale: 'warm'
  }
}

export function configurationsEqual(left, right) {
  return (
    JSON.stringify(exploreConfigurationSchema.parse(left)) ===
    JSON.stringify(exploreConfigurationSchema.parse(right))
  )
}
