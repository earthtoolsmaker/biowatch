import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import * as Tooltip from '@radix-ui/react-tooltip'

/**
 * Show/hide toggle for the species rail, optionally labelled for the Explore
 * settings sidebar. Active-tinted when the rail is shown.
 */
export default function SpeciesRailToggle({ visible, onToggle, showLabel = false }) {
  const Icon = visible ? PanelRightClose : PanelRightOpen
  const label = visible ? 'Hide species panel' : 'Show species panel'
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          onClick={onToggle}
          aria-label={label}
          aria-pressed={visible}
          className={`${showLabel ? 'w-full px-3 py-2 gap-2 text-sm justify-start' : 'w-7 h-7 justify-center'} rounded-md flex items-center transition-colors ${
            visible
              ? 'text-blue-600 bg-blue-50 hover:bg-blue-100 dark:text-blue-400 dark:bg-blue-500/15 dark:hover:bg-blue-500/25'
              : 'text-muted-foreground hover:bg-accent'
          }`}
        >
          <Icon size={16} />
          {showLabel && <span>Species panel</span>}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="bottom"
          sideOffset={8}
          className="z-[10000] max-w-[16rem] px-3 py-2 bg-popover text-popover-foreground text-xs rounded-md border border-border shadow-md"
        >
          <div className="font-medium mb-1">{label}</div>
          <p className="text-muted-foreground leading-snug">
            The species list also serves as the map legend.
          </p>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
