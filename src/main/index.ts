import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { IPC } from '@shared/ipc'
import type { CreateWorktreeRequest, Settings } from '@shared/types'
import { isInside, normalizeWindowsPath } from '@shared/paths'
import { getSettings, setApiKey, setSettings } from './settings'
import { SessionManager } from './sessions'
import { TranscriptWatcher } from './transcripts'
import { ArtifactWatcher, type ArtifactKey } from './artifacts'
import { TrayController } from './tray'
import { cleanupOrphans, killAllSync } from './processTree'
import { makeIcon } from './icon'
import {
  addWorktree,
  createPr,
  defaultBaseBranch,
  isGitRepo,
  listWorktrees,
  mergePr,
  prepareConductorDir,
  pushBranch,
  removeWorktree,
  repoTopLevel,
  shipStatus
} from './git'

// Serves worktree files (design variants, QA screenshots) to the renderer, confined to worktrees.
protocol.registerSchemesAsPrivileged([
  { scheme: 'conductor', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

// Separate profile for development/testing: settings, sessions and PIDs live here instead of %APPDATA%.
if (process.env.CONDUCTOR_USER_DATA) app.setPath('userData', process.env.CONDUCTOR_USER_DATA)

if (!app.requestSingleInstanceLock()) app.quit()
app.setAppUserModelId('dev.gstack.conductor') // required for Windows toast notifications

let win: BrowserWindow | null = null
let tray: TrayController | null = null
let quitting = false

const sessions = new SessionManager()
const transcripts = new TranscriptWatcher(() => sessions.list())
const artifacts = new ArtifactWatcher(() => sessions.list())

const send = (channel: string, ...args: unknown[]) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#0b0d10',
    title: 'GStack Conductor',
    icon: makeIcon(256),
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#111418', symbolColor: '#cfd5dc', height: 40 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.once('ready-to-show', () => win?.show())
  win.on('close', (e) => {
    if (!quitting && getSettings().minimizeToTray) {
      e.preventDefault()
      win?.hide()
      tray?.notify('Still running', 'GStack Conductor keeps your sessions running in the tray.')
    }
  })
  win.on('focus', () => tray?.setAttention(false))
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function focusSession(id: string): void {
  send(IPC.evFocusSession, id)
}

async function quit(): Promise<void> {
  quitting = true
  await sessions.stopAll()
  app.quit()
}

function wireEvents(): void {
  sessions.on('changed', (list) => {
    send(IPC.evSessions, list)
    tray?.update(list)
  })
  sessions.on('data', (id, data, end) => send(IPC.evData, id, data, end))
  sessions.on('idleAfterInput', (s) => {
    if (transcripts.hasTranscript(s.id)) return // the exact turn-end signal handles it
    onTurnFinished(s.id)
  })
  sessions.on('exited', (s) => {
    if (s.exitCode && getSettings().notifyOnComplete)
      tray?.notify(`${s.title} exited`, `Process ended with code ${s.exitCode}`, s.id)
  })
  transcripts.on('trace', (id, evs) => send(IPC.evTrace, id, evs))
  transcripts.on('turnEnd', (id) => onTurnFinished(id))
  artifacts.on('artifacts', (id, a) => send(IPC.evArtifacts, id, a))
  artifacts.on('qaFailed', (id, qa) => {
    const s = sessions.get(id)
    sessions.markUnread(id)
    if (s && getSettings().notifyOnQaFailure)
      tray?.notify(
        `QA failed — ${s.title}`,
        `${qa.issues?.length ?? 0} issue(s)${qa.healthScore != null ? `, health ${qa.healthScore}` : ''}`,
        id
      )
  })
}

function onTurnFinished(id: string): void {
  const s = sessions.get(id)
  if (!s) return
  const inFront = win?.isFocused() && sessions.focusedId === id
  if (inFront) return
  sessions.markUnread(id)
  if (getSettings().notifyOnComplete) tray?.notify(`${s.title} is ready`, 'Claude finished its turn and is waiting for you.', id)
}

function sessionOrThrow(id: string) {
  const s = sessions.get(id)
  if (!s) throw new Error('Unknown session')
  return s
}

function registerIpc(): void {
  const handle = (ch: string, fn: (...args: any[]) => unknown) => ipcMain.handle(ch, (_e, ...args) => fn(...args))

  handle(IPC.settingsGet, () => getSettings())
  handle(IPC.settingsSet, (patch: Partial<Settings>) => {
    if (patch.repositories) patch.repositories = patch.repositories.map(normalizeWindowsPath)
    if (patch.worktreeRoot) patch.worktreeRoot = normalizeWindowsPath(patch.worktreeRoot)
    return setSettings(patch)
  })
  handle(IPC.settingsSetApiKey, (key: string | null) => setApiKey(key?.trim() || null))
  handle(IPC.pickFolder, async (title?: string) => {
    const r = await dialog.showOpenDialog(win!, { title: title ?? 'Choose folder', properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })

  handle(IPC.sessionsList, () => sessions.list())

  handle(IPC.worktreeCreate, async (req: CreateWorktreeRequest) => {
    const st = getSettings()
    const repo = await repoTopLevel(normalizeWindowsPath(req.repoPath))
    const base = req.baseBranch || (await defaultBaseBranch(repo, st.baseBranch))
    const wt = await addWorktree({
      repo,
      branch: req.branch,
      baseBranch: base,
      worktreeRoot: st.worktreeRoot,
      branchPrefix: st.branchPrefix
    })
    const s = sessions.add({
      title: req.title?.trim() || wt.branch.replace(st.branchPrefix, ''),
      repoPath: repo,
      worktreePath: wt.path,
      branch: wt.branch,
      baseBranch: base
    })
    if (req.startClaude !== false) sessions.start(s.id)
    return sessions.get(s.id)
  })

  // Adopt worktrees that already exist (created outside the app).
  handle(IPC.worktreeImport, async (repoPath: string) => {
    const repo = await repoTopLevel(normalizeWindowsPath(repoPath))
    const base = await defaultBaseBranch(repo, getSettings().baseBranch)
    const known = new Set(sessions.list().map((s) => s.worktreePath.toLowerCase()))
    let added = 0
    for (const wt of await listWorktrees(repo)) {
      if (known.has(wt.path.toLowerCase())) continue
      await prepareConductorDir(wt.path)
      sessions.add({ title: wt.branch, repoPath: repo, worktreePath: wt.path, branch: wt.branch, baseBranch: base })
      added++
    }
    return added
  })

  handle(IPC.worktreeRemove, async (id: string, deleteBranch: boolean) => {
    const s = sessionOrThrow(id)
    await sessions.stop(id)
    if (normalizeWindowsPath(s.worktreePath).toLowerCase() !== s.repoPath.toLowerCase()) {
      const r = await removeWorktree(s.repoPath, s.worktreePath, deleteBranch ? s.branch : null)
      if (!r.ok) throw new Error(r.stderr || 'git worktree remove failed')
    }
    await sessions.remove(id)
    return true
  })

  handle(IPC.sessionStart, (id: string, cols?: number, rows?: number) => sessions.start(id, cols, rows))
  handle(IPC.sessionStop, (id: string) => sessions.stop(id))
  handle(IPC.sessionWrite, (id: string, data: string) => sessions.write(id, data))
  handle(IPC.sessionSendPrompt, async (id: string, text: string) => {
    if (!sessions.isLive(id)) {
      sessions.start(id)
      await new Promise((r) => setTimeout(r, 6000)) // let Claude Code boot before typing into it
    }
    sessions.sendPrompt(id, text)
    return true
  })
  handle(IPC.sessionResize, (id: string, cols: number, rows: number) => sessions.resize(id, cols, rows))
  handle(IPC.sessionBuffer, (id: string) => sessions.buffer(id))
  handle(IPC.sessionRename, (id: string, title: string) => sessions.rename(id, title))
  handle(IPC.sessionMarkRead, (id: string) => sessions.markRead(id))

  handle(IPC.tracesGet, (id: string) => transcripts.events(id))
  handle(IPC.artifactsGet, (id: string) => artifacts.get(sessionOrThrow(id)))
  handle(IPC.artifactWrite, (id: string, key: ArtifactKey, data: unknown) => artifacts.write(sessionOrThrow(id), key, data))

  handle(IPC.shipStatus, (id: string) => {
    const s = sessionOrThrow(id)
    return shipStatus(s.worktreePath, s.baseBranch)
  })
  handle(IPC.shipPush, (id: string) => {
    const s = sessionOrThrow(id)
    return pushBranch(s.worktreePath, s.branch)
  })
  handle(IPC.shipCreatePr, (id: string) => {
    const s = sessionOrThrow(id)
    return createPr(s.worktreePath, s.baseBranch)
  })
  handle(IPC.shipMerge, async (id: string, method: 'squash' | 'merge' | 'rebase') => {
    const s = sessionOrThrow(id)
    const ok = await dialog.showMessageBox(win!, {
      type: 'question',
      buttons: ['Merge', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Merge pull request',
      message: `Merge ${s.branch} into ${s.baseBranch} (${method})?`,
      detail: 'This merges the pull request on GitHub and cannot be undone from here.'
    })
    if (ok.response !== 0) return { ok: false, stdout: '', stderr: 'Cancelled', code: null }
    return mergePr(s.worktreePath, method)
  })

  handle(IPC.openExternal, (url: string) => {
    if (/^https?:\/\//.test(url)) return shell.openExternal(url)
  })
  handle(IPC.openPath, (path: string) => {
    const known = sessions.list().some((s) => isInside(s.worktreePath, path) || isInside(s.repoPath, path))
    if (known && existsSync(path)) return shell.openPath(path)
  })
  handle('repo:validate', (path: string) => isGitRepo(normalizeWindowsPath(path)))
}

function registerProtocol(): void {
  protocol.handle('conductor', (req) => {
    const url = new URL(req.url)
    const [, id, ...rest] = url.pathname.split('/')
    const s = sessions.get(decodeURIComponent(id ?? ''))
    if (!s) return new Response('Unknown session', { status: 404 })
    const target = resolve(s.worktreePath, decodeURIComponent(rest.join('/')))
    if (!isInside(s.worktreePath, target) || !existsSync(target)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(target).toString())
  })
}

app.on('second-instance', () => tray?.show())

app.whenReady().then(async () => {
  const orphans = await cleanupOrphans()
  registerProtocol()
  registerIpc()
  createWindow()
  tray = new TrayController(() => win, focusSession, () => void quit())
  wireEvents()
  tray.update(sessions.list())
  transcripts.start()
  artifacts.start()
  if (orphans) tray.notify('Cleaned up', `Stopped ${orphans} shell(s) left over from the last run.`)
})

app.on('before-quit', () => {
  quitting = true
  transcripts.stop()
  artifacts.stop()
  killAllSync() // no orphaned claude.exe / node.exe after we exit
  tray?.destroy()
})

app.on('window-all-closed', () => {
  if (quitting || !getSettings().minimizeToTray) void quit()
})
