import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, X } from 'lucide-react'
import { DailyActivityPolar, DailyActivityLine } from './clock'
import TimeModeToggle from './TimeModeToggle'
import ChartShapeToggle from './chartShapeToggle'
import { SpeciesName } from './timeseries'
import { NORMALIZATION_RAI_100 } from '../../../shared/analysisMetric.js'

/** Compact mode filters hours; expanded mode explains the full daily profile. */
export default function DailyActivityPanel({
  activityData,
  readoutData,
  isLoading,
  metric,
  selectedSpecies,
  palette,
  scientificToCommon,
  timeMode,
  setTimeMode,
  chartShape,
  setChartShape,
  chipSelection,
  setChipSelection,
  arc,
  onArcChange,
  timeRange,
  visualRanges
}) {
  const [expanded, setExpanded] = useState(false)
  const dialogRef = useRef(null)
  const closeRef = useRef(null)

  useEffect(() => {
    if (!expanded) return
    const previousFocus = document.activeElement
    closeRef.current?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setExpanded(false)
      if (event.key === 'Tab') {
        const controls = dialogRef.current.querySelectorAll('button, input, [tabindex="0"]')
        const first = controls[0]
        const last = controls[controls.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [expanded])

  const hasActivity = activityData?.some((row) =>
    selectedSpecies.some(({ scientificName }) => row[scientificName] > 0)
  )
  const needsEffort = metric.normalization === NORMALIZATION_RAI_100
  const hasEffort = activityData?.some((row) => row.effortDays > 0)
  const emptyMessage =
    needsEffort && !hasEffort
      ? `No eligible camera effort for this selection. Set camera timezones and valid deployment start/end times in Deployments.${timeMode === 'solar' ? ' Solar time also needs deployment coordinates.' : ''}`
      : timeMode === 'solar'
        ? 'No solar-time activity for this selection. Solar time requires known UTC instants and deployment coordinates. Check camera timezones and locations in Deployments.'
        : 'No camera-local activity matches this selection.'

  const chart = (expandedChart = false) =>
    isLoading ? (
      <div
        role="status"
        className="h-full flex items-center justify-center text-xs text-muted-foreground"
      >
        Loading…
      </div>
    ) : !hasActivity ? (
      <div
        role="status"
        className="h-full flex items-center justify-center px-3 text-center text-xs text-muted-foreground"
      >
        {emptyMessage}
      </div>
    ) : chartShape === 'polar' ? (
      <DailyActivityPolar
        activityData={activityData}
        readoutData={expandedChart ? readoutData : undefined}
        readOnly={expandedChart}
        metric={metric}
        scientificToCommon={scientificToCommon}
        selectedSpecies={selectedSpecies}
        palette={palette}
        timeMode={timeMode}
        showExactValues={expandedChart}
        periodSelection={expandedChart ? undefined : chipSelection}
        onPeriodSelectionChange={expandedChart ? undefined : setChipSelection}
        onChange={expandedChart ? undefined : onArcChange}
        startTime={arc.start}
        endTime={arc.end}
        mode={timeMode === 'solar' || timeRange.ranges.length > 1 ? 'chips' : 'drag'}
        chipSectors={visualRanges}
      />
    ) : (
      <DailyActivityLine
        activityData={activityData}
        readoutData={expandedChart ? readoutData : undefined}
        showTrackStrip={!expandedChart}
        showHourlyGrid={expandedChart}
        metric={metric}
        scientificToCommon={scientificToCommon}
        selectedSpecies={selectedSpecies}
        palette={palette}
        timeMode={timeMode}
        showExactValues={expandedChart}
        periodSelection={expandedChart ? undefined : chipSelection}
        onPeriodSelectionChange={expandedChart ? undefined : setChipSelection}
        selectedRanges={expandedChart ? [] : visualRanges}
        onArcChange={!expandedChart && timeMode === 'clock' ? onArcChange : undefined}
      />
    )

  return (
    <>
      <div
        title={
          timeMode === 'solar'
            ? 'Daily activity — normalized solar hours'
            : 'Daily activity — camera-local clock time'
        }
        className="w-[280px] shrink-0 h-full rounded border border-border flex flex-col relative"
      >
        <div className="flex items-center justify-between px-2 pt-1 text-[10px] text-muted-foreground">
          <span>Daily activity</span>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Expand daily activity"
            title="Expand daily activity"
            className="rounded p-1 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Maximize2 size={12} />
          </button>
        </div>
        <div className="flex-1 min-h-0 relative overflow-y-auto">{chart()}</div>
      </div>
      {expanded &&
        createPortal(
          <div
            className="fixed inset-0 z-[5000] bg-black/50 flex items-center justify-center p-8 sm:px-16 lg:px-24"
            onClick={() => setExpanded(false)}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="Daily activity"
              className="bg-card rounded-lg shadow-xl w-full h-[min(80vh,50vw)] min-h-[360px] flex flex-col"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="px-5 pt-4 pb-3 flex flex-wrap items-center gap-4 border-b border-border">
                <h2 className="text-sm font-semibold text-foreground">Daily activity</h2>
                <TimeModeToggle mode={timeMode} onChange={setTimeMode} size="small" />
                <ChartShapeToggle value={chartShape} onChange={setChartShape} size="small" />
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Close"
                  className="ml-auto w-7 h-7 shrink-0 rounded-md flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="px-5 pt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {selectedSpecies.map((species, index) => (
                  <span key={species.scientificName} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: palette[index % palette.length] }}
                    />
                    <SpeciesName
                      scientificName={species.scientificName}
                      scientificToCommon={scientificToCommon}
                    />
                  </span>
                ))}
              </div>
              <p className="px-5 pt-2 text-[10px] text-muted-foreground">
                Full day · each species scaled to its own peak · Hover over an hour to see values.
              </p>
              <div className="flex-1 min-h-0 px-5 py-4">{chart(true)}</div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
