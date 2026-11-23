import * as htmlToImage from 'html-to-image'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.heat'
import { hexbin as d3Hexbin } from 'd3-hexbin'
import { MapPin, Maximize2 } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  LayersControl,
  MapContainer,
  Marker,
  Rectangle,
  TileLayer,
  useMap,
  useMapEvents
} from 'react-leaflet'
import MarkerClusterGroup from 'react-leaflet-cluster'
import { useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import ExploreMapContextMenu from './ui/ExploreMapContextMenu'
import DailyActivityPanel from './ui/DailyActivityPanel'
import { arcToRanges, chipsToRanges, mergeChipRanges } from './utils/dayPeriods'
import HideLeafletAttribution from './ui/HideLeafletAttribution'
import MarkerHoverCard from './ui/MarkerHoverCard'
import PlaceholderMap from './ui/PlaceholderMap'
import { SequenceGapSlider } from './ui/SequenceGapSlider'
import MapEncodingToggle from './ui/MapEncodingToggle'
import MapDensityLegend from './ui/MapDensityLegend'
import ComparativeMapLayer from './ui/ComparativeMapLayer'
import { resolveComparativeMode, resolveMapEncoding } from './utils/comparativeDensity'
import {
  DEFAULT_DENSITY_SCALE,
  getDensityScale,
  interpolateScale,
  scaleToHeatGradient
} from './utils/densityScales'
import ThumbnailBboxToggle from './ui/ThumbnailBboxToggle'
import ExploreLayoutPreview from './ui/ExploreLayoutPreview'
import ExploreResizeHandle from './ui/ExploreResizeHandle'
import ExploreFilters from './ui/ExploreFilters'
import AreaFilterControl from './ui/AreaFilterControl'
import Gallery from './media/Gallery'
import { useIsLgUp } from './hooks/useIsLgUp'
import { clampViewMode, initialViewMode } from './utils/viewLayout'
import SpeciesDistribution from './ui/speciesDistribution'
import TimelineChart from './ui/timeseries'
import TimelineExpandedModal from './ui/TimelineExpandedModal'
import { useImportStatus } from './hooks/import'
import { buildScientificToCommonMap, getMapDisplayName } from './utils/commonNames'
import { formatScientificName } from './utils/scientificName'
import { getTopNonHumanSpecies } from './utils/speciesUtils'
import { useSequenceGap } from './hooks/useSequenceGap'
import { useShowFilterCharts } from './hooks/useShowFilterCharts'
import { useDateRange } from './hooks/useDateRange'
import { useAreaFilter } from './hooks/useAreaFilter'
import { useTimeFilter } from './hooks/useTimeFilter'
import { useExploreMetric } from './hooks/useExploreMetric'
import AnalysisMetricToggle from './ui/AnalysisMetricToggle'
import TimeModeToggle from './ui/TimeModeToggle'
import ChartShapeToggle from './ui/chartShapeToggle'
import { ViewSettings, SettingsSection, SettingsField } from './ui/ViewSettings'
import { aggregateAnalysisLocations } from './utils/analysisMetric'
import { NORMALIZATION_RAI_100 } from '../../shared/analysisMetric.js'

// Inject the keyframes used by the skeleton markers once per page load.
// Guarded by an id check so HMR / multiple SpeciesMap mounts don't re-append
// the same <style> block.
const skeletonMarkerStyles = `
  @keyframes explore-skeleton-pulse {
    0%   { opacity: 0.55; }
    50%  { opacity: 1; }
    100% { opacity: 0.55; }
  }
  .explore-skeleton-marker, .explore-skeleton-cluster {
    animation: explore-skeleton-pulse 1.6s ease-in-out infinite;
  }
`
if (typeof document !== 'undefined' && !document.getElementById('explore-skeleton-styles')) {
  const style = document.createElement('style')
  style.id = 'explore-skeleton-styles'
  style.textContent = skeletonMarkerStyles
  document.head.appendChild(style)
}

// Component to handle map layer change events for persistence
function LayerChangeHandler({ onLayerChange }) {
  const map = useMap()
  useEffect(() => {
    const handleBaseLayerChange = (e) => {
      onLayerChange(e.name)
    }
    map.on('baselayerchange', handleBaseLayerChange)
    return () => map.off('baselayerchange', handleBaseLayerChange)
  }, [map, onLayerChange])
  return null
}

// Bridges Leaflet's right-click event to React state in the parent
// SpeciesMap, and keeps a ref to the map instance so the export handler
// can read it after the menu has closed (which would otherwise drop the
// reference if it were stored alongside the menu position).
function MapContextMenuController({ onContextMenu, mapRef }) {
  const map = useMapEvents({
    contextmenu(e) {
      e.originalEvent.preventDefault()
      onContextMenu({
        x: e.originalEvent.clientX,
        y: e.originalEvent.clientY
      })
    }
  })
  useEffect(() => {
    mapRef.current = map
    return () => {
      if (mapRef.current === map) mapRef.current = null
    }
  }, [map, mapRef])
  return null
}

// Keeps a child mounted through its fade-out so it can cross-fade on hide.
// `mounted` stays true for `duration` ms after `show` flips false; `visible`
// drives the opacity class (false on the frame before unmount, and false for
// one frame after mount so the enter transition runs from opacity-0).
function useFadePresence(show, duration = 200) {
  const [mounted, setMounted] = useState(show)
  const [visible, setVisible] = useState(show)
  useEffect(() => {
    if (show) {
      setMounted(true)
      const raf = requestAnimationFrame(() => setVisible(true))
      return () => cancelAnimationFrame(raf)
    }
    setVisible(false)
    const timer = setTimeout(() => setMounted(false), duration)
    return () => clearTimeout(timer)
  }, [show, duration])
  return { mounted, visible }
}

// Aggregate raw numerator + effort, then derive displayed values. RAI values
// themselves are never summed or averaged across markers.
function aggregateClusterAnalysis(markers, selectedSpecies, metric) {
  return aggregateAnalysisLocations(
    markers.map((marker) => marker.options.analysisLocation).filter(Boolean),
    selectedSpecies,
    metric
  )
}

// Scale each species' series to its own peak so every curve reaches the top of
// the shared axis — each species reads as if it were the only one selected,
// instead of being flattened by a more abundant one. `rows` are objects keyed
// by scientificName (daily-activity hours or weekly timeseries); each species'
// values are divided by that species' max across the rows. Used by both the
// daytime activity charts and the timeline chart on the Explore tab.
function normalizePerSpeciesToPeak(rows, selectedSpecies) {
  if (!rows?.length) return rows
  const maxBySpecies = {}
  for (const { scientificName } of selectedSpecies) {
    let max = 0
    for (const row of rows) {
      const v = row[scientificName]
      if (typeof v === 'number' && v > max) max = v
    }
    maxBySpecies[scientificName] = max
  }
  return rows.map((row) => {
    const out = { ...row }
    for (const { scientificName } of selectedSpecies) {
      const max = maxBySpecies[scientificName]
      const v = row[scientificName]
      if (typeof v === 'number' && max > 0) out[scientificName] = v / max
    }
    return out
  })
}

// Distance (px) the card is pushed off the marker so it sits BESIDE the pie
// rather than over it. The pie scales up to ~60px wide; 36px clears the largest
// one with a small gap.
const HOVERCARD_GAP = 36

// Single React-controlled overlay that renders the species composition hover
// card beside the hovered marker/cluster. Replaces Leaflet's native tooltip so
// the card can pop in and fade out (Leaflet destroys tooltip DOM instantly on
// mouse-out). One overlay total → only ever one card on screen, no matter how
// fast the pointer crosses markers.
//
// `hover` is { analysis, lat, lng } while a marker/cluster is hovered, else null.
// We keep rendering the last hover through the fade-out (useFadePresence keeps
// it mounted past the null) and recompute the on-screen position on every map
// move/zoom so the card tracks its marker.
function HoverCardOverlay({ hover, selectedSpecies, palette, scientificToCommon, metric }) {
  const map = useMap()
  const { mounted, visible } = useFadePresence(!!hover, 200)

  // Retain the last non-null hover so content/position survive the fade-out.
  const [shown, setShown] = useState(hover)
  useEffect(() => {
    if (hover) setShown(hover)
  }, [hover])

  // On-screen anchor: the marker's pixel position plus which side to sit on
  // (mirrors the old `direction: 'auto'` — left of markers past map center,
  // right otherwise). Recomputed whenever the map moves under the card.
  const [anchor, setAnchor] = useState(null)
  useEffect(() => {
    if (!shown) return
    const update = () => {
      const point = map.latLngToContainerPoint([shown.lat, shown.lng])
      const side = point.x > map.getSize().x / 2 ? 'left' : 'right'
      setAnchor({ x: point.x, y: point.y, side })
    }
    update()
    map.on('move zoom viewreset', update)
    return () => map.off('move zoom viewreset', update)
  }, [shown, map])

  // Place the card at measured, rounded INTEGER coordinates — no `translate(…,
  // -50%)`. A percentage translate lands the card (and its text) on half-pixels
  // whenever the card height is odd, and Chromium renders text on a fractionally
  // positioned / transformed layer with grayscale AA, which looks blurry. Integer
  // top/left keeps the text crisp. We measure after layout, so the very first
  // frame (still opacity 0 mid-pop) parks off-screen until the size is known.
  const cardRef = useRef(null)
  const [pos, setPos] = useState(null)
  useLayoutEffect(() => {
    if (!anchor || !cardRef.current) return
    const w = cardRef.current.offsetWidth
    const h = cardRef.current.offsetHeight
    const onRight = anchor.side === 'right'
    const left = onRight ? anchor.x + HOVERCARD_GAP : anchor.x - HOVERCARD_GAP - w
    setPos({ left: Math.round(left), top: Math.round(anchor.y - h / 2), onRight })
  }, [anchor, shown])

  if (!mounted || !shown) return null

  const onRight = pos ? pos.onRight : anchor?.side !== 'left'
  return createPortal(
    <div
      style={{
        position: 'absolute',
        left: pos ? pos.left : -9999,
        top: pos ? pos.top : 0,
        zIndex: 1200,
        pointerEvents: 'none'
      }}
    >
      <div
        ref={cardRef}
        className={`species-hovercard${visible ? ' species-hovercard--visible' : ''}`}
        style={{ transformOrigin: onRight ? 'left center' : 'right center' }}
      >
        <MarkerHoverCard
          analysis={shown.analysis}
          selectedSpecies={selectedSpecies}
          palette={palette}
          scientificToCommon={scientificToCommon}
          metric={metric}
        />
      </div>
    </div>,
    map.getContainer()
  )
}

// Calls Leaflet's invalidateSize() whenever the map container is resized —
// e.g. when the species rail collapses and the map pane widens, or the view
// toggle changes the pane size. Without this, Leaflet keeps its old viewport
// dimensions and never requests tiles for the newly-exposed area.
function MapResizeHandler() {
  const map = useMap()
  useEffect(() => {
    const container = map.getContainer()
    // Coalesce bursts (e.g. the 300ms rail/pane transitions fire the observer
    // every frame) into a single invalidateSize per animation frame.
    let raf = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => map.invalidateSize())
    })
    observer.observe(container)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [map])
  return null
}

const slugifyForFilename = (s) =>
  (s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// Markers whose deployment falls outside the active area filter are kept on the
// map (so the user can still see where to widen the selection) but visually
// de-emphasized to OUTSIDE_OPACITY. With no filter, everything is fully opaque.
const OUTSIDE_OPACITY = 0.35
const isInsideArea = (lat, lng, area) => {
  if (!area) return true
  const { north, south, east, west } = area
  if ([north, south, east, west].some((v) => typeof v !== 'number' || Number.isNaN(v))) return true
  if (west > east) return true // antimeridian box: don't de-emphasize (matches buildBboxClause no-op)
  return lat >= south && lat <= north && lng >= west && lng <= east
}

// SpeciesMap component.
//
// Renders the leaflet map in two progressive modes so the user sees something
// at deployment locations as fast as possible:
//   1. `heatmapData` null (still loading in the worker) → uniform gray dots
//      clustered at the deployment coordinates. The map mounts with bounds
//      derived from `deploymentLocations`, which comes from the lightweight
//      getDeploymentLocations query (shared cache with Overview/Deployments,
//      ~ms). On gmu8_leuven this paints in ~50ms instead of waiting ~8s
//      for the heavy sequence-aware SQL.
//   2. `heatmapData` present → swap the MarkerClusterGroup contents to the
//      pie-chart markers. The MapContainer and LayersControl stay mounted,
//      so the user's zoom/pan/layer selection survive the swap.
//
// The cluster group's `key` is still `geoKey` so filter changes rebuild the
// clustering (same as before), plus an extra 'pies'/'dots' suffix so the
// initial dots → pies transition forces a fresh cluster layer rather than
// trying to reconcile pie icons onto gray markers.
// Imperatively manages a leaflet.heat layer for the 'heatmap' encoding. Points
// are [lat, lng, intensity] where intensity is the combined observation count
// across selected species; `max` normalizes the gradient and `gradient` is the
// active color scale ({ position: color }). When an `areaFilter` is set,
// out-of-area points contribute at reduced intensity so the glow fades outside
// the filter — the continuous-surface analog of the dimmed markers. Returns no
// DOM — the layer is added/removed directly on the Leaflet map.
function HeatmapLayer({ points, max, gradient, areaFilter, metric }) {
  const map = useMap()
  useEffect(() => {
    if (!points.length) return undefined
    const layer = L.heatLayer([], {
      radius: 28,
      blur: 20,
      max,
      maxZoom: 12,
      minOpacity: 0.45,
      gradient
    })

    const redraw = () => {
      let aggregated = points
      if (metric.normalization === NORMALIZATION_RAI_100) {
        // leaflet.heat adds nearby intensities. Bin nearby sites first and
        // recompute each rate from summed numerator + effort so child RAI
        // values are never directly summed or averaged.
        const bins = new Map()
        for (const point of points) {
          const projected = map.latLngToContainerPoint([point[0], point[1]])
          const key = `${Math.floor(projected.x / 28)},${Math.floor(projected.y / 28)}`
          const bin = bins.get(key) || { lat: 0, lng: 0, sites: 0, raw: 0, effortDays: 0 }
          bin.lat += point[0]
          bin.lng += point[1]
          bin.sites += 1
          bin.raw += point[3]
          bin.effortDays += point[4]
          bins.set(key, bin)
        }
        aggregated = [...bins.values()].map((bin) => [
          bin.lat / bin.sites,
          bin.lng / bin.sites,
          bin.effortDays > 0 ? (100 * bin.raw) / bin.effortDays : 0
        ])
      }
      const data = aggregated.map((point) => [
        point[0],
        point[1],
        point[2] * (isInsideArea(point[0], point[1], areaFilter) ? 1 : OUTSIDE_OPACITY)
      ])
      layer.options.max =
        metric.normalization === NORMALIZATION_RAI_100
          ? aggregated.reduce((largest, point) => Math.max(largest, point[2]), 0) || 1
          : max
      layer.setLatLngs(data)
      layer.redraw()
    }

    layer.addTo(map)
    redraw()
    map.on('moveend zoomend', redraw)
    return () => {
      map.off('moveend zoomend', redraw)
      map.removeLayer(layer)
    }
  }, [map, points, max, gradient, areaFilter, metric])
  return null
}

// Hex-bin overlay for the 'hexbin' encoding. Projects each site to screen
// space, bins them into a hex grid (d3-hexbin), and fills each hex by its
// summed intensity (combined across selected species), normalized to the
// busiest hex at the current zoom. Drawn as an SVG in Leaflet's overlay pane
// and redrawn on pan/zoom. Non-interactive — purely a density surface. `stops`
// is the active color scale's hex list; when an `areaFilter` is set, hexes
// whose center falls outside it are dimmed (lower fill-opacity), matching the
// de-emphasis used for out-of-area markers.
function HexbinLayer({ points, stops, areaFilter, metric }) {
  const map = useMap()
  useEffect(() => {
    const svgNS = 'http://www.w3.org/2000/svg'
    const pane = map.getPanes().overlayPane
    const svg = document.createElementNS(svgNS, 'svg')
    svg.setAttribute('class', 'leaflet-zoom-hide')
    svg.style.position = 'absolute'
    svg.style.pointerEvents = 'none'
    const g = document.createElementNS(svgNS, 'g')
    svg.appendChild(g)
    pane.appendChild(svg)

    const RADIUS = 24
    const hb = d3Hexbin()
      .radius(RADIUS)
      .x((d) => d.x)
      .y((d) => d.y)
    const hexPath = hb.hexagon()

    const redraw = () => {
      while (g.firstChild) g.removeChild(g.firstChild)
      if (!points.length) return

      const proj = points.map((p) => {
        const pt = map.latLngToLayerPoint(L.latLng(p[0], p[1]))
        return { x: pt.x, y: pt.y, v: p[2], raw: p[3], effortDays: p[4] }
      })

      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const d of proj) {
        if (d.x < minX) minX = d.x
        if (d.y < minY) minY = d.y
        if (d.x > maxX) maxX = d.x
        if (d.y > maxY) maxY = d.y
      }
      const pad = RADIUS * 2
      minX -= pad
      minY -= pad
      maxX += pad
      maxY += pad

      svg.setAttribute('width', maxX - minX)
      svg.setAttribute('height', maxY - minY)
      svg.style.left = `${minX}px`
      svg.style.top = `${minY}px`
      g.setAttribute('transform', `translate(${-minX},${-minY})`)

      const bins = hb(proj)
      let localMax = 0
      const sums = bins.map((bin) => {
        const s =
          metric.normalization === NORMALIZATION_RAI_100
            ? (() => {
                const raw = bin.reduce((sum, point) => sum + point.raw, 0)
                const effortDays = bin.reduce((sum, point) => sum + point.effortDays, 0)
                return effortDays > 0 ? (100 * raw) / effortDays : 0
              })()
            : bin.reduce((sum, point) => sum + point.v, 0)
        if (s > localMax) localMax = s
        return s
      })

      bins.forEach((bin, i) => {
        // Dim hexes centered outside the area filter (centroid is in layer-point
        // space, so convert back to lat/lng to test).
        const inside =
          !areaFilter ||
          (() => {
            const ll = map.layerPointToLatLng(L.point(bin.x, bin.y))
            return isInsideArea(ll.lat, ll.lng, areaFilter)
          })()
        const path = document.createElementNS(svgNS, 'path')
        path.setAttribute('d', hexPath)
        path.setAttribute('transform', `translate(${bin.x},${bin.y})`)
        path.setAttribute('fill', interpolateScale(stops, localMax ? sums[i] / localMax : 0))
        path.setAttribute('fill-opacity', inside ? '0.8' : String(0.8 * OUTSIDE_OPACITY))
        path.setAttribute('stroke', 'rgba(255,255,255,0.3)')
        path.setAttribute('stroke-width', '1')
        g.appendChild(path)
      })
    }

    redraw()
    map.on('moveend zoomend viewreset', redraw)
    return () => {
      map.off('moveend zoomend viewreset', redraw)
      svg.remove() // no-op if the pane was already torn down (vs pane.removeChild, which throws)
    }
  }, [map, points, stops, areaFilter, metric])
  return null
}

const SpeciesMap = ({
  deploymentLocations,
  heatmapData,
  selectedSpecies,
  palette,
  geoKey,
  studyId,
  studyName,
  scientificToCommon,
  areaFilter,
  onApplyAreaFilter,
  mapRef,
  metric
}) => {
  // Persist map layer selection per study
  const mapLayerKey = `mapLayer:${studyId}`
  const [selectedLayer, setSelectedLayer] = useState(() => {
    const saved = localStorage.getItem(mapLayerKey)
    return saved || 'Satellite'
  })

  useEffect(() => {
    localStorage.setItem(mapLayerKey, selectedLayer)
  }, [selectedLayer, mapLayerKey])

  // How the distribution is drawn: 'pies' (composition), 'graduated'
  // (abundance), 'heatmap' (density), 'hexbin' (hex grid), or 'comparative'. Persisted per study
  // like the layer; an unknown/stale saved value falls back to 'pies'.
  const mapEncodingKey = `mapEncoding:${studyId}`
  const [mapEncoding, setMapEncoding] = useState(() => {
    const saved = localStorage.getItem(mapEncodingKey)
    return ['graduated', 'heatmap', 'hexbin', 'comparative'].includes(saved) ? saved : 'pies'
  })
  useEffect(() => {
    localStorage.setItem(mapEncodingKey, mapEncoding)
  }, [mapEncoding, mapEncodingKey])

  // With a single species a pie is just a solid circle — identical to the
  // Abundance disc — so Composition is redundant. Hide it (see MapEncodingToggle)
  // and fall back to Abundance for rendering, without overwriting the stored
  // preference so Composition returns once a second species is selected.
  const singleSpecies = selectedSpecies.length <= 1
  const effectiveEncoding = resolveMapEncoding(mapEncoding, selectedSpecies.length)
  const [comparativeMode, setComparativeMode] = useState('overlap')
  const effectiveComparativeMode = resolveComparativeMode(comparativeMode, selectedSpecies.length)
  const comparativeSpecies = useMemo(
    () =>
      selectedSpecies.map((species, index) => ({
        scientificName: species.scientificName,
        label:
          getMapDisplayName(species.scientificName, scientificToCommon) ||
          formatScientificName(species.scientificName),
        color: palette[index % palette.length]
      })),
    [selectedSpecies, palette, scientificToCommon]
  )
  const isMarkerEncoding = effectiveEncoding === 'pies' || effectiveEncoding === 'graduated'
  const isDensityEncoding = effectiveEncoding === 'heatmap' || effectiveEncoding === 'hexbin'

  // Color scale for the density encodings, persisted per study. Lets the user
  // pick a ramp that stays legible over the basemap (e.g. Magma over forest).
  const densityScaleKey = `densityScale:${studyId}`
  const [densityScale, setDensityScale] = useState(
    () =>
      // Normalize through getDensityScale so a stale key (e.g. a scale removed in
      // a later release) resolves to a real one instead of leaving no swatch active.
      getDensityScale(localStorage.getItem(densityScaleKey) || DEFAULT_DENSITY_SCALE).key
  )
  useEffect(() => {
    localStorage.setItem(densityScaleKey, densityScale)
  }, [densityScale, densityScaleKey])
  const densityStops = getDensityScale(densityScale).stops
  const heatGradient = useMemo(() => scaleToHeatGradient(densityStops), [densityStops])

  // Right-click context menu for "Save map as PNG…"
  const [contextMenu, setContextMenu] = useState(null)

  const handleSavePng = useCallback(async () => {
    const map = mapRef.current
    if (!map) return
    const container = map.getContainer()
    const slug = slugifyForFilename(studyName) || slugifyForFilename(studyId) || 'study'
    const date = new Date().toISOString().slice(0, 10)
    const defaultFilename = `explore-map-${slug}-${date}.png`
    toast.loading('Preparing map image…', { id: 'explore-map-export' })
    try {
      const dataUrl = await htmlToImage.toPng(container, {
        pixelRatio: 2,
        // skipFonts avoids html-to-image fetching @import url(fonts.googleapis.com)
        // through CSP `connect-src` — fonts in the export fall back to system UI fonts,
        // which is fine for the tile labels and our own legend text.
        skipFonts: true,
        // Strip Leaflet's UI controls from the export. Attribution stays
        // (legal requirement for OSM/Esri).
        filter: (node) => {
          const cl = node.classList
          if (!cl) return true
          if (cl.contains('leaflet-control-zoom')) return false
          if (cl.contains('leaflet-control-layers')) return false
          return true
        }
      })
      const result = await window.api.exportExploreMapPng({ dataUrl, defaultFilename })
      if (result?.cancelled) {
        toast.dismiss('explore-map-export')
      } else if (result?.success) {
        toast.success('Map saved', {
          id: 'explore-map-export',
          description: result.filePath
        })
      } else {
        toast.error('Export failed', {
          id: 'explore-map-export',
          description: result?.error || 'Unknown error'
        })
      }
    } catch (error) {
      toast.error('Export failed', {
        id: 'explore-map-export',
        description: error.message
      })
    }
  }, [studyId, studyName, mapRef])
  // Builds the 'composition' marker: a Leaflet icon (SVG → base64 data URL)
  // whose slices are each selected species' share of `counts` (a
  // { scientificName: count } map for one location, or the combined counts of a
  // cluster). A single species renders as a solid disc. Diameter is √-scaled by
  // the total count and clamped to [22, 60]px; `opacity` < 1 fades the whole
  // marker (used to de-emphasize clusters outside the area filter).
  //
  // Memoized so re-renders (e.g. toggling the area filter) don't rebuild every
  // SVG — building + serializing + base64-encoding ~hundreds of icons per render
  // is what froze the UI thread.
  const createPieChartIcon = useCallback(
    (counts, opacity = 1) => {
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
      // Zero-count species must not count as "multiple species": a lone
      // non-zero slice would span 2π, and an SVG arc whose start and end
      // points coincide renders nothing (leaving the white background).
      const presentSpecies = Object.keys(counts).filter((species) => counts[species] > 0)
      // Min raised to 22px so low-count sites stay legible (they used to all
      // collapse onto a 10px floor). Still √-scaled and capped at 60px.
      const size = Math.min(60, Math.max(22, Math.sqrt(total) * 3))

      const createSVG = () => {
        // Create SVG for pie chart
        const svgNS = 'http://www.w3.org/2000/svg'
        const svg = document.createElementNS(svgNS, 'svg')
        svg.setAttribute('width', size)
        svg.setAttribute('height', size)
        svg.setAttribute('viewBox', `0 0 100 100`)
        if (opacity < 1) svg.setAttribute('opacity', String(opacity))

        // Add a circle background - only needed for multiple species
        if (presentSpecies.length > 1) {
          const circle = document.createElementNS(svgNS, 'circle')
          circle.setAttribute('cx', '50')
          circle.setAttribute('cy', '50')
          circle.setAttribute('r', '50')
          circle.setAttribute('fill', 'white')
          svg.appendChild(circle)
        }

        // Effort-only sites remain in the aggregation model and use a neutral
        // marker rather than disappearing from the map.
        if (total === 0) {
          const empty = document.createElementNS(svgNS, 'circle')
          empty.setAttribute('cx', '50')
          empty.setAttribute('cy', '50')
          empty.setAttribute('r', '48')
          empty.setAttribute('fill', '#9ca3af')
          svg.appendChild(empty)
        }

        // Draw pie slices
        let startAngle = 0
        const colors = selectedSpecies.map((_, i) => palette[i % palette.length])

        // Use the same radius for pie slices as for the circle
        const radius = 50

        // Special case for single species - draw a full circle
        if (total === 0) {
          // Neutral circle already drawn above.
        } else if (presentSpecies.length === 1) {
          const species = presentSpecies[0]
          const index = selectedSpecies.findIndex((s) => s.scientificName === species)
          const colorIndex = index >= 0 ? index : 0
          const color = colors[colorIndex]

          const circle = document.createElementNS(svgNS, 'circle')
          circle.setAttribute('cx', '50')
          circle.setAttribute('cy', '50')
          circle.setAttribute('r', '50')
          circle.setAttribute('fill', color)
          svg.appendChild(circle)
        } else {
          // Multiple species - draw pie slices
          Object.entries(counts).forEach(([species, count]) => {
            const index = selectedSpecies.findIndex((s) => s.scientificName === species)
            if (index < 0) return // Skip if species not in selectedSpecies

            const portion = count / total
            const endAngle = startAngle + portion * 2 * Math.PI
            const color = colors[index]

            const largeArcFlag = portion > 0.5 ? 1 : 0

            const x1 = 50 + radius * Math.sin(startAngle)
            const y1 = 50 - radius * Math.cos(startAngle)
            const x2 = 50 + radius * Math.sin(endAngle)
            const y2 = 50 - radius * Math.cos(endAngle)

            const pathData = [
              `M 50 50`,
              `L ${x1} ${y1}`,
              `A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2} ${y2}`,
              `Z`
            ].join(' ')

            const path = document.createElementNS(svgNS, 'path')
            path.setAttribute('d', pathData)
            path.setAttribute('fill', color)
            path.setAttribute('stroke', color) // Match stroke color to fill color
            path.setAttribute('stroke-width', '0.5') // Very thin stroke just to smooth edges
            svg.appendChild(path)

            startAngle = endAngle
          })
        }

        // Bright white outline ring around the whole disc — lifts the marker
        // off busy satellite imagery and unifies single/multi-species cases.
        const ring = document.createElementNS(svgNS, 'circle')
        ring.setAttribute('cx', '50')
        ring.setAttribute('cy', '50')
        ring.setAttribute('r', '48')
        ring.setAttribute('fill', 'none')
        ring.setAttribute('stroke', '#ffffff')
        ring.setAttribute('stroke-width', '2')
        svg.appendChild(ring)

        return svg
      }

      const svgElement = createSVG()
      const svgString = new XMLSerializer().serializeToString(svgElement)
      const dataUrl = `data:image/svg+xml;base64,${btoa(svgString)}`

      return L.icon({
        iconUrl: dataUrl,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2]
      })
    },
    [selectedSpecies, palette]
  )

  // Builds the 'abundance' marker: a single solid disc, √-scaled by the total of
  // `counts` (clamped to [14, 56]px) and colored by the dominant species (the
  // one with the most observations at that location). Same { scientificName:
  // count } input and `opacity` fade behavior as createPieChartIcon, so the two
  // are interchangeable as the cluster/marker icon builder. Magnitude reads
  // instantly across the map; the full species breakdown stays in the hover card.
  const createGraduatedIcon = useCallback(
    (counts, opacity = 1) => {
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
      const size = Math.min(56, Math.max(14, Math.sqrt(total) * 3))

      // Dominant species = the one with the highest selected metric value.
      let dominant = null
      let maxCount = -1
      Object.entries(counts).forEach(([species, count]) => {
        if (count > maxCount) {
          maxCount = count
          dominant = species
        }
      })
      const index = selectedSpecies.findIndex((s) => s.scientificName === dominant)
      const color = palette[(index >= 0 ? index : 0) % palette.length]

      const svgNS = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(svgNS, 'svg')
      svg.setAttribute('width', size)
      svg.setAttribute('height', size)
      svg.setAttribute('viewBox', '0 0 100 100')
      if (opacity < 1) svg.setAttribute('opacity', String(opacity))

      const circle = document.createElementNS(svgNS, 'circle')
      circle.setAttribute('cx', '50')
      circle.setAttribute('cy', '50')
      circle.setAttribute('r', '48')
      circle.setAttribute('fill', total === 0 ? '#9ca3af' : color)
      circle.setAttribute('stroke', '#ffffff')
      circle.setAttribute('stroke-width', '2')
      svg.appendChild(circle)

      const svgString = new XMLSerializer().serializeToString(svg)
      const dataUrl = `data:image/svg+xml;base64,${btoa(svgString)}`

      return L.icon({
        iconUrl: dataUrl,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2]
      })
    },
    [selectedSpecies, palette]
  )

  // Active icon builder for the marker encodings. Heatmap doesn't use markers.
  const markerIconFn = effectiveEncoding === 'graduated' ? createGraduatedIcon : createPieChartIcon

  // Hover card state for the composition overlay. `null` when nothing is
  // hovered. mouse-out schedules the close on a short timer so darting from one
  // marker to an adjacent one (or briefly across the gap) re-targets the same
  // card instead of flickering it closed; a new mouse-over cancels the timer.
  const [hoverCard, setHoverCard] = useState(null)
  const hoverCloseTimer = useRef(null)
  const showHoverCard = useCallback((analysis, lat, lng) => {
    clearTimeout(hoverCloseTimer.current)
    setHoverCard({ analysis, lat, lng })
  }, [])
  const hideHoverCard = useCallback(() => {
    clearTimeout(hoverCloseTimer.current)
    hoverCloseTimer.current = setTimeout(() => setHoverCard(null), 80)
  }, [])
  useEffect(() => () => clearTimeout(hoverCloseTimer.current), [])

  // Clicking a location is a shortcut for zooming in and pressing "Filter to
  // this area". Snap the view before reading its bounds so every chart gets the
  // destination area, not the old viewport or an intermediate animation frame.
  const focusLocation = useCallback(
    (e) => {
      const map = mapRef.current
      if (!map) return
      map.setView(e.target.getLatLng(), Math.min(map.getMaxZoom(), Math.max(map.getZoom(), 16)), {
        animate: false
      })
      const bounds = map.getBounds()
      onApplyAreaFilter({
        north: bounds.getNorth(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        west: bounds.getWest()
      })
    },
    [onApplyAreaFilter, mapRef]
  )

  // PieChartMarker. Hovering opens the shared composition card (HoverCardOverlay)
  // beside the marker; out-of-area de-emphasis is applied imperatively (see the
  // opacity effect below) rather than via an `opacity` prop, so toggling the
  // area filter never re-renders these markers. `counts` is passed straight to
  // the Leaflet marker options so the cluster builder can read it back.
  function PieChartMarker({ point, icon, onClick }) {
    return (
      <Marker
        position={[point.lat, point.lng]}
        icon={icon}
        title="Zoom and filter to this location"
        analysisLocation={point}
        eventHandlers={{
          click: onClick,
          keydown: (e) => {
            if (e.originalEvent.key === 'Enter' || e.originalEvent.key === ' ') {
              e.originalEvent.preventDefault()
              onClick(e)
            }
          },
          mouseover: () => showHoverCard(point, point.lat, point.lng),
          mouseout: hideHoverCard
        }}
      />
    )
  }

  // Process data points. Memoized on the underlying data/species so the point
  // set — and the `counts` object identities the tooltip effect depends on —
  // stay stable across re-renders (e.g. when the area filter toggles).
  const locationPoints = useMemo(
    () =>
      (heatmapData?.locations || []).map((location) => ({
        ...location,
        lat: Number(location.lat),
        lng: Number(location.lng),
        counts: location.values || {}
      })),
    [heatmapData]
  )

  // Pie icons are expensive (SVG build + serialize + base64). Memoize them on the
  // data — crucially NOT on areaFilter — so applying/clearing the area filter
  // never rebuilds them; only the cheap per-marker opacity changes.
  const pieIcons = useMemo(
    () => (isMarkerEncoding ? locationPoints.map((point) => markerIconFn(point.counts)) : []),
    [locationPoints, markerIconFn, isMarkerEncoding]
  )

  // Heatmap input: one [lat, lng, total] per site, plus the max total so
  // leaflet.heat can normalize the gradient. Combined intensity across all
  // selected species (the 'density' encoding doesn't distinguish species).
  const heatPoints = useMemo(
    () =>
      locationPoints.map((point) => {
        const total = Object.values(point.counts).reduce(
          (sum, count) => sum + (Number(count) || 0),
          0
        )
        const rawTotal = Object.values(point.rawCounts || {}).reduce(
          (sum, count) => sum + (Number(count) || 0),
          0
        )
        return [point.lat, point.lng, total, rawTotal, Number(point.effortDays) || 0]
      }),
    [locationPoints]
  )
  const heatMax = useMemo(
    () => heatPoints.reduce((m, p) => Math.max(m, p[2]), 0) || 1,
    [heatPoints]
  )

  // Memoize the marker elements so they are NOT recreated/reconciled when the
  // area filter toggles (only when the underlying data changes). Recreating
  // ~hundreds of react-leaflet markers per render is the bulk of the freeze.
  const markerElements = useMemo(
    () =>
      isMarkerEncoding
        ? locationPoints.map((point, index) => (
            <PieChartMarker
              key={index}
              point={point}
              icon={pieIcons[index]}
              onClick={focusLocation}
            />
          ))
        : [],
    [locationPoints, pieIcons, isMarkerEncoding, focusLocation]
  )

  // De-emphasize markers outside the area filter imperatively: set each marker's
  // opacity directly on the Leaflet layer and re-fade the cluster icons. This
  // avoids touching the React tree, so applying/clearing the filter is cheap.
  const pieClusterRef = useRef(null)
  useEffect(() => {
    const group = pieClusterRef.current
    if (!group) return
    group.getLayers().forEach((layer) => {
      const ll = layer.getLatLng?.()
      if (ll && layer.setOpacity) {
        layer.setOpacity(isInsideArea(ll.lat, ll.lng, areaFilter) ? 1 : OUTSIDE_OPACITY)
      }
    })
    group.refreshClusters?.()
  }, [areaFilter, markerElements])

  // Open the composition card when a cluster is hovered, aggregating the counts
  // of all its child markers. Individual markers get their handlers via the
  // <Marker eventHandlers> prop, but clusters are drawn by Leaflet (not React),
  // so we listen on the group's cluster events. Re-bound whenever the cluster
  // group remounts (markerElements changes) so pieClusterRef.current is current.
  useEffect(() => {
    const group = pieClusterRef.current
    if (!group) return
    const onOver = (e) => {
      const analysis = aggregateClusterAnalysis(
        e.layer.getAllChildMarkers(),
        selectedSpecies,
        metric
      )
      const ll = e.layer.getLatLng()
      showHoverCard(analysis, ll.lat, ll.lng)
    }
    group.on('clustermouseover', onOver)
    group.on('clustermouseout', hideHoverCard)
    return () => {
      group.off('clustermouseover', onOver)
      group.off('clustermouseout', hideHoverCard)
    }
  }, [markerElements, selectedSpecies, metric, showHoverCard, hideHoverCard])

  // Bounds derive from deploymentLocations, not heatmapData, so the initial
  // viewport is fixed from the moment the map mounts — it doesn't shift
  // when the heavy heatmap query finally resolves.
  const bounds = (() => {
    const src = (deploymentLocations || []).filter((d) => d.latitude != null && d.longitude != null)
    if (src.length === 0) return null
    return src.reduce(
      (b, d) => [
        [Math.min(b[0][0], +d.latitude), Math.min(b[0][1], +d.longitude)],
        [Math.max(b[1][0], +d.latitude), Math.max(b[1][1], +d.longitude)]
      ],
      [
        [90, 180],
        [-90, -180]
      ]
    )
  })()

  // Options for bounds
  const boundsOptions = {
    padding: [20, 20]
  }

  // Skeleton mode: uniform gray dots at deployment coords while heatmap
  // loads. Dedup by (lat, lng) so co-located deployments share a single
  // marker — matches how the final pies are grouped.
  const skeletonMode = !heatmapData
  const skeletonPoints = (() => {
    if (!skeletonMode || !deploymentLocations) return []
    const seen = new Map()
    for (const d of deploymentLocations) {
      if (d.latitude == null || d.longitude == null) continue
      const key = `${d.latitude},${d.longitude}`
      if (!seen.has(key)) {
        seen.set(key, { lat: parseFloat(d.latitude), lng: parseFloat(d.longitude) })
      }
    }
    return Array.from(seen.values())
  })()

  // Small uniform gray dot with a soft pulse so the user reads the map as
  // "loading" rather than "done, just sparse". Pulse comes from the
  // `explore-skeleton-marker` keyframes injected at module load.
  const skeletonDotIcon = useMemo(() => {
    const size = 14
    return L.divIcon({
      html: `<div class="explore-skeleton-marker" style="width:${size}px;height:${size}px;background:#9ca3af;border:2px solid white;border-radius:50%;box-shadow:0 1px 2px rgba(0,0,0,0.2);"></div>`,
      className: '',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    })
  }, [])

  // Cluster icon matches the dots: same gray, same pulse, no count label
  // (the count would overstate certainty before species data arrives).
  // Size still scales with child count so dense areas read as bigger.
  const createSkeletonClusterIcon = (cluster) => {
    const count = cluster.getChildCount()
    const size = count >= 50 ? 40 : count >= 10 ? 34 : 28
    cluster.unbindTooltip()
    cluster.bindTooltip('Loading species data…', { direction: 'top', offset: [0, -10] })
    return L.divIcon({
      html: `<div class="explore-skeleton-cluster" style="width:${size}px;height:${size}px;background:#9ca3af;border-radius:50%;border:2px solid white;box-shadow:0 1px 2px rgba(0,0,0,0.2);"></div>`,
      className: '',
      iconSize: L.point(size, size, true)
    })
  }

  // While still loading we always show the skeleton dots regardless of the
  // chosen encoding. Once data lands, the density encodings ('heatmap',
  // 'hexbin') swap the markers for a density surface; 'pies'/'graduated' keep
  // the clustered markers.
  const showMarkersOverlay = skeletonMode || isMarkerEncoding
  const showHeatmap = !skeletonMode && effectiveEncoding === 'heatmap'
  const showHexbin = !skeletonMode && effectiveEncoding === 'hexbin'

  return (
    <>
      <MapContainer bounds={bounds} boundsOptions={boundsOptions} className="rounded w-full h-full">
        <HideLeafletAttribution />
        <MapContextMenuController onContextMenu={setContextMenu} mapRef={mapRef} />
        <HoverCardOverlay
          hover={hoverCard}
          selectedSpecies={selectedSpecies}
          palette={palette}
          scientificToCommon={scientificToCommon}
          metric={metric}
        />
        <MapResizeHandler />
        <AreaFilterControl areaFilter={areaFilter} onApplyAreaFilter={onApplyAreaFilter} />
        {areaFilter && (
          <Rectangle
            bounds={[
              [areaFilter.south, areaFilter.west],
              [areaFilter.north, areaFilter.east]
            ]}
            pathOptions={{ color: '#2563eb', weight: 1, fillOpacity: 0.05 }}
            interactive={false}
          />
        )}
        <LayersControl position="topright">
          <LayersControl.BaseLayer name="Satellite" checked={selectedLayer === 'Satellite'}>
            <TileLayer
              attribution='&copy; <a href="https://www.esri.com">Esri</a>'
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              crossOrigin=""
            />
          </LayersControl.BaseLayer>

          <LayersControl.BaseLayer name="Street Map" checked={selectedLayer === 'Street Map'}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              crossOrigin=""
            />
          </LayersControl.BaseLayer>

          {showMarkersOverlay && (
            <LayersControl.Overlay name="Species Distribution" checked={true}>
              {skeletonMode ? (
                <MarkerClusterGroup
                  key={`skeleton:${skeletonPoints.length}`}
                  chunkedLoading
                  showCoverageOnHover={false}
                  spiderfyOnEveryZoom={false}
                  maxClusterRadius={100}
                  animateAddingMarkers={false}
                  iconCreateFunction={createSkeletonClusterIcon}
                >
                  {skeletonPoints.map((point, index) => (
                    <Marker
                      key={`skeleton-${index}`}
                      position={[point.lat, point.lng]}
                      icon={skeletonDotIcon}
                    />
                  ))}
                </MarkerClusterGroup>
              ) : (
                <MarkerClusterGroup
                  ref={pieClusterRef}
                  key={`pies:${geoKey}`}
                  chunkedLoading
                  showCoverageOnHover={false}
                  spiderfyOnEveryZoom={false}
                  maxClusterRadius={100}
                  animateAddingMarkers={false}
                  iconCreateFunction={(cluster) => {
                    const markers = cluster.getAllChildMarkers()

                    // A cluster is de-emphasized only when ALL its markers fall
                    // outside the area filter; any inside marker keeps it full.
                    const anyInside = markers.some((m) => {
                      const ll = m.getLatLng()
                      return isInsideArea(ll.lat, ll.lng, areaFilter)
                    })

                    // Hover handling lives in the cluster-hover effect below; the
                    // icon builder only draws the pie now.
                    const analysis = aggregateClusterAnalysis(markers, selectedSpecies, metric)
                    return markerIconFn(analysis.values, anyInside ? 1 : OUTSIDE_OPACITY)
                  }}
                >
                  {markerElements}
                </MarkerClusterGroup>
              )}
            </LayersControl.Overlay>
          )}

          {/* Species color legend — only meaningful when markers encode species
              (composition/abundance). The density encodings use an intensity
              ramp instead (see the density legend below). */}
          {isMarkerEncoding && (
            <div className="absolute bottom-5 right-5 bg-card p-2 rounded shadow-md z-[1000] flex flex-col gap-2 cursor-default">
              {selectedSpecies.map((species, index) => {
                const common = getMapDisplayName(species.scientificName, scientificToCommon)
                const showSci = common && common !== species.scientificName
                return (
                  <div key={index} className="flex items-start gap-2">
                    <div
                      className="w-3 h-3 rounded-full mt-0.5 flex-shrink-0"
                      style={{ backgroundColor: palette[index % palette.length] }}
                    ></div>
                    <div className="flex flex-col min-w-0 leading-tight">
                      <span className={`text-xs ${common ? 'capitalize' : 'italic'}`}>
                        {common || formatScientificName(species.scientificName)}
                      </span>
                      {showSci && (
                        <span className="text-[10px] text-muted-foreground italic">
                          {formatScientificName(species.scientificName)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Density legend + color-scale picker (heatmap / hex grid). */}
          {!skeletonMode && isDensityEncoding && (
            <MapDensityLegend value={densityScale} onChange={setDensityScale} />
          )}
        </LayersControl>
        {showHeatmap && (
          <HeatmapLayer
            points={heatPoints}
            max={heatMax}
            gradient={heatGradient}
            areaFilter={areaFilter}
            metric={metric}
          />
        )}
        {showHexbin && (
          <HexbinLayer
            points={heatPoints}
            stops={densityStops}
            areaFilter={areaFilter}
            metric={metric}
          />
        )}
        {!skeletonMode && effectiveEncoding === 'comparative' && (
          <ComparativeMapLayer
            locations={locationPoints}
            species={comparativeSpecies}
            mode={effectiveComparativeMode}
            areaFilter={areaFilter}
          />
        )}
        <MapEncodingToggle
          value={effectiveEncoding}
          onChange={setMapEncoding}
          singleSpecies={singleSpecies}
          selectionCount={selectedSpecies.length}
          comparativeMode={effectiveComparativeMode}
          onComparativeModeChange={setComparativeMode}
        />
        <LayerChangeHandler onLayerChange={setSelectedLayer} />
      </MapContainer>
      {contextMenu && (
        <ExploreMapContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onSave={handleSavePng}
          onClose={() => setContextMenu(null)}
        />
      )}
    </>
  )
}

const palette = [
  'hsl(173 58% 39%)',
  'hsl(43 74% 66%)',
  'hsl(12 76% 61%)',
  'hsl(197 37% 24%)',
  'hsl(27 87% 67%)'
]

export default function Explore({ studyData, studyId, settingsContainer, onCloseSettings }) {
  const { id } = useParams()
  const actualStudyId = studyId || id // Use passed studyId or from params

  // Deep-link params (e.g. clicking a species on the Overview tab):
  // ?species=<name> pre-selects that species and hides the rail; ?view=both
  // opens map + gallery. Consumed once, then cleared (see the init effect).
  const [searchParams, setSearchParams] = useSearchParams()
  const deepLinkSpecies = searchParams.get('species')
  const deepLinkView = searchParams.get('view')

  const [selectedSpecies, setSelectedSpecies] = useState([])
  const [speciesInitialized, setSpeciesInitialized] = useState(false)
  const { dateRange, setDateRange } = useDateRange(actualStudyId)
  const [fullExtent, setFullExtent] = useState([null, null])
  const {
    mode: timeMode,
    selection: hourSelection,
    timeRange,
    setMode: setTimeMode,
    setSelection
  } = useTimeFilter(actualStudyId)
  const chipSelection = useMemo(
    () => new Set(hourSelection.kind === 'chips' ? hourSelection.keys : []),
    [hourSelection]
  )
  const arc = useMemo(() => timeRange.ranges[0] ?? { start: 0, end: 24 }, [timeRange])
  const setChipSelection = useCallback(
    (keys) => setSelection({ kind: 'chips', keys: [...keys] }),
    [setSelection]
  )
  const setArc = useCallback(
    (range) => setSelection({ kind: 'ranges', ranges: arcToRanges(range) }),
    [setSelection]
  )
  const setHourRanges = useCallback(
    (ranges) =>
      setSelection(ranges.length ? { kind: 'ranges', ranges } : { kind: 'chips', keys: [] }),
    [setSelection]
  )
  const [chartShape, setChartShape] = useState('polar')

  // No hour filter is displayed as a full-day blue outline/track.
  const visualRanges = useMemo(() => {
    if (chipSelection.size > 0) return mergeChipRanges(chipsToRanges(chipSelection, timeMode))
    return timeRange.ranges.length ? timeRange.ranges : [{ start: 0, end: 24 }]
  }, [chipSelection, timeRange, timeMode])

  const { areaFilter, setAreaFilter } = useAreaFilter(actualStudyId)
  const mapRef = useRef(null)
  const applyCurrentMapArea = useCallback(() => {
    const bounds = mapRef.current?.getBounds()
    if (!bounds) return
    setAreaFilter({
      north: bounds.getNorth(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      west: bounds.getWest()
    })
  }, [setAreaFilter])
  const { importStatus } = useImportStatus(actualStudyId, 5000)
  const { sequenceGap, setSequenceGap } = useSequenceGap(actualStudyId)
  const { metric, setMetric } = useExploreMetric(actualStudyId)
  const { showFilterCharts, setShowFilterCharts } = useShowFilterCharts(actualStudyId)
  const [timelineExpanded, setTimelineExpanded] = useState(false)
  const [timelineChartType, setTimelineChartType] = useState('line')
  const closeTimelineExpanded = useCallback(() => setTimelineExpanded(false), [])

  // Explore layout: 'map' | 'gallery' | 'both' (not persisted). 'both' is
  // only available at lg+; clamp to 'map' if the window is narrower so a stale
  // 'both' selection can't render off-breakpoint.
  const isLgUp = useIsLgUp()
  // Default to 'both' on wide screens (lg+) and 'map' below; an explicit
  // deep-link view (?view=both / ?view=gallery) wins. isLgUp defaults to true
  // before its effect runs (desktop-first), so the wide default holds on mount.
  const [viewModeRaw, setViewMode] = useState(() => initialViewMode(deepLinkView, isLgUp))
  const viewMode = clampViewMode(viewModeRaw, isLgUp)
  const showMap = viewMode === 'map' || viewMode === 'both'
  const showGallery = viewMode === 'gallery' || viewMode === 'both'
  const isBoth = viewMode === 'both'
  // Sizes belong to the live layout only; the settings preview shares visibility, not proportions.
  const [railWidth, setRailWidth] = useState(280)
  const [mapShare, setMapShare] = useState(0.5)
  const [timeHeight, setTimeHeight] = useState(240)

  const resizeSpecies = ({ before, after, delta }) => {
    // The collapsed map shares this boundary with Species: restoring it wins.
    if (!showMap && delta >= 8) {
      setMapShare(0.5)
      setViewMode('both')
      return false
    }
    if (!railVisible) {
      if (delta < 8) return
      setRailWidth(Math.min(Math.max(160, delta), Math.max(160, before + after - 256)))
      setRailVisible(true)
      return
    }
    const width = before + delta
    if (width < 160) {
      setRailVisible(false)
      setRailWidth(280)
      return false
    }
    setRailWidth(Math.min(width, Math.max(160, before + after - 240)))
  }
  const resizeMain = ({ before, after, delta, vertical }) => {
    const minimum = vertical ? 120 : 200
    if (!isBoth) {
      const restoredSize = showMap ? -delta : delta
      if (restoredSize < 8) return
      const available = before + after - 16
      if (available < minimum * 2) return
      const size = Math.min(Math.max(minimum, restoredSize), available - minimum)
      setMapShare(showMap ? 1 - size / available : size / available)
      setViewMode('both')
      return
    }
    if (before + delta < minimum || after - delta < minimum) {
      setViewMode(before + delta < minimum ? 'gallery' : 'map')
      setMapShare(0.5)
      return false
    }
    setMapShare((before + delta) / (before + after))
  }
  const resizeTime = ({ before, after, delta }) => {
    if (!showFilterCharts) {
      if (-delta < 8) return
      setTimeHeight(Math.min(Math.max(96, -delta), Math.max(96, before + after - 136)))
      setShowFilterCharts(true)
      return
    }
    const height = after - delta
    if (height < 96) {
      setShowFilterCharts(false)
      setTimeHeight(240)
      return false
    }
    // At least one main view must remain usable, just as in the settings preview.
    setTimeHeight(Math.min(height, Math.max(96, before + after - 120)))
  }
  // The map stays mounted across single-view swaps (opacity-toggled) so its
  // zoom/pan persists and it doesn't re-init; the gallery mounts on demand and
  // fades in/out so Map↔Gallery cross-fades in place.
  const gallery = useFadePresence(showGallery)

  // In 'both', keep the map full-size until the gallery has loaded its first
  // page, then reveal the gallery (and let the map resize) — avoids showing an
  // empty/loading gallery pane next to the map. Reset when the gallery hides.
  const [galleryReady, setGalleryReady] = useState(false)
  const markGalleryReady = useCallback(() => setGalleryReady(true), [])
  useEffect(() => {
    if (!showGallery) setGalleryReady(false)
  }, [showGallery])

  // Species rail visibility. Not persisted: defaults by screen size (shown at
  // lg+, hidden below) and re-applies that default whenever the breakpoint is
  // crossed; manual toggles in between are kept. At lg+ the rail docks inline;
  // below lg it slides over the content. When hidden, SelectedSpeciesChips
  // keeps the legend/selection visible above the content.
  // Deep-link (?species) opens with the rail hidden; otherwise default by size.
  const [railVisible, setRailVisible] = useState(deepLinkSpecies ? false : isLgUp)
  // Re-apply the size default only when the breakpoint actually changes value —
  // compared against a ref (not a first-run flag) so StrictMode's double-invoke
  // can't clobber the deep-link "hidden" initial state on mount.
  const prevIsLgUp = useRef(isLgUp)
  useEffect(() => {
    if (prevIsLgUp.current !== isLgUp) {
      prevIsLgUp.current = isLgUp
      setRailVisible(isLgUp)
    }
  }, [isLgUp])
  const railOverlay = railVisible && !isLgUp

  // Suppress the filter-row's open/close transition until species + temporal
  // guards have settled. On tab navigation the wrapper otherwise flips
  // h-0 → h-[180px] when the async timeseries query resolves, which fires
  // the CSS ease-in animation even though no user toggle happened.
  const [filterRowTransitionsEnabled, setFilterRowTransitionsEnabled] = useState(false)

  // Lightweight deduped deployment-location query (shared cache with the
  // Overview tab). Used to paint the skeleton map immediately while the
  // heavy sequence-aware heatmap SQL runs in the worker.
  const { data: deploymentLocations } = useQuery({
    queryKey: ['deploymentLocations', actualStudyId],
    queryFn: async () => {
      const response = await window.api.getDeploymentLocations(actualStudyId)
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled: !!actualStudyId,
    refetchInterval: importStatus?.isRunning ? 5000 : false,
    staleTime: Infinity
  })

  // Get taxonomic data from studyData
  const taxonomicData = studyData?.taxonomic || null

  // scientificName -> English vernacular name from CamtrapDP imports.
  // Used by the map's marker tooltips and bottom-right legend so they can
  // show common names alongside (or instead of) scientific names. Same
  // helper feeds the species sidebar, so the two surfaces stay in sync.
  const scientificToCommon = useMemo(
    () => buildScientificToCommonMap(taxonomicData),
    [taxonomicData]
  )

  // Fetch sequence-aware species distribution data
  // sequenceGap in queryKey ensures refetch when slider changes (backend fetches from metadata)
  const { data: speciesDistributionResult, error: speciesDistributionError } = useQuery({
    queryKey: [
      'sequenceAwareSpeciesDistribution',
      actualStudyId,
      sequenceGap,
      areaFilter,
      metric.counting,
      metric.normalization
    ],
    queryFn: async () => {
      const response = await window.api.getSequenceAwareSpeciesDistribution({
        studyId: actualStudyId,
        gapSeconds: sequenceGap,
        bbox: areaFilter,
        metric
      })
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled: !!actualStudyId && sequenceGap !== undefined,
    refetchInterval: importStatus?.isRunning ? 5000 : false,
    staleTime: Infinity
  })
  const speciesDistributionData = speciesDistributionResult?.distribution

  // Initialize selectedSpecies when speciesDistributionData loads. A
  // ?species deep-link (from the Overview tab) pre-selects that one species;
  // otherwise default to the top-2 non-human species. `speciesInitialized`
  // gates the bottom-row mount so TimelineChart / DailyActivityRadar /
  // CircularTimeFilter don't fire their sequence-aware queries twice (once
  // with [] species, once with the resolved selection) on large studies.
  // Mirrors the same guard in media.jsx (PR b5c4dca).
  useEffect(() => {
    if (!speciesDistributionData || speciesInitialized) return

    const match = deepLinkSpecies
      ? speciesDistributionData.find((s) => s.scientificName === deepLinkSpecies)
      : null
    setSelectedSpecies(match ? [match] : getTopNonHumanSpecies(speciesDistributionData, 2))
    setSpeciesInitialized(true)

    // Consume the deep-link params so they don't re-apply or linger in the URL.
    if (deepLinkSpecies || deepLinkView) {
      setSearchParams({}, { replace: true })
    }
  }, [speciesDistributionData, speciesInitialized, deepLinkSpecies, deepLinkView, setSearchParams])

  // A metric switch can reorder and replace the distribution rows. Preserve
  // selection by scientific name while refreshing each selected row's count.
  useEffect(() => {
    if (!speciesInitialized || !speciesDistributionData) return
    setSelectedSpecies((current) => {
      const next = current.map(
        (selected) =>
          speciesDistributionData.find(
            (candidate) => candidate.scientificName === selected.scientificName
          ) || selected
      )
      return next.some((item, index) => item !== current[index]) ? next : current
    })
  }, [speciesDistributionData, speciesInitialized])

  // Memoize speciesNames to avoid unnecessary re-renders
  const speciesNames = useMemo(
    () => selectedSpecies.map((s) => s.scientificName),
    [selectedSpecies]
  )

  const geoKey =
    selectedSpecies.map((s) => s.scientificName).join(',') +
    (dateRange[0]?.toISOString() || '') +
    (dateRange[1]?.toISOString() || '') +
    JSON.stringify(timeRange.ranges) +
    metric.counting +
    metric.normalization

  // Fetch sequence-aware timeseries data
  // sequenceGap in queryKey ensures refetch when slider changes (backend fetches from metadata)
  const { data: timeseriesQueryData } = useQuery({
    queryKey: [
      'sequenceAwareTimeseries',
      actualStudyId,
      [...speciesNames].sort(),
      sequenceGap,
      areaFilter,
      metric.counting,
      metric.normalization
    ],
    queryFn: async () => {
      const response = await window.api.getSequenceAwareTimeseries({
        studyId: actualStudyId,
        speciesNames,
        gapSeconds: sequenceGap,
        bbox: areaFilter,
        metric
      })
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled: !!actualStudyId && speciesNames.length > 0 && sequenceGap !== undefined,
    staleTime: Infinity
  })
  const timeseriesData = useMemo(() => timeseriesQueryData?.timeseries ?? [], [timeseriesQueryData])

  // Check if dataset has temporal data
  const hasTemporalData = useMemo(() => {
    return timeseriesData && timeseriesData.length > 0
  }, [timeseriesData])

  // Set fullExtent from the timeseries data so downstream `isFullRange`
  // and components can reason about the data's outer bounds. dateRange
  // itself is NOT auto-initialised — [null, null] is the "no filter"
  // sentinel in the unified model, and a persisted range (if any) is
  // already restored by useDateRange.
  useEffect(() => {
    if (!hasTemporalData) return
    const startDate = new Date(timeseriesData[0].date)
    const endDate = new Date(timeseriesData[timeseriesData.length - 1].date)
    setFullExtent([startDate, endDate])
  }, [hasTemporalData, timeseriesData])

  // Compute if user has selected full temporal range (with 1 day tolerance).
  // True when dataset has no temporal data (to include all null-timestamp
  // media) AND when dateRange is [null, null] — the "no filter" sentinel
  // semantically means "include everything" (matches media.jsx).
  const isFullRange = useMemo(() => {
    if (!hasTemporalData) return true
    if (!dateRange[0] || !dateRange[1]) return true
    if (!fullExtent[0] || !fullExtent[1]) return false
    const tolerance = 86400000 // 1 day in milliseconds
    const startMatch = Math.abs(fullExtent[0].getTime() - dateRange[0].getTime()) < tolerance
    const endMatch = Math.abs(fullExtent[1].getTime() - dateRange[1].getTime()) < tolerance
    return startMatch && endMatch
  }, [hasTemporalData, fullExtent, dateRange])

  // All time deliberately omits query bounds: weekly labels are display buckets,
  // not recording bounds (and a one-week series has identical first/last labels).
  const effectiveStart = dateRange[0]
  const effectiveEnd = dateRange[1]

  // Fetch sequence-aware heatmap data. The `enabled` gate defers the
  // fetch until every queryKey input has settled (sequenceGap resolved,
  // timeseriesQueryData loaded), so the expensive (~11s on gmu8_leuven)
  // heatmap query fires once. dateRange=[null,null] is the "no filter"
  // sentinel — the backend treats it as "include everything," so we
  // don't need to gate on dateRange being populated.
  const { data: heatmapData, isLoading: isHeatmapLoading } = useQuery({
    queryKey: [
      'sequenceAwareHeatmap',
      actualStudyId,
      [...speciesNames].sort(),
      effectiveStart?.toISOString(),
      effectiveEnd?.toISOString(),
      JSON.stringify(timeRange),
      isFullRange,
      sequenceGap,
      metric.counting,
      metric.normalization
    ],
    queryFn: async () => {
      const response = await window.api.getSequenceAwareHeatmap({
        studyId: actualStudyId,
        speciesNames,
        startDate: effectiveStart?.toISOString(),
        endDate: effectiveEnd?.toISOString(),
        timeRange,
        includeNullTimestamps: isFullRange,
        gapSeconds: sequenceGap,
        metric
      })
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled:
      !!actualStudyId &&
      speciesNames.length > 0 &&
      sequenceGap !== undefined &&
      timeseriesQueryData !== undefined,
    staleTime: Infinity
  })

  // Derive heatmap status from query state and data
  const heatmapStatus = useMemo(() => {
    if (isHeatmapLoading || !heatmapData) return 'loading'
    const hasPoints = (heatmapData.locations || []).length > 0
    return hasPoints ? 'hasData' : 'noData'
  }, [heatmapData, isHeatmapLoading])

  // Fetch sequence-aware daily activity data
  // sequenceGap in queryKey ensures refetch when slider changes (backend fetches from metadata)
  const { data: dailyActivityData } = useQuery({
    queryKey: [
      'sequenceAwareDailyActivity',
      actualStudyId,
      timeMode,
      [...speciesNames].sort(),
      effectiveStart?.toISOString(),
      effectiveEnd?.toISOString(),
      sequenceGap,
      areaFilter,
      metric.counting,
      metric.normalization
    ],
    queryFn: async () => {
      const response = await window.api.getSequenceAwareDailyActivity({
        studyId: actualStudyId,
        speciesNames,
        startDate: effectiveStart?.toISOString(),
        endDate: effectiveEnd?.toISOString(),
        gapSeconds: sequenceGap,
        bbox: areaFilter,
        metric,
        timeMode
      })
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled: !!actualStudyId && speciesNames.length > 0 && sequenceGap !== undefined,
    staleTime: Infinity
  })

  // A floating camera clock can populate daily activity without an absolute
  // timeline. Keep its chart (and strict-mode explanations) reachable too.
  const hasActivityCharts = hasTemporalData || dailyActivityData?.length > 0
  const timeChartsAvailable =
    hasActivityCharts || timeseriesQueryData === undefined || dailyActivityData === undefined
  useEffect(() => {
    if (speciesInitialized && hasActivityCharts) setFilterRowTransitionsEnabled(true)
  }, [speciesInitialized, hasActivityCharts])

  // Normalize each species to its own peak so a sparse species reads as if it
  // were the only one selected, instead of being flattened by an abundant one.
  // Applied to the polar + x-y daytime charts and the timeline chart; the
  // shared chart components stay value-agnostic.
  const normalizedDailyActivity = useMemo(
    () => normalizePerSpeciesToPeak(dailyActivityData, selectedSpecies),
    [dailyActivityData, selectedSpecies]
  )

  // Same per-species peak scaling for the activity-over-time chart, so each
  // species' temporal trend is readable regardless of its abundance.
  const normalizedTimeseries = useMemo(
    () => normalizePerSpeciesToPeak(timeseriesData, selectedSpecies),
    [timeseriesData, selectedSpecies]
  )

  const handleArcChange = setArc

  // Handle species selection changes
  const handleSpeciesChange = useCallback((newSelectedSpecies) => {
    // Ensure we have at least one species selected
    if (newSelectedSpecies.length === 0) {
      return
    }
    setSelectedSpecies(newSelectedSpecies)
  }, [])

  // Shared rail content — rendered either docked (lg+) or in a slide-over
  // (below lg). Defined once so both paths stay in sync.
  const speciesRail = speciesDistributionData ? (
    <SpeciesDistribution
      data={speciesDistributionData}
      taxonomicData={taxonomicData}
      selectedSpecies={selectedSpecies}
      onSpeciesChange={handleSpeciesChange}
      palette={palette}
      studyId={actualStudyId}
      showHeader={false}
      hidePseudoSpecies
      showActivity
      metric={metric}
    />
  ) : (
    <div
      className="h-full rounded border border-border bg-card px-3 py-3"
      aria-label="Loading species counts"
    >
      <div className="space-y-4" aria-hidden="true">
        {Array.from({ length: 7 }, (_, index) => (
          <div key={index} className="space-y-2 animate-pulse">
            <div className="flex items-center justify-between gap-3">
              <div className="h-3 w-2/3 rounded bg-muted" />
              <div className="h-3 w-8 rounded bg-muted" />
            </div>
            <div className="h-2 rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div className="px-4 pt-3 flex flex-col h-full min-h-0">
      <ViewSettings container={settingsContainer} onClose={onCloseSettings}>
        <SettingsSection title="Display">
          <SettingsField
            label="Layout"
            description={`Click an area to show or hide it. Drag gaps to resize, or pull a collapsed edge inward to restore it. Shrinking an area hides it. Map or Gallery must stay visible.${
              !isLgUp ? ' On smaller screens, choose Map or Gallery.' : ''
            }${!timeChartsAvailable ? ' No timestamped data available for the time charts.' : ''}`}
          >
            <ExploreLayoutPreview
              viewMode={viewMode}
              onChangeViewMode={setViewMode}
              canShowBoth={isLgUp}
              showSpecies={railVisible}
              onToggleSpecies={() => setRailVisible((visible) => !visible)}
              showTime={showFilterCharts}
              onToggleTime={() => setShowFilterCharts((visible) => !visible)}
              timeAvailable={timeChartsAvailable}
            />
          </SettingsField>
        </SettingsSection>
        <SettingsSection title="Analysis">
          <AnalysisMetricToggle value={metric} onChange={setMetric} stacked />
          {sequenceGap !== undefined && (
            <SettingsField
              label="Sequence grouping"
              description="Groups photos and videos within the selected interval into sequences, generating new event IDs. Off preserves the imported event groupings."
            >
              <SequenceGapSlider value={sequenceGap} onChange={setSequenceGap} variant="compact" />
            </SettingsField>
          )}
        </SettingsSection>
        <SettingsSection title="Daily activity">
          <SettingsField
            label="Time basis"
            inline
            description="Solar aligns activity with sunrise and sunset. Clock uses each camera’s local time."
          >
            <TimeModeToggle mode={timeMode} onChange={setTimeMode} size="small" />
          </SettingsField>
          <SettingsField label="Time chart" inline>
            <ChartShapeToggle value={chartShape} onChange={setChartShape} size="small" />
          </SettingsField>
        </SettingsSection>
        {showGallery && <ThumbnailBboxToggle studyId={actualStudyId} settingsSection />}
      </ViewSettings>
      {speciesDistributionError ? (
        <div className="text-red-500 py-4 dark:text-red-400">
          Error: {speciesDistributionError.message}
        </div>
      ) : (
        <div className="relative flex flex-col flex-1 min-h-0">
          <ExploreFilters
            dateRange={dateRange}
            fullExtent={fullExtent}
            setDateRange={setDateRange}
            timeMode={timeMode}
            setTimeMode={setTimeMode}
            timeRange={timeRange}
            visualRanges={visualRanges}
            chipSelection={chipSelection}
            setChipSelection={setChipSelection}
            onRangesChange={setHourRanges}
            areaFilter={areaFilter}
            canApplyArea={showMap && deploymentLocations?.length > 0 && heatmapStatus !== 'noData'}
            onApplyArea={applyCurrentMapArea}
            onClearArea={() => setAreaFilter(null)}
            selectedSpecies={selectedSpecies}
            palette={palette}
            scientificToCommon={scientificToCommon}
            studyId={actualStudyId}
            onOpenSpecies={() => setRailVisible(true)}
            onRemoveSpecies={(name) =>
              handleSpeciesChange(selectedSpecies.filter((s) => s.scientificName !== name))
            }
          />

          {/* Visible handles occupy section gaps; collapsed handles extend into the outer gutters. */}
          <div className="flex flex-row flex-1 min-h-0 relative">
            {isLgUp && (
              <div
                className="h-full flex-shrink-0 overflow-hidden"
                style={{ width: railVisible ? railWidth : 0 }}
                aria-hidden={!railVisible}
                inert={!railVisible}
              >
                <div className="h-full w-full flex flex-col gap-2 min-h-0">
                  {speciesRail && <div className="flex-1 min-h-0">{speciesRail}</div>}
                </div>
              </div>
            )}
            {isLgUp && (
              <ExploreResizeHandle
                label={
                  !showMap
                    ? 'Restore map section'
                    : railVisible
                      ? 'Resize species section'
                      : 'Restore species section'
                }
                onResize={resizeSpecies}
                className={`h-full cursor-col-resize z-[1100] ${
                  railVisible ? 'w-4' : 'absolute -left-4 top-0 w-4'
                }`}
              />
            )}

            {/* Single views overlap absolutely for cross-fades; 'both' uses the
                responsive flex direction for sizing and restoring collapsed edges.
                The map stays mounted to preserve zoom/pan; the gallery fades
                in/out via useFadePresence. */}
            <div className="relative h-full flex-1 min-w-0 flex flex-col 2xl:flex-row">
              {/* Keep the map's wrapper and instance stable while resizing and toggling views. */}
              <div
                className={`min-h-0 min-w-0 overflow-hidden transition-opacity duration-200 motion-reduce:transition-none ${
                  isBoth ? 'basis-0' : 'absolute inset-0'
                } ${showMap ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                style={isBoth ? { flexGrow: galleryReady ? mapShare : 1 } : undefined}
                aria-hidden={!showMap}
                inert={!showMap}
              >
                {deploymentLocations &&
                  deploymentLocations.length > 0 &&
                  heatmapStatus !== 'noData' && (
                    <SpeciesMap
                      deploymentLocations={deploymentLocations}
                      heatmapData={heatmapStatus === 'hasData' ? heatmapData : null}
                      selectedSpecies={selectedSpecies}
                      palette={palette}
                      studyId={actualStudyId}
                      studyName={studyData?.name}
                      geoKey={geoKey}
                      scientificToCommon={scientificToCommon}
                      areaFilter={areaFilter}
                      onApplyAreaFilter={setAreaFilter}
                      mapRef={mapRef}
                      metric={metric}
                    />
                  )}
                {heatmapStatus === 'noData' && !isHeatmapLoading && showMap && (
                  <PlaceholderMap
                    title="No Species Location Data"
                    description="Select species from the list and set up deployment coordinates in the Deployments tab to view the species distribution map."
                    linkTo="/deployments"
                    linkText="Go to Deployments"
                    icon={MapPin}
                    studyId={actualStudyId}
                  />
                )}
              </div>
              {isLgUp && (
                <ExploreResizeHandle
                  direction="auto"
                  label={
                    isBoth
                      ? 'Resize map and gallery sections'
                      : showMap
                        ? 'Restore gallery section'
                        : 'Restore map section'
                  }
                  onResize={resizeMain}
                  collapsedBefore={!showMap}
                  collapsedAfter={!showGallery}
                  className={`z-[1200] cursor-row-resize 2xl:cursor-col-resize ${
                    isBoth
                      ? galleryReady
                        ? 'h-4 w-full 2xl:h-full 2xl:w-4'
                        : 'absolute h-0 w-0 pointer-events-none'
                      : showMap
                        ? 'absolute -bottom-4 right-0 h-4 w-full 2xl:bottom-0 2xl:-right-4 2xl:h-full 2xl:w-4'
                        : 'absolute -top-3 left-0 h-3 w-full 2xl:top-0 2xl:-left-4 2xl:h-full 2xl:w-4'
                  }`}
                />
              )}
              {/* Gallery — mounts on demand, fades in/out for the cross-fade.
                  In 'both', while its first page is still loading it sits out of
                  flow (absolute, invisible) so the map fills the pane; once
                  loaded (galleryReady) it becomes an in-flow flex pane and the
                  map resizes. */}
              {gallery.mounted &&
                (() => {
                  const galleryShown = gallery.visible && (!isBoth || galleryReady)
                  return (
                    <div
                      className={`min-h-0 min-w-0 transition-opacity duration-200 motion-reduce:transition-none ${
                        isBoth
                          ? galleryReady
                            ? 'basis-0'
                            : 'absolute inset-0'
                          : 'absolute inset-0'
                      } ${galleryShown ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                      style={isBoth && galleryReady ? { flexGrow: 1 - mapShare } : undefined}
                      aria-hidden={!galleryShown}
                      inert={!galleryShown}
                    >
                      <Gallery
                        embedded
                        species={selectedSpecies.map((s) => s.scientificName)}
                        dateRange={dateRange}
                        timeRange={timeRange}
                        includeNullTimestamps={isFullRange}
                        speciesReady={speciesInitialized}
                        areaFilter={areaFilter}
                        onLoadedChange={markGalleryReady}
                      />
                    </div>
                  )
                })()}
            </div>

            {/* Species rail, slide-over (below lg). Scrim dismisses on click;
                the panel is anchored to the left and overlays the content. */}
            {railOverlay && (
              <div className="absolute inset-0 z-[1100] flex justify-start">
                <div
                  className="absolute inset-0 bg-black/20"
                  onClick={() => setRailVisible(false)}
                  aria-hidden="true"
                />
                <div className="relative h-full w-[280px] max-w-[85%] bg-card border-r border-border shadow-xl flex flex-col gap-2 min-h-0 p-2">
                  {speciesRail && <div className="flex-1 min-h-0">{speciesRail}</div>}
                </div>
              </div>
            )}
          </div>

          {hasActivityCharts && (
            <ExploreResizeHandle
              direction="vertical"
              label={showFilterCharts ? 'Resize time section' : 'Restore time section'}
              onResize={resizeTime}
              className={`w-full cursor-row-resize z-[1100] ${
                showFilterCharts ? 'h-4' : 'absolute -bottom-4 left-0 h-4'
              }`}
            />
          )}
          {/* Keep chart contents mounted when hidden, with sizes independent of the preview. */}
          <div
            className={`w-full flex-shrink-0 overflow-hidden ${
              filterRowTransitionsEnabled ? 'transition-opacity duration-300 ease-in-out' : ''
            } ${showFilterCharts && hasActivityCharts ? 'opacity-100' : 'opacity-0'}`}
            style={{
              height: showFilterCharts && hasActivityCharts ? timeHeight : 0,
              maxHeight: 'calc(100% - 136px)'
            }}
            aria-hidden={!(showFilterCharts && hasActivityCharts)}
            inert={!(showFilterCharts && hasActivityCharts)}
          >
            {speciesInitialized && sequenceGap !== undefined && (
              <div className="w-full flex h-full gap-4">
                <DailyActivityPanel
                  activityData={normalizedDailyActivity}
                  readoutData={dailyActivityData}
                  isLoading={dailyActivityData === undefined}
                  metric={metric}
                  selectedSpecies={selectedSpecies}
                  palette={palette}
                  scientificToCommon={scientificToCommon}
                  timeMode={timeMode}
                  chartShape={chartShape}
                  chipSelection={chipSelection}
                  setChipSelection={setChipSelection}
                  arc={arc}
                  onArcChange={handleArcChange}
                  timeRange={timeRange}
                  visualRanges={visualRanges}
                  onRangesChange={setHourRanges}
                />
                <div className="flex-grow min-w-0 rounded px-2 border border-border flex flex-col">
                  <div className="flex items-center justify-between pt-1 text-[10px] text-muted-foreground">
                    <span>Activity over time</span>
                    <button
                      type="button"
                      onClick={() => setTimelineExpanded(true)}
                      aria-label="Expand timeline"
                      title="Expand timeline"
                      className="rounded p-1 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <Maximize2 size={12} />
                    </button>
                  </div>
                  <div className="flex-1 min-h-0">
                    <TimelineChart
                      timeseriesData={normalizedTimeseries}
                      readoutData={timeseriesData}
                      selectedSpecies={selectedSpecies}
                      dateRange={dateRange}
                      setDateRange={setDateRange}
                      palette={palette}
                      metric={metric}
                      scientificToCommon={scientificToCommon}
                      showDateFilter={false}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <TimelineExpandedModal
        // Not gated on hasTemporalData: that flips false while a metric switch
        // refetches, which would close and reopen the window.
        isOpen={timelineExpanded}
        isLoading={timeseriesQueryData === undefined}
        onClose={closeTimelineExpanded}
        timeseriesData={timeseriesData}
        selectedSpecies={selectedSpecies}
        palette={palette}
        metric={metric}
        setMetric={setMetric}
        scientificToCommon={scientificToCommon}
        dateRange={dateRange}
        setDateRange={setDateRange}
        chartType={timelineChartType}
        setChartType={setTimelineChartType}
      />
    </div>
  )
}
