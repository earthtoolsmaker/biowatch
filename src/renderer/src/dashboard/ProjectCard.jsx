import 'leaflet/dist/leaflet.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { CircleMarker, MapContainer, TileLayer, useMap } from 'react-leaflet'
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Eye,
  Image,
  MapPinOff,
  MoreHorizontal,
  PawPrint,
  Users
} from 'lucide-react'
import { formatRangeShort, formatSpan, formatStatNumber } from '../overview/utils/formatStats'

const SATELLITE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

function FitStudyArea({ positions }) {
  const map = useMap()

  useEffect(() => {
    const fit = () => {
      map.invalidateSize({ pan: false })
      map.fitBounds(positions, { padding: [24, 24], maxZoom: 12, animate: false })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map, positions])

  return null
}

function StudyAreaMap({ deployments }) {
  const positions = useMemo(
    () =>
      deployments.flatMap(({ latitude, longitude }) => {
        if (
          latitude == null ||
          longitude == null ||
          String(latitude).trim() === '' ||
          String(longitude).trim() === ''
        ) {
          return []
        }
        const lat = Number(latitude)
        const lng = Number(longitude)
        return Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lng) <= 180
          ? [[lat, lng]]
          : []
      }),
    [deployments]
  )

  if (positions.length === 0) {
    return (
      <MapPlaceholder
        icon={MapPinOff}
        title="No locations yet"
        description="Add deployment coordinates to see the study area."
      />
    )
  }

  return (
    <>
      <div className="relative isolate h-full w-full pointer-events-none" aria-hidden="true">
        <MapContainer
          center={positions[0]}
          zoom={12}
          className="h-full w-full"
          dragging={false}
          zoomControl={false}
          scrollWheelZoom={false}
          doubleClickZoom={false}
          touchZoom={false}
          boxZoom={false}
          keyboard={false}
          attributionControl={false}
          preferCanvas
        >
          <TileLayer url={SATELLITE_URL} />
          <FitStudyArea positions={positions} />
          {positions.map((position) => (
            <CircleMarker
              key={position.join(',')}
              center={position}
              radius={4}
              interactive={false}
              pathOptions={{ color: '#ffffff', weight: 1.5, fillColor: '#3b82f6', fillOpacity: 1 }}
            />
          ))}
        </MapContainer>
      </div>
      <a
        href="https://www.esri.com/"
        target="_blank"
        rel="noopener noreferrer"
        className="absolute bottom-0 right-0 z-20 bg-white/85 px-1 text-[10px] text-neutral-700 hover:underline"
        aria-label="Map imagery copyright Esri"
      >
        © Esri
      </a>
    </>
  )
}

function MapPlaceholder({ icon: Icon, title, description }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-muted/50 to-muted px-8 text-center text-muted-foreground">
      <Icon size={26} strokeWidth={1.5} />
      <span className="text-sm font-medium">{title}</span>
      <span className="text-xs leading-relaxed">{description}</span>
    </div>
  )
}

function Stat({ icon: Icon, value, label }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <Icon size={15} className="shrink-0 text-muted-foreground" />
      <span>
        <span className="font-medium tabular-nums">{formatStatNumber(value)}</span>{' '}
        <span className="text-muted-foreground">{label}</span>
      </span>
    </div>
  )
}

export default function ProjectCard({ study, titleEditor, onContextMenu, onMenuClick, menuOpen }) {
  const cardRef = useRef(null)
  const [isVisible, setIsVisible] = useState(false)
  const isReady = study.database.status === 'ready'

  // Only load data and mount maps for cards near the viewport.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setIsVisible(entry.isIntersecting), {
      rootMargin: '200px'
    })
    observer.observe(cardRef.current)
    return () => observer.disconnect()
  }, [])

  const {
    data: stats,
    isPending: statsPending,
    error: statsError
  } = useQuery({
    queryKey: ['overviewStats', study.id],
    queryFn: async () => {
      const response = await window.api.getOverviewStats(study.id)
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled: isReady && isVisible,
    staleTime: 30_000
  })
  const {
    data: deployments = [],
    isPending: mapPending,
    error: mapError
  } = useQuery({
    queryKey: ['deploymentLocations', study.id],
    queryFn: async () => {
      const response = await window.api.getDeploymentLocations(study.id)
      if (response.error) throw new Error(response.error)
      return response.data
    },
    enabled: isReady && isVisible,
    staleTime: 30_000
  })

  const range = formatRangeShort(stats?.derivedRange?.start, stats?.derivedRange?.end)
  const span = formatSpan(stats?.derivedRange?.start, stats?.derivedRange?.end)
  const contributors = study.data?.contributors || []
  const byline = contributors
    .slice(0, 3)
    .map(
      (person) =>
        person.title || `${person.firstName || ''} ${person.lastName || ''}`.trim() || 'Unnamed'
    )
    .join(', ')

  return (
    <article
      ref={cardRef}
      data-testid={`study-item-${study.id}`}
      className="relative isolate flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card transition-all hover:border-blue-300 hover:shadow-md dark:hover:border-blue-500/50 focus-within:ring-2 focus-within:ring-blue-500"
      onContextMenu={onContextMenu}
    >
      <Link
        to={`/study/${study.id}`}
        aria-label={study.name}
        className="absolute inset-0 z-10 rounded-xl focus:outline-none"
      />
      <div className="relative h-44 shrink-0 overflow-hidden bg-muted">
        {!isReady ? (
          <MapPlaceholder
            icon={AlertTriangle}
            title="Study unavailable"
            description="Open this project to review its database status."
          />
        ) : mapError ? (
          <MapPlaceholder
            icon={MapPinOff}
            title="Map unavailable"
            description="Open the study to review its locations."
          />
        ) : !isVisible || mapPending ? (
          <div
            role="status"
            aria-label="Loading study area"
            className="h-full animate-pulse bg-muted"
          />
        ) : (
          <StudyAreaMap deployments={deployments} />
        )}
      </div>
      <button
        type="button"
        aria-label={`Actions for ${study.name}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={onMenuClick}
        className="absolute top-3 right-3 z-20 rounded-md border border-border bg-card/95 p-1.5 text-muted-foreground shadow-sm hover:bg-accent hover:text-foreground"
      >
        <MoreHorizontal size={18} />
      </button>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div>
          {titleEditor ? (
            <div className="relative z-20">{titleEditor}</div>
          ) : (
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 flex-1 truncate text-base font-semibold" title={study.name}>
                {study.name}
              </h2>
              {!isReady && (
                <AlertTriangle
                  size={16}
                  className="shrink-0 text-amber-600 dark:text-amber-400"
                  aria-label="Study unavailable"
                />
              )}
              <ArrowUpRight size={16} className="shrink-0 text-muted-foreground" />
            </div>
          )}
          {study.data?.description && (
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
              {study.data.description}
            </p>
          )}
        </div>
        {isReady &&
          (statsError ? (
            <p className="text-xs text-muted-foreground">Project statistics could not be loaded.</p>
          ) : statsPending ? (
            <div
              role="status"
              aria-label="Loading project statistics"
              className="grid grid-cols-2 gap-3"
            >
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="h-4 w-4/5 animate-pulse rounded bg-muted" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Stat icon={PawPrint} value={stats?.speciesCount} label="species" />
                <Stat icon={Camera} value={stats?.cameraCount} label="deployments" />
                <Stat icon={Eye} value={stats?.observationCount} label="observations" />
                <Stat icon={Image} value={stats?.mediaCount} label="media" />
              </div>
              {range && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <CalendarDays size={14} className="shrink-0" />
                  <span>
                    {range} <span className="whitespace-nowrap">({span})</span>
                  </span>
                </div>
              )}
              {stats?.threatenedCount > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle size={14} />
                  {formatStatNumber(stats.threatenedCount)} threatened species
                </div>
              )}
            </>
          ))}
        {byline && (
          <div className="mt-auto flex items-start gap-2 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
            <Users size={14} className="mt-0.5 shrink-0" />
            <span className="line-clamp-2">
              {byline}
              {contributors.length > 3 && ` +${contributors.length - 3} more`}
            </span>
          </div>
        )}
      </div>
    </article>
  )
}
