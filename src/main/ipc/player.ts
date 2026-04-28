import { existsSync } from 'node:fs'
import { rename as fsRename } from 'node:fs/promises'
import { basename, dirname, join, sep } from 'node:path'
import { BrowserWindow, ipcMain, shell } from 'electron'
import log from 'electron-log/main'
import { IPC } from '@shared/ipc-channels'
import type { PlayOptions, PlayerState, QueueMode, Video } from '@shared/types'
import { findFolderById } from '@main/db/repos/folders'
import {
  deleteVideo,
  getVideoById,
  markVideoFinished,
  recordPlay,
  setResumePosition,
  updateVideoPath
} from '@main/db/repos/videos'
import { flushDatabase } from '@main/db/database'
import { getMpvPlayer, MpvNotFoundError } from '@main/player/mpv'

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, payload)
  }
}

// Queue is owned by the IPC layer, not by MpvPlayer, so the player module
// stays focused on the subprocess + protocol concern. The renderer sets the
// queue when it starts a video, and prev/next navigation uses it to find
// the adjacent item.
let queueIds: number[] = []
let queueIndex = -1
let queueMode: QueueMode = 'sequential'
let autoAdvance = true

function setQueue(ids: number[], mode: QueueMode = 'sequential'): void {
  queueIds = Array.isArray(ids) ? ids.slice() : []
  queueMode = mode
  queueIndex = -1
}

function setQueueMode(mode: QueueMode): void {
  queueMode = mode
}

function setAutoAdvance(enabled: boolean): void {
  autoAdvance = !!enabled
}

function findIndex(id: number): number {
  return queueIds.indexOf(id)
}

async function playById(id: number, options?: PlayOptions): Promise<void> {
  const player = getMpvPlayer()
  const video = getVideoById(id)
  if (!video) {
    emitError(`找不到影片 id=${id}`)
    return
  }
  try {
    await player.play(video.path, id, options?.startSeconds)
    recordPlay(id)
    if (options?.fullscreen) await player.setFullscreen(true)
    // Fire the in-mpv resume prompt slightly after loadfile — the lua script
    // needs `osd-height` to be valid which only happens after the first
    // frame is decoded and rendered. 1500ms is a comfortable margin even on
    // first launch when mpv has to spin up codecs.
    if (typeof options?.offerResumeAt === 'number' && options.offerResumeAt > 0) {
      const offerAt = options.offerResumeAt
      log.info(`[player] scheduling vp-resume-offer for ${offerAt}s`)
      setTimeout(() => {
        log.info(`[player] sending vp-resume-offer ${offerAt}`)
        void player.sendScriptMessage('vp-resume-offer', String(offerAt))
      }, 1500)
    }
  } catch (err) {
    if (err instanceof MpvNotFoundError) emitError(err.message)
    else emitError(`播放失敗：${(err as Error).message}`)
  }
}

function pickNextIndex(direction: 'prev' | 'next'): number {
  if (queueIds.length === 0 || queueIndex < 0) return -1
  if (queueMode === 'random') {
    if (queueIds.length === 1) return queueIndex
    let next = queueIndex
    while (next === queueIndex) next = Math.floor(Math.random() * queueIds.length)
    return next
  }
  // Sequential: clamp at the ends instead of wrapping.
  const candidate = queueIndex + (direction === 'next' ? 1 : -1)
  if (candidate < 0 || candidate >= queueIds.length) return -1
  return candidate
}

async function navigate(direction: 'prev' | 'next'): Promise<void> {
  const next = pickNextIndex(direction)
  if (next === -1) {
    log.info(`[player] navigate ${direction}: at boundary, ignoring`)
    return
  }
  queueIndex = next
  await playById(queueIds[next])
}

function emitError(message: string): void {
  log.error('[player]', message)
  broadcast(IPC.events.playerError, { message })
}

let listenersAttached = false

// Resume-position persistence: throttled write while playing, plus a
// pause-edge save so users get accurate resume even right after pausing.
const RESUME_SAVE_INTERVAL_MS = 5_000
let lastResumeSaveAt = 0
let lastPaused = false
let lastSavedPos = -1

function maybePersistResume(state: PlayerState): void {
  if (state.videoId === null) return
  if (state.duration <= 0) return
  // Don't persist near the very end — we'll mark finished instead on eof.
  if (state.position < 1 || state.position > state.duration - 2) return

  const now = Date.now()
  const justPaused = state.paused && !lastPaused
  const enoughTimePassed = now - lastResumeSaveAt >= RESUME_SAVE_INTERVAL_MS
  const movedEnough = Math.abs(state.position - lastSavedPos) > 1

  if (justPaused || (enoughTimePassed && movedEnough)) {
    setResumePosition(state.videoId, state.position)
    lastResumeSaveAt = now
    lastSavedPos = state.position
  }
}

function attachPlayerListeners(): void {
  if (listenersAttached) return
  listenersAttached = true
  const player = getMpvPlayer()
  player.on('state', (state: PlayerState) => {
    broadcast(IPC.events.playerState, state)
    maybePersistResume(state)
    lastPaused = state.paused
    if (state.videoId === null) lastSavedPos = -1
  })
  player.on(
    'ended',
    (payload: { videoId: number; reason: string }) => {
      // eof = natural completion → mark finished + clear resume.
      // stop / quit / redirect = user action; the resume captured by the
      // last state-update tick stays as-is.
      if (payload.reason === 'eof') {
        markVideoFinished(payload.videoId)
        if (autoAdvance && queueIds.length > 0) {
          log.info('[player] auto-advancing after eof')
          void navigate('next')
        }
      }
      broadcast(IPC.events.playerEnded, { videoId: payload.videoId })
    }
  )
  player.on('error', (err: Error) => {
    broadcast(IPC.events.playerError, { message: err.message })
  })
  player.on('processExit', (lastState: PlayerState) => {
    // The MpvPlayer hands us the final observed state from BEFORE cleanup,
    // so the in-flight position survives the close and can become the resume
    // point on next play.
    if (
      lastState &&
      lastState.videoId !== null &&
      lastState.duration > 0 &&
      lastState.position > 1
    ) {
      log.info(
        `[player] processExit: saving resume ${lastState.position.toFixed(1)}s for video ${lastState.videoId}`
      )
      setResumePosition(lastState.videoId, lastState.position)
    }
    broadcast(IPC.events.playerState, player.getState())
  })
  player.on('navigate', (direction: 'prev' | 'next') => {
    void navigate(direction)
  })
}

export function registerPlayerHandlers(): void {
  attachPlayerListeners()
  const player = getMpvPlayer()

  ipcMain.handle(IPC.video.play, async (_e, id: number, options?: PlayOptions) => {
    if (typeof id !== 'number') return
    if (options?.queue && Array.isArray(options.queue)) {
      setQueue(options.queue, queueMode)
    }
    queueIndex = findIndex(id)
    await playById(id, options)
  })

  ipcMain.handle(IPC.video.pause, async () => {
    if (!player.isRunning()) return
    try { await player.pause() } catch (err) { log.warn('[player] pause failed', err) }
  })

  ipcMain.handle(IPC.video.resume, async () => {
    if (!player.isRunning()) return
    try { await player.resume() } catch (err) { log.warn('[player] resume failed', err) }
  })

  ipcMain.handle(IPC.video.seek, async (_e, seconds: number) => {
    if (typeof seconds !== 'number') return
    if (!player.isRunning()) return
    try { await player.seek(seconds) } catch (err) { log.warn('[player] seek failed', err) }
  })

  ipcMain.handle(IPC.video.fullscreen, async (_e, enabled: boolean) => {
    if (!player.isRunning()) return
    try { await player.setFullscreen(!!enabled) } catch (err) { log.warn('[player] fs failed', err) }
  })

  ipcMain.handle(IPC.video.stop, async () => {
    try { await player.stop() } catch (err) { log.warn('[player] stop failed', err) }
  })

  ipcMain.handle(IPC.video.setQueue, async (_e, ids: number[], mode: QueueMode) => {
    setQueue(ids ?? [], mode ?? 'sequential')
  })

  ipcMain.handle(IPC.video.setQueueMode, async (_e, mode: QueueMode) => {
    setQueueMode(mode === 'random' ? 'random' : 'sequential')
  })

  ipcMain.handle(IPC.video.setAutoAdvance, async (_e, enabled: boolean) => {
    setAutoAdvance(!!enabled)
  })

  ipcMain.handle(IPC.video.next, async () => navigate('next'))
  ipcMain.handle(IPC.video.previous, async () => navigate('prev'))

  ipcMain.handle(IPC.video.delete, async (_e, id: number) => {
    if (typeof id !== 'number') return
    const video = getVideoById(id)
    if (!video) throw new Error(`找不到影片 id=${id}`)
    if (existsSync(video.path)) {
      try {
        await shell.trashItem(video.path)
      } catch (err) {
        const msg = (err as Error).message
        log.error('[player] trashItem failed', msg)
        throw new Error(`無法移到資源回收筒：${msg}`)
      }
    } else {
      log.warn(`[player] file already missing on disk: ${video.path}`)
    }
    deleteVideo(id)
    flushDatabase()
  })

  ipcMain.handle(IPC.video.rename, async (_e, id: number, newFilename: string) => {
    return renameVideoFile(id, newFilename)
  })

  ipcMain.handle(IPC.video.revealInExplorer, async (_e, id: number) => {
    if (typeof id !== 'number') return
    const video = getVideoById(id)
    if (!video) return
    shell.showItemInFolder(video.path)
  })
}

// Windows forbids these chars in filenames; we also reject ASCII controls.
const INVALID_NAME_CHARS = /[<>:"/\\|?*]/
const RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9'
])

function hasControlChar(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) < 32) return true
  }
  return false
}

async function renameVideoFile(id: number, newFilename: string): Promise<Video> {
  const video = getVideoById(id)
  if (!video) throw new Error(`找不到影片 id=${id}`)
  const trimmed = (newFilename ?? '').trim()
  if (trimmed.length === 0) throw new Error('檔名不能為空')
  if (trimmed.length > 240) throw new Error('檔名過長')
  if (INVALID_NAME_CHARS.test(trimmed) || hasControlChar(trimmed)) {
    throw new Error('檔名含有無效字元（< > : " / \\ | ? *）')
  }
  if (trimmed.endsWith(' ') || trimmed.endsWith('.')) {
    throw new Error('檔名結尾不能是空白或句號')
  }
  const stem = trimmed.replace(/\.[^.]+$/, '')
  if (RESERVED_NAMES.has(stem.toUpperCase())) {
    throw new Error(`檔名 "${stem}" 是 Windows 保留字`)
  }

  const dir = dirname(video.path)
  const newPath = join(dir, trimmed)
  if (newPath === video.path) return video

  if (existsSync(newPath)) throw new Error('已有同名檔案')

  await fsRename(video.path, newPath)

  const folder = findFolderById(video.watchedFolderId)
  const newRelativeDir = folder
    ? deriveRelativeDirFromPath(folder.path, newPath)
    : video.relativeDir
  const newCategory = folder
    ? deriveCategoryFromPath(folder.path, newPath)
    : video.category

  updateVideoPath(id, newPath, trimmed, newRelativeDir, newCategory)
  flushDatabase()

  const updated = getVideoById(id)
  if (!updated) throw new Error('rename succeeded but DB lookup failed')
  return updated
}

// Mirrors the logic in scanner/scan.ts so renamed rows match newly-scanned
// rows. Inlined here to avoid a circular dependency with the scanner module.
function deriveRelativeDirFromPath(rootPath: string, filePath: string): string {
  const rel = filePath.startsWith(rootPath + sep)
    ? filePath.slice(rootPath.length + 1)
    : basename(filePath)
  const parts = rel.split(sep)
  parts.pop()
  return parts.length > 0 ? parts.join('/') : '(root)'
}

function deriveCategoryFromPath(rootPath: string, filePath: string): string {
  const rel = filePath.startsWith(rootPath + sep)
    ? filePath.slice(rootPath.length + 1)
    : basename(filePath)
  const parts = rel.split(sep)
  parts.pop()
  return parts[0] ?? '(root)'
}
