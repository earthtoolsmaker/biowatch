import { createPortal } from 'react-dom'
import InfoTooltip from './InfoTooltip'

/** Keep controls beside their owning view while displaying them in the study's settings sidebar. */
export function ViewSettings({ container, onClose, children }) {
  return container
    ? createPortal(
        <div
          className="divide-y divide-border"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.defaultPrevented) {
              event.stopPropagation()
              onClose?.()
            }
          }}
        >
          {children}
        </div>,
        container
      )
    : null
}

export function SettingsSection({ title, children }) {
  return (
    <section className="p-4 space-y-5" aria-label={title}>
      {children}
    </section>
  )
}

export function SettingsField({ label, children, inline = false, description }) {
  return (
    <div className={inline ? 'flex items-center justify-between gap-2' : 'space-y-2'}>
      <div className="flex shrink-0 items-center gap-1">
        <p className="text-sm font-normal">{label}</p>
        {description && <InfoTooltip label={label}>{description}</InfoTooltip>}
      </div>
      {children}
    </div>
  )
}
