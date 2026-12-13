// Environment hygiene for spawned sessions.
//
// When the app itself is started from inside a Claude Code session (e.g. `npm run dev` in a
// Claude Code terminal), it inherits that host session's variables: CLAUDECODE,
// CLAUDE_CODE_SESSION_ID, messaging sockets, an ANTHROPIC_BASE_URL proxy, and so on.
// Passed on, they make every worktree's `claude` believe it is a child of that host
// session. Strip them so each session is an independent top-level Claude Code.

/** Variables that configure Claude Code on purpose and must survive. */
const KEEP = new Set(['CLAUDE_CONFIG_DIR', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_MODEL'])

const HOST_PREFIX = /^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_PREVIEW_)/

export function sessionEnv(parent: Record<string, string | undefined>): Record<string, string> {
  // Only a parent Claude Code session sets CLAUDECODE. Without it, ANTHROPIC_BASE_URL is the
  // user's own setting (a gateway, say) and is kept.
  const insideHost = !!parent.CLAUDECODE
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(parent)) {
    if (v === undefined) continue
    if (!KEEP.has(k) && HOST_PREFIX.test(k)) continue
    if (insideHost && k === 'ANTHROPIC_BASE_URL') continue
    out[k] = v
  }
  return out
}
