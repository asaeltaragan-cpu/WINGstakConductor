import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  Artifacts,
  CommandResult,
  CreateWorktreeRequest,
  Session,
  Settings,
  ShipStatus,
  TraceEvent
} from '@shared/types'

const invoke = <T>(ch: string, ...args: unknown[]) => ipcRenderer.invoke(ch, ...args) as Promise<T>

function on<A extends unknown[]>(ch: string, cb: (...args: A) => void): () => void {
  const fn = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...(args as A))
  ipcRenderer.on(ch, fn)
  return () => ipcRenderer.removeListener(ch, fn)
}

const api = {
  settings: {
    get: () => invoke<Settings>(IPC.settingsGet),
    set: (patch: Partial<Settings>) => invoke<Settings>(IPC.settingsSet, patch),
    setApiKey: (key: string | null) => invoke<Settings>(IPC.settingsSetApiKey, key),
    pickFolder: (title?: string) => invoke<string | null>(IPC.pickFolder, title),
    validateRepo: (path: string) => invoke<boolean>('repo:validate', path)
  },
  sessions: {
    list: () => invoke<Session[]>(IPC.sessionsList),
    createWorktree: (req: CreateWorktreeRequest) => invoke<Session>(IPC.worktreeCreate, req),
    importWorktrees: (repo: string) => invoke<number>(IPC.worktreeImport, repo),
    remove: (id: string, deleteBranch: boolean) => invoke<boolean>(IPC.worktreeRemove, id, deleteBranch),
    start: (id: string, cols?: number, rows?: number) => invoke<Session>(IPC.sessionStart, id, cols, rows),
    stop: (id: string) => invoke<void>(IPC.sessionStop, id),
    write: (id: string, data: string) => invoke<void>(IPC.sessionWrite, id, data),
    sendPrompt: (id: string, text: string) => invoke<boolean>(IPC.sessionSendPrompt, id, text),
    resize: (id: string, cols: number, rows: number) => invoke<void>(IPC.sessionResize, id, cols, rows),
    buffer: (id: string) => invoke<{ data: string; end: number }>(IPC.sessionBuffer, id),
    rename: (id: string, title: string) => invoke<void>(IPC.sessionRename, id, title),
    markRead: (id: string) => invoke<void>(IPC.sessionMarkRead, id)
  },
  traces: { get: (id: string) => invoke<TraceEvent[]>(IPC.tracesGet, id) },
  artifacts: {
    get: (id: string) => invoke<Artifacts>(IPC.artifactsGet, id),
    write: (id: string, key: 'officeHours' | 'review' | 'designShotgun' | 'qa', data: unknown) =>
      invoke<void>(IPC.artifactWrite, id, key, data)
  },
  ship: {
    status: (id: string) => invoke<ShipStatus>(IPC.shipStatus, id),
    push: (id: string) => invoke<CommandResult>(IPC.shipPush, id),
    createPr: (id: string) => invoke<CommandResult>(IPC.shipCreatePr, id),
    merge: (id: string, method: 'squash' | 'merge' | 'rebase') => invoke<CommandResult>(IPC.shipMerge, id, method)
  },
  shell: {
    openExternal: (url: string) => invoke<void>(IPC.openExternal, url),
    openPath: (path: string) => invoke<void>(IPC.openPath, path)
  },
  events: {
    onSessions: (cb: (s: Session[]) => void) => on<[Session[]]>(IPC.evSessions, cb),
    onData: (cb: (id: string, data: string, end: number) => void) => on<[string, string, number]>(IPC.evData, cb),
    onTrace: (cb: (id: string, evs: TraceEvent[]) => void) => on<[string, TraceEvent[]]>(IPC.evTrace, cb),
    onArtifacts: (cb: (id: string, a: Artifacts) => void) => on<[string, Artifacts]>(IPC.evArtifacts, cb),
    onFocusSession: (cb: (id: string) => void) => on<[string]>(IPC.evFocusSession, cb)
  }
}

export type ConductorApi = typeof api

contextBridge.exposeInMainWorld('api', api)
