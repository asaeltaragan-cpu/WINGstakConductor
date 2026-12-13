import { useMemo, useState } from 'react'
import {
  Plus,
  FolderGit2,
  Play,
  Square,
  Trash2,
  MoreHorizontal,
  FolderPlus,
  Download,
  FolderOpen,
  Pencil,
  ChevronDown,
  ChevronRight
} from 'lucide-react'
import type { Session, SessionStatus } from '@shared/types'
import { attempt, useStore } from '../store'
import { addRepository, quickCreateWorktree } from '../actions'

const STATUS: Record<SessionStatus, { dot: string; label: string }> = {
  running: { dot: 'bg-emerald-400 animate-pulse', label: 'Working' },
  starting: { dot: 'bg-amber-300 animate-pulse', label: 'Starting' },
  idle: { dot: 'bg-sky-400', label: 'Waiting for you' },
  stopped: { dot: 'bg-ink-600', label: 'Stopped' },
  exited: { dot: 'bg-ink-500', label: 'Exited' },
  error: { dot: 'bg-red-500', label: 'Error' }
}

function basename(p: string) {
  return p.split(/[\\/]/).filter(Boolean).pop() ?? p
}

function ago(ts?: number) {
  if (!ts) return ''
  const s = Math.round((Date.now() - ts) / 1000)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.round(s / 60)}m`
  if (s < 86400) return `${Math.round(s / 3600)}h`
  return `${Math.round(s / 86400)}d`
}

export function Sidebar() {
  const sessions = useStore((s) => s.sessions)
  const settings = useStore((s) => s.settings)
  const activeId = useStore((s) => s.activeId)
  const setActive = useStore((s) => s.setActive)
  const openDialog = useStore((s) => s.openDialog)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const groups = useMemo(() => {
    const repos = new Map<string, Session[]>()
    for (const r of settings?.repositories ?? []) repos.set(r.toLowerCase(), [])
    for (const s of sessions) {
      const k = s.repoPath.toLowerCase()
      if (!repos.has(k)) repos.set(k, [])
      repos.get(k)!.push(s)
    }
    return [...repos.entries()].map(([k, list]) => ({
      key: k,
      path: list[0]?.repoPath ?? settings?.repositories.find((r) => r.toLowerCase() === k) ?? k,
      list
    }))
  }, [sessions, settings])

  return (
    <aside className="flex w-[264px] shrink-0 flex-col bg-ink-900">
      <div className="flex items-center gap-2 px-3 pb-2 pt-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Workspaces</span>
        <span className="chip bg-ink-800 text-ink-400">{sessions.length}</span>
        <div className="flex-1" />
        <button className="btn-ghost px-1.5 py-1" title="Add repository" onClick={() => void addRepository()}>
          <FolderPlus size={14} />
        </button>
      </div>

      <div className="px-3 pb-3">
        <button
          className="btn-primary w-full justify-center py-2 text-[12.5px]"
          title="git worktree add -b <new branch> (Ctrl+Shift+N). Right-click for options."
          onClick={() => void quickCreateWorktree()}
          onContextMenu={(e) => {
            e.preventDefault()
            openDialog('new-worktree')
          }}
        >
          <Plus size={15} strokeWidth={2.5} /> New worktree
        </button>
        <button className="mt-1 w-full text-center text-[11px] text-ink-400 hover:text-ink-200" onClick={() => openDialog('new-worktree')}>
          Name branch, pick base…
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groups.length === 0 && (
          <div className="mx-1 rounded-lg border border-dashed border-ink-700 p-4 text-center text-[12px] text-ink-400">
            Add a git repository to start spinning up parallel Claude Code worktrees.
            <button className="btn-outline mx-auto mt-3" onClick={() => void addRepository()}>
              <FolderPlus size={13} /> Add repository
            </button>
          </div>
        )}
        {groups.map((g) => (
          <div key={g.key} className="mb-2">
            <div className="group flex items-center gap-1 rounded px-1 py-1 text-ink-300">
              <button className="flex min-w-0 flex-1 items-center gap-1" onClick={() => setCollapsed((c) => ({ ...c, [g.key]: !c[g.key] }))}>
                {collapsed[g.key] ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <FolderGit2 size={13} className="shrink-0 text-ink-400" />
                <span className="truncate text-[12px] font-semibold" title={g.path}>
                  {basename(g.path)}
                </span>
              </button>
              <button
                className="btn-ghost invisible p-1 group-hover:visible"
                title="Import existing worktrees"
                onClick={() =>
                  void attempt(async () => {
                    const n = await window.api.sessions.importWorktrees(g.path)
                    useStore.getState().toast(n ? `Imported ${n} worktree(s)` : 'No new worktrees found')
                  })
                }
              >
                <Download size={12} />
              </button>
              <button className="btn-ghost invisible p-1 group-hover:visible" title={`New worktree in ${basename(g.path)}`} onClick={() => void quickCreateWorktree(g.path)}>
                <Plus size={13} />
              </button>
            </div>
            {!collapsed[g.key] &&
              g.list.map((s, i) => (
                <SessionRow
                  key={s.id}
                  s={s}
                  index={sessions.indexOf(s)}
                  active={s.id === activeId}
                  onClick={() => setActive(s.id)}
                  last={i === g.list.length - 1}
                />
              ))}
          </div>
        ))}
      </div>

      <div className="border-t border-ink-800 px-3 py-2 text-[10.5px] text-ink-500">
        Ctrl+1…9 switch · Ctrl+Shift+N new · Ctrl+, settings
      </div>
    </aside>
  )
}

function SessionRow({ s, active, onClick, index }: { s: Session; active: boolean; onClick: () => void; index: number; last: boolean }) {
  const [menu, setMenu] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(s.title)
  const st = STATUS[s.status]
  const live = s.status === 'running' || s.status === 'idle' || s.status === 'starting'

  return (
    <div
      onClick={onClick}
      className={`group relative ml-3 flex cursor-pointer items-start gap-2 rounded-md border-l-2 py-1.5 pl-2 pr-1 ${
        active ? 'border-accent bg-ink-800' : 'border-transparent hover:bg-ink-850'
      }`}
    >
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${st.dot}`} title={st.label} />
      <div className="min-w-0 flex-1">
        {renaming ? (
          <input
            autoFocus
            className="input py-0.5 text-[12.5px]"
            value={title}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              setRenaming(false)
              if (title.trim() && title !== s.title) void window.api.sessions.rename(s.id, title.trim())
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        ) : (
          <div className="flex items-center gap-1.5">
            <span className={`truncate text-[12.5px] ${active ? 'text-ink-100' : 'text-ink-200'} ${s.unread ? 'font-semibold' : ''}`}>{s.title}</span>
            {s.unread && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" title="Needs attention" />}
          </div>
        )}
        <div className="flex items-center gap-1.5 text-[10.5px] text-ink-400">
          <span className="truncate font-mono">{s.branch}</span>
          <span className="shrink-0 text-ink-600">·</span>
          <span className="shrink-0">{st.label}</span>
          {s.lastActivity && <span className="shrink-0 text-ink-500">{ago(s.lastActivity)}</span>}
        </div>
      </div>
      {index < 9 && <span className="mt-0.5 text-[10px] text-ink-600 group-hover:hidden">^{index + 1}</span>}
      <div className="hidden items-center group-hover:flex" onClick={(e) => e.stopPropagation()}>
        {live ? (
          <button className="btn-ghost p-1" title="Stop (kills the whole process tree)" onClick={() => void attempt(() => window.api.sessions.stop(s.id))}>
            <Square size={11} />
          </button>
        ) : (
          <button className="btn-ghost p-1" title="Start Claude Code" onClick={() => void attempt(() => window.api.sessions.start(s.id))}>
            <Play size={11} />
          </button>
        )}
        <button className="btn-ghost p-1" onClick={() => setMenu((m) => !m)}>
          <MoreHorizontal size={13} />
        </button>
      </div>
      {menu && (
        <div
          className="absolute right-1 top-8 z-20 w-52 rounded-md border border-ink-700 bg-ink-850 py-1 shadow-xl"
          onClick={(e) => e.stopPropagation()}
          onMouseLeave={() => setMenu(false)}
        >
          <MenuItem icon={<Pencil size={12} />} label="Rename" onClick={() => (setMenu(false), setRenaming(true))} />
          <MenuItem icon={<FolderOpen size={12} />} label="Open folder in Explorer" onClick={() => (setMenu(false), void window.api.shell.openPath(s.worktreePath))} />
          <div className="my-1 border-t border-ink-700" />
          <MenuItem
            icon={<Trash2 size={12} />}
            danger
            label="Remove worktree…"
            onClick={() => {
              setMenu(false)
              if (!confirm(`Remove worktree "${s.title}"?\n\n${s.worktreePath}\n\nThe folder is deleted, including any uncommitted changes.`)) return
              const delBranch = confirm(`Also delete the local branch ${s.branch}?\n\nOK = delete branch · Cancel = keep branch`)
              void attempt(() => window.api.sessions.remove(s.id, delBranch), delBranch ? 'Worktree and branch removed' : 'Worktree removed, branch kept')
            }}
          />
        </div>
      )}
    </div>
  )
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] ${danger ? 'text-red-300 hover:bg-red-950/40' : 'text-ink-200 hover:bg-ink-700'}`}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  )
}
