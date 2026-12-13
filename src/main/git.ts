// Git worktree orchestration and /ship status via git + the GitHub CLI.
import { existsSync, mkdirSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs'
import { basename, join, isAbsolute, resolve } from 'node:path'
import type { CommandResult, ShipStatus } from '@shared/types'
import { branchToDirName, normalizeWindowsPath, slugifyBranch } from '@shared/paths'
import { git, run } from './exec'
import { PROTOCOL_MD } from './protocol'

const ADJ = ['amber', 'brisk', 'cobalt', 'dusky', 'ember', 'fable', 'gilded', 'hazel', 'ivory', 'jade', 'keen', 'lunar', 'mossy', 'nimble', 'opal', 'quiet', 'russet', 'swift', 'tidal', 'vivid']
const NOUN = ['harbor', 'lantern', 'meadow', 'canyon', 'falcon', 'glacier', 'orchard', 'quarry', 'summit', 'thicket', 'delta', 'beacon', 'cinder', 'fjord', 'grove', 'mesa', 'prism', 'reef', 'spire', 'tundra']

export function autoBranchName(prefix: string): string {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
  return `${prefix}${pick(ADJ)}-${pick(NOUN)}-${Math.random().toString(36).slice(2, 5)}`
}

export async function isGitRepo(path: string): Promise<boolean> {
  const r = await git(path, ['rev-parse', '--is-inside-work-tree'])
  return r.ok && r.stdout.trim() === 'true'
}

export async function repoTopLevel(path: string): Promise<string> {
  const r = await git(path, ['rev-parse', '--show-toplevel'])
  if (!r.ok) throw new Error(`Not a git repository: ${path}\n${r.stderr}`)
  return normalizeWindowsPath(r.stdout.trim())
}

async function branchExists(repo: string, branch: string): Promise<boolean> {
  return (await git(repo, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`])).ok
}

export async function defaultBaseBranch(repo: string, fallback: string): Promise<string> {
  const head = await git(repo, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
  if (head.ok && head.stdout.trim()) return head.stdout.trim().replace(/^origin\//, '')
  if (await branchExists(repo, fallback)) return fallback
  const cur = await git(repo, ['branch', '--show-current'])
  return cur.stdout.trim() || fallback
}

export interface WorktreeInfo {
  path: string
  branch: string
}

export async function listWorktrees(repo: string): Promise<WorktreeInfo[]> {
  const r = await git(repo, ['worktree', 'list', '--porcelain'])
  if (!r.ok) return []
  const out: WorktreeInfo[] = []
  let cur: Partial<WorktreeInfo> = {}
  for (const line of r.stdout.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) cur = { path: normalizeWindowsPath(line.slice(9)) }
    else if (line.startsWith('branch ')) cur.branch = line.slice(7).replace('refs/heads/', '')
    else if (line === '' && cur.path) {
      out.push({ path: cur.path, branch: cur.branch ?? '(detached)' })
      cur = {}
    }
  }
  return out
}

/**
 * git worktree add -b <branch> <root>\<repo>\<branch-dir> <base>
 * Fetches first (best effort) so the branch starts from the freshest base.
 */
export async function addWorktree(opts: {
  repo: string
  branch?: string
  baseBranch: string
  worktreeRoot: string
  branchPrefix: string
}): Promise<WorktreeInfo> {
  const repo = await repoTopLevel(opts.repo)
  let branch = opts.branch ? slugifyBranch(opts.branch) : autoBranchName(opts.branchPrefix)
  if (!branch) branch = autoBranchName(opts.branchPrefix)
  while (await branchExists(repo, branch)) branch = `${branch}-${Math.random().toString(36).slice(2, 4)}`

  const root = isAbsolute(opts.worktreeRoot) ? opts.worktreeRoot : resolve(repo, opts.worktreeRoot)
  const path = join(root, basename(repo), branchToDirName(branch))
  if (existsSync(path)) throw new Error(`Folder already exists: ${path}`)
  mkdirSync(join(root, basename(repo)), { recursive: true })

  await git(repo, ['fetch', '--quiet', 'origin', opts.baseBranch], 30_000)
  const remoteBase = (await git(repo, ['rev-parse', '--verify', '--quiet', `origin/${opts.baseBranch}`])).ok
  const base = remoteBase ? `origin/${opts.baseBranch}` : opts.baseBranch

  const r = await git(repo, ['worktree', 'add', '-b', branch, path, base], 120_000)
  if (!r.ok) throw new Error(`git worktree add failed:\n${r.stderr || r.stdout}`)
  if (remoteBase) await git(path, ['branch', '--unset-upstream']) // don't track main; /ship pushes its own upstream
  await prepareConductorDir(path)
  return { path: normalizeWindowsPath(path), branch }
}

/** Create .conductor\ with the artifact protocol and keep it out of git via info/exclude. */
export async function prepareConductorDir(worktree: string): Promise<void> {
  const dir = join(worktree, '.conductor')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'PROTOCOL.md'), PROTOCOL_MD)
  const common = await git(worktree, ['rev-parse', '--git-common-dir'])
  if (!common.ok) return
  const gitDir = resolve(worktree, common.stdout.trim())
  const exclude = join(gitDir, 'info', 'exclude')
  mkdirSync(join(gitDir, 'info'), { recursive: true })
  const current = existsSync(exclude) ? readFileSync(exclude, 'utf8') : ''
  if (!/^\.conductor\/?$/m.test(current)) appendFileSync(exclude, `${current.endsWith('\n') || !current ? '' : '\n'}.conductor/\n`)
}

export async function removeWorktree(repo: string, path: string, deleteBranch: string | null): Promise<CommandResult> {
  const r = await git(repo, ['worktree', 'remove', '--force', path], 60_000)
  if (!r.ok) return r
  await git(repo, ['worktree', 'prune'])
  if (deleteBranch) await git(repo, ['branch', '-D', deleteBranch])
  return r
}

// ---- /ship ----

async function ghAvailable(): Promise<boolean> {
  return (await run('gh', ['--version'], { timeoutMs: 5000 })).ok
}

export async function shipStatus(worktree: string, baseBranch: string): Promise<ShipStatus> {
  const branch = (await git(worktree, ['branch', '--show-current'])).stdout.trim()
  const dirty = (await git(worktree, ['status', '--porcelain'])).stdout.split(/\r?\n/).filter(Boolean).length
  const counts = await git(worktree, ['rev-list', '--left-right', '--count', `origin/${baseBranch}...HEAD`])
  const [behind, ahead] = counts.ok ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0]
  const hasRemote = (await git(worktree, ['rev-parse', '--verify', '--quiet', `origin/${branch}`])).ok
  const gh = await ghAvailable()
  const status: ShipStatus = { branch, ahead: ahead || 0, behind: behind || 0, dirty, hasRemote, ghAvailable: gh }
  if (!gh) return status

  const pr = await run(
    'gh',
    ['pr', 'view', branch, '--json', 'number,url,state,title,mergeable,reviewDecision,isDraft,statusCheckRollup'],
    { cwd: worktree, timeoutMs: 20_000 }
  )
  if (pr.ok) {
    try {
      const j = JSON.parse(pr.stdout)
      status.pr = {
        number: j.number,
        url: j.url,
        state: j.state,
        title: j.title,
        mergeable: j.mergeable,
        reviewDecision: j.reviewDecision || 'NONE',
        isDraft: !!j.isDraft,
        checks: (j.statusCheckRollup ?? []).map((c: any) => ({
          name: c.name ?? c.context ?? 'check',
          status: c.status ?? c.state ?? '',
          conclusion: c.conclusion ?? c.state ?? ''
        }))
      }
    } catch (e) {
      status.error = String(e)
    }
  } else if (!/no pull requests found/i.test(pr.stderr)) status.error = pr.stderr.trim()
  return status
}

export const pushBranch = (worktree: string, branch: string) =>
  git(worktree, ['push', '-u', 'origin', branch], 120_000)

export const createPr = (worktree: string, base: string) =>
  run('gh', ['pr', 'create', '--fill', '--base', base], { cwd: worktree, timeoutMs: 60_000 })

export const mergePr = (worktree: string, method: 'squash' | 'merge' | 'rebase') =>
  run('gh', ['pr', 'merge', `--${method}`, '--delete-branch=false'], { cwd: worktree, timeoutMs: 120_000 })
