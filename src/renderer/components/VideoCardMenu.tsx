import { type ReactNode } from 'react'
import * as ContextMenu from '@radix-ui/react-context-menu'
import { ExternalLink, Play, Pencil, Trash2 } from 'lucide-react'
import type { Video } from '@shared/types'

interface VideoCardMenuProps {
  video: Video
  children: ReactNode
  onPlay: (video: Video) => void
  onReveal: (video: Video) => void
  onRename: (video: Video) => void
  onDelete: (video: Video) => void
}

const itemClasses =
  'flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-fg outline-none ' +
  'data-[highlighted]:bg-accent/20 data-[highlighted]:text-accent ' +
  'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40'

export function VideoCardMenu({
  video,
  children,
  onPlay,
  onReveal,
  onRename,
  onDelete
}: VideoCardMenuProps): JSX.Element {
  return (
    <ContextMenu.Root>
      {/* Wrap in a div so radix can attach its onContextMenu handler to a
          plain element rather than mutating the inner <button> via asChild —
          the button's existing ref + onClick made the merge unreliable. */}
      <ContextMenu.Trigger asChild>
        <div className="block w-full">{children}</div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="z-50 min-w-[180px] rounded-lg border border-border bg-card/95 p-1 shadow-xl backdrop-blur-md"
        >
          <ContextMenu.Item className={itemClasses} onSelect={() => onPlay(video)}>
            <Play className="h-3.5 w-3.5" />
            播放
          </ContextMenu.Item>
          <ContextMenu.Item className={itemClasses} onSelect={() => onReveal(video)}>
            <ExternalLink className="h-3.5 w-3.5" />
            在檔案總管開啟
          </ContextMenu.Item>
          <ContextMenu.Item className={itemClasses} onSelect={() => onRename(video)}>
            <Pencil className="h-3.5 w-3.5" />
            重新命名
          </ContextMenu.Item>
          <ContextMenu.Separator className="my-1 h-px bg-border" />
          <ContextMenu.Item
            className={`${itemClasses} text-red-300 data-[highlighted]:bg-red-500/15 data-[highlighted]:text-red-200`}
            onSelect={() => onDelete(video)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            移到資源回收筒
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}
