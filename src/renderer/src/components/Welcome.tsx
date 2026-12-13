import { FolderPlus, GitBranchPlus, Brain, Lightbulb, ShieldCheck, Palette, Bug, Rocket } from 'lucide-react'
import { useStore } from '../store'
import { addRepository, quickCreateWorktree } from '../actions'

const FEATURES = [
  { icon: <GitBranchPlus size={16} />, title: 'Parallel worktrees', text: 'One click runs git worktree add -b and starts an isolated Claude Code session.' },
  { icon: <Brain size={16} />, title: 'Gary mode', text: 'Thoughts, actions and observations stream beside the terminal.' },
  { icon: <Lightbulb size={16} />, title: '/office-hours', text: 'Six forcing questions, then Approach A/B/C cards to pick from.' },
  { icon: <ShieldCheck size={16} />, title: '/review', text: 'Adversarial score gauge with approve/reject per auto-fix.' },
  { icon: <Palette size={16} />, title: '/design-shotgun', text: 'Three variants side by side, star ratings, regenerate or lock in.' },
  { icon: <Bug size={16} />, title: '/qa & /browse', text: 'Playwright screenshots and a console that flags JS and CSS issues.' },
  { icon: <Rocket size={16} />, title: '/ship', text: 'PR checks, mergeability and review state before you merge.' }
]

export function Welcome() {
  const repos = useStore((s) => s.settings?.repositories ?? [])
  return (
    <div className="flex h-full items-center justify-center overflow-y-auto p-8">
      <div className="max-w-[720px]">
        <h1 className="text-[22px] font-semibold text-ink-100">Run a team of Claude Code agents on Windows</h1>
        <p className="mt-2 text-[13px] text-ink-400">
          Every task gets its own git worktree, branch and ConPTY-backed Claude Code process. Switch between them freely; they keep working in the background.
        </p>
        <div className="mt-5 flex gap-2">
          {repos.length ? (
            <button className="btn-primary px-4 py-2 text-[13px]" onClick={() => void quickCreateWorktree()}>
              <GitBranchPlus size={15} /> New worktree
            </button>
          ) : (
            <button className="btn-primary px-4 py-2 text-[13px]" onClick={() => void addRepository()}>
              <FolderPlus size={15} /> Add a repository
            </button>
          )}
          <button className="btn-outline px-4 py-2 text-[13px]" onClick={() => useStore.getState().openDialog('settings')}>
            Settings
          </button>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card flex gap-3 p-3">
              <span className="mt-0.5 text-accent">{f.icon}</span>
              <div>
                <div className="text-[12.5px] font-semibold text-ink-100">{f.title}</div>
                <div className="text-[12px] text-ink-400">{f.text}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
