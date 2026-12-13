import { useEffect, useMemo, useState } from 'react'
import { Bug, Play, Globe, Image as ImageIcon, AlertOctagon, Paintbrush, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import type { QaConsoleEntry, Session } from '@shared/types'
import { classifyLogLine } from '@shared/traceParser'
import { useStore } from '../store'
import { fileUrl, sendPrompt } from '../actions'
import { WidgetShell, Empty } from './common'
import { browsePrompt, qaPrompt } from './prompts'

type LogFilter = 'all' | 'errors' | 'js' | 'css'

export function QAInspector({ session }: { session: Session }) {
  const artifacts = useStore((s) => s.artifacts[session.id])
  const qa = artifacts?.qa
  const [url, setUrl] = useState(() => localStorage.getItem(`qa-url:${session.id}`) ?? 'http://localhost:3000')
  const [task, setTask] = useState('')
  const [selected, setSelected] = useState(0)
  const [filter, setFilter] = useState<LogFilter>('all')

  useEffect(() => localStorage.setItem(`qa-url:${session.id}`, url), [session.id, url])

  const shots = useMemo(() => {
    const own = (qa?.screenshots ?? []).map((s) => ({ file: s.file, caption: s.caption ?? s.file.split('/').pop() }))
    const gstack = (artifacts?.qaScreenshots ?? []).filter((f) => !own.some((o) => o.file === f)).map((f) => ({ file: f, caption: f.split('/').pop() }))
    return [...own, ...gstack]
  }, [qa, artifacts?.qaScreenshots])

  useEffect(() => setSelected(0), [shots.length, session.id])

  const logs = useMemo(() => {
    const entries: (QaConsoleEntry & { flag: ReturnType<typeof classifyLogLine> })[] = (qa?.console ?? []).map((c) => ({
      ...c,
      flag: classifyLogLine(c.text) ?? (c.level === 'error' ? 'error' : null)
    }))
    for (const i of qa?.issues ?? [])
      entries.push({
        level: i.type === 'css' || i.type === 'a11y' ? 'warning' : 'error',
        text: `[${i.type}] ${i.message}${i.selector ? `  ⟶ ${i.selector}` : ''}`,
        flag: i.type === 'css' ? 'css-issue' : i.type === 'js' ? 'js-error' : 'error'
      })
    return entries.filter((e) =>
      filter === 'all' ? true : filter === 'errors' ? e.level === 'error' || !!e.flag : filter === 'js' ? e.flag === 'js-error' : e.flag === 'css-issue'
    )
  }, [qa, filter])

  const jsCount = (qa?.issues ?? []).filter((i) => i.type === 'js').length + (qa?.console ?? []).filter((c) => classifyLogLine(c.text) === 'js-error').length
  const cssCount = (qa?.issues ?? []).filter((i) => i.type === 'css').length + (qa?.console ?? []).filter((c) => classifyLogLine(c.text) === 'css-issue').length
  const shot = shots[selected]

  return (
    <WidgetShell
      title="QA Inspector"
      subtitle={qa?.url ? `Last run: ${qa.url}` : 'Playwright via /qa and /browse'}
      actions={
        qa &&
        (qa.passed === false || (qa.issues?.length ?? 0) > 0 ? (
          <span className="chip bg-red-500/15 text-red-300">
            <XCircle size={11} /> Failing{qa.healthScore != null ? ` · ${qa.healthScore}` : ''}
          </span>
        ) : (
          <span className="chip bg-emerald-500/15 text-emerald-300">
            <CheckCircle2 size={11} /> Passing{qa.healthScore != null ? ` · ${qa.healthScore}` : ''}
          </span>
        ))
      }
    >
      <div className="card mb-4 space-y-2 p-3">
        <div className="flex gap-2">
          <input className="input font-mono text-[12px]" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:3000" />
          <button className="btn-primary shrink-0" disabled={!url.trim()} onClick={() => void sendPrompt(session.id, qaPrompt(url), 'QA run started')}>
            <Play size={12} /> /qa
          </button>
        </div>
        <div className="flex gap-2">
          <input className="input text-[12px]" value={task} onChange={(e) => setTask(e.target.value)} placeholder="/browse task (optional): e.g. sign up with a test account and screenshot each step" />
          <button className="btn-outline shrink-0" disabled={!url.trim()} onClick={() => void sendPrompt(session.id, browsePrompt(url, task), 'Browse task sent')}>
            <Globe size={12} /> /browse
          </button>
        </div>
      </div>

      {!qa && shots.length === 0 ? (
        <Empty icon={<Bug size={28} />} title="No QA results yet">
          Screenshots from Playwright and the browser console appear here live while Claude tests your app.
        </Empty>
      ) : (
        <>
          <div className="card overflow-hidden">
            <div className="flex aspect-video items-center justify-center bg-ink-950">
              {shot ? (
                <img src={fileUrl(session.id, shot.file, shots.length)} alt={shot.caption} className="max-h-full max-w-full cursor-zoom-in object-contain" onClick={() => void window.api.shell.openPath(`${session.worktreePath}\\${shot.file.replace(/\//g, '\\')}`)} />
              ) : (
                <ImageIcon className="text-ink-700" size={30} />
              )}
            </div>
            {shot && <div className="border-t border-ink-800 px-3 py-1.5 text-[11.5px] text-ink-300">{shot.caption}</div>}
            {shots.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto border-t border-ink-800 p-2">
                {shots.map((s, i) => (
                  <button key={s.file} onClick={() => setSelected(i)} className={`h-12 w-20 shrink-0 overflow-hidden rounded border ${i === selected ? 'border-accent' : 'border-ink-700 opacity-70 hover:opacity-100'}`}>
                    <img src={fileUrl(session.id, s.file, shots.length)} alt="" className="h-full w-full object-cover object-top" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card mt-4 overflow-hidden">
            <div className="flex items-center gap-1 border-b border-ink-800 px-2 py-1.5">
              <span className="px-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">Console</span>
              <div className="flex-1" />
              <FilterBtn on={filter === 'all'} onClick={() => setFilter('all')}>
                All
              </FilterBtn>
              <FilterBtn on={filter === 'errors'} onClick={() => setFilter('errors')}>
                <AlertTriangle size={10} /> Problems
              </FilterBtn>
              <FilterBtn on={filter === 'js'} onClick={() => setFilter('js')}>
                <AlertOctagon size={10} /> JS {jsCount}
              </FilterBtn>
              <FilterBtn on={filter === 'css'} onClick={() => setFilter('css')}>
                <Paintbrush size={10} /> CSS {cssCount}
              </FilterBtn>
            </div>
            <div className="max-h-72 overflow-y-auto bg-ink-950 py-1 font-mono text-[11.5px]">
              {logs.length === 0 && <div className="px-3 py-2 text-ink-500">No entries.</div>}
              {logs.map((l, i) => (
                <div
                  key={i}
                  className={`flex gap-2 border-l-2 px-2.5 py-0.5 ${
                    l.flag === 'js-error'
                      ? 'border-red-500 bg-red-950/30 text-red-200'
                      : l.flag === 'css-issue'
                        ? 'border-fuchsia-500 bg-fuchsia-950/25 text-fuchsia-200'
                        : l.level === 'error' || l.flag === 'error'
                          ? 'border-red-800 text-red-300'
                          : l.level === 'warning'
                            ? 'border-amber-700 text-amber-200'
                            : 'border-transparent text-ink-300'
                  }`}
                >
                  <span className="w-11 shrink-0 uppercase text-ink-500">{l.flag === 'js-error' ? 'JS' : l.flag === 'css-issue' ? 'CSS' : l.level}</span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{l.text}</span>
                  {l.source && <span className="shrink-0 text-ink-500">{l.source}</span>}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </WidgetShell>
  )
}

function FilterBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${on ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-200'}`}>
      {children}
    </button>
  )
}
