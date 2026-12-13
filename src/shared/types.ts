// Contracts shared by the main process, the preload bridge and the renderer.

export type ShellKind = 'powershell' | 'pwsh' | 'cmd' | 'wsl'

export interface Settings {
  /** Repositories the user has added (absolute Windows paths). */
  repositories: string[]
  /** Folder new worktrees are created under: <root>\<repo>\<branch>. */
  worktreeRoot: string
  defaultShell: ShellKind
  /** WSL distribution name; empty = the default distribution. */
  wslDistro: string
  /** Command launched in each session once the shell is up. */
  claudeCommand: string
  /** Extra args appended to claudeCommand (e.g. --model claude-opus-5-5). */
  claudeArgs: string
  /** Branch prefix for auto-named worktrees. */
  branchPrefix: string
  baseBranch: string
  notifyOnComplete: boolean
  notifyOnQaFailure: boolean
  /** Seconds of output silence after activity before a turn counts as finished. */
  idleSeconds: number
  minimizeToTray: boolean
  /** True when an API key is stored (the key itself never leaves the main process). */
  hasApiKey: boolean
}

export type SessionStatus = 'stopped' | 'starting' | 'running' | 'idle' | 'exited' | 'error'

export interface Session {
  id: string
  title: string
  repoPath: string
  worktreePath: string
  branch: string
  baseBranch: string
  status: SessionStatus
  pid?: number
  exitCode?: number
  createdAt: number
  lastActivity?: number
  unread: boolean
}

export interface CreateWorktreeRequest {
  repoPath: string
  /** Optional; auto-generated when empty. */
  branch?: string
  baseBranch?: string
  title?: string
  startClaude?: boolean
}

export type TraceKind = 'thinking' | 'tool_call' | 'tool_result' | 'message' | 'user' | 'system' | 'error'

export interface TraceEvent {
  id: string
  sessionId: string
  kind: TraceKind
  ts: number
  title: string
  body: string
  /** Tool name for tool_call / tool_result. */
  tool?: string
  /** Where the event came from: the Claude Code transcript (exact) or the terminal stream (heuristic). */
  source: 'transcript' | 'stream'
}

// ---- GStack widget artifacts (written by Claude to <worktree>\.conductor\*.json) ----

export interface OfficeHoursApproach {
  id: string
  name: string
  summary: string
  effort?: string
  risk?: string
  pros?: string[]
  cons?: string[]
  recommended?: boolean
}

export interface OfficeHoursArtifact {
  answers?: Record<string, string>
  approaches: OfficeHoursApproach[]
  chosen?: string
}

export interface ReviewFinding {
  id: string
  category: string
  severity: 'critical' | 'high' | 'medium' | 'low'
  title: string
  detail?: string
  file?: string
  line?: number
  autoFixed?: boolean
  decision?: 'approved' | 'rejected' | 'pending'
}

export interface ReviewArtifact {
  scoreBefore: number
  scoreAfter: number
  summary?: string
  findings: ReviewFinding[]
}

export interface DesignVariant {
  id: string
  label: string
  description?: string
  /** Path relative to the worktree: an .html file or an image. */
  file: string
  rating?: number
}

export interface DesignShotgunArtifact {
  round?: number
  variants: DesignVariant[]
  feedback?: string
  locked?: string
}

export interface QaConsoleEntry {
  level: 'error' | 'warning' | 'info' | 'log'
  text: string
  source?: string
}

export interface QaIssue {
  type: 'js' | 'css' | 'network' | 'a11y' | 'functional' | 'other'
  message: string
  selector?: string
  screenshot?: string
}

export interface QaArtifact {
  url?: string
  passed?: boolean
  healthScore?: number
  screenshots: { file: string; caption?: string; ts?: number }[]
  console: QaConsoleEntry[]
  issues: QaIssue[]
}

export interface Artifacts {
  officeHours?: OfficeHoursArtifact
  review?: ReviewArtifact
  designShotgun?: DesignShotgunArtifact
  qa?: QaArtifact
  /** Images found under .gstack/qa-reports (gstack's own output), newest first. */
  qaScreenshots: string[]
}

export interface PrCheck {
  name: string
  status: string
  conclusion: string
}

export interface ShipStatus {
  branch: string
  ahead: number
  behind: number
  dirty: number
  hasRemote: boolean
  ghAvailable: boolean
  pr?: {
    number: number
    url: string
    state: string
    title: string
    mergeable: string
    reviewDecision: string
    isDraft: boolean
    checks: PrCheck[]
  }
  error?: string
}

export interface CommandResult {
  ok: boolean
  stdout: string
  stderr: string
  code: number | null
}

export type WidgetId = 'traces' | 'office-hours' | 'review' | 'design-shotgun' | 'qa' | 'ship'
