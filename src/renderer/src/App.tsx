import { useEffect } from 'react'
import { activeSession, useStore } from './store'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { TerminalPane } from './components/TerminalPane'
import { RightPanel } from './components/RightPanel'
import { NewWorktreeDialog } from './components/NewWorktreeDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { Toasts } from './components/Toasts'
import { ShipBar } from './widgets/ShipBar'
import { Welcome } from './components/Welcome'
import { quickCreateWorktree } from './actions'

export default function App() {
  const session = useStore(activeSession)
  const dialog = useStore((s) => s.dialog)
  const rightOpen = useStore((s) => s.rightOpen)

  // Global shortcuts (chosen not to collide with Claude Code's own keys):
  // Ctrl+Shift+N new worktree, Ctrl+Shift+O new worktree dialog, Ctrl+1..9 switch session,
  // Ctrl+, settings, Ctrl+Shift+B toggle the GStack panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return
      const st = useStore.getState()
      if (e.key.toLowerCase() === 'n' && e.shiftKey) {
        e.preventDefault()
        void quickCreateWorktree()
      } else if (e.key.toLowerCase() === 'o' && e.shiftKey) {
        e.preventDefault()
        st.openDialog('new-worktree')
      } else if (e.key === ',') {
        e.preventDefault()
        st.openDialog('settings')
      } else if (e.key.toLowerCase() === 'b' && e.shiftKey) {
        e.preventDefault()
        st.toggleRight()
      } else if (/^[1-9]$/.test(e.key)) {
        const target = st.sessions[Number(e.key) - 1]
        if (target) {
          e.preventDefault()
          st.setActive(target.id)
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col border-l border-ink-800">
          {session ? (
            <>
              <ShipBar session={session} />
              <div className="flex min-h-0 flex-1">
                <div className="min-w-0 flex-1">
                  <TerminalPane session={session} />
                </div>
                {rightOpen && <RightPanel session={session} />}
              </div>
            </>
          ) : (
            <Welcome />
          )}
        </main>
      </div>
      {dialog === 'new-worktree' && <NewWorktreeDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      <Toasts />
    </div>
  )
}
