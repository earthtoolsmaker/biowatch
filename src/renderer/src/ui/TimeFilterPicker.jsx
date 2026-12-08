import * as Popover from '@radix-ui/react-popover'
import { useEffect, useState } from 'react'
import { Clock, Maximize2, X } from 'lucide-react'
import HourRangePicker from './HourRangePicker'
import {
  DAY_PERIOD_ORDER,
  SOLAR_DAY_PERIOD_PRESETS,
  formatRange,
  selectSolarPeriod
} from '../utils/dayPeriods'

/** Shared time filter for the Explore toolbar and expanded daily activity chart. */
export default function TimeFilterPicker({
  timeMode,
  setTimeMode,
  timeRange,
  visualRanges,
  chipSelection,
  setChipSelection,
  onRangesChange,
  onExpand,
  toolbar = false
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerMode, setPickerMode] = useState(timeMode)
  useEffect(() => setPickerMode(timeMode), [timeMode])
  const hasHourFilter = timeRange.ranges.length > 0
  const pickerHasHourFilter = timeMode === pickerMode && hasHourFilter
  const solarSelectionLabel = !hasHourFilter
    ? 'Entire day'
    : chipSelection.size
      ? DAY_PERIOD_ORDER.filter((key) => chipSelection.has(key))
          .map((key) => SOLAR_DAY_PERIOD_PRESETS[key].label)
          .join(', ')
      : `${timeRange.ranges.map(formatRange).join(', ')} solar`
  return pickerMode === 'clock' ? (
    <HourRangePicker
      ranges={pickerHasHourFilter ? visualRanges : []}
      onChange={onRangesChange}
      timeMode={pickerMode}
      onTimeSelected={(ranges) => {
        if (ranges.length) setTimeMode('clock')
        onRangesChange(ranges)
      }}
      setPickerMode={setPickerMode}
      pickerOpen={pickerOpen}
      onPickerOpenChange={setPickerOpen}
      onExpand={onExpand}
      toolbar={toolbar}
    />
  ) : (
    <div
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border ${
        toolbar
          ? 'h-7 shrink-0 border-border bg-card px-2.5 text-xs text-foreground transition-colors hover:bg-accent'
          : `font-medium py-0.5 ${!hasHourFilter && !onExpand ? 'px-2' : 'pl-2 pr-1'} ${
              hasHourFilter
                ? 'text-blue-700 dark:text-blue-300 bg-blue-50/90 dark:bg-blue-500/15 border-blue-200/70 dark:border-blue-500/30'
                : 'text-slate-500 dark:text-slate-400 bg-slate-50/90 dark:bg-slate-500/10 border-slate-200/70 dark:border-slate-500/30'
            }`
      }`}
    >
      <Popover.Root open={pickerOpen} onOpenChange={setPickerOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label="Change solar periods"
            title="Change solar periods"
            className={`inline-flex items-center gap-1.5 min-w-0 truncate cursor-pointer rounded-full px-1 -mx-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:focus-visible:ring-blue-400 ${toolbar ? 'hover:bg-accent data-[state=open]:bg-accent' : hasHourFilter ? 'hover:bg-blue-200/70 dark:hover:bg-blue-500/30 data-[state=open]:bg-blue-200/70 dark:data-[state=open]:bg-blue-500/30' : 'hover:bg-slate-200/70 hover:text-blue-700 dark:hover:bg-slate-500/30 dark:hover:text-blue-300 data-[state=open]:bg-slate-200/70 dark:data-[state=open]:bg-slate-500/30'}`}
          >
            {toolbar && (
              <Clock
                size={13}
                className={`shrink-0 ${hasHourFilter ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground'}`}
              />
            )}
            {solarSelectionLabel}
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="bottom"
            sideOffset={6}
            collisionPadding={12}
            aria-label="Solar periods"
            className="z-[10000] w-72 max-w-[calc(100vw-24px)] rounded-lg border border-border bg-card p-3 text-popover-foreground shadow-md"
          >
            <p className="mb-2 text-xs font-medium">Time of day</p>
            <div
              className="mb-3 flex rounded-md border border-border p-0.5"
              role="group"
              aria-label="Time mode"
            >
              <button
                type="button"
                onClick={() => setPickerMode('solar')}
                aria-pressed="true"
                className="flex-1 rounded px-2 py-1 text-xs bg-accent text-foreground"
              >
                Solar
              </button>
              <button
                type="button"
                onClick={() => setPickerMode('clock')}
                aria-pressed="false"
                className="flex-1 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                Clock
              </button>
            </div>
            <div
              role="group"
              aria-label="Selected solar periods"
              className="grid grid-cols-2 gap-2"
            >
              {DAY_PERIOD_ORDER.map((key) => {
                const period = SOLAR_DAY_PERIOD_PRESETS[key]
                const selected = chipSelection.has(key)
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={period.label}
                    aria-pressed={selected}
                    title={period.description}
                    onClick={() => {
                      setTimeMode('solar')
                      setChipSelection(selectSolarPeriod(chipSelection, key, true))
                    }}
                    className={`cursor-pointer rounded-md border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      selected
                        ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300'
                        : 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
                    }`}
                  >
                    <span className="block text-xs font-medium">{period.label}</span>
                    <span className="block text-[10px] tabular-nums">
                      {formatRange(period.range)}
                    </span>
                  </button>
                )
              })}
            </div>
            <p className="mt-2 text-[10px] text-muted-foreground">
              Combine periods by toggling them on or off. Times are normalized solar hours, not
              local clock time.
            </p>
            <button
              type="button"
              onClick={() => onRangesChange([])}
              className="mt-2 cursor-pointer text-xs text-blue-600 hover:underline dark:text-blue-400"
            >
              Entire day
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {onExpand && (
        <button
          type="button"
          onClick={onExpand}
          aria-label="Expand daily activity"
          title="Expand daily activity"
          className={`flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
            hasHourFilter
              ? 'hover:bg-blue-200/70 dark:hover:bg-blue-500/30'
              : 'hover:bg-slate-200/70 dark:hover:bg-slate-500/30'
          }`}
        >
          <Maximize2 size={9} strokeWidth={2.5} />
        </button>
      )}
      {hasHourFilter && (
        <button
          type="button"
          onClick={() => onRangesChange([])}
          aria-label="Clear time filter"
          title="Show all periods"
          className="flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-blue-200/70 dark:hover:bg-blue-500/30 transition-colors"
        >
          <X size={10} strokeWidth={2.5} />
        </button>
      )}
    </div>
  )
}
