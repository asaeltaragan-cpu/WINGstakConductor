// SessionManager: one ConPTY-backed shell per worktree, running Claude Code.
import * as pty from 'node-pty'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import type { Session, Settings, ShellKind } from '@shared/types'
import { windowsToWsl } from '@shared/paths'
import { sessionEnv } from '@shared/env'
import { getApiKey, getSettings, loadSessions, saveSessions } from './settings'
import { killTree, track, untrack } from './processTree'

const BUFFER_LIMIT = 2 * 1024 * 1024 // per-session scrollback kept for re-attaching the renderer

interface Live {
  proc: pty.IPty
  buffer: string
  /** Total characters ever produced; lets the renderer splice the buffer and live events exactly. */
  total: number
  pending: string
  flushTimer?: NodeJS.Timeout
  idleTimer?: NodeJS.Timeout
  awaitingTurn: boolean
  /** Set by stop(): the exit that follows is user-initiated, not a crash. */
  stopping?: boolean
}

export interface SessionEvents {
  changed: [Session[]]
  /** sessionId, chunk, offset of the chunk's end in the session's output stream */
  data: [string, string, number]
  /** A turn finished while nobody had the session in front (idle heuristic). */
  idleAfterInput: [Session]
  exited: [Session]
}

function shellCommand(kind: ShellKind, cwd: string, s: Settings): { file: string; args: string[] } {
  switch (kind) {
    case 'pwsh':
      return { file: 'pwsh.exe', args: ['-NoLogo'] }
    case 'cmd':
      return { file: 'cmd.exe', args: [] }
    case 'wsl':
      return {
        file: 'wsl.exe',
        args: [...(s.wslDistro ? ['-d', s.wslDistro] : []), '--cd', windowsToWsl(cwd)]
      }
    default:
      return { file: 'powershell.exe', args: ['-NoLogo'] }
  }
}

export class SessionManager extends EventEmitter<SessionEvents> {
  private sessions = new Map<string, Session>()
  private live = new Map<string, Live>()
  focusedId: string | null = null

  constructor() {
    super()
    for (const s of loadSessions()) this.sessions.set(s.id, s)
  }

  list(): Session[] {
    return [...this.sessions.values()].sort((a, b) => a.createdAt - b.createdAt)
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id)
  }

  private changed(): void {
    saveSessions(this.list())
    this.emit('changed', this.list())
  }

  private patch(id: string, p: Partial<Session>): void {
    const s = this.sessions.get(id)
    if (!s) return
    Object.assign(s, p)
    this.changed()
  }

  add(s: Omit<Session, 'id' | 'status' | 'createdAt' | 'unread'>): Session {
    const session: Session = { ...s, id: randomUUID(), status: 'stopped', createdAt: Date.now(), unread: false }
    this.sessions.set(session.id, session)
    this.changed()
    return session
  }

  rename(id: string, title: string): void {
    this.patch(id, { title })
  }

  markRead(id: string): void {
    this.focusedId = id
    if (this.sessions.get(id)?.unread) this.patch(id, { unread: false })
  }

  markUnread(id: string): void {
    if (this.focusedId !== id) this.patch(id, { unread: true })
  }

  buffer(id: string): { data: string; end: number } {
    const live = this.live.get(id)
    if (!live) return { data: '', end: 0 }
    // Only hand out what has been emitted already; pending bytes arrive as a live event.
    const emitted = live.buffer.slice(0, live.buffer.length - live.pending.length)
    return { data: emitted, end: live.total - live.pending.length }
  }

  isLive(id: string): boolean {
    return this.live.has(id)
  }

  start(id: string, cols = 120, rows = 32, launchClaude = true): Session {
    const s = this.sessions.get(id)
    if (!s) throw new Error('Unknown session')
    if (this.live.has(id)) return s

    const settings = getSettings()
    const { file, args } = shellCommand(settings.defaultShell, s.worktreePath, settings)
    const env: Record<string, string> = {
      ...sessionEnv(process.env),
      CONDUCTOR_SESSION_ID: s.id,
      CONDUCTOR_WORKTREE: s.worktreePath,
      FORCE_COLOR: '1',
      COLORTERM: 'truecolor'
    }
    const key = getApiKey()
    if (key) {
      env.ANTHROPIC_API_KEY = key
      if (settings.defaultShell === 'wsl') env.WSLENV = [env.WSLENV, 'ANTHROPIC_API_KEY/u'].filter(Boolean).join(':')
    }

    let proc: pty.IPty
    try {
      proc = pty.spawn(file, args, {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: s.worktreePath,
        env,
        useConpty: true
      })
    } catch (e) {
      this.patch(id, { status: 'error' })
      throw new Error(`Could not start ${file}: ${(e as Error).message}`)
    }

    const live: Live = { proc, buffer: '', total: 0, pending: '', awaitingTurn: false }
    this.live.set(id, live)
    track(proc.pid)
    this.patch(id, { status: 'starting', pid: proc.pid, exitCode: undefined, lastActivity: Date.now() })

    proc.onData((data) => {
      live.buffer += data
      live.total += data.length
      if (live.buffer.length > BUFFER_LIMIT) live.buffer = live.buffer.slice(-BUFFER_LIMIT)
      live.pending += data
      // Batch IPC at ~60fps: Claude's TUI redraws produce thousands of tiny chunks.
      if (!live.flushTimer)
        live.flushTimer = setTimeout(() => {
          live.flushTimer = undefined
          const chunk = live.pending
          live.pending = ''
          this.emit('data', id, chunk, live.total)
        }, 16)
      this.onActivity(id, live, settings.idleSeconds)
    })

    proc.onExit(({ exitCode }) => {
      if (live.flushTimer) clearTimeout(live.flushTimer)
      if (live.idleTimer) clearTimeout(live.idleTimer)
      if (live.pending) this.emit('data', id, live.pending, live.total)
      const note = `\r\n\x1b[90m[process exited with code ${exitCode}]\x1b[0m\r\n`
      this.emit('data', id, note, live.total + note.length)
      this.live.delete(id)
      untrack(proc.pid)
      this.patch(id, { status: live.stopping ? 'stopped' : 'exited', exitCode, pid: undefined })
      const sess = this.sessions.get(id)
      if (sess && !live.stopping) this.emit('exited', sess)
    })

    if (launchClaude && settings.claudeCommand.trim()) {
      const cmd = [settings.claudeCommand.trim(), settings.claudeArgs.trim()].filter(Boolean).join(' ')
      // Give the shell a moment to print its prompt so the command echoes cleanly.
      setTimeout(() => this.live.get(id)?.proc.write(cmd + '\r'), 600)
    }
    return s
  }

  private onActivity(id: string, live: Live, idleSeconds: number): void {
    const s = this.sessions.get(id)
    if (!s) return
    s.lastActivity = Date.now()
    if (s.status !== 'running') this.patch(id, { status: 'running' })
    if (live.idleTimer) clearTimeout(live.idleTimer)
    live.idleTimer = setTimeout(() => {
      if (!this.live.has(id)) return
      this.patch(id, { status: 'idle' })
      if (live.awaitingTurn) {
        live.awaitingTurn = false
        this.emit('idleAfterInput', this.sessions.get(id)!)
      }
    }, Math.max(2, idleSeconds) * 1000)
  }

  write(id: string, data: string): void {
    const live = this.live.get(id)
    if (!live) return
    if (data.includes('\r')) live.awaitingTurn = true
    live.proc.write(data)
  }

  /** Submit a prompt to the Claude Code TUI. Bracketed paste keeps multi-line text in one message. */
  sendPrompt(id: string, text: string): void {
    const live = this.live.get(id)
    if (!live) throw new Error('Session is not running. Start it first.')
    live.awaitingTurn = true
    const body = text.includes('\n') ? `\x1b[200~${text}\x1b[201~` : text
    live.proc.write(body)
    setTimeout(() => this.live.get(id)?.proc.write('\r'), 120)
  }

  resize(id: string, cols: number, rows: number): void {
    const live = this.live.get(id)
    if (live && cols > 0 && rows > 0) {
      try {
        live.proc.resize(cols, rows)
      } catch {
        /* resize after exit */
      }
    }
  }

  async stop(id: string): Promise<void> {
    const live = this.live.get(id)
    if (!live) return
    const pid = live.proc.pid
    live.stopping = true
    // On Windows, taskkill /T takes down the shell and every descendant (claude.exe, node.exe,
    // browsers); ConPTY then reports the exit. pty.kill() is skipped there: its console-list
    // helper races the tree kill and crashes with "AttachConsole failed".
    if (process.platform !== 'win32') {
      try {
        live.proc.kill()
      } catch {
        /* already closing */
      }
    }
    await killTree(pid)
    this.live.delete(id)
    this.patch(id, { status: 'stopped', pid: undefined })
  }

  async remove(id: string): Promise<void> {
    await this.stop(id)
    this.sessions.delete(id)
    this.changed()
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.live.keys()].map((id) => this.stop(id)))
  }
}
