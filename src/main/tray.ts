// System tray + Windows toast notifications.
import { Menu, Notification, Tray, type BrowserWindow } from 'electron'
import type { Session } from '@shared/types'
import { makeIcon } from './icon'

export class TrayController {
  private tray: Tray
  private attention = false

  constructor(
    private win: () => BrowserWindow | null,
    private onFocusSession: (id: string) => void,
    private onQuit: () => void
  ) {
    this.tray = new Tray(makeIcon(16))
    this.tray.setToolTip('GStack Conductor')
    this.tray.on('click', () => this.show())
    this.update([])
  }

  show(): void {
    const w = this.win()
    if (!w) return
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
    this.setAttention(false)
  }

  setAttention(on: boolean): void {
    if (on === this.attention) return
    this.attention = on
    this.tray.setImage(makeIcon(16, on))
  }

  update(sessions: Session[]): void {
    const running = sessions.filter((s) => s.status === 'running' || s.status === 'starting')
    const unread = sessions.filter((s) => s.unread)
    this.tray.setToolTip(`GStack Conductor — ${running.length} working, ${unread.length} need attention`)
    this.setAttention(unread.length > 0)
    const items = sessions.slice(0, 15).map((s) => ({
      label: `${s.unread ? '● ' : ''}${s.title}  (${s.status})`,
      click: () => {
        this.show()
        this.onFocusSession(s.id)
      }
    }))
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open GStack Conductor', click: () => this.show() },
        { type: 'separator' },
        ...(items.length ? items : [{ label: 'No sessions yet', enabled: false }]),
        { type: 'separator' },
        { label: 'Quit (stops all sessions)', click: () => this.onQuit() }
      ])
    )
  }

  notify(title: string, body: string, sessionId?: string): void {
    if (!Notification.isSupported()) return
    const n = new Notification({ title, body, icon: makeIcon(64) })
    n.on('click', () => {
      this.show()
      if (sessionId) this.onFocusSession(sessionId)
    })
    n.show()
  }

  destroy(): void {
    this.tray.destroy()
  }
}
