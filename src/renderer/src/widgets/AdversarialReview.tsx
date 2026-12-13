import { useMemo } from 'react'
import { ShieldCheck, Play, Check, X, Wand2, FileCode, Send } from 'lucide-react'
import type { ReviewArtifact, ReviewFinding, Session } from '@shared/types'
import { attempt, useStore } from '../store'
import { sendPrompt } from '../actions'
import { WidgetShell, Empty, Severity } from './common'
import { applyReviewPrompt, reviewPrompt } from './prompts'

export function AdversarialReview({ session }: { session: Session }) {
  const review = useStore((s) => s.artifacts[session.id]?.review)

  const run = () => void sendPrompt(session.id, reviewPrompt(session.baseBranch), 'Adversarial review started')

  const setDecision = (f: ReviewFinding, decision: ReviewFinding['decision']) => {
    // Read the latest state, not this render's `review`: two quick clicks must both stick.
    const current = useStore.getState().artifacts[session.id]?.review
    if (!current) return
    const next: ReviewArtifact = { ...current, findings: current.findings.map((x) => (x.id === f.id ? { ...x, decision } : x)) }
    // Optimistic update; the file write echoes back through the artifact watcher.
    useStore.setState((s) => ({ artifacts: { ...s.artifacts, [session.id]: { ...(s.artifacts[session.id] ?? { qaScreenshots: [] }), review: next } } }))
    void attempt(() => window.api.artifacts.write(session.id, 'review', next))
  }

  const counts = useMemo(() => {
    const f = review?.findings ?? []
    return {
      fixed: f.filter((x) => x.autoFixed).length,
      open: f.filter((x) => !x.autoFixed).length,
      decided: f.filter((x) => x.decision && x.decision !== 'pending').length,
      total: f.length
    }
  }, [review])

  const categories = useMemo(() => {
    const m = new Map<string, ReviewFinding[]>()
    for (const f of review?.findings ?? []) m.set(f.category, [...(m.get(f.category) ?? []), f])
    return [...m.entries()]
  }, [review])

  return (
    <WidgetShell
      title="Adversarial Review"
      subtitle={`/review against ${session.baseBranch}`}
      actions={
        <button className={review ? 'btn-outline' : 'btn-primary'} onClick={run}>
          <Play size={12} /> {review ? 'Re-run' : 'Run review'}
        </button>
      }
    >
      {!review ? (
        <Empty icon={<ShieldCheck size={28} />} title="No review yet">
          Claude attacks the branch like a hostile reviewer — error handling, privacy, auth & 2FA, security, tests — scores it, auto-fixes what is safe and scores again.
        </Empty>
      ) : (
        <>
          <div className="card flex items-center gap-5 p-4">
            <Gauge before={review.scoreBefore} after={review.scoreAfter} />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-ink-400">Quality score</div>
              <div className="text-[20px] font-semibold text-ink-100">
                {review.scoreBefore} <span className="text-ink-500">→</span> <span className={review.scoreAfter >= review.scoreBefore ? 'text-emerald-300' : 'text-red-300'}>{review.scoreAfter}</span>
                <span className="text-[13px] text-ink-500"> /10</span>
              </div>
              {review.summary && <p className="mt-1 text-[12px] text-ink-300">{review.summary}</p>}
              <div className="mt-2 flex gap-2 text-[11px]">
                <span className="chip bg-emerald-500/15 text-emerald-300">
                  <Wand2 size={10} /> {counts.fixed} auto-fixed
                </span>
                <span className="chip bg-amber-500/15 text-amber-300">{counts.open} need a decision</span>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {categories.map(([cat, list]) => (
              <div key={cat}>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{cat}</div>
                <div className="space-y-2">
                  {list.map((f) => (
                    <FindingRow key={f.id} f={f} onDecide={(d) => setDecision(f, d)} onOpen={() => f.file && void window.api.shell.openPath(`${session.worktreePath}\\${f.file.replace(/\//g, '\\')}`)} />
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="sticky -bottom-4 -mx-4 mt-4 flex items-center gap-2 border-t border-ink-800 bg-ink-900 px-4 pb-4 pt-3">
            <span className="flex-1 text-[11.5px] text-ink-400">
              {counts.decided}/{counts.total} decided
            </span>
            <button className="btn-primary" disabled={counts.decided === 0} onClick={() => void sendPrompt(session.id, applyReviewPrompt(review.findings), 'Decisions sent to Claude')}>
              <Send size={12} /> Apply decisions
            </button>
          </div>
        </>
      )}
    </WidgetShell>
  )
}

function FindingRow({ f, onDecide, onOpen }: { f: ReviewFinding; onDecide: (d: ReviewFinding['decision']) => void; onOpen: () => void }) {
  const d = f.decision ?? 'pending'
  return (
    <div className={`rounded-md border bg-ink-850 p-2.5 ${d === 'approved' ? 'border-emerald-700/60' : d === 'rejected' ? 'border-red-800/60 opacity-75' : 'border-ink-700'}`}>
      <div className="flex items-start gap-2">
        <Severity level={f.severity} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[12.5px] text-ink-100">
            {f.title}
            {f.autoFixed && (
              <span className="chip bg-emerald-500/15 text-emerald-300">
                <Wand2 size={10} /> fixed
              </span>
            )}
          </div>
          {f.detail && <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-400">{f.detail}</p>}
          {f.file && (
            <button className="mt-1 flex items-center gap-1 font-mono text-[10.5px] text-sky-300 hover:underline" onClick={onOpen}>
              <FileCode size={10} /> {f.file}
              {f.line ? `:${f.line}` : ''}
            </button>
          )}
        </div>
        <div className="flex shrink-0 gap-1">
          <button
            title={f.autoFixed ? 'Keep this fix' : 'Fix this'}
            className={`rounded p-1.5 ${d === 'approved' ? 'bg-emerald-600 text-white' : 'bg-ink-800 text-ink-400 hover:text-emerald-300'}`}
            onClick={() => onDecide(d === 'approved' ? 'pending' : 'approved')}
          >
            <Check size={12} />
          </button>
          <button
            title={f.autoFixed ? 'Revert this fix' : 'Accept the risk'}
            className={`rounded p-1.5 ${d === 'rejected' ? 'bg-red-700 text-white' : 'bg-ink-800 text-ink-400 hover:text-red-300'}`}
            onClick={() => onDecide(d === 'rejected' ? 'pending' : 'rejected')}
          >
            <X size={12} />
          </button>
        </div>
      </div>
    </div>
  )
}

/** Semicircle gauge: grey arc = before, coloured arc = after. */
function Gauge({ before, after }: { before: number; after: number }) {
  const R = 42
  const C = Math.PI * R
  const frac = (n: number) => Math.max(0, Math.min(10, n)) / 10
  const color = after >= 8 ? '#7fcf8b' : after >= 6 ? '#e6c07b' : '#ef6b73'
  return (
    <svg width="110" height="64" viewBox="0 0 110 64" aria-label={`Score ${before} to ${after} out of 10`}>
      <path d="M 13 56 A 42 42 0 0 1 97 56" fill="none" stroke="#262c34" strokeWidth="10" strokeLinecap="round" />
      <path d="M 13 56 A 42 42 0 0 1 97 56" fill="none" stroke="#4b5563" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${C * frac(before)} ${C}`} />
      <path
        d="M 13 56 A 42 42 0 0 1 97 56"
        fill="none"
        stroke={color}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${C * frac(after)} ${C}`}
        style={{ transition: 'stroke-dasharray 600ms ease' }}
      />
      <text x="55" y="54" textAnchor="middle" fontSize="18" fontWeight="700" fill="#eceff2">
        {after}
      </text>
    </svg>
  )
}
