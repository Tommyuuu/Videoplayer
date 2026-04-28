import { ArrowDownUp } from 'lucide-react'
import type { SortDir, SortField } from '@shared/types'

export type SortKey = `${SortField}:${SortDir}`

interface SortOption {
  value: SortKey
  label: string
}

const OPTIONS: readonly SortOption[] = [
  { value: 'added_at:desc', label: '最新加入' },
  { value: 'added_at:asc', label: '最早加入' },
  { value: 'last_played_at:desc', label: '最近播放' },
  { value: 'filename:asc', label: '檔名 A → Z' },
  { value: 'filename:desc', label: '檔名 Z → A' },
  { value: 'duration_seconds:desc', label: '時長（長 → 短）' },
  { value: 'duration_seconds:asc', label: '時長（短 → 長）' },
  { value: 'size_bytes:desc', label: '檔案大小（大 → 小）' }
]

interface SortDropdownProps {
  field: SortField
  dir: SortDir
  onChange: (field: SortField, dir: SortDir) => void
}

export function SortDropdown({ field, dir, onChange }: SortDropdownProps): JSX.Element {
  const current: SortKey = `${field}:${dir}`
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      <ArrowDownUp className="h-3.5 w-3.5" />
      排序
      <select
        value={current}
        onChange={(e) => {
          const [f, d] = e.target.value.split(':') as [SortField, SortDir]
          onChange(f, d)
        }}
        className="rounded-md border border-border bg-card px-2 py-1 text-sm text-fg focus:border-accent/60 focus:outline-none"
      >
        {OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function defaultSort(): { field: SortField; dir: SortDir } {
  return { field: 'added_at', dir: 'desc' }
}
