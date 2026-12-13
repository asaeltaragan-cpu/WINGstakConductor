import { useState } from 'react'
import { GitBranchPlus, FolderPlus } from 'lucide-react'
import { activeSession, attempt, useStore } from '../store'
import { addRepository } from '../actions'
import { Modal } from './Modal'

export function NewWorktreeDialog() {
  const settings = useStore((s) => s.settings)
  const active = useStore(activeSession)
  const close = () => useStore.getState().openDialog(null)
  const repos = settings?.repositories ?? []
  const [repo, setRepo] = useState(active?.repoPath ?? repos[0] ?? '')
  const [title, setTitle] = useState('')
  const [branch, setBranch] = useState('')
  const [base, setBase] = useState('')
  const [start, setStart] = useState(true)
  const [busy, setBusy] = useState(false)

  const preview = branch.trim() || (title.trim() ? `${settings?.branchPrefix ?? ''}${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` : '(auto-named)')

  const submit = async () => {
    if (!repo) return
    setBusy(true)
    const derived = branch.trim() || (title.trim() ? preview : undefined)
    const s = await attempt(() =>
      window.api.sessions.createWorktree({ repoPath: repo, title: title || undefined, branch: derived, baseBranch: base || undefined, startClaude: start })
    )
    setBusy(false)
    if (s) {
      useStore.getState().setActive(s.id)
      useStore.getState().toast(`Worktree ${s.branch} ready`, 'success')
      close()
    }
  }

  return (
    <Modal title="New worktree" onClose={close}>
      <div className="space-y-3">
        <div>
          <label className="label">Repository</label>
          <div className="flex gap-2">
            <select className="input" value={repo} onChange={(e) => setRepo(e.target.value)}>
              {repos.length === 0 && <option value="">No repositories yet</option>}
              {repos.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              className="btn-outline shrink-0"
              onClick={async () => {
                const p = await addRepository()
                if (p) setRepo(p)
              }}
            >
              <FolderPlus size={13} /> Add
            </button>
          </div>
        </div>
        <div>
          <label className="label">Task title</label>
          <input className="input" autoFocus placeholder="e.g. Add 2FA to login" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Branch name (optional)</label>
            <input className="input font-mono text-[12px]" placeholder={settings?.branchPrefix + '…'} value={branch} onChange={(e) => setBranch(e.target.value)} />
          </div>
          <div>
            <label className="label">Base branch</label>
            <input className="input font-mono text-[12px]" placeholder="origin default" value={base} onChange={(e) => setBase(e.target.value)} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-ink-300">
          <input type="checkbox" checked={start} onChange={(e) => setStart(e.target.checked)} /> Start Claude Code in the new worktree
        </label>
        <div className="rounded-md bg-ink-950 px-3 py-2 font-mono text-[11px] text-ink-400">
          git worktree add -b <span className="text-accent">{preview}</span> {settings?.worktreeRoot}\…
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn-primary" disabled={!repo || busy} onClick={() => void submit()}>
            <GitBranchPlus size={13} /> {busy ? 'Creating…' : 'Create worktree'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
