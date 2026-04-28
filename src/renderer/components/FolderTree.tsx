import { useState } from 'react'
import { ChevronRight, Clock, Folder, FolderOpen, Layers } from 'lucide-react'
import type { FolderTreeNode } from '@shared/types'

export type LibraryView = { kind: 'all' } | { kind: 'recent' } | { kind: 'folder'; path: string }

interface FolderTreeProps {
  tree: FolderTreeNode[]
  totalAcrossAll: number
  view: LibraryView
  onSelect: (view: LibraryView) => void
}

export function FolderTree({
  tree,
  totalAcrossAll,
  view,
  onSelect
}: FolderTreeProps): JSX.Element {
  return (
    <div>
      <h2 className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
        瀏覽
      </h2>
      <ul className="space-y-0.5">
        <li>
          <button
            onClick={() => onSelect({ kind: 'all' })}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
              view.kind === 'all'
                ? 'bg-accent/15 text-accent'
                : 'text-fg/80 hover:bg-border/40 hover:text-fg'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1 truncate">全部影片</span>
            <span
              className={`shrink-0 rounded px-1.5 text-[11px] tabular-nums ${
                view.kind === 'all' ? 'bg-accent/20 text-accent' : 'text-muted'
              }`}
            >
              {totalAcrossAll}
            </span>
          </button>
        </li>
        <li>
          <button
            onClick={() => onSelect({ kind: 'recent' })}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
              view.kind === 'recent'
                ? 'bg-accent/15 text-accent'
                : 'text-fg/80 hover:bg-border/40 hover:text-fg'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1 truncate">最近播放</span>
          </button>
        </li>
      </ul>

      <h2 className="mb-2 mt-4 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
        資料夾
      </h2>
      <ul className="space-y-0.5">
        {tree.map((node) => (
          <FolderNodeRow
            key={node.id}
            node={node}
            depth={0}
            view={view}
            onSelect={onSelect}
            defaultExpanded
          />
        ))}
      </ul>
    </div>
  )
}

interface FolderNodeRowProps {
  node: FolderTreeNode
  depth: number
  view: LibraryView
  onSelect: (view: LibraryView) => void
  defaultExpanded?: boolean
}

function FolderNodeRow({
  node,
  depth,
  view,
  onSelect,
  defaultExpanded
}: FolderNodeRowProps): JSX.Element {
  const [expanded, setExpanded] = useState(!!defaultExpanded)
  const active = view.kind === 'folder' && view.path === node.fullPath
  const hasChildren = node.children.length > 0

  return (
    <li>
      <div
        className={`flex w-full items-center gap-1 rounded-md text-left text-sm transition-colors ${
          active ? 'bg-accent/15 text-accent' : 'text-fg/80 hover:bg-border/40 hover:text-fg'
        }`}
      >
        <button
          onClick={() => hasChildren && setExpanded((v) => !v)}
          className={`flex h-7 w-5 shrink-0 items-center justify-center ${
            hasChildren ? 'cursor-pointer' : 'cursor-default opacity-30'
          }`}
          style={{ marginLeft: depth * 12 }}
          aria-label={expanded ? '收合' : '展開'}
        >
          <ChevronRight
            className={`h-3 w-3 transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
        </button>
        <button
          onClick={() => onSelect({ kind: 'folder', path: node.fullPath })}
          className="flex flex-1 items-center gap-2 truncate py-1.5 pr-2 text-left"
          title={node.fullPath}
        >
          {expanded && hasChildren ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="flex-1 truncate">{node.name}</span>
          <span
            className={`shrink-0 rounded px-1.5 text-[11px] tabular-nums ${
              active ? 'bg-accent/20 text-accent' : 'text-muted'
            }`}
          >
            {node.totalCount}
          </span>
        </button>
      </div>

      {expanded && hasChildren && (
        <ul className="space-y-0.5">
          {node.children.map((child) => (
            <FolderNodeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              view={view}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
