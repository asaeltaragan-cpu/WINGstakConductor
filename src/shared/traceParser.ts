// Turns Claude Code output into reasoning-trace events ("Gary mode").
// Primary source: the session transcript JSONL Claude Code writes under ~/.claude/projects.
// It contains thinking blocks, tool calls and tool results as structured data, so nothing
// has to be scraped from the redrawn TUI. The stream helpers below only flag errors.

import type { TraceEvent, TraceKind } from './types'

type Block = {
  type?: string
  text?: string
  thinking?: string
  name?: string
  id?: string
  input?: unknown
  content?: unknown
  is_error?: boolean
  tool_use_id?: string
}

const MAX_BODY = 8000

function clip(s: string): string {
  return s.length > MAX_BODY ? s.slice(0, MAX_BODY) + `\n… (${s.length - MAX_BODY} more chars)` : s
}

function contentToText(c: unknown): string {
  if (typeof c === 'string') return c
  if (Array.isArray(c))
    return c
      .map((b: Block) => (b?.type === 'text' ? b.text ?? '' : b?.type === 'image' ? '[image]' : ''))
      .filter(Boolean)
      .join('\n')
  return c == null ? '' : JSON.stringify(c)
}

function summarizeToolInput(name: string, input: unknown): string {
  if (!input || typeof input !== 'object') return name
  const i = input as Record<string, unknown>
  const pick = i.command ?? i.file_path ?? i.path ?? i.pattern ?? i.url ?? i.query ?? i.description ?? i.prompt
  return typeof pick === 'string' ? `${name}: ${pick.split('\n')[0].slice(0, 140)}` : name
}

/** Parse one transcript line. Returns zero or more trace events. Never throws. */
export function parseTranscriptLine(line: string, sessionId: string, seq: () => string): TraceEvent[] {
  let row: any
  try {
    row = JSON.parse(line)
  } catch {
    return []
  }
  if (!row || typeof row !== 'object' || row.isMeta) return []
  const ts = row.timestamp ? Date.parse(row.timestamp) || Date.now() : Date.now()
  const out: TraceEvent[] = []
  const push = (kind: TraceKind, title: string, body: string, tool?: string) =>
    out.push({ id: seq(), sessionId, kind, ts, title, body: clip(body), tool, source: 'transcript' })

  if (row.type === 'assistant' && row.message) {
    const blocks: Block[] = Array.isArray(row.message.content) ? row.message.content : []
    for (const b of blocks) {
      // Recent Claude Code versions keep only the signature of a thinking block, not its text.
      // Still record that the model reasoned at this point.
      if (b.type === 'thinking') push('thinking', b.thinking ? 'Thinking' : 'Thought (content not recorded)', b.thinking ?? '')
      else if (b.type === 'redacted_thinking') push('thinking', 'Thought (redacted)', '')
      else if (b.type === 'text' && b.text?.trim()) push('message', 'Response', b.text)
      else if (b.type === 'tool_use' && b.name)
        push('tool_call', summarizeToolInput(b.name, b.input), JSON.stringify(b.input ?? {}, null, 2), b.name)
    }
  } else if (row.type === 'user' && row.message) {
    const c = row.message.content
    if (typeof c === 'string') {
      if (!c.startsWith('<command-') && !c.startsWith('<local-command')) push('user', 'Prompt', c)
      else {
        const name = /<command-name>(.*?)<\/command-name>/.exec(c)?.[1]
        if (name) push('user', `Slash command ${name}`, c.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
      }
    } else if (Array.isArray(c)) {
      for (const b of c as Block[]) {
        if (b.type === 'tool_result') {
          const text = contentToText(b.content)
          push(b.is_error ? 'error' : 'tool_result', b.is_error ? 'Tool error' : 'Tool result', text)
        } else if (b.type === 'text' && b.text?.trim() && !b.text.startsWith('<')) push('user', 'Prompt', b.text)
      }
    }
  } else if (row.type === 'system' && typeof row.content === 'string') {
    push(row.level === 'error' ? 'error' : 'system', 'System', row.content)
  }
  return out
}

/**
 * If the line ends an assistant turn, the message id (else null). Claude Code writes each
 * content block of one message as its own line, all carrying the same stop_reason, so callers
 * dedupe on the id to signal a finished turn once.
 */
export function turnEndId(line: string): string | null {
  try {
    const row = JSON.parse(line)
    if (row?.type !== 'assistant' || row?.message?.stop_reason !== 'end_turn') return null
    return String(row.message.id ?? row.uuid ?? 'turn')
  } catch {
    return null
  }
}

// ---- terminal stream helpers ----

// eslint-disable-next-line no-control-regex
const ANSI = /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[a-zA-Z\d]*)*)?\u0007)|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-ntqry=><~]))/g

export function stripAnsi(s: string): string {
  return s.replace(ANSI, '')
}

export type StreamFlag = 'js-error' | 'css-issue' | 'error' | null

const JS_ERR = /\b(Uncaught|TypeError|ReferenceError|SyntaxError|RangeError|Unhandled(?:Promise)?Rejection|console\.error|pageerror)\b/
const CSS_ERR = /\b(layout shift|CLS|overflow(?:ing)?|overlap(?:ping)?|z-index|clipped|cut off|misalign(?:ed)?|contrast ratio)\b/i
const GENERIC_ERR = /\b(?:ERROR|FAIL(?:ED)?)\b|\b(?:fatal|Error):/

/** Classify a plain-text log line for the QA console highlighter. */
export function classifyLogLine(line: string): StreamFlag {
  if (JS_ERR.test(line)) return 'js-error'
  if (CSS_ERR.test(line)) return 'css-issue'
  if (GENERIC_ERR.test(line)) return 'error'
  return null
}
