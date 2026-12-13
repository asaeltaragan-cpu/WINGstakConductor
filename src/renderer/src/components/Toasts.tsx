import { X } from 'lucide-react'
import { useStore } from '../store'

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[380px] flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2 rounded-md border px-3 py-2 text-[12px] shadow-xl ${
            t.kind === 'error'
              ? 'border-red-800 bg-red-950/90 text-red-100'
              : t.kind === 'success'
                ? 'border-emerald-800 bg-emerald-950/90 text-emerald-100'
                : 'border-ink-700 bg-ink-850 text-ink-100'
          }`}
        >
          <span className="flex-1 whitespace-pre-wrap break-words">{t.text}</span>
          <button className="opacity-60 hover:opacity-100" onClick={() => dismiss(t.id)}>
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  )
}
