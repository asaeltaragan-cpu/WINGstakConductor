import { useEffect, useMemo, useRef, useState } from 'react'
import { Brain, Wrench, CornerDownRight, MessageSquare, User, AlertTriangle, Info, ArrowDownToLine, Search } from 'lucide-react'
import type { Session, TraceEvent, TraceKind } from '@shared/types'
import { useStore } from '../store'

const KIND: Record<TraceKind, { icon: React.ReactNode; color: string; label: string }> = {
  thinking: { icon: <Brain size={12} />, color: 'text-violet-300 border-violet-500/40', label: 'Thought' },
  tool_call: { icon: <Wrench size={12} />, color: 'text-amber-300 border-amber-500/40', label: 'Action' },
  tool_result: { icon: <CornerDownRight size={12} />, color: 'text-ink-300 border-ink-600', label: 'Observation' },
  message: { icon: <MessageSquare size={12} />, color: 'text-emerald-300 border-emerald-500/40', label: 'Decision' },
  user: { icon: <User size={12} />, color: 'text-sky-300 border-sky-500/40', label: 'Prompt' },
  system: { icon: <Info size={12} />, color: 'text-ink-400 border-ink-600', label: 'System' },
  error: { icon: <AlertTriangle size={12} />, color: 'text-red-300 border-red-500/50', label: 'Error' }
}

const FILTERS: { id: string; label: string; kinds: TraceKind[] }[] = [
  { id: 'all', label: 'All', kinds: ['thinking', 'tool_call', 'tool_result', 'message', 'user', 'system', 'error'] },
  { id: 'reasoning', label: 'Reasoning', kinds: ['thinking', 'message', 'user'] },
  { id: 'thinking', label: 'Thoughts only', kinds: ['thinking'] },
  { id: 'actions', label: 'Actions', kinds: ['tool_call', 'tool_result', 'error'] }
]

/** "Gary mode": the model's inner reasoning, tool decisions and observations, separate from the terminal. */
export function TracePanel({ session }: { session: Session }) {
  const traces = useStore((s) => s.traces[session.id]) ?? []
  const [filter, setFilter] = useState('reasoning')
  const [query, setQuery] = useState('')
  const [follow, setFollow] = useState(true)
  const scroller = useRef<HTMLDivElement>(null)

  const visible = useMemo(() => {
    const kinds = FILTERS.find((f) => f.id === filter)!.kinds
    const q = query.toLowerCase()
    return traces.filter((t) => kinds.includes(t.kind) && (!q || t.title.toLowerCase().includes(q) || t.body.toLowerCase().includes(q)))
  }, [traces, filter, query])

  const stats = useMemo(() => {
    const c = { thinking: 0, tool_call: 0, error: 0 }
    for (const t of traces) if (t.kind in c) c[t.kind as keyof typeof c]++
    return c
  }, [traces])

  useEffect(() => {
    if (follow && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [visible.length, follow])

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-ink-800 px-3 py-2">
        <div className="flex rounded-md bg-ink-950 p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded px-2 py-1 text-[11px] ${filter === f.id ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-200'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-500" />
          <input className="input py-1 pl-6 text-[12px]" placeholder="Filter traces" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button className={`btn-ghost p-1.5 ${follow ? 'text-accent' : ''}`} title="Follow live" onClick={() => setFollow((f) => !f)}>
          <ArrowDownToLine size={13} />
        </button>
      </div>
      <div className="flex shrink-0 gap-3 border-b border-ink-800 px-3 py-1.5 text-[11px] text-ink-400">
        <span><b className="text-violet-300">{stats.thinking}</b> thoughts</span>
        <span><b className="text-amber-300">{stats.tool_call}</b> actions</span>
        <span><b className="text-red-300">{stats.error}</b> errors</span>
        <span className="flex-1" />
        <span title="Read from Claude Code's session transcript">source: transcript</span>
      </div>
      <div
        ref={scroller}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3"
        onWheel={(e) => e.deltaY < 0 && setFollow(false)}
      >
        {visible.length === 0 ? (
          <EmptyTraces hasAny={traces.length > 0} />
        ) : (
          visible.map((t) => <TraceCard key={t.id} t={t} />)
        )}
      </div>
    </div>
  )
}

function TraceCard({ t }: { t: TraceEvent }) {
  const k = KIND[t.kind]
  const long = t.body.length > 600
  const [open, setOpen] = useState(t.kind === 'thinking' || t.kind === 'message' ? !long : false)
  const time = new Date(t.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return (
    <div className={`rounded-md border-l-2 bg-ink-850 ${k.color}`}>
      <button className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left" onClick={() => setOpen((o) => !o)}>
        {k.icon}
        <span className="text-[10.5px] font-semibold uppercase tracking-wide">{k.label}</span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-200">{t.body && (t.kind === 'thinking' || t.kind === 'message' || (t.kind === 'user' && t.title === 'Prompt')) ? firstLine(t.body) : t.title}</span>
        <span className="shrink-0 text-[10px] text-ink-500">{time}</span>
      </button>
      {open && t.body && (
        <pre
          className={`max-h-[420px] overflow-auto whitespace-pre-wrap break-words px-3 pb-2.5 text-[12px] leading-relaxed ${
            t.kind === 'thinking' ? 'font-sans italic text-violet-100/90' : t.kind === 'message' ? 'font-sans text-ink-100' : 'font-mono text-[11.5px] text-ink-300'
          }`}
        >
          {t.body}
        </pre>
      )}
    </div>
  )
}

function firstLine(s: string) {
  return s.trim().split('\n')[0].slice(0, 160)
}

function EmptyTraces({ hasAny }: { hasAny: boolean }) {
  return (
    <div className="mt-10 px-6 text-center text-[12px] text-ink-400">
      <Brain size={28} className="mx-auto mb-3 text-ink-600" />
      {hasAny ? (
        'Nothing matches this filter.'
      ) : (
        <>
          <p className="text-ink-200">No reasoning traces yet.</p>
          <p className="mt-2">
            Traces stream in from Claude Code's session transcript as soon as the session starts working: thoughts, the tools it decides to
            call, what it observes and what it concludes — separate from the raw terminal.
          </p>
          <p className="mt-2 text-ink-500">Tip: extended thinking shows up as Thought cards. Toggle it in Claude Code with Tab.</p>
        </>
      )}
    </div>
  )
}
