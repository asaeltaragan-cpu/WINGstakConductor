import { create } from 'zustand'
import type { Artifacts, Session, Settings, TraceEvent, WidgetId } from '@shared/types'
import { terminals } from './terminals'

interface Toast {
  id: number
  kind: 'info' | 'error' | 'success'
  text: string
}

interface State {
  sessions: Session[]
  activeId: string | null
  settings: Settings | null
  traces: Record<string, TraceEvent[]>
  artifacts: Record<string, Artifacts>
  rightTab: WidgetId
  rightOpen: boolean
  dialog: null | 'new-worktree' | 'settings'
  toasts: Toast[]
  setActive: (id: string | null) => void
  setRightTab: (t: WidgetId) => void
  toggleRight: () => void
  openDialog: (d: State['dialog']) => void
  toast: (text: string, kind?: Toast['kind']) => void
  dismissToast: (id: number) => void
  setSettings: (s: Settings) => void
}

let toastSeq = 0

export const useStore = create<State>((set, get) => ({
  sessions: [],
  activeId: null,
  settings: null,
  traces: {},
  artifacts: {},
  rightTab: 'traces',
  rightOpen: true,
  dialog: null,
  toasts: [],
  setActive: (id) => {
    set({ activeId: id })
    if (id) {
      void window.api.sessions.markRead(id)
      if (!get().traces[id]) void window.api.traces.get(id).then((t) => set((s) => ({ traces: { ...s.traces, [id]: t } })))
      if (!get().artifacts[id])
        void window.api.artifacts.get(id).then((a) => set((s) => ({ artifacts: { ...s.artifacts, [id]: a } })))
    }
  },
  setRightTab: (t) => set({ rightTab: t, rightOpen: true }),
  toggleRight: () => set((s) => ({ rightOpen: !s.rightOpen })),
  openDialog: (d) => set({ dialog: d }),
  toast: (text, kind = 'info') => {
    const id = ++toastSeq
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }))
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 9000 : 4500)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setSettings: (settings) => set({ settings })
}))

export const activeSession = (s: State) => s.sessions.find((x) => x.id === s.activeId) ?? null

/** Run an async action and surface failures as a toast instead of an unhandled rejection. */
export async function attempt<T>(fn: () => Promise<T>, success?: string): Promise<T | undefined> {
  try {
    const r = await fn()
    if (success) useStore.getState().toast(success, 'success')
    return r
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    useStore.getState().toast(msg, 'error')
    return undefined
  }
}

const MAX_TRACES = 2000

export function initStore(): void {
  const api = window.api
  void api.settings.get().then((settings) => useStore.setState({ settings }))
  void api.sessions.list().then((sessions) => {
    useStore.setState({ sessions })
    if (sessions[0]) useStore.getState().setActive(sessions[0].id)
  })
  api.events.onSessions((sessions) => {
    const { activeId, sessions: before } = useStore.getState()
    for (const s of sessions) {
      const prev = before.find((b) => b.id === s.id)
      if (s.status === 'starting' && prev?.status !== 'starting') {
        terminals.restart(s.id)
        // The process may have been started without a size (Play button, widget auto-start):
        // match it to the visible terminal at once, or the TUI draws for the wrong width.
        const size = terminals.fit(s.id)
        if (size) void api.sessions.resize(s.id, size.cols, size.rows)
      }
    }
    useStore.setState({ sessions })
    if (activeId && !sessions.some((s) => s.id === activeId)) useStore.getState().setActive(sessions[0]?.id ?? null)
    for (const id of terminals.ids()) if (!sessions.some((s) => s.id === id)) terminals.dispose(id)
  })
  api.events.onData((id, data, end) => terminals.write(id, data, end))
  api.events.onTrace((id, evs) =>
    useStore.setState((s) => {
      const merged = [...(s.traces[id] ?? []), ...evs]
      return { traces: { ...s.traces, [id]: merged.slice(-MAX_TRACES) } }
    })
  )
  api.events.onArtifacts((id, a) => useStore.setState((s) => ({ artifacts: { ...s.artifacts, [id]: a } })))
  api.events.onFocusSession((id) => useStore.getState().setActive(id))
}
