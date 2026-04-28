import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, unlinkSync } from 'node:fs'
import { stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { app } from 'electron'
import ffmpegPath from 'ffmpeg-static'
import log from 'electron-log/main'
import type { Video } from '@shared/types'
import { updateVideoMetadata } from '@main/db/repos/videos'

const execFileAsync = promisify(execFile)

// ffmpeg-static returns the absolute path to its bundled binary, but the type
// is `string | null` because in some bundlers it can fail to resolve. We treat
// null as a fatal misconfiguration of the install.
const FFMPEG_PATH: string = (ffmpegPath as unknown as string) ?? ''
if (!FFMPEG_PATH) log.error('[thumb] ffmpeg-static path is not available')

const THUMB_WIDTH = 480
const THUMB_HEIGHT = 270 // 16:9 — letterboxed so portrait videos don't break grid layout.
const JPEG_QUALITY = 4 // ffmpeg q:v 1-31, lower = better. 4 = visibly lossy but small.
const MAX_CONCURRENT = 4
// Bump when the thumbnail layout/format changes — old hashes become orphans
// and new thumbs regenerate lazily on next request.
const THUMB_VERSION = 2

let thumbnailDirCached: string | null = null

function getThumbnailDir(): string {
  if (thumbnailDirCached) return thumbnailDirCached
  const dir = join(app.getPath('userData'), 'thumbnails')
  mkdirSync(dir, { recursive: true })
  thumbnailDirCached = dir
  return dir
}

function hashPath(absPath: string): string {
  return createHash('sha1').update(absPath).digest('hex')
}

interface ThumbnailPaths {
  jpg: string
  failedMarker: string
}

function pathsFor(videoPath: string): ThumbnailPaths {
  const hash = hashPath(videoPath)
  const dir = getThumbnailDir()
  const suffix = THUMB_VERSION > 1 ? `.v${THUMB_VERSION}` : ''
  return {
    jpg: join(dir, `${hash}${suffix}.jpg`),
    failedMarker: join(dir, `${hash}${suffix}.failed`)
  }
}

// Pick a seek timestamp that gives a representative frame. For videos with
// known duration we go to the midpoint; otherwise we skip the first 2 seconds
// to avoid black title cards. Both clamp to ≥0.
function pickSeekSeconds(durationSeconds: number | null): number {
  if (durationSeconds === null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 2
  }
  return Math.max(0, Math.min(durationSeconds / 2, durationSeconds - 0.1))
}

async function runFfmpeg(
  videoPath: string,
  outPath: string,
  seekSeconds: number
): Promise<void> {
  // -ss before -i is fast (seek by keyframe) but less precise. For thumbnails
  // imprecision is fine and the speed difference matters at scale.
  // Letterbox into a fixed 16:9 canvas so portrait/square sources don't produce
  // taller JPGs that mismatch the grid's aspect-video tiles.
  const vf =
    `scale=${THUMB_WIDTH}:${THUMB_HEIGHT}:force_original_aspect_ratio=decrease,` +
    `pad=${THUMB_WIDTH}:${THUMB_HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,` +
    `setsar=1`
  const args = [
    '-y',
    '-ss', String(seekSeconds),
    '-i', videoPath,
    '-frames:v', '1',
    '-vf', vf,
    '-q:v', String(JPEG_QUALITY),
    '-an',
    outPath
  ]
  await execFileAsync(FFMPEG_PATH, args, {
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
    timeout: 30_000
  })
}

async function generateOnce(video: Video): Promise<string | null> {
  const { jpg, failedMarker } = pathsFor(video.path)
  if (existsSync(jpg)) return jpg
  if (existsSync(failedMarker)) return null

  // Verify the source still exists before invoking ffmpeg.
  const exists = await stat(video.path).then(() => true).catch(() => false)
  if (!exists) {
    log.warn(`[thumb] source missing: ${video.path}`)
    return null
  }

  const seek = pickSeekSeconds(video.durationSeconds)
  try {
    await runFfmpeg(video.path, jpg, seek)
    if (!existsSync(jpg)) {
      // ffmpeg succeeded but produced no output (some malformed files do this).
      throw new Error('ffmpeg produced no output')
    }
    updateVideoMetadata(video.id, { thumbnailPath: jpg })
    return jpg
  } catch (err) {
    log.warn(`[thumb] failed for ${video.path}`, (err as Error).message)
    // Touch a marker so we don't keep retrying. User can manually regenerate.
    await writeFile(failedMarker, '').catch(() => undefined)
    return null
  }
}

// Simple in-flight tracker to coalesce concurrent requests for the same video.
const inFlight = new Map<number, Promise<string | null>>()
let activeCount = 0
const queue: Array<() => void> = []

function acquire(): Promise<void> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount++
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    queue.push(() => {
      activeCount++
      resolve()
    })
  })
}

function release(): void {
  activeCount--
  const next = queue.shift()
  if (next) next()
}

export async function ensureThumbnail(video: Video): Promise<string | null> {
  const cached = inFlight.get(video.id)
  if (cached) return cached

  const promise = (async () => {
    await acquire()
    try {
      return await generateOnce(video)
    } finally {
      release()
      inFlight.delete(video.id)
    }
  })()
  inFlight.set(video.id, promise)
  return promise
}

export function regenerateThumbnail(video: Video): Promise<string | null> {
  // Clear the cache + marker so generateOnce re-runs from scratch.
  const { jpg, failedMarker } = pathsFor(video.path)
  for (const p of [jpg, failedMarker]) {
    try {
      if (existsSync(p)) unlinkSync(p)
    } catch (err) {
      log.warn(`[thumb] regen unlink failed for ${p}`, (err as Error).message)
    }
  }
  updateVideoMetadata(video.id, { thumbnailPath: null })
  return ensureThumbnail(video)
}

export function thumbnailPathFor(videoPath: string): string {
  return pathsFor(videoPath).jpg
}
