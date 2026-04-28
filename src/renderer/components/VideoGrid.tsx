import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { Video } from '@shared/types'
import { VideoCard } from './VideoCard'
import { VideoCardMenu } from './VideoCardMenu'

interface VideoGridProps {
  videos: Video[]
  thumbVersionMap: Record<number, number>
  onActivate?: (video: Video) => void
  onReveal?: (video: Video) => void
  onRename?: (video: Video) => void
  onDelete?: (video: Video) => void
}

const MIN_CARD_WIDTH = 240 // px — drives column count
const CARD_GAP = 16
const CARD_META_HEIGHT = 56 // text under thumb
const ROW_PADDING_BOTTOM = 24

// Virtualized grid: window-renders rows, each row holds N cards. Column count
// is derived from the live container width so the grid responds to resizes.
export function VideoGrid({
  videos,
  thumbVersionMap,
  onActivate,
  onReveal,
  onRename,
  onDelete
}: VideoGridProps): JSX.Element {
  const parentRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState(0)

  useEffect(() => {
    const el = parentRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setContainerWidth(e.contentRect.width)
    })
    ro.observe(el)
    setContainerWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const columns = Math.max(
    1,
    Math.floor((containerWidth + CARD_GAP) / (MIN_CARD_WIDTH + CARD_GAP))
  )

  const cardWidth = columns > 0
    ? (containerWidth - CARD_GAP * (columns - 1)) / columns
    : MIN_CARD_WIDTH
  const thumbHeight = (cardWidth * 9) / 16
  const rowHeight = thumbHeight + CARD_META_HEIGHT + ROW_PADDING_BOTTOM

  const rows = useMemo(() => {
    const out: Video[][] = []
    for (let i = 0; i < videos.length; i += columns) {
      out.push(videos.slice(i, i + columns))
    }
    return out
  }, [videos, columns])

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 3
  })

  return (
    <div ref={parentRef} className="h-full overflow-y-auto px-6 pb-6 pt-2">
      {videos.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-muted">
          沒有符合條件的影片。
        </div>
      ) : (
        <div
          className="relative w-full"
          style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
        >
          {rowVirtualizer.getVirtualItems().map((row) => {
            const rowItems = rows[row.index]
            return (
              <div
                key={row.key}
                className="absolute left-0 right-0"
                style={{
                  top: 0,
                  transform: `translateY(${row.start}px)`,
                  height: `${row.size}px`
                }}
              >
                <div
                  className="grid"
                  style={{
                    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                    columnGap: `${CARD_GAP}px`
                  }}
                >
                  {rowItems.map((v) => (
                    <VideoCardMenu
                      key={v.id}
                      video={v}
                      onPlay={(video) => onActivate?.(video)}
                      onReveal={(video) => onReveal?.(video)}
                      onRename={(video) => onRename?.(video)}
                      onDelete={(video) => onDelete?.(video)}
                    >
                      <VideoCard
                        video={v}
                        thumbVersion={thumbVersionMap[v.id] ?? 0}
                        thumbHeight={thumbHeight}
                        onActivate={onActivate}
                      />
                    </VideoCardMenu>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
