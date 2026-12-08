import * as Tooltip from '@radix-ui/react-tooltip'

/** Shared styling and keyboard navigation for mutually exclusive view settings. */
export default function SegmentedControl({
  label,
  value,
  onChange,
  options,
  size = 'default',
  fullWidth = false
}) {
  const handleKeyDown = (event, index) => {
    let next
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (index + 1) % options.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (index - 1 + options.length) % options.length
    } else if (event.key === 'Home') {
      next = 0
    } else if (event.key === 'End') {
      next = options.length - 1
    } else {
      return
    }
    event.preventDefault()
    onChange(options[next].value)
    event.currentTarget
      .closest('[role="radiogroup"]')
      ?.querySelectorAll('[role="radio"]')
      [next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`${fullWidth ? 'flex w-full' : 'inline-flex max-w-full'} items-stretch overflow-hidden rounded-md border border-border bg-background`}
    >
      {options.map((option, index) => {
        const selected = value === option.value
        const Icon = option.icon
        const button = (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.ariaLabel || option.label}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`flex min-w-0 items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
              size === 'compact'
                ? 'px-1.5 py-0.5 text-[10px] leading-3'
                : size === 'small'
                  ? 'px-2 py-1.5 text-xs leading-4'
                  : 'px-2.5 py-2 text-sm leading-5'
            } ${fullWidth ? 'flex-1' : ''} ${index > 0 ? 'border-l border-border' : ''} ${
              selected
                ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
                : 'text-muted-foreground hover:bg-accent'
            }`}
          >
            {Icon && <Icon size={size === 'compact' ? 12 : 16} className="shrink-0" />}
            <span>{option.label}</span>
          </button>
        )

        return option.description ? (
          <Tooltip.Root key={option.value}>
            <Tooltip.Trigger asChild>{button}</Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content
                side="bottom"
                sideOffset={8}
                className="z-[10000] max-w-[19rem] rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
              >
                <p className="mb-1 font-medium">{option.ariaLabel || option.label}</p>
                <p className="leading-relaxed text-muted-foreground">{option.description}</p>
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        ) : (
          button
        )
      })}
    </div>
  )
}
