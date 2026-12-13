// Small promise wrapper around child_process.execFile with Windows-friendly defaults.
import { execFile } from 'node:child_process'
import type { CommandResult } from '@shared/types'

export function run(
  file: string,
  args: string[],
  opts: { cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv } = {}
): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      {
        cwd: opts.cwd,
        timeout: opts.timeoutMs ?? 60_000,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...opts.env }
      },
      (err, stdout, stderr) => {
        const code = err ? ((err as NodeJS.ErrnoException & { code?: unknown }).code as number | undefined) ?? 1 : 0
        resolve({
          ok: !err,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? (err ? err.message : '')),
          code: typeof code === 'number' ? code : 1
        })
      }
    )
  })
}

export const git = (cwd: string, args: string[], timeoutMs?: number) => run('git', args, { cwd, timeoutMs })
