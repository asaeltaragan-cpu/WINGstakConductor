// Windows <-> POSIX/WSL path helpers. Pure functions: used by main and covered by tests.

/** C:\Users\me\repo -> /mnt/c/Users/me/repo ; \\wsl.localhost\Ubuntu\home\me -> /home/me */
export function windowsToWsl(p: string): string {
  const unc = /^\\\\(?:wsl\$|wsl\.localhost)\\[^\\]+(\\.*)?$/i.exec(p)
  if (unc) return (unc[1] ?? '\\').replace(/\\/g, '/')
  const drive = /^([A-Za-z]):[\\/]?(.*)$/.exec(p)
  if (!drive) return p.replace(/\\/g, '/')
  const rest = drive[2].replace(/\\/g, '/').replace(/\/+$/, '')
  return `/mnt/${drive[1].toLowerCase()}${rest ? '/' + rest : ''}`
}

/** /mnt/c/Users/me -> C:\Users\me ; /home/me -> \\wsl.localhost\<distro>\home\me */
export function wslToWindows(p: string, distro = 'Ubuntu'): string {
  const mnt = /^\/mnt\/([a-z])(\/.*)?$/i.exec(p)
  if (mnt) return `${mnt[1].toUpperCase()}:${(mnt[2] ?? '\\').replace(/\//g, '\\')}`
  return `\\\\wsl.localhost\\${distro}${p.replace(/\//g, '\\')}`
}

/** Normalise any user-typed path to Windows form: forward slashes, /c/... git-bash style, trailing slashes. */
export function normalizeWindowsPath(p: string): string {
  let s = p.trim().replace(/^"(.*)"$/, '$1')
  const gitBash = /^\/([a-zA-Z])(\/.*)?$/.exec(s)
  if (gitBash) s = `${gitBash[1].toUpperCase()}:${gitBash[2] ?? '\\'}`
  if (s.startsWith('/mnt/')) s = wslToWindows(s)
  s = s.replace(/\//g, '\\')
  if (/^[a-z]:/.test(s)) s = s[0].toUpperCase() + s.slice(1)
  if (s.length > 3) s = s.replace(/\\+$/, '')
  return s
}

/**
 * Claude Code stores each project's transcripts under ~/.claude/projects/<encoded cwd>,
 * where every character that is not a letter, digit or '-' becomes '-'.
 * G:\My Drive\Claude -> G--My-Drive-Claude
 */
export function encodeClaudeProjectDir(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9-]/g, '-')
}

/** Safe branch name from free text: "Fix login bug!" -> "fix-login-bug". */
export function slugifyBranch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9/._-]+/g, '-')
    .replace(/\/{2,}/g, '/')
    .replace(/-{2,}/g, '-')
    .replace(/^[-./]+|[-./]+$/g, '')
    .replace(/\.lock$/, '')
    .slice(0, 60)
}

/** Directory-safe form of a branch: feat/foo -> feat-foo. */
export function branchToDirName(branch: string): string {
  return branch.replace(/[\\/:*?"<>|]+/g, '-')
}

/** True when `child` is `parent` or lies inside it (case-insensitive, Windows semantics). */
export function isInside(parent: string, child: string): boolean {
  const a = normalizeWindowsPath(parent).toLowerCase()
  const b = normalizeWindowsPath(child).toLowerCase()
  return b === a || b.startsWith(a.endsWith('\\') ? a : a + '\\')
}
