import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  branchToDirName,
  encodeClaudeProjectDir,
  isInside,
  normalizeWindowsPath,
  slugifyBranch,
  windowsToWsl,
  wslToWindows
} from '../src/shared/paths.ts'

test('windowsToWsl', () => {
  assert.equal(windowsToWsl('C:\\Users\\me\\repo'), '/mnt/c/Users/me/repo')
  assert.equal(windowsToWsl('D:\\'), '/mnt/d')
  assert.equal(windowsToWsl('G:\\My Drive\\Claude\\'), '/mnt/g/My Drive/Claude')
  assert.equal(windowsToWsl('\\\\wsl.localhost\\Ubuntu\\home\\me\\x'), '/home/me/x')
  assert.equal(windowsToWsl('\\\\wsl$\\Ubuntu\\home\\me'), '/home/me')
})

test('wslToWindows', () => {
  assert.equal(wslToWindows('/mnt/c/Users/me'), 'C:\\Users\\me')
  assert.equal(wslToWindows('/home/me', 'Debian'), '\\\\wsl.localhost\\Debian\\home\\me')
})

test('normalizeWindowsPath', () => {
  assert.equal(normalizeWindowsPath('c:/Users/me/repo/'), 'C:\\Users\\me\\repo')
  assert.equal(normalizeWindowsPath('/c/Users/me'), 'C:\\Users\\me')
  assert.equal(normalizeWindowsPath('"C:\\a b\\c"'), 'C:\\a b\\c')
  assert.equal(normalizeWindowsPath('/mnt/d/work'), 'D:\\work')
  assert.equal(normalizeWindowsPath('C:\\'), 'C:\\')
})

test('encodeClaudeProjectDir matches Claude Code', () => {
  assert.equal(encodeClaudeProjectDir('G:\\My Drive\\Claude'), 'G--My-Drive-Claude')
  assert.equal(encodeClaudeProjectDir('/mnt/c/work/app'), '-mnt-c-work-app')
  assert.equal(encodeClaudeProjectDir('C:\\a_b.c'), 'C--a-b-c')
})

test('slugifyBranch / branchToDirName', () => {
  assert.equal(slugifyBranch('Fix Login Bug!'), 'fix-login-bug')
  assert.equal(slugifyBranch('feat//2FA  flow.lock'), 'feat/2fa-flow')
  assert.equal(slugifyBranch('--x--'), 'x')
  assert.equal(branchToDirName('feat/2fa-flow'), 'feat-2fa-flow')
})

test('isInside', () => {
  assert.ok(isInside('C:\\wt\\a', 'c:/wt/a/.conductor/x.png'))
  assert.ok(isInside('C:\\wt\\a', 'C:\\wt\\a'))
  assert.ok(!isInside('C:\\wt\\a', 'C:\\wt\\ab\\x'))
  assert.ok(!isInside('C:\\wt\\a', 'D:\\wt\\a\\x'))
})
