import { useCallback, useEffect, useState } from 'react'
import { Rocket, RefreshCw, Upload, GitPullRequest, GitMerge, ExternalLink, CheckCircle2, XCircle, CircleDashed, Circle, Loader2 } from 'lucide-react'
import type { Session, ShipStatus } from '@shared/types'
import { attempt, useStore } from '../store'
import { sendPrompt } from '../actions'
import { shipPrompt } from './prompts'

type Gate = { label: string; state: 'pass' | 'fail' | 'pending' | 'na'; hint?: string }

function checkSummary(st: ShipStatus) {
  const checks = st.pr?.checks ?? []
  const failed = checks.filter((c) => /FAIL|ERROR|CANCEL|TIMED_OUT|ACTION_REQUIRED/i.test(c.conclusion))
  const pending = checks.filter((c) => !c.conclusion || /PENDING|QUEUED|IN_PROGRESS|EXPECTED/i.test(c.status + c.conclusion))
  return { checks, failed, pending, passed: checks.length - failed.length - pending.length }
}

/** Pre-merge validation: every gate must be green before the Merge button unlocks. */
export function gates(st: ShipStatus): Gate[] {
  const { checks, failed, pending } = checkSummary(st)
  const pr = st.pr
  return [
    { label: 'Committed', state: st.dirty === 0 ? 'pass' : 'fail', hint: st.dirty ? `${st.dirty} uncommitted file(s)` : undefined },
    { label: 'Pushed', state: st.hasRemote ? 'pass' : st.ahead ? 'fail' : 'pending', hint: !st.hasRemote ? 'Branch not on origin' : undefined },
    { label: 'Up to date', state: st.behind === 0 ? 'pass' : 'fail', hint: st.behind ? `${st.behind} commit(s) behind the base branch` : undefined },
    { label: 'PR open', state: pr?.state === 'OPEN' ? (pr.isDraft ? 'pending' : 'pass') : pr ? 'na' : 'fail', hint: pr?.isDraft ? 'Draft' : pr && pr.state !== 'OPEN' ? pr.state : undefined },
    {
      label: 'Checks',
      state: !pr ? 'na' : failed.length ? 'fail' : pending.length ? 'pending' : 'pass',
      hint: pr ? (checks.length ? `${checks.length - failed.length - pending.length}/${checks.length} passing` : 'No checks') : undefined
    },
    { label: 'Mergeable', state: !pr ? 'na' : pr.mergeable === 'MERGEABLE' ? 'pass' : pr.mergeable === 'CONFLICTING' ? 'fail' : 'pending', hint: pr?.mergeable === 'CONFLICTING' ? 'Conflicts' : undefined },
    {
      label: 'Review',
      state: !pr ? 'na' : pr.reviewDecision === 'APPROVED' || pr.reviewDecision === 'NONE' ? 'pass' : pr.reviewDecision === 'CHANGES_REQUESTED' ? 'fail' : 'pending',
      hint: pr ? pr.reviewDecision.replace(/_/g, ' ').toLowerCase() : undefined
    }
  ]
}

export function ShipBar({ session }: { session: Session }) {
  const [st, setSt] = useState<ShipStatus | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [method, setMethod] = useState<'squash' | 'merge' | 'rebase'>('squash')

  const refresh = useCallback(async () => {
    setBusy('refresh')
    const r = await attempt(() => window.api.ship.status(session.id))
    if (r) setSt(r)
    setBusy(null)
  }, [session.id])

  useEffect(() => {
    setSt(null)
    void refresh()
    const t = setInterval(() => void refresh(), 60_000)
    return () => clearInterval(t)
  }, [refresh])

  const act = async (name: string, fn: () => Promise<{ ok: boolean; stdout: string; stderr: string }>, ok: string) => {
    setBusy(name)
    const r = await attempt(fn)
    if (r) useStore.getState().toast(r.ok ? ok : (r.stderr || r.stdout).trim().slice(0, 600) || 'Failed', r.ok ? 'success' : 'error')
    await refresh()
  }

  const g = st ? gates(st) : []
  const allGreen = g.length > 0 && g.every((x) => x.state === 'pass')

  return (
    <div className="flex h-11 shrink-0 items-center gap-3 border-b border-ink-800 bg-ink-900 px-3">
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-200">
        <Rocket size={14} className="text-accent" /> Ship
      </div>
      {!st ? (
        <span className="flex items-center gap-1.5 text-[11.5px] text-ink-500">
          <Loader2 size={12} className="animate-spin" /> Checking branch…
        </span>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {g.map((x) => (
            <span
              key={x.label}
              title={x.hint ?? x.label}
              className={`chip shrink-0 ${
                x.state === 'pass'
                  ? 'bg-emerald-500/10 text-emerald-300'
                  : x.state === 'fail'
                    ? 'bg-red-500/15 text-red-300'
                    : x.state === 'pending'
                      ? 'bg-amber-500/10 text-amber-300'
                      : 'bg-ink-800 text-ink-500'
              }`}
            >
              {x.state === 'pass' ? <CheckCircle2 size={11} /> : x.state === 'fail' ? <XCircle size={11} /> : x.state === 'pending' ? <CircleDashed size={11} /> : <Circle size={11} />}
              {x.label}
            </span>
          ))}
          <span className="ml-1 shrink-0 font-mono text-[10.5px] text-ink-500">
            ↑{st.ahead} ↓{st.behind}
          </span>
          {!st.ghAvailable && <span className="chip shrink-0 bg-ink-800 text-ink-400" title="Install the GitHub CLI and run gh auth login">gh CLI not found</span>}
        </div>
      )}
      <div className="flex shrink-0 items-center gap-1">
        <button className="btn-ghost px-1.5" title="Refresh" onClick={() => void refresh()}>
          <RefreshCw size={13} className={busy === 'refresh' ? 'animate-spin' : ''} />
        </button>
        {st && !st.hasRemote && (
          <button className="btn-outline" disabled={!!busy || st.ahead === 0} onClick={() => void act('push', () => window.api.ship.push(session.id), 'Branch pushed')}>
            <Upload size={12} /> Push
          </button>
        )}
        {st && st.ghAvailable && !st.pr && st.hasRemote && (
          <button className="btn-outline" disabled={!!busy} onClick={() => void act('pr', () => window.api.ship.createPr(session.id), 'Pull request created')}>
            <GitPullRequest size={12} /> Create PR
          </button>
        )}
        {st?.pr && (
          <button className="btn-ghost px-1.5" title={`Open PR #${st.pr.number}`} onClick={() => void window.api.shell.openExternal(st.pr!.url)}>
            #{st.pr.number} <ExternalLink size={11} />
          </button>
        )}
        <button className="btn-outline" title="Let Claude run gstack /ship (tests, review, version bump, PR)" onClick={() => void sendPrompt(session.id, shipPrompt(), '/ship sent to Claude')}>
          /ship
        </button>
        {st?.pr?.state === 'OPEN' && (
          <>
            <select className="input w-[84px] py-1 text-[11.5px]" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="squash">squash</option>
              <option value="merge">merge</option>
              <option value="rebase">rebase</option>
            </select>
            <button
              className="btn-primary"
              disabled={!allGreen || !!busy}
              title={allGreen ? `Merge into ${session.baseBranch}` : 'All gates must pass first'}
              onClick={() => void act('merge', () => window.api.ship.merge(session.id, method), `Merged into ${session.baseBranch}`)}
            >
              <GitMerge size={12} /> Merge
            </button>
          </>
        )}
      </div>
    </div>
  )
}
