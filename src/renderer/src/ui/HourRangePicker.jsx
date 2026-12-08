import * as Popover from '@radix-ui/react-popover'
import { Clock, Maximize2, X } from 'lucide-react'
import { formatHour, formatRange } from '../utils/dayPeriods'

// Keep a text draft in the input until blur/Enter, rather than querying on
// every keystroke. Unlike input[type=time], this also supports end-of-day 24:00.
function HourInput({ value, onChange, label }) {
  const formatted = formatHour(value)
  return (
    <label className="flex flex-col gap-1 text-[10px] font-medium text-muted-foreground">
      {label}
      <input
        key={formatted}
        type="text"
        defaultValue={formatted}
        aria-label={label}
        placeholder="HH:MM"
        maxLength={5}
        pattern="([01][0-9]|2[0-3]):[0-5][0-9]|24:00"
        required
        className="w-24 rounded-md border border-border bg-background px-2 py-1.5 text-xs tabular-nums text-foreground outline-none focus:ring-2 focus:ring-blue-500"
        onBlur={(event) => {
          const input = event.currentTarget
          if (!input.validity.valid) {
            input.value = formatted
            return
          }
          const [hours, minutes] = input.value.split(':').map(Number)
          const next = hours + minutes / 60
          if (next !== value) onChange(next)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            if (event.currentTarget.reportValidity()) event.currentTarget.blur()
          }
          if (event.key === 'Escape') event.currentTarget.value = formatted
        }}
      />
    </label>
  )
}

/** Precise camera-local clock ranges for the compact and expanded daily chart. */
export default function HourRangePicker({
  ranges,
  onChange,
  timeMode = 'clock',
  onTimeSelected = onChange,
  setPickerMode,
  pickerOpen,
  onPickerOpenChange,
  onExpand,
  toolbar = false
}) {
  const cleared = ranges.length === 0
  const displayedRanges = cleared ? [{ start: 0, end: 24 }] : ranges
  const label = displayedRanges.map(formatRange).join(', ')
  const update = (index, side, value) => {
    const next = displayedRanges.map((range, i) =>
      i === index ? { ...range, [side]: value } : range
    )
    // Matching endpoints and 00:00 → 24:00 mean all hours, just as dragging
    // a full ring does. Don't apply the drag helper's rounding tolerance here.
    onTimeSelected(
      next.some(({ start, end }) => start === end || Math.abs(end - start) === 24) ? [] : next
    )
  }

  return (
    <div
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border ${
        toolbar
          ? 'h-7 shrink-0 border-border bg-card px-2.5 text-xs text-foreground transition-colors hover:bg-accent'
          : `font-medium py-0.5 ${cleared && !onExpand ? 'px-2' : 'pl-2 pr-1'} ${
              cleared
                ? 'text-slate-500 dark:text-slate-400 bg-slate-50/90 dark:bg-slate-500/10 border-slate-200/70 dark:border-slate-500/30'
                : 'text-blue-700 dark:text-blue-300 bg-blue-50/90 dark:bg-blue-500/15 border-blue-200/70 dark:border-blue-500/30'
            }`
      }`}
    >
      <Popover.Root open={pickerOpen} onOpenChange={onPickerOpenChange}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label="Change time range"
            title={`${label} (camera-local clock time)`}
            className={`inline-flex items-center gap-1.5 min-w-0 truncate cursor-pointer rounded-full px-1 -mx-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:focus-visible:ring-blue-400 ${toolbar ? 'hover:bg-accent data-[state=open]:bg-accent' : cleared ? 'hover:bg-slate-200/70 hover:text-blue-700 dark:hover:bg-slate-500/30 dark:hover:text-blue-300 data-[state=open]:bg-slate-200/70 dark:data-[state=open]:bg-slate-500/30' : 'hover:bg-blue-200/70 dark:hover:bg-blue-500/30 data-[state=open]:bg-blue-200/70 dark:data-[state=open]:bg-blue-500/30'}`}
          >
            {toolbar && (
              <Clock
                size={13}
                className={`shrink-0 ${cleared ? 'text-muted-foreground' : 'text-blue-600 dark:text-blue-400'}`}
              />
            )}
            {toolbar && cleared ? 'Entire day' : label}
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="bottom"
            sideOffset={6}
            collisionPadding={12}
            aria-label="Time range"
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
                onClick={() => setPickerMode?.('solar')}
                aria-pressed={timeMode === 'solar'}
                className={`flex-1 rounded px-2 py-1 text-xs ${timeMode === 'solar' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}
              >
                Solar
              </button>
              <button
                type="button"
                onClick={() => setPickerMode?.('clock')}
                aria-pressed={timeMode === 'clock'}
                className={`flex-1 rounded px-2 py-1 text-xs ${timeMode === 'clock' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}
              >
                Clock
              </button>
            </div>
            <p className="mb-2 text-xs font-medium">Camera-local clock time</p>
            <div className="flex flex-col gap-2">
              {displayedRanges.map((range, index) => (
                <div key={index} className="flex items-end gap-2">
                  <HourInput
                    value={range.start}
                    label={displayedRanges.length > 1 ? `From ${index + 1}` : 'From'}
                    onChange={(value) => update(index, 'start', value)}
                  />
                  <span className="pb-1.5 text-xs text-muted-foreground">→</span>
                  <HourInput
                    value={range.end}
                    label={displayedRanges.length > 1 ? `To ${index + 1}` : 'To'}
                    onChange={(value) => update(index, 'end', value)}
                  />
                </div>
              ))}
            </div>
            <p className="mt-2 max-w-60 text-[10px] text-muted-foreground">
              Use HH:MM (00:00–24:00). An end before the start wraps past midnight.
            </p>
            <button
              type="button"
              onClick={() => onTimeSelected([])}
              className="mt-2 text-xs text-blue-600 hover:underline dark:text-blue-400"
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
            cleared
              ? 'hover:bg-slate-200/70 dark:hover:bg-slate-500/30'
              : 'hover:bg-blue-200/70 dark:hover:bg-blue-500/30'
          }`}
        >
          <Maximize2 size={9} strokeWidth={2.5} />
        </button>
      )}
      {!cleared && (
        <button
          type="button"
          onClick={() => onChange([])}
          aria-label="Clear time filter"
          title="Clear time filter"
          className="flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-blue-200/70 dark:hover:bg-blue-500/30 transition-colors"
        >
          <X size={10} strokeWidth={2.5} />
        </button>
      )}
    </div>
  )
}
