import { PanelRight, Settings as Gear, GitBranch } from 'lucide-react'
import { activeSession, useStore } from '../store'

export function TitleBar() {
  const session = useStore(activeSession)
  const toggleRight = useStore((s) => s.toggleRight)
  const rightOpen = useStore((s) => s.rightOpen)
  const openDialog = useStore((s) => s.openDialog)
  const working = useStore((s) => s.sessions.filter((x) => x.status === 'running').length)

  return (
    // Right padding leaves room for the native Windows caption buttons (titleBarOverlay).
    <header className="drag flex h-10 shrink-0 items-center gap-3 border-b border-ink-800 bg-ink-900 pl-3 pr-[150px]">
      <div className="flex items-center gap-2">
        <Logo />
        <span className="text-[13px] font-semibold text-ink-100">GStack Conductor</span>
        <span className="chip bg-ink-800 text-ink-400">Windows</span>
      </div>
      {session && (
        <div className="flex min-w-0 items-center gap-1.5 text-ink-400">
          <span className="text-ink-600">/</span>
          <span className="truncate text-ink-200">{session.title}</span>
          <GitBranch size={12} className="ml-1 shrink-0" />
          <span className="truncate font-mono text-[11.5px]">{session.branch}</span>
        </div>
      )}
      <div className="flex-1" />
      <span className="text-[11px] text-ink-400">{working} working</span>
      <button className="no-drag btn-ghost px-2" title="Settings (Ctrl+,)" onClick={() => openDialog('settings')}>
        <Gear size={15} />
      </button>
      <button
        className={`no-drag btn-ghost px-2 ${rightOpen ? 'text-accent' : ''}`}
        title="Toggle GStack panel (Ctrl+Shift+B)"
        onClick={toggleRight}
      >
        <PanelRight size={15} />
      </button>
    </header>
  )
}

function Logo() {
  return (
    <svg width="18" height="18" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#e08a3c" />
      <rect x="7" y="8" width="18" height="3.5" rx="1.5" fill="#161a1f" />
      <rect x="7" y="14.2" width="13" height="3.5" rx="1.5" fill="#161a1f" />
      <rect x="7" y="20.5" width="15.5" height="3.5" rx="1.5" fill="#161a1f" />
    </svg>
  )
}
