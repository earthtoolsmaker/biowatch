import { ArrowLeft, ChevronRight } from 'lucide-react'
import { Link, NavLink } from 'react-router'

export function Sidebar({ children }) {
  return (
    <aside className="w-56 shrink-0 flex flex-col border-r border-border">
      <header className="flex items-center shrink-0 px-5 py-4 border-b border-border">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft size={16} />
          Dashboard
        </Link>
      </header>
      {children}
    </aside>
  )
}

export function SidebarLink({
  to,
  icon: Icon,
  children,
  end = false,
  indicator = null,
  action = null
}) {
  return (
    <div className="relative">
      <NavLink
        to={to}
        end={end}
        className={({ isActive }) =>
          `w-full flex items-center gap-2 px-3 py-2.5 text-sm transition-colors group rounded-lg ${
            isActive
              ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'
              : 'text-neutral-700 hover:bg-gray-100 dark:text-zinc-400 dark:hover:bg-accent/40 dark:hover:text-foreground'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon size={16} className="shrink-0" />
            <span className="flex-1 text-left">{children}</span>
            {action ? (
              <span className="w-4 shrink-0" aria-hidden="true" />
            ) : (
              indicator || (
                <ChevronRight
                  className={`h-4 w-4 shrink-0 transition-opacity ${
                    isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-50'
                  }`}
                />
              )
            )}
          </>
        )}
      </NavLink>
      {action && <div className="absolute right-2 top-1/2 -translate-y-1/2">{action}</div>}
    </div>
  )
}
