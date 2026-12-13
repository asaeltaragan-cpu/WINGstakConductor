// Tails Claude Code's session transcript (~/.claude/projects/<encoded cwd>/*.jsonl) for each
// worktree and turns it into reasoning-trace events. Polling, not fs.watch: watch events are
// unreliable on mapped drives, Google Drive folders and \\wsl.localhost shares.
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import type { Session, TraceEvent } from '@shared/types'
import { encodeClaudeProjectDir, windowsToWsl } from '@shared/paths'
import { turnEndId, parseTranscriptLine } from '@shared/traceParser'
import { getSettings } from './settings'
import { run } from './exec'

const MAX_EVENTS = 2000

interface Tail {
  dir: string
  file?: string
  offset: number
  partial: string
  events: TraceEvent[]
  /** False until the first read: history replayed on attach must not fire turn-end notifications. */
  primed: boolean
  /** Message id of the last turn end signalled, so a multi-line message fires once. */
  lastEnd?: string
}

export interface TranscriptEvents {
  trace: [string, TraceEvent[]]
  turnEnd: [string]
}

let wslHome: string | null | undefined

async function resolveWslHome(): Promise<string | null> {
  if (wslHome !== undefined) return wslHome
  const s = getSettings()
  const r = await run('wsl.exe', [...(s.wslDistro ? ['-d', s.wslDistro] : []), '-e', 'sh', '-c', 'wslpath -w ~'], {
    timeoutMs: 15_000
  })
  wslHome = r.ok ? r.stdout.replace(/\0/g, '').trim() || null : null
  return wslHome
}

async function projectsDir(worktree: string): Promise<string | null> {
  if (getSettings().defaultShell === 'wsl') {
    const home = await resolveWslHome()
    return home ? join(home, '.claude', 'projects', encodeClaudeProjectDir(windowsToWsl(worktree))) : null
  }
  const base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
  return join(base, 'projects', encodeClaudeProjectDir(worktree))
}

export class TranscriptWatcher extends EventEmitter<TranscriptEvents> {
  private tails = new Map<string, Tail>()
  private timer?: NodeJS.Timeout
  private seq = 0

  constructor(private getSessions: () => Session[]) {
    super()
  }

  start(): void {
    this.timer = setInterval(() => void this.tick(), 1000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  events(sessionId: string): TraceEvent[] {
    return this.tails.get(sessionId)?.events ?? []
  }

  /** True once a transcript file has been found for the session (turn-end detection is exact). */
  hasTranscript(sessionId: string): boolean {
    return !!this.tails.get(sessionId)?.file
  }

  private nextId = () => `t${++this.seq}`

  private async tick(): Promise<void> {
    for (const s of this.getSessions()) {
      if (s.status === 'stopped' && this.tails.get(s.id)?.file) continue
      let tail = this.tails.get(s.id)
      if (!tail) {
        const dir = await projectsDir(s.worktreePath)
        if (!dir) continue
        tail = { dir, offset: 0, partial: '', events: [], primed: false }
        this.tails.set(s.id, tail)
      }
      this.poll(s.id, tail)
    }
    for (const id of this.tails.keys()) if (!this.getSessions().some((s) => s.id === id)) this.tails.delete(id)
  }

  private poll(sessionId: string, tail: Tail): void {
    if (!existsSync(tail.dir)) return
    // The newest .jsonl is the active conversation (a new one starts on /clear or a restart).
    let newest: { f: string; m: number } | undefined
    for (const f of readdirSync(tail.dir)) {
      if (!f.endsWith('.jsonl')) continue
      const m = statSync(join(tail.dir, f)).mtimeMs
      if (!newest || m > newest.m) newest = { f, m }
    }
    if (!newest) return
    const file = join(tail.dir, newest.f)
    if (file !== tail.file) {
      if (tail.file)
        this.push(sessionId, tail, [
          { id: this.nextId(), sessionId, kind: 'system', ts: Date.now(), title: 'New conversation', body: newest.f, source: 'transcript' }
        ])
      tail.file = file
      tail.offset = 0
      tail.partial = ''
    }
    const size = statSync(file).size
    if (size < tail.offset) tail.offset = 0 // file was rewritten
    if (size === tail.offset) {
      tail.primed = true
      return
    }
    const fd = openSync(file, 'r')
    try {
      const len = Math.min(size - tail.offset, 8 * 1024 * 1024)
      const buf = Buffer.alloc(len)
      readSync(fd, buf, 0, len, tail.offset)
      tail.offset += len
      const text = tail.partial + buf.toString('utf8')
      const lines = text.split('\n')
      tail.partial = lines.pop() ?? ''
      const out: TraceEvent[] = []
      let ended = false
      for (const line of lines) {
        if (!line.trim()) continue
        out.push(...parseTranscriptLine(line, sessionId, this.nextId))
        const end = turnEndId(line)
        if (end && end !== tail.lastEnd) {
          tail.lastEnd = end
          ended = true
        }
      }
      if (out.length) this.push(sessionId, tail, out)
      if (ended && tail.primed) this.emit('turnEnd', sessionId)
      tail.primed = true
    } finally {
      closeSync(fd)
    }
  }

  private push(sessionId: string, tail: Tail, evs: TraceEvent[]): void {
    tail.events.push(...evs)
    if (tail.events.length > MAX_EVENTS) tail.events.splice(0, tail.events.length - MAX_EVENTS)
    this.emit('trace', sessionId, evs)
  }
}
