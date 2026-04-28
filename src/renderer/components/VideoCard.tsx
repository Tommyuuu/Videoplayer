import { useEffect, useRef, useState } from 'react'
import { Film } from 'lucide-react'
import type { Video } from '@shared/types'
import { formatDuration } from '../lib/format'

interface VideoCardProps {
  video: Video
  thumbVersion: number
  thumbHeight?: number
  onActivate?: (video: Video) => void
}

// IG-style tile: 16:9 thumbnail with duration badge, filename + meta below.
// Lazy-requests its thumbnail when first scrolled into view (200px ahead).
export function VideoCard({
  video,
  thumbVersion,
  thumbHeight,
  onActivate
}: VideoCardProps): JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null)
  const [requested, setRequested] = useState(!!video.thumbnailPath)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (requested) return
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRequested(true)
            void window.api.thumbnail.request(video.id)
            observer.disconnect()
            return
          }
        }
      },
      { rootMargin: '300px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [requested, video.id])

  const baseVersion = video.thumbnailPath ? 1 : 0
  const src = `vp-thumb://t/${video.id}?v=${baseVersion + thumbVersion}`

  return (
    <button
      ref={ref}
      onClick={() => onActivate?.(video)}
      className="group flex w-full min-w-0 flex-col text-left focus:outline-none"
      title={video.path}
    >
      <div
        className="relative aspect-video w-full shrink-0 overflow-hidden rounded-md bg-black ring-1 ring-border transition group-hover:ring-accent/60"
        style={thumbHeight ? { height: `${thumbHeight}px` } : undefined}
      >
        <img
          src={src}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(false)}
          className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-muted/30">
            <Film className="h-8 w-8" />
          </div>
        )}

        {video.durationSeconds !== null && (
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
            {formatDuration(video.durationSeconds)}
          </span>
        )}

        {video.width && video.height && (
          <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] tabular-nums text-white opacity-0 transition-opacity group-hover:opacity-100">
            {video.width}×{video.height}
          </span>
        )}
      </div>

      <div className="mt-2 w-full min-w-0 overflow-hidden px-0.5">
        <div className="line-clamp-2 break-all text-[13px] leading-tight text-fg/90 group-hover:text-fg">
          {video.filename}
        </div>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[10px] text-muted">
          {video.relativeDir && video.relativeDir !== '(root)' && (
            <span
              className="min-w-0 truncate rounded bg-border/40 px-1.5 py-0.5"
              title={video.relativeDir}
            >
              {video.relativeDir}
            </span>
          )}
          {video.sizeBytes !== null && (
            <span className="shrink-0 tabular-nums">{formatBytes(video.sizeBytes)}</span>
          )}
        </div>
      </div>
    </button>
  )
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}
