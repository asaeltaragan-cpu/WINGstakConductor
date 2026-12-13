// Cross-component actions.
import { attempt, useStore } from './store'

/** The sidebar "+": one click = `git worktree add -b <auto-branch>` in the current repo + a Claude session. */
export async function quickCreateWorktree(repoPath?: string): Promise<void> {
  const st = useStore.getState()
  const active = st.sessions.find((s) => s.id === st.activeId)
  const repo = repoPath ?? active?.repoPath ?? st.settings?.repositories[0]
  if (!repo) {
    st.openDialog('new-worktree')
    return
  }
  st.toast('Creating worktree…')
  const s = await attempt(() => window.api.sessions.createWorktree({ repoPath: repo, startClaude: true }))
  if (s) {
    useStore.getState().setActive(s.id)
    useStore.getState().toast(`Worktree ${s.branch} ready`, 'success')
  }
}

export async function addRepository(): Promise<string | null> {
  const path = await window.api.settings.pickFolder('Choose a git repository')
  if (!path) return null
  if (!(await window.api.settings.validateRepo(path))) {
    useStore.getState().toast(`${path} is not a git repository`, 'error')
    return null
  }
  const st = useStore.getState()
  const repos = Array.from(new Set([...(st.settings?.repositories ?? []), path]))
  const settings = await window.api.settings.set({ repositories: repos })
  st.setSettings(settings)
  return path
}

/** Send a prompt to the active session's Claude Code, starting it if needed. */
export async function sendPrompt(sessionId: string, text: string, note?: string): Promise<boolean> {
  const st = useStore.getState()
  const s = st.sessions.find((x) => x.id === sessionId)
  if (s && s.status !== 'running' && s.status !== 'idle' && s.status !== 'starting')
    st.toast('Starting Claude Code first — the prompt follows in a few seconds…')
  const ok = await attempt(() => window.api.sessions.sendPrompt(sessionId, text), note)
  return !!ok
}

/** URL for a worktree file, served by the main process's conductor: protocol. */
export function fileUrl(sessionId: string, relPath: string, bust?: number | string): string {
  const clean = relPath.replace(/\\/g, '/').replace(/^\.?\//, '')
  const enc = clean.split('/').map(encodeURIComponent).join('/')
  return `conductor://session/${encodeURIComponent(sessionId)}/${enc}${bust != null ? `?v=${bust}` : ''}`
}
