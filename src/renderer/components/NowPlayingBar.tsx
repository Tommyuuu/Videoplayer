import { useState } from 'react'
import {
  Maximize2,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Square
} from 'lucide-react'
import type { PlayerState, QueueMode, Video } from '@shared/types'
import { formatDuration } from '../lib/format'

interface NowPlayingBarProps {
  state: PlayerState
  video: Video | null
}

export function NowPlayingBar({ state, video }: NowPlayingBarProps): JSX.Element | null {
  // Local UI state for the toggles. Backend defaults: sequential + auto-advance ON.
  const [queueMode, setQueueMode] = useState<QueueMode>('sequential')
  const [autoAdvance, setAutoAdvance] = useState(true)

  if (!video) return null

  const progress =
    state.duration > 0 ? Math.min(1, Math.max(0, state.position / state.duration)) : 0

  function onSeek(e: React.MouseEvent<HTMLDivElement>): void {
    if (state.duration <= 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / rect.width
    void window.api.video.seek(ratio * state.duration)
  }

  function toggleShuffle(): void {
    const next: QueueMode = queueMode === 'random' ? 'sequential' : 'random'
    setQueueMode(next)
    void window.api.video.setQueueMode(next)
  }

  function toggleAutoAdvance(): void {
    const next = !autoAdvance
    setAutoAdvance(next)
    void window.api.video.setAutoAdvance(next)
  }

  const iconBtn = 'rounded-md p-1.5 hover:bg-border/40'
  const activeBtn = 'text-accent'
  const inactiveBtn = 'text-muted hover:text-fg'

  return (
    <div className="flex items-center gap-2 border-t border-border bg-card px-4 py-2 text-sm">
      <button
        onClick={() => void window.api.video.previous()}
        className={`${iconBtn} ${inactiveBtn}`}
        title="上一支"
      >
        <SkipBack className="h-4 w-4" />
      </button>
      <button
        onClick={() =>
          state.paused ? void window.api.video.resume() : void window.api.video.pause()
        }
        className={`${iconBtn} text-fg`}
        title={state.paused ? '播放' : '暫停'}
      >
        {state.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
      </button>
      <button
        onClick={() => void window.api.video.next()}
        className={`${iconBtn} ${inactiveBtn}`}
        title="下一支"
      >
        <SkipForward className="h-4 w-4" />
      </button>
      <button
        onClick={() => void window.api.video.stop()}
        className={`${iconBtn} ${inactiveBtn}`}
        title="停止"
      >
        <Square className="h-4 w-4" />
      </button>

      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-fg" title={video.path}>
          {video.filename}
        </div>
        <div
          onClick={onSeek}
          className="mt-1 h-1.5 cursor-pointer overflow-hidden rounded-full bg-border/40"
        >
          <div
            className="h-full bg-accent transition-all"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </div>

      <span className="shrink-0 text-xs tabular-nums text-muted">
        {formatDuration(state.position)} / {formatDuration(state.duration)}
      </span>

      <button
        onClick={toggleShuffle}
        className={`${iconBtn} ${queueMode === 'random' ? activeBtn : inactiveBtn}`}
        title={queueMode === 'random' ? '隨機播放（開啟）' : '隨機播放（關閉）'}
      >
        <Shuffle className="h-4 w-4" />
      </button>
      <button
        onClick={toggleAutoAdvance}
        className={`${iconBtn} ${autoAdvance ? activeBtn : inactiveBtn}`}
        title={autoAdvance ? '自動連播（開啟）' : '自動連播（關閉）'}
      >
        <Repeat className="h-4 w-4" />
      </button>
      <button
        onClick={() => void window.api.video.fullscreen(!state.fullscreen)}
        className={`${iconBtn} ${inactiveBtn}`}
        title="全螢幕"
      >
        <Maximize2 className="h-4 w-4" />
      </button>
    </div>
  )
}
