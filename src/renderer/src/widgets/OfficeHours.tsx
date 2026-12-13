import { useEffect, useState } from 'react'
import { Lightbulb, ChevronLeft, ChevronRight, Send, Check, Star, RotateCcw } from 'lucide-react'
import type { OfficeHoursApproach, Session } from '@shared/types'
import { useStore } from '../store'
import { sendPrompt } from '../actions'
import { WidgetShell, Empty } from './common'
import { OFFICE_HOURS_QUESTIONS, chooseApproachPrompt, officeHoursPrompt } from './prompts'

const draftKey = (id: string) => `office-hours:${id}`

export function OfficeHours({ session }: { session: Session }) {
  const artifact = useStore((s) => s.artifacts[session.id]?.officeHours)
  const [mode, setMode] = useState<'wizard' | 'approaches'>(artifact?.approaches?.length ? 'approaches' : 'wizard')
  const [step, setStep] = useState(0)
  const [idea, setIdea] = useState('')
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [sent, setSent] = useState(false)

  // Drafts survive switching sessions/tabs.
  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem(draftKey(session.id)) ?? '{}')
    setIdea(saved.idea ?? '')
    setAnswers(saved.answers ?? {})
    setStep(0)
    setSent(false)
  }, [session.id])
  useEffect(() => {
    localStorage.setItem(draftKey(session.id), JSON.stringify({ idea, answers }))
  }, [session.id, idea, answers])
  useEffect(() => {
    if (artifact?.approaches?.length) setMode('approaches')
  }, [artifact?.approaches?.length])

  const total = OFFICE_HOURS_QUESTIONS.length
  const onIdea = step === 0
  const q = OFFICE_HOURS_QUESTIONS[step - 1]
  const answered = OFFICE_HOURS_QUESTIONS.filter((x) => answers[x.id]?.trim()).length

  const submit = async () => {
    if (await sendPrompt(session.id, officeHoursPrompt(answers, idea), 'Sent to /office-hours')) setSent(true)
  }

  if (mode === 'approaches' && artifact?.approaches?.length)
    return (
      <WidgetShell
        title="Office Hours — approaches"
        subtitle={artifact.chosen ? `Chosen: Approach ${artifact.chosen}` : 'Pick the approach Claude should build'}
        actions={
          <button className="btn-ghost" onClick={() => setMode('wizard')}>
            <RotateCcw size={12} /> Answers
          </button>
        }
      >
        <div className="space-y-3">
          {artifact.approaches.map((a) => (
            <ApproachCard key={a.id} a={a} chosen={artifact.chosen === a.id} onChoose={() => void sendPrompt(session.id, chooseApproachPrompt(a), `Approach ${a.id} sent to Claude`)} />
          ))}
        </div>
      </WidgetShell>
    )

  return (
    <WidgetShell
      title="Office Hours"
      subtitle="YC-style forcing questions → /office-hours"
      actions={
        artifact?.approaches?.length ? (
          <button className="btn-ghost" onClick={() => setMode('approaches')}>
            View approaches
          </button>
        ) : null
      }
    >
      <div className="mb-4 flex items-center gap-1">
        {[0, ...OFFICE_HOURS_QUESTIONS.map((_, i) => i + 1)].map((i) => {
          const done = i === 0 ? !!idea.trim() : !!answers[OFFICE_HOURS_QUESTIONS[i - 1].id]?.trim()
          return (
            <button
              key={i}
              onClick={() => setStep(i)}
              className={`h-1.5 flex-1 rounded-full ${i === step ? 'bg-accent' : done ? 'bg-accent/40' : 'bg-ink-700'}`}
              title={i === 0 ? 'The idea' : OFFICE_HOURS_QUESTIONS[i - 1].title}
            />
          )
        })}
      </div>

      {onIdea ? (
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-accent">Start</div>
          <div className="mt-1 text-[15px] font-semibold text-ink-100">What are you building?</div>
          <p className="mt-1 text-[12px] text-ink-400">One or two sentences. You will then answer {total} forcing questions; Claude pushes back and proposes three approaches.</p>
          <textarea className="input mt-3 h-28 resize-none" placeholder="e.g. A Hebrew-first booking assistant for small clinics that answers WhatsApp messages" value={idea} onChange={(e) => setIdea(e.target.value)} />
        </div>
      ) : (
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-accent">
            Question {step} of {total} · {q.title}
          </div>
          <div className="mt-1 text-[14.5px] font-semibold leading-snug text-ink-100">{q.q}</div>
          <textarea
            key={q.id}
            autoFocus
            className="input mt-3 h-36 resize-none"
            placeholder="Be specific. Names, numbers, things you saw."
            value={answers[q.id] ?? ''}
            onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.ctrlKey) setStep((s) => Math.min(s + 1, total))
            }}
          />
          <div className="mt-1 text-right text-[10.5px] text-ink-500">Ctrl+Enter for next</div>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button className="btn-outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
          <ChevronLeft size={13} /> Back
        </button>
        <span className="flex-1 text-center text-[11px] text-ink-500">{answered}/{total} answered</span>
        {step < total ? (
          <button className="btn-outline" onClick={() => setStep((s) => s + 1)}>
            Next <ChevronRight size={13} />
          </button>
        ) : (
          <button className="btn-primary" disabled={answered === 0} onClick={() => void submit()}>
            <Send size={13} /> Send to /office-hours
          </button>
        )}
      </div>

      {sent && !artifact?.approaches?.length && (
        <div className="mt-5">
          <Empty icon={<Lightbulb size={26} />} title="Claude is working through your answers">
            Approach cards appear here as soon as Claude writes .conductor/office-hours.json. Follow along in the terminal and the Traces tab.
          </Empty>
        </div>
      )}
    </WidgetShell>
  )
}

function ApproachCard({ a, chosen, onChoose }: { a: OfficeHoursApproach; chosen: boolean; onChoose: () => void }) {
  return (
    <div className={`card p-3.5 ${chosen ? 'border-accent ring-1 ring-accent/50' : a.recommended ? 'border-accent/40' : ''}`}>
      <div className="flex items-start gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent-soft text-[13px] font-bold text-accent">{a.id}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13.5px] font-semibold text-ink-100">{a.name}</span>
            {a.recommended && (
              <span className="chip bg-accent-soft text-accent">
                <Star size={10} /> Recommended
              </span>
            )}
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-300">{a.summary}</p>
          <div className="mt-2 flex gap-1.5">
            {a.effort && <span className="chip bg-ink-800 text-ink-300">Effort {a.effort}</span>}
            {a.risk && <span className={`chip ${a.risk === 'high' ? 'bg-red-500/15 text-red-300' : a.risk === 'medium' ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'}`}>Risk {a.risk}</span>}
          </div>
          {(a.pros?.length || a.cons?.length) && (
            <div className="mt-2.5 grid grid-cols-2 gap-3 text-[12px]">
              <ul className="space-y-0.5">
                {a.pros?.map((p) => (
                  <li key={p} className="text-emerald-200/90">+ {p}</li>
                ))}
              </ul>
              <ul className="space-y-0.5">
                {a.cons?.map((c) => (
                  <li key={c} className="text-red-200/80">− {c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <button className={chosen ? 'btn-outline' : 'btn-primary'} onClick={onChoose} disabled={chosen}>
          {chosen ? (
            <>
              <Check size={13} /> Chosen
            </>
          ) : (
            `Build Approach ${a.id}`
          )}
        </button>
      </div>
    </div>
  )
}
