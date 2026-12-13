// Settings and session persistence in %APPDATA%\GStack Conductor. The API key is
// encrypted with Electron safeStorage (DPAPI on Windows) and never sent to the renderer.
import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Session, Settings } from '@shared/types'

const dir = () => app.getPath('userData')
const file = (name: string) => join(dir(), name)

function readJson<T>(name: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(readFileSync(file(name), 'utf8')) }
  } catch {
    return fallback
  }
}

function writeJson(name: string, data: unknown): void {
  mkdirSync(dir(), { recursive: true })
  const tmp = file(name + '.tmp')
  writeFileSync(tmp, JSON.stringify(data, null, 2))
  renameSync(tmp, file(name)) // atomic on NTFS: no half-written settings after a crash
}

type Stored = Omit<Settings, 'hasApiKey'> & { apiKeyEnc?: string }

const DEFAULTS: Stored = {
  repositories: [],
  worktreeRoot: join(homedir(), 'gstack-worktrees'),
  defaultShell: 'powershell',
  wslDistro: '',
  claudeCommand: 'claude',
  claudeArgs: '',
  branchPrefix: 'feat/',
  baseBranch: 'main',
  notifyOnComplete: true,
  notifyOnQaFailure: true,
  idleSeconds: 8,
  minimizeToTray: true
}

let cache: Stored | null = null

function load(): Stored {
  if (!cache) cache = readJson<Stored>('settings.json', DEFAULTS)
  return cache
}

export function getSettings(): Settings {
  const { apiKeyEnc, ...rest } = load()
  return { ...rest, hasApiKey: !!apiKeyEnc }
}

export function setSettings(patch: Partial<Settings>): Settings {
  const { hasApiKey: _ignored, ...clean } = patch
  cache = { ...load(), ...clean }
  writeJson('settings.json', cache)
  return getSettings()
}

export function setApiKey(key: string | null): Settings {
  const s = load()
  if (!key) delete s.apiKeyEnc
  else if (safeStorage.isEncryptionAvailable()) s.apiKeyEnc = safeStorage.encryptString(key).toString('base64')
  else throw new Error('Windows data protection is unavailable; refusing to store the key in plain text.')
  writeJson('settings.json', s)
  return getSettings()
}

export function getApiKey(): string | undefined {
  const enc = load().apiKeyEnc
  if (!enc) return undefined
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'))
  } catch {
    return undefined
  }
}

// ---- sessions ----

export function loadSessions(): Session[] {
  const data = readJson<{ sessions: Session[] }>('sessions.json', { sessions: [] })
  return data.sessions
    .filter((s) => existsSync(s.worktreePath))
    .map((s) => ({ ...s, status: 'stopped' as const, pid: undefined }))
}

export function saveSessions(sessions: Session[]): void {
  writeJson('sessions.json', { sessions: sessions.map(({ pid: _pid, ...s }) => s) })
}

// ---- child PIDs, for orphan cleanup after a crash ----

export function loadPids(): number[] {
  return readJson<{ pids: number[] }>('pids.json', { pids: [] }).pids
}

export function savePids(pids: number[]): void {
  writeJson('pids.json', { pids })
}
