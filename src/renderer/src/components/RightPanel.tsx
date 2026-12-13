import { useCallback, useEffect, useRef, useState } from 'react'
import { Brain, Lightbulb, ShieldCheck, Palette, Bug } from 'lucide-react'
import type { Session, WidgetId } from '@shared/types'
import { useStore } from '../store'
import { TracePanel } from './TracePanel'
import { OfficeHours } from '../widgets/OfficeHours'
import { AdversarialReview } from '../widgets/AdversarialReview'
import { DesignShotgun } from '../widgets/DesignShotgun'
import { QAInspector } from '../widgets/QAInspector'

const TABS: { id: WidgetId; label: string; icon: React.ReactNode; hint: string }[] = [
  { id: 'traces', label: 'Traces', icon: <Brain size={13} />, hint: 'Gary mode: live reasoning traces' },
  { id: 'office-hours', label: 'Office Hours', icon: <Lightbulb size={13} />, hint: '/office-hours' },
  { id: 'review', label: 'Review', icon: <ShieldCheck size={13} />, hint: '/review (adversarial)' },
  { id: 'design-shotgun', label: 'Design', icon: <Palette size={13} />, hint: '/design-shotgun' },
  { id: 'qa', label: 'QA', icon: <Bug size={13} />, hint: '/qa & /browse' }
]

export function RightPanel({ session }: { session: Session }) {
  const tab = useStore((s) => s.rightTab)
  const setTab = useStore((s) => s.setRightTab)
  const artifacts = useStore((s) => s.artifacts[session.id])
  const [width, setWidth] = useState(() => Number(localStorage.getItem('rightWidth')) || 500)
  const dragging = useRef(false)

  const onMove = useCallback((e: MouseEvent) => {
    if (!dragging.current) return
    const w = Math.min(Math.max(window.innerWidth - e.clientX, 340), window.innerWidth - 560)
    setWidth(w)
  }, [])

  useEffect(() => {
    const up = () => {
      if (!dragging.current) return
      dragging.current = false
      document.body.style.cursor = ''
      localStorage.setItem('rightWidth', String(width))
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', up)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', up)
    }
  }, [onMove, width])

  const badge = (id: WidgetId) => {
    if (!artifacts) return null
    if (id === 'review' && artifacts.review) return `${artifacts.review.scoreAfter}/10`
    if (id === 'qa' && artifacts.qa) return artifacts.qa.issues?.length ? String(artifacts.qa.issues.length) : '✓'
    if (id === 'design-shotgun' && artifacts.designShotgun) return String(artifacts.designShotgun.variants.length)
    if (id === 'office-hours' && artifacts.officeHours) return String(artifacts.officeHours.approaches.length)
    return null
  }

  return (
    <section className="relative flex shrink-0 flex-col border-l border-ink-800 bg-ink-900" style={{ width }}>
      <div
        className="absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize"
        onMouseDown={() => {
          dragging.current = true
          document.body.style.cursor = 'col-resize'
        }}
      />
      <nav className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-ink-800 px-2 pt-1.5">
        {TABS.map((t) => {
          const b = badge(t.id)
          return (
            <button
              key={t.id}
              title={t.hint}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-t-md border-b-2 px-2.5 pb-2 pt-1.5 text-[12px] ${
                tab === t.id ? 'border-accent text-ink-100' : 'border-transparent text-ink-400 hover:text-ink-200'
              }`}
            >
              {t.icon}
              {t.label}
              {b && <span className="chip bg-ink-800 text-ink-300">{b}</span>}
            </button>
          )
        })}
      </nav>
      <div className="min-h-0 flex-1 overflow-hidden">
        {tab === 'traces' && <TracePanel session={session} />}
        {tab === 'office-hours' && <OfficeHours session={session} />}
        {tab === 'review' && <AdversarialReview session={session} />}
        {tab === 'design-shotgun' && <DesignShotgun session={session} />}
        {tab === 'qa' && <QAInspector session={session} />}
      </div>
    </section>
  )
}
