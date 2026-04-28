import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { Video } from '@shared/types'

interface RenameDialogProps {
  video: Video | null
  open: boolean
  onClose: () => void
  onSave: (video: Video, newFilename: string) => Promise<void>
}

// Splits a filename into its stem and extension. The extension is the last
// dotted suffix, mirroring how most file managers display rename inputs.
function splitNameAndExt(filename: string): { stem: string; ext: string } {
  const m = filename.match(/^(.+?)(\.[^.]+)$/)
  return m ? { stem: m[1], ext: m[2] } : { stem: filename, ext: '' }
}

export function RenameDialog({ video, open, onClose, onSave }: RenameDialogProps): JSX.Element {
  const [stem, setStem] = useState('')
  const [ext, setExt] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (video && open) {
      const parts = splitNameAndExt(video.filename)
      setStem(parts.stem)
      setExt(parts.ext)
      setError(null)
    }
  }, [video, open])

  // Auto-select the stem (not the extension) once when the dialog opens.
  // Deliberately depend ONLY on `open` so subsequent keystrokes don't trigger
  // a re-select.
  useEffect(() => {
    if (!open) return
    const input = inputRef.current
    if (!input) return
    const t = setTimeout(() => {
      input.focus()
      input.setSelectionRange(0, input.value.length)
    }, 50)
    return () => clearTimeout(t)
  }, [open])

  async function handleSave(): Promise<void> {
    if (!video) return
    const newFilename = stem.trim() + ext
    if (newFilename === video.filename) {
      onClose()
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(video, newFilename)
      onClose()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      void handleSave()
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-[480px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-card p-5 shadow-2xl"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold">重新命名</Dialog.Title>
            <Dialog.Close asChild>
              <button className="rounded p-1 text-muted hover:bg-border/40 hover:text-fg">
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Description className="mb-3 truncate text-xs text-muted" title={video?.path}>
            {video?.path}
          </Dialog.Description>

          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              value={stem}
              onChange={(e) => setStem(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={saving}
              className="flex-1 rounded-md border border-border bg-bg px-3 py-2 text-sm text-fg focus:border-accent/60 focus:outline-none focus:ring-1 focus:ring-accent/40 disabled:opacity-50"
              placeholder="新檔名（不含副檔名）"
            />
            <span className="shrink-0 text-sm text-muted tabular-nums">{ext}</span>
          </div>

          {error && (
            <div className="mt-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button
              onClick={onClose}
              disabled={saving}
              className="rounded-md px-3 py-1.5 text-sm text-muted hover:bg-border/40 hover:text-fg disabled:opacity-40"
            >
              取消
            </button>
            <button
              onClick={() => void handleSave()}
              disabled={saving || stem.trim().length === 0}
              className="rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:bg-accent/85 disabled:opacity-40"
            >
              {saving ? '儲存中…' : '儲存'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
