import { Activity, Eye, EyeOff, Images, ListFilter, Map } from 'lucide-react'

function LayoutRegion({ label, icon: Icon, visible, onClick, disabled, title, className = '' }) {
  const Visibility = visible ? Eye : EyeOff

  return (
    <button
      type="button"
      aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}
      aria-pressed={visible}
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={`flex items-center justify-center gap-1.5 rounded-md border text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed ${
        visible
          ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 enabled:hover:bg-blue-100 dark:enabled:hover:bg-blue-500/25'
          : 'border-dashed border-border bg-background text-muted-foreground enabled:hover:bg-accent disabled:opacity-50'
      } ${className}`}
    >
      <Icon size={16} aria-hidden="true" />
      <span>{label}</span>
      <Visibility size={12} aria-hidden="true" />
    </button>
  )
}

export default function ExploreLayoutPreview({
  viewMode,
  onChangeViewMode,
  canShowBoth = true,
  showSpecies,
  onToggleSpecies,
  showTime,
  onToggleTime,
  timeAvailable = true
}) {
  const showMap = viewMode === 'map' || viewMode === 'both'
  const showGallery = viewMode === 'gallery' || viewMode === 'both'
  const mainRegionTitle = 'At least one of Map or Gallery must stay visible'

  return (
    <div
      role="group"
      aria-label="Explore layout"
      className="grid grid-cols-3 grid-rows-[80px_36px] gap-1.5 rounded-lg border border-border bg-muted/30 p-2"
    >
      <LayoutRegion
        label="Species"
        icon={ListFilter}
        visible={showSpecies}
        onClick={onToggleSpecies}
        className="flex-col"
      />
      <LayoutRegion
        label="Map"
        icon={Map}
        visible={showMap}
        onClick={() => onChangeViewMode(showMap ? 'gallery' : canShowBoth ? 'both' : 'map')}
        disabled={showMap && !showGallery}
        title={showMap && !showGallery ? mainRegionTitle : 'Species distribution map'}
        className="flex-col"
      />
      <LayoutRegion
        label="Gallery"
        icon={Images}
        visible={showGallery}
        onClick={() => onChangeViewMode(showGallery ? 'map' : canShowBoth ? 'both' : 'gallery')}
        disabled={showGallery && !showMap}
        title={showGallery && !showMap ? mainRegionTitle : 'Captured photos and videos'}
        className="flex-col"
      />
      <LayoutRegion
        label="Time"
        icon={Activity}
        visible={showTime && timeAvailable}
        disabled={!timeAvailable}
        onClick={onToggleTime}
        className="col-span-3"
        title={timeAvailable ? 'Daily activity and timeline' : 'No timestamped data available'}
      />
    </div>
  )
}
