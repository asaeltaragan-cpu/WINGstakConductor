// Windows process-tree lifecycle. ConPTY closes the shell, but grandchildren such as
// claude.exe / node.exe / playwright browsers can survive it; `taskkill /T /F` takes the
// whole tree down. PIDs are persisted so a crash of this app can be cleaned up on next start.
import { execFileSync } from 'node:child_process'
import { loadPids, savePids } from './settings'
import { run } from './exec'

const live = new Set<number>()

export function track(pid: number): void {
  live.add(pid)
  savePids([...live])
}

export function untrack(pid: number): void {
  live.delete(pid)
  savePids([...live])
}

export async function killTree(pid: number): Promise<void> {
  if (process.platform === 'win32') await run('taskkill', ['/PID', String(pid), '/T', '/F'], { timeoutMs: 10_000 })
  else {
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      /* already gone */
    }
  }
  untrack(pid)
}

/** Synchronous variant for app quit, when the event loop may not get another turn. */
export function killAllSync(): void {
  for (const pid of live) {
    try {
      if (process.platform === 'win32')
        execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      else process.kill(-pid, 'SIGKILL')
    } catch {
      /* already gone */
    }
  }
  live.clear()
  savePids([])
}

const SHELL_NAMES = /^(powershell|pwsh|cmd|wsl|conhost|OpenConsole)\.exe$/i

/** Kill shells left over from a previous run that crashed. Only touches PIDs we recorded
 *  that still belong to a shell image, so a recycled PID of an unrelated program is spared. */
export async function cleanupOrphans(): Promise<number> {
  const pids = loadPids()
  let killed = 0
  for (const pid of pids) {
    if (process.platform !== 'win32') continue
    const r = await run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { timeoutMs: 5000 })
    const image = /^"([^"]+)"/.exec(r.stdout.trim())?.[1]
    if (image && SHELL_NAMES.test(image)) {
      await run('taskkill', ['/PID', String(pid), '/T', '/F'], { timeoutMs: 10_000 })
      killed++
    }
  }
  savePids([])
  return killed
}
