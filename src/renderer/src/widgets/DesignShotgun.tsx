import { useEffect, useState } from 'react'
import { Palette, Star, RefreshCw, Lock, Maximize2, X, Sparkles } from 'lucide-react'
import type { DesignShotgunArtifact, DesignVariant, Session } from '@shared/types'
import { attempt, useStore } from '../store'
import { fileUrl, sendPrompt } from '../actions'
import { WidgetShell, Empty } from './common'
import { designShotgunPrompt, lockInPrompt, regeneratePrompt } from './prompts'

const isImage = (f: string) => /\.(png|jpe?g|webp|gif)$/i.test(f)

export function DesignShotgun({ session }: { session: Session }) {
  const art = useStore((s) => s.artifacts[session.id]?.designShotgun)
  const [brief, setBrief] = useState('')
  const [count, setCount] = useState(3)
  const [feedback, setFeedback] = useState('')
  const [zoom, setZoom] = useState<DesignVariant | null>(null)
  const [stamp, setStamp] = useState(Date.now())

  useEffect(() => {
    setStamp(Date.now()) // bust the iframe cache whenever Claude rewrites the variants
    setFeedback(art?.feedback ?? '')
  }, [art?.round, art?.variants?.length, session.id])

  /** Apply a change to the latest artifact (not this render's copy), so quick edits don't clobber each other. */
  const update = (fn: (cur: DesignShotgunArtifact) => DesignShotgunArtifact) => {
    const cur = useStore.getState().artifacts[session.id]?.designShotgun
    if (cur) save(fn(cur))
  }

  const save = (next: DesignShotgunArtifact) => {
    useStore.setState((s) => ({ artifacts: { ...s.artifacts, [session.id]: { ...(s.artifacts[session.id] ?? { qaScreenshots: [] }), designShotgun: next } } }))
    void attempt(() => window.api.artifacts.write(session.id, 'designShotgun', next))
  }

  const rate = (v: DesignVariant, rating: number) => update((cur) => ({ ...cur, variants: cur.variants.map((x) => (x.id === v.id ? { ...x, rating } : x)) }))

  const generate = () => brief.trim() && void sendPrompt(session.id, designShotgunPrompt(brief, count), 'Design shotgun fired')

  return (
    <WidgetShell
      title="Design Shotgun"
      subtitle={art ? `Round ${art.round ?? 1} · ${art.variants.length} variants${art.locked ? ` · locked ${art.locked}` : ''}` : '/design-shotgun'}
    >
      <div className="card mb-4 p-3">
        <label className="label">Brief</label>
        <div className="flex gap-2">
          <input
            className="input"
            placeholder="e.g. Pricing page for a clinic CRM — calm, trustworthy, RTL-ready"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && generate()}
          />
          <select className="input w-[72px]" value={count} onChange={(e) => setCount(Number(e.target.value))} title="Variants">
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                ×{n}
              </option>
            ))}
          </select>
          <button className="btn-primary shrink-0" disabled={!brief.trim()} onClick={generate}>
            <Sparkles size={13} /> Generate
          </button>
        </div>
      </div>

      {!art?.variants?.length ? (
        <Empty icon={<Palette size={28} />} title="No variants yet">
          Claude writes self-contained HTML variants to .conductor/design/ and they render here side by side.
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            {art.variants.map((v) => (
              <div key={v.id} className={`card overflow-hidden ${art.locked === v.id ? 'border-accent ring-1 ring-accent/60' : ''}`}>
                <div className="group relative aspect-[4/5] bg-white">
                  <Preview sessionId={session.id} v={v} stamp={stamp} />
                  <button
                    className="absolute right-1.5 top-1.5 rounded bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={() => setZoom(v)}
                    title="Full size"
                  >
                    <Maximize2 size={12} />
                  </button>
                  {art.locked === v.id && (
                    <span className="absolute left-1.5 top-1.5 chip bg-accent text-ink-950">
                      <Lock size={10} /> Locked
                    </span>
                  )}
                </div>
                <div className="p-2">
                  <div className="truncate text-[12px] font-semibold text-ink-100">{v.label}</div>
                  {v.description && <div className="line-clamp-2 text-[11px] text-ink-400">{v.description}</div>}
                  <Stars value={v.rating ?? 0} onChange={(n) => rate(v, n)} />
                  <button className="btn-outline mt-2 w-full justify-center py-1" disabled={art.locked === v.id} onClick={() => void sendPrompt(session.id, lockInPrompt(v, feedback), `${v.label} locked in`)}>
                    <Lock size={11} /> Lock in
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="card mt-4 p-3">
            <label className="label">Feedback for the next round</label>
            <textarea
              className="input h-20 resize-none"
              placeholder="What to keep, what to drop. e.g. B's typography with A's layout, less purple"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              onBlur={() => art && feedback !== (art.feedback ?? '') && update((cur) => ({ ...cur, feedback }))}
            />
            <div className="mt-2 flex justify-end">
              <button
                className="btn-primary"
                onClick={() => {
                  update((cur) => ({ ...cur, feedback }))
                  const cur = useStore.getState().artifacts[session.id]?.designShotgun ?? art
                  void sendPrompt(session.id, regeneratePrompt(cur.variants, feedback, cur.round ?? 1), 'Regenerating variants')
                }}
              >
                <RefreshCw size={12} /> Regenerate
              </button>
            </div>
          </div>
        </>
      )}

      {zoom && (
        <div className="fixed inset-0 z-40 flex flex-col bg-black/80 p-6" onClick={() => setZoom(null)}>
          <div className="mb-2 flex items-center text-white">
            <span className="flex-1 text-[13px] font-semibold">{zoom.label}</span>
            <button className="rounded p-1 hover:bg-white/10">
              <X size={16} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg bg-white" onClick={(e) => e.stopPropagation()}>
            <Preview sessionId={session.id} v={zoom} stamp={stamp} full />
          </div>
        </div>
      )}
    </WidgetShell>
  )
}

function Preview({ sessionId, v, stamp, full }: { sessionId: string; v: DesignVariant; stamp: number; full?: boolean }) {
  const src = fileUrl(sessionId, v.file, stamp)
  if (isImage(v.file)) return <img src={src} alt={v.label} className={`h-full w-full ${full ? 'object-contain' : 'object-cover object-top'}`} />
  // Scripts allowed for interactive mockups, but no same-origin: the page cannot reach the app.
  return full ? (
    <iframe src={src} title={v.label} sandbox="allow-scripts" className="h-full w-full border-0" />
  ) : (
    <div className="h-full w-full overflow-hidden">
      <iframe src={src} title={v.label} sandbox="allow-scripts" className="pointer-events-none origin-top-left border-0" style={{ width: '400%', height: '400%', transform: 'scale(0.25)' }} />
    </div>
  )
}

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [hover, setHover] = useState(0)
  return (
    <div className="mt-1.5 flex gap-0.5" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} onMouseEnter={() => setHover(n)} onClick={() => onChange(n === value ? 0 : n)} title={`${n} star${n > 1 ? 's' : ''}`}>
          <Star size={15} className={(hover || value) >= n ? 'fill-amber-400 text-amber-400' : 'text-ink-600'} />
        </button>
      ))}
    </div>
  )
}
