// One xterm.js instance per session, kept alive while hidden so switching between
// 10-15 parallel worktrees is instant and keeps scrollback and TUI state.
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'

interface Entry {
  term: Terminal
  fit: FitAddon
  el: HTMLDivElement
  /** Stream offset already written; live chunks before it are skipped. -1 while hydrating. */
  written: number
  queue: { data: string; end: number }[]
}

const map = new Map<string, Entry>()

const THEME = {
  background: '#0b0d10',
  foreground: '#d5dbe2',
  cursor: '#e08a3c',
  cursorAccent: '#0b0d10',
  selectionBackground: '#e08a3c44',
  black: '#1c2127',
  red: '#ef6b73',
  green: '#7fcf8b',
  yellow: '#e6c07b',
  blue: '#6cb6ff',
  magenta: '#c49cf2',
  cyan: '#5fd1d1',
  white: '#cfd5dc',
  brightBlack: '#5b6573',
  brightRed: '#ff8a91',
  brightGreen: '#98e3a3',
  brightYellow: '#f2d394',
  brightBlue: '#8cc8ff',
  brightMagenta: '#d7b8ff',
  brightCyan: '#7fe6e6',
  brightWhite: '#f2f4f7'
}

function writeChunk(e: Entry, data: string, end: number): void {
  const start = end - data.length
  if (end <= e.written) return
  e.term.write(start < e.written ? data.slice(e.written - start) : data)
  e.written = end
}

export const terminals = {
  ids: () => [...map.keys()],

  get(id: string): Entry {
    let e = map.get(id)
    if (e) return e
    const term = new Terminal({
      fontFamily: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.15,
      cursorBlink: true,
      allowProposedApi: true,
      scrollback: 10000,
      theme: THEME,
      windowsPty: { backend: 'conpty' } // tells xterm the reflow rules ConPTY applies
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.loadAddon(new WebLinksAddon((_ev, uri) => void window.api.shell.openExternal(uri)))
    const el = document.createElement('div')
    el.style.height = '100%'
    el.style.width = '100%'
    term.open(el)

    // Windows conventions: Ctrl+C copies when text is selected, otherwise it is SIGINT.
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true
      if (ev.ctrlKey && (ev.key === 'c' || ev.key === 'C') && term.hasSelection()) {
        void navigator.clipboard.writeText(term.getSelection())
        term.clearSelection()
        return false
      }
      if (ev.ctrlKey && ev.shiftKey && (ev.key === 'V' || ev.key === 'v')) {
        void navigator.clipboard.readText().then((t) => window.api.sessions.write(id, t))
        return false
      }
      return true
    })
    term.onData((d) => void window.api.sessions.write(id, d))

    e = { term, fit, el, written: -1, queue: [] }
    map.set(id, e)
    const entry = e
    void window.api.sessions.buffer(id).then(({ data, end }) => {
      if (data) term.write(data)
      entry.written = end
      for (const q of entry.queue) writeChunk(entry, q.data, q.end)
      entry.queue = []
    })
    return e
  },

  write(id: string, data: string, end: number): void {
    const e = map.get(id)
    if (!e) return // not opened yet: the buffer hydrates it when it is
    if (e.written < 0) e.queue.push({ data, end })
    else writeChunk(e, data, end)
  },

  /** Fit to the container and tell the PTY. Returns the new size. */
  fit(id: string): { cols: number; rows: number } | null {
    const e = map.get(id)
    if (!e || !e.el.isConnected || e.el.clientWidth === 0) return null
    try {
      e.fit.fit()
    } catch {
      return null
    }
    return { cols: e.term.cols, rows: e.term.rows }
  },

  /** A new process for this session starts a fresh stream at offset 0; keep the old scrollback. */
  restart(id: string): void {
    const e = map.get(id)
    if (!e) return
    e.term.write('\r\n\x1b[90m── new session ──\x1b[0m\r\n')
    e.written = 0
    e.queue = []
  },

  focus(id: string): void {
    map.get(id)?.term.focus()
  },

  dispose(id: string): void {
    map.get(id)?.term.dispose()
    map.delete(id)
  }
}
