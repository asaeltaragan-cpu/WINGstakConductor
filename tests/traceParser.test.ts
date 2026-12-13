import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyLogLine, parseTranscriptLine, stripAnsi, turnEndId } from '../src/shared/traceParser.ts'

let n = 0
const seq = () => `t${++n}`

test('assistant thinking, text and tool_use become separate events', () => {
  const line = JSON.stringify({
    type: 'assistant',
    timestamp: '2026-12-13T10:00:00.000Z',
    message: {
      role: 'assistant',
      stop_reason: 'tool_use',
      content: [
        { type: 'thinking', thinking: 'The login handler swallows errors.' },
        { type: 'text', text: 'I will add error handling.' },
        { type: 'tool_use', id: 'tu1', name: 'Edit', input: { file_path: 'src/login.ts', old_string: 'a', new_string: 'b' } }
      ]
    }
  })
  const evs = parseTranscriptLine(line, 's1', seq)
  assert.deepEqual(
    evs.map((e) => e.kind),
    ['thinking', 'message', 'tool_call']
  )
  assert.equal(evs[0].body, 'The login handler swallows errors.')
  assert.equal(evs[2].title, 'Edit: src/login.ts')
  assert.equal(evs[2].tool, 'Edit')
  assert.equal(evs[0].ts, Date.parse('2026-12-13T10:00:00.000Z'))
  assert.ok(evs.every((e) => e.source === 'transcript' && e.sessionId === 's1'))
})

test('tool results and errors', () => {
  const line = JSON.stringify({
    type: 'user',
    message: {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'tu1', content: [{ type: 'text', text: 'ok' }] },
        { type: 'tool_result', tool_use_id: 'tu2', content: 'boom', is_error: true }
      ]
    }
  })
  const evs = parseTranscriptLine(line, 's1', seq)
  assert.deepEqual(
    evs.map((e) => [e.kind, e.body]),
    [
      ['tool_result', 'ok'],
      ['error', 'boom']
    ]
  )
})

test('user prompts, slash commands, meta rows and junk', () => {
  assert.equal(parseTranscriptLine(JSON.stringify({ type: 'user', message: { content: 'fix it' } }), 's', seq)[0].kind, 'user')
  const slash = parseTranscriptLine(
    JSON.stringify({ type: 'user', message: { content: '<command-name>/office-hours</command-name><command-args>x</command-args>' } }),
    's',
    seq
  )
  assert.equal(slash[0].title, 'Slash command /office-hours')
  assert.deepEqual(parseTranscriptLine(JSON.stringify({ type: 'user', isMeta: true, message: { content: 'x' } }), 's', seq), [])
  assert.deepEqual(parseTranscriptLine('{not json', 's', seq), [])
  assert.deepEqual(parseTranscriptLine(JSON.stringify({ type: 'summary', summary: 'x' }), 's', seq), [])
})

test('long bodies are clipped', () => {
  const evs = parseTranscriptLine(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'x'.repeat(9000) }] } }), 's', seq)
  assert.ok(evs[0].body.length < 8100)
  assert.match(evs[0].body, /more chars/)
})

test('turnEndId', () => {
  assert.equal(turnEndId(JSON.stringify({ type: 'assistant', message: { id: 'msg_1', stop_reason: 'end_turn', content: [] } })), 'msg_1')
  assert.equal(turnEndId(JSON.stringify({ type: 'assistant', message: { stop_reason: 'tool_use', content: [] } })), null)
  assert.equal(turnEndId('nope'), null)
})

test('thinking block without recorded text still marks a thought', () => {
  const evs = parseTranscriptLine(
    JSON.stringify({ type: 'assistant', message: { id: 'm', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 'sig' }] } }),
    's',
    seq
  )
  assert.deepEqual(evs.map((e) => [e.kind, e.title, e.body]), [['thinking', 'Thought (content not recorded)', '']])
})

test('stripAnsi and classifyLogLine', () => {
  assert.equal(stripAnsi('\u001b[31mred\u001b[0m text'), 'red text')
  assert.equal(classifyLogLine('Uncaught TypeError: x is undefined'), 'js-error')
  assert.equal(classifyLogLine('.nav is overflowing the viewport'), 'css-issue')
  assert.equal(classifyLogLine('fatal: not a git repository'), 'error')
  assert.equal(classifyLogLine('GET /api 200'), null)
})
