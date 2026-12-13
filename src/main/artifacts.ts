// Watches <worktree>\.conductor\*.json (written by Claude per PROTOCOL.md) and gstack's own
// .gstack\qa-reports screenshots, and pushes parsed artifacts to the renderer.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { EventEmitter } from 'node:events'
import type { Artifacts, QaArtifact, Session } from '@shared/types'

const FILES = {
  officeHours: 'office-hours.json',
  review: 'review.json',
  designShotgun: 'design-shotgun.json',
  qa: 'qa.json'
} as const

export type ArtifactKey = keyof typeof FILES

const IMG = /\.(png|jpe?g|webp|gif)$/i

export interface ArtifactEvents {
  artifacts: [string, Artifacts]
  qaFailed: [string, QaArtifact]
}

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, '')) as T
  } catch {
    return undefined // half-written file: the next tick will pick up the finished one
  }
}

function findImages(root: string, base: string, depth = 4, out: { f: string; m: number }[] = []) {
  if (depth < 0 || !existsSync(root)) return out
  for (const e of readdirSync(root, { withFileTypes: true })) {
    const p = join(root, e.name)
    if (e.isDirectory()) findImages(p, base, depth - 1, out)
    else if (IMG.test(e.name)) out.push({ f: relative(base, p).replace(/\\/g, '/'), m: statSync(p).mtimeMs })
  }
  return out
}

export class ArtifactWatcher extends EventEmitter<ArtifactEvents> {
  private stamps = new Map<string, string>()
  private cache = new Map<string, Artifacts>()
  private timer?: NodeJS.Timeout
  private tickNo = 0

  constructor(private getSessions: () => Session[]) {
    super()
  }

  start(): void {
    this.timer = setInterval(() => this.tick(), 1500)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  get(session: Session): Artifacts {
    return this.cache.get(session.id) ?? this.read(session)
  }

  /** The GUI writes decisions back (review approvals, design ratings) so Claude can read them. */
  write(session: Session, key: ArtifactKey, data: unknown): void {
    const dir = join(session.worktreePath, '.conductor')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, FILES[key]), JSON.stringify(data, null, 2))
    this.refresh(session, true)
  }

  private read(session: Session): Artifacts {
    const dir = join(session.worktreePath, '.conductor')
    const a: Artifacts = { qaScreenshots: [] }
    a.officeHours = readJson(join(dir, FILES.officeHours))
    a.review = readJson(join(dir, FILES.review))
    a.designShotgun = readJson(join(dir, FILES.designShotgun))
    a.qa = readJson(join(dir, FILES.qa))
    a.qaScreenshots = findImages(join(session.worktreePath, '.gstack', 'qa-reports'), session.worktreePath)
      .sort((x, y) => y.m - x.m)
      .slice(0, 60)
      .map((x) => x.f)
    this.cache.set(session.id, a)
    return a
  }

  private stamp(session: Session, withImages: boolean): string {
    const dir = join(session.worktreePath, '.conductor')
    const parts = Object.values(FILES).map((f) => {
      try {
        return statSync(join(dir, f)).mtimeMs
      } catch {
        return 0
      }
    })
    if (withImages) {
      const imgs = findImages(join(session.worktreePath, '.gstack', 'qa-reports'), session.worktreePath)
      parts.push(imgs.length, Math.max(0, ...imgs.map((i) => i.m)))
    } else parts.push(...(this.stamps.get(session.id)?.split('|').slice(-2).map(Number) ?? [0, 0]))
    return parts.join('|')
  }

  private refresh(session: Session, force = false): void {
    const withImages = force || this.tickNo % 4 === 0
    const st = this.stamp(session, withImages)
    const prev = this.stamps.get(session.id)
    if (!force && prev === st) return
    this.stamps.set(session.id, st)
    const a = this.read(session)
    this.emit('artifacts', session.id, a)
    // qa.json is index 3 of the stamp. Notify only on a change seen while running, never on startup.
    const qaNow = st.split('|')[3]
    const qaBefore = prev?.split('|')[3]
    const failed = a.qa && (a.qa.passed === false || a.qa.issues?.some((i) => i.type === 'js' || i.type === 'functional'))
    if (a.qa && failed && qaBefore !== undefined && qaBefore !== qaNow) this.emit('qaFailed', session.id, a.qa)
  }

  private tick(): void {
    this.tickNo++
    for (const s of this.getSessions()) {
      if (existsSync(s.worktreePath)) this.refresh(s)
    }
  }
}
