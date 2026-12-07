import { CalendarDays, MapPin, X } from 'lucide-react'
import PillRangePicker from './PillRangePicker'
import TimeFilterPicker from './TimeFilterPicker'
import SelectedSpeciesChips from './SelectedSpeciesChips'
import { pickDayRange } from '../utils/timelineZoom'

const chipClass =
  'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-xs text-foreground transition-colors hover:bg-accent'

function ClearFilter({ label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      <X size={12} />
    </button>
  )
}

/** One scrollable row keeps every filter reachable without shrinking the map. */
export default function ExploreFilters({
  dateRange,
  fullExtent,
  setDateRange,
  timeMode,
  setTimeMode,
  timeRange,
  visualRanges,
  chipSelection,
  setChipSelection,
  onRangesChange,
  areaFilter,
  canApplyArea,
  onApplyArea,
  onClearArea,
  selectedSpecies,
  palette,
  scientificToCommon,
  studyId,
  onOpenSpecies,
  onRemoveSpecies,
  actions
}) {
  const hasDateFilter = !!(dateRange[0] && dateRange[1])
  const hasDateExtent = !!(fullExtent[0] && fullExtent[1])
  const areaDescription = areaFilter
    ? `Filtered area: ${areaFilter.south.toFixed(3)}° to ${areaFilter.north.toFixed(3)}° latitude, ${areaFilter.west.toFixed(3)}° to ${areaFilter.east.toFixed(3)}° longitude. Click to use the current map view.`
    : 'Filter to the current map view'

  return (
    <div className="mb-3 flex min-h-9 w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
      <div
        role="group"
        aria-label="Explore filters"
        className="flex min-w-[min(100%,12rem)] flex-1 items-center gap-2 overflow-x-auto py-1"
      >
        <div className={chipClass}>
          <CalendarDays
            size={13}
            className={`shrink-0 ${hasDateFilter ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground'}`}
          />
          {hasDateExtent ? (
            <PillRangePicker
              range={hasDateFilter ? dateRange : fullExtent}
              fullExtent={fullExtent}
              muted={!hasDateFilter}
              label={!hasDateFilter ? 'Entire survey' : undefined}
              onPick={(side, day) =>
                setDateRange(pickDayRange({ side, day, range: dateRange, fullExtent }))
              }
            />
          ) : (
            <span title="Date selection is available when timestamped data has loaded">
              {hasDateFilter
                ? dateRange.map((date) => date.toLocaleDateString()).join(' → ')
                : 'Entire survey'}
            </span>
          )}
          {hasDateFilter && (
            <ClearFilter label="Clear date filter" onClick={() => setDateRange([null, null])} />
          )}
        </div>
        <TimeFilterPicker
          timeMode={timeMode}
          setTimeMode={setTimeMode}
          timeRange={timeRange}
          visualRanges={visualRanges}
          chipSelection={chipSelection}
          setChipSelection={setChipSelection}
          onRangesChange={onRangesChange}
          toolbar
        />
        <div className={chipClass}>
          <button
            type="button"
            onClick={onApplyArea}
            disabled={!canApplyArea}
            aria-label={
              areaFilter ? 'Update area filter to current map view' : 'Filter to this area'
            }
            title={
              canApplyArea ? areaDescription : `${areaDescription} Show the map to choose an area.`
            }
            className="inline-flex items-center gap-1.5 rounded-full cursor-pointer hover:text-foreground disabled:cursor-default disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <MapPin
              size={13}
              className={`shrink-0 ${areaFilter ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground'}`}
            />
            {areaFilter ? 'Selected area' : 'Entire area'}
          </button>
          {areaFilter && <ClearFilter label="Clear area filter" onClick={onClearArea} />}
        </div>
        <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
        <SelectedSpeciesChips
          selectedSpecies={selectedSpecies}
          palette={palette}
          scientificToCommon={scientificToCommon}
          studyId={studyId}
          onOpen={onOpenSpecies}
          onRemove={onRemoveSpecies}
          showAll
        />
      </div>
      {actions}
    </div>
  )
}
