import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sessionEnv } from '../src/shared/env.ts'

test('strips a parent Claude Code session, keeps user config', () => {
  const env = sessionEnv({
    PATH: 'C:\\Windows',
    CLAUDECODE: '1',
    CLAUDE_CODE_SESSION_ID: 'x',
    CLAUDE_CODE_MESSAGING_SOCKET: 'y',
    CLAUDE_AGENT_SDK_VERSION: '1',
    CLAUDE_PID: '42',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:9999',
    CLAUDE_CONFIG_DIR: 'C:\\cfg',
    ANTHROPIC_API_KEY: 'k'
  })
  assert.deepEqual(env, { PATH: 'C:\\Windows', CLAUDE_CONFIG_DIR: 'C:\\cfg', ANTHROPIC_API_KEY: 'k' })
})

test('keeps ANTHROPIC_BASE_URL when not launched from Claude Code', () => {
  assert.equal(sessionEnv({ ANTHROPIC_BASE_URL: 'https://gw' }).ANTHROPIC_BASE_URL, 'https://gw')
})
