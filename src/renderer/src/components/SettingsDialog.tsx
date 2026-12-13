import { useState } from 'react'
import { KeyRound, FolderOpen, Trash2, Save, Plus } from 'lucide-react'
import type { Settings, ShellKind } from '@shared/types'
import { attempt, useStore } from '../store'
import { addRepository } from '../actions'
import { Modal } from './Modal'

const SHELLS: { id: ShellKind; label: string; note: string }[] = [
  { id: 'powershell', label: 'Windows PowerShell', note: 'powershell.exe (built in)' },
  { id: 'pwsh', label: 'PowerShell 7', note: 'pwsh.exe' },
  { id: 'cmd', label: 'Command Prompt', note: 'cmd.exe' },
  { id: 'wsl', label: 'WSL2', note: 'wsl.exe --cd <path>; Claude Code must be installed inside the distro' }
]

export function SettingsDialog() {
  const settings = useStore((s) => s.settings)
  const close = () => useStore.getState().openDialog(null)
  const [draft, setDraft] = useState<Settings | null>(settings)
  const [key, setKey] = useState('')

  if (!draft) return null
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft({ ...draft, [k]: v })

  const save = async () => {
    const s = await attempt(() => window.api.settings.set(draft), 'Settings saved')
    if (s) {
      useStore.getState().setSettings(s)
      close()
    }
  }

  return (
    <Modal title="Settings" onClose={close} width={620}>
      <div className="space-y-5">
        <Section title="Claude Code">
          <div className="grid grid-cols-[1fr_1.4fr] gap-3">
            <Field label="Command">
              <input className="input font-mono text-[12px]" value={draft.claudeCommand} onChange={(e) => set('claudeCommand', e.target.value)} />
            </Field>
            <Field label="Extra arguments">
              <input className="input font-mono text-[12px]" placeholder="--model claude-opus-5-5" value={draft.claudeArgs} onChange={(e) => set('claudeArgs', e.target.value)} />
            </Field>
          </div>
          <Field label="Anthropic API key">
            <div className="flex gap-2">
              <input
                className="input font-mono text-[12px]"
                type="password"
                autoComplete="off"
                placeholder={settings?.hasApiKey ? '•••••••• stored (encrypted with Windows DPAPI)' : 'Optional — leave empty to use your Claude login'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <button
                className="btn-outline shrink-0"
                disabled={!key.trim()}
                onClick={async () => {
                  const s = await attempt(() => window.api.settings.setApiKey(key), 'API key stored')
                  if (s) {
                    useStore.getState().setSettings(s)
                    setDraft({ ...draft, hasApiKey: true })
                    setKey('')
                  }
                }}
              >
                <KeyRound size={13} /> Store
              </button>
              {settings?.hasApiKey && (
                <button
                  className="btn-danger shrink-0"
                  onClick={async () => {
                    const s = await attempt(() => window.api.settings.setApiKey(null), 'API key removed')
                    if (s) {
                      useStore.getState().setSettings(s)
                      setDraft({ ...draft, hasApiKey: false })
                    }
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-ink-500">Passed to each session as ANTHROPIC_API_KEY. Never sent to the window or written in plain text.</p>
          </Field>
        </Section>

        <Section title="Terminal">
          <div className="grid grid-cols-2 gap-2">
            {SHELLS.map((sh) => (
              <button
                key={sh.id}
                onClick={() => set('defaultShell', sh.id)}
                className={`rounded-md border px-3 py-2 text-left ${draft.defaultShell === sh.id ? 'border-accent bg-accent-soft' : 'border-ink-700 hover:border-ink-500'}`}
              >
                <div className="text-[12.5px] text-ink-100">{sh.label}</div>
                <div className="text-[10.5px] text-ink-400">{sh.note}</div>
              </button>
            ))}
          </div>
          {draft.defaultShell === 'wsl' && (
            <Field label="WSL distribution">
              <input className="input" placeholder="default distribution" value={draft.wslDistro} onChange={(e) => set('wslDistro', e.target.value)} />
            </Field>
          )}
          <p className="text-[11px] text-ink-500">Applies to sessions started after saving.</p>
        </Section>

        <Section title="Repositories & worktrees">
          <div className="space-y-1">
            {draft.repositories.map((r) => (
              <div key={r} className="flex items-center gap-2 rounded bg-ink-950 px-2.5 py-1.5">
                <span className="flex-1 truncate font-mono text-[11.5px]">{r}</span>
                <button className="btn-ghost p-1" onClick={() => set('repositories', draft.repositories.filter((x) => x !== r))}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            <button
              className="btn-outline"
              onClick={async () => {
                const p = await addRepository()
                if (p) setDraft((d) => (d ? { ...d, repositories: Array.from(new Set([...d.repositories, p])) } : d))
              }}
            >
              <Plus size={13} /> Add repository
            </button>
          </div>
          <Field label="Worktree root folder">
            <div className="flex gap-2">
              <input className="input font-mono text-[12px]" value={draft.worktreeRoot} onChange={(e) => set('worktreeRoot', e.target.value)} />
              <button
                className="btn-outline shrink-0"
                onClick={async () => {
                  const p = await window.api.settings.pickFolder('Worktree root folder')
                  if (p) set('worktreeRoot', p)
                }}
              >
                <FolderOpen size={13} />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-ink-500">Keep it on a local NTFS disk, outside cloud-synced folders, for fast git and npm.</p>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Branch prefix">
              <input className="input font-mono text-[12px]" value={draft.branchPrefix} onChange={(e) => set('branchPrefix', e.target.value)} />
            </Field>
            <Field label="Fallback base branch">
              <input className="input font-mono text-[12px]" value={draft.baseBranch} onChange={(e) => set('baseBranch', e.target.value)} />
            </Field>
          </div>
        </Section>

        <Section title="Notifications & tray">
          <Toggle label="Notify when a session finishes its turn" value={draft.notifyOnComplete} onChange={(v) => set('notifyOnComplete', v)} />
          <Toggle label="Notify when QA fails" value={draft.notifyOnQaFailure} onChange={(v) => set('notifyOnQaFailure', v)} />
          <Toggle label="Closing the window keeps sessions running in the tray" value={draft.minimizeToTray} onChange={(v) => set('minimizeToTray', v)} />
          <Field label="Idle seconds before a session counts as waiting">
            <input className="input w-24" type="number" min={2} max={120} value={draft.idleSeconds} onChange={(e) => set('idleSeconds', Number(e.target.value) || 8)} />
          </Field>
        </Section>

        <div className="flex justify-end gap-2 border-t border-ink-700 pt-3">
          <button className="btn-ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn-primary" onClick={() => void save()}>
            <Save size={13} /> Save
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[12px] font-semibold text-accent">{title}</h3>
      {children}
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[12.5px] text-ink-200">
      <button
        type="button"
        onClick={() => onChange(!value)}
        className={`relative h-[18px] w-8 rounded-full transition-colors ${value ? 'bg-accent' : 'bg-ink-700'}`}
      >
        <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white transition-all ${value ? 'left-[16px]' : 'left-[2px]'}`} />
      </button>
      {label}
    </label>
  )
}
