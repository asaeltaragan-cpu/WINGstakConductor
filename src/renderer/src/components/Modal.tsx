import { useEffect } from 'react'
import { X } from 'lucide-react'

export function Modal({ title, onClose, children, width = 520 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55" onMouseDown={onClose}>
      <div className="card max-h-[86vh] overflow-hidden shadow-2xl" style={{ width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center border-b border-ink-700 px-4 py-3">
          <h2 className="flex-1 text-[14px] font-semibold text-ink-100">{title}</h2>
          <button className="btn-ghost p-1" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="max-h-[calc(86vh-52px)] overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  )
}
