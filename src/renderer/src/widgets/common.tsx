import type { ReactNode } from 'react'

export function WidgetShell({ title, subtitle, actions, children }: { title: string; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-ink-800 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-ink-100">{title}</div>
          {subtitle && <div className="truncate text-[11px] text-ink-400">{subtitle}</div>}
        </div>
        {actions}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
    </div>
  )
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="mt-8 px-6 text-center">
      <div className="mx-auto mb-3 flex justify-center text-ink-600">{icon}</div>
      <div className="text-[13px] text-ink-200">{title}</div>
      {children && <div className="mt-2 text-[12px] text-ink-400">{children}</div>}
    </div>
  )
}

const SEV: Record<string, string> = {
  critical: 'bg-red-500/20 text-red-300',
  high: 'bg-orange-500/20 text-orange-300',
  medium: 'bg-amber-500/15 text-amber-300',
  low: 'bg-sky-500/15 text-sky-300'
}

export function Severity({ level }: { level: string }) {
  return <span className={`chip uppercase ${SEV[level] ?? SEV.low}`}>{level}</span>
}
