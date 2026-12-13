import { useEffect, useRef } from 'react'
import { Play, RotateCw } from 'lucide-react'
import type { Session } from '@shared/types'
import { terminals } from '../terminals'
import { attempt } from '../store'

export function TerminalPane({ session }: { session: Session }) {
  const host = useRef<HTMLDivElement>(null)
  const live = session.status === 'running' || session.status === 'idle' || session.status === 'starting'

  // Attach this session's (persistent) xterm element to the pane.
  useEffect(() => {
    const el = host.current
    if (!el) return
    const entry = terminals.get(session.id)
    el.replaceChildren(entry.el)
    const doFit = () => {
      const size = terminals.fit(session.id)
      if (size) void window.api.sessions.resize(session.id, size.cols, size.rows)
    }
    requestAnimationFrame(() => {
      doFit()
      terminals.focus(session.id)
    })
    let t: number | undefined
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t)
      t = window.setTimeout(doFit, 40)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      window.clearTimeout(t)
    }
  }, [session.id])

  const start = () => {
    const size = terminals.fit(session.id)
    void attempt(() => window.api.sessions.start(session.id, size?.cols, size?.rows))
  }

  return (
    <div className="relative h-full w-full bg-ink-950">
      <div ref={host} className="h-full w-full" />
      {!live && (
        <div className="absolute inset-0 flex items-center justify-center bg-ink-950/70 backdrop-blur-[1px]">
          <div className="card w-[360px] p-5 text-center">
            <div className="text-[14px] font-semibold text-ink-100">{session.status === 'exited' ? 'Session ended' : 'Session stopped'}</div>
            <div className="mt-1 break-all font-mono text-[11px] text-ink-400">{session.worktreePath}</div>
            <button className="btn-primary mx-auto mt-4" onClick={start}>
              {session.status === 'exited' ? <RotateCw size={13} /> : <Play size={13} />}
              {session.status === 'exited' ? 'Restart Claude Code' : 'Start Claude Code'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
