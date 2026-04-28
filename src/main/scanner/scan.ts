import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { basename, extname, posix, relative, sep } from 'node:path'
import fg from 'fast-glob'
import log from 'electron-log/main'
import type { ScanComplete, ScanProgress } from '@shared/types'
import { findFolderById } from '@main/db/repos/folders'
import {
  clearMissingFlag,
  findVideoByPath,
  insertVideo,
  markFolderVideosMissing,
  updateVideoMetadata
} from '@main/db/repos/videos'
import { flushDatabase } from '@main/db/database'
import { probeVideo } from './probe'

// Allowlist of video container extensions. `.ts` (MPEG Transport Stream) is
// deliberately omitted — it collides with TypeScript source files and almost
// no end-user video library uses it. If you actually have .ts videos, add it
// back here and rely on the post-glob extension check below to keep the rest
// of the filter strict.
const VIDEO_EXTENSIONS = new Set([
  'mp4', 'mkv', 'avi', 'mov', 'webm', 'm4v', 'wmv', 'flv', 'mpg', 'mpeg', 'm2ts'
])
const EXCLUDE_DIRS = ['node_modules', '$RECYCLE.BIN', 'System Volume Information', '.git']
const PROBE_CONCURRENCY = 4

function hasVideoExtension(filePath: string): boolean {
  const ext = extname(filePath).slice(1).toLowerCase()
  return ext.length > 0 && VIDEO_EXTENSIONS.has(ext)
}

export type ProgressEmitter = (event: ScanProgress) => void

interface ScanResult {
  added: number
  updated: number
  removedOrMissing: number
}

function deriveCategoryAndRelativeDir(rootPath: string, filePath: string): {
  category: string
  relativeDir: string
} {
  const rel = relative(rootPath, filePath)
  const parts = rel.split(sep)
  parts.pop() // drop filename
  const category = parts[0] ?? '(root)'
  const relativeDir = parts.length > 0 ? parts.join('/') : '(root)'
  return { category, relativeDir }
}

async function processFile(
  folderId: number,
  rootPath: string,
  filePath: string
): Promise<'added' | 'updated' | 'unchanged'> {
  const stats = await stat(filePath).catch(() => null)
  if (!stats) return 'unchanged'

  const existing = findVideoByPath(filePath)
  if (existing) {
    if (existing.missing) clearMissingFlag(existing.id)
    if (existing.sizeBytes !== stats.size) {
      // File changed on disk — re-probe and update.
      const meta = await probeVideo(filePath)
      updateVideoMetadata(existing.id, {
        sizeBytes: stats.size,
        durationSeconds: meta.durationSeconds,
        width: meta.width,
        height: meta.height,
        videoCodec: meta.videoCodec,
        audioCodec: meta.audioCodec,
        container: meta.container
      })
      return 'updated'
    }
    return 'unchanged'
  }

  const { category, relativeDir } = deriveCategoryAndRelativeDir(rootPath, filePath)
  const meta = await probeVideo(filePath)
  insertVideo({
    watchedFolderId: folderId,
    path: filePath,
    filename: basename(filePath),
    category,
    relativeDir,
    durationSeconds: meta.durationSeconds,
    width: meta.width,
    height: meta.height,
    sizeBytes: stats.size,
    container: meta.container,
    videoCodec: meta.videoCodec,
    audioCodec: meta.audioCodec
  })
  return 'added'
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++
      if (index >= items.length) return
      try {
        await worker(items[index], index)
      } catch (err) {
        log.error('[scan] worker failed on', items[index], err)
      }
    }
  })
  await Promise.all(runners)
}

async function globVideos(rootPath: string): Promise<string[]> {
  // Use an array of per-extension patterns (more reliable than a single brace
  // pattern across glob libraries) and then a strict JS-side extension check
  // as belt-and-suspenders.
  const patterns = Array.from(VIDEO_EXTENSIONS).map((ext) => `**/*.${ext}`)
  const results = await fg(patterns, {
    cwd: rootPath,
    absolute: true,
    onlyFiles: true,
    suppressErrors: true,
    followSymbolicLinks: false,
    caseSensitiveMatch: false,
    ignore: EXCLUDE_DIRS.map((d) => `**/${d}/**`),
    dot: false
  })
  // Normalize separators to native (Windows uses \) and re-verify each path
  // actually has a video extension. fast-glob is reliable, but the second
  // check is cheap and prevents accidental ingestion if the pattern logic
  // is ever changed.
  return results
    .map((p) => (sep === '\\' ? p.split(posix.sep).join(sep) : p))
    .filter(hasVideoExtension)
}

export async function scanFolder(
  folderId: number,
  emitProgress: ProgressEmitter
): Promise<ScanResult> {
  const folder = findFolderById(folderId)
  if (!folder) throw new Error(`Folder ${folderId} not found`)

  const scanId = randomUUID()
  log.info(`[scan] starting folder ${folder.path} (id=${folderId})`)

  const start = Date.now()
  const files = await globVideos(folder.path)
  log.info(`[scan] found ${files.length} video files under ${folder.path}`)

  let scanned = 0
  let added = 0
  let updated = 0

  emitProgress({ scanId, scanned: 0, found: files.length, current: null })

  await runWithConcurrency(files, PROBE_CONCURRENCY, async (filePath) => {
    const result = await processFile(folderId, folder.path, filePath)
    if (result === 'added') added++
    else if (result === 'updated') updated++
    scanned++
    if (scanned % 10 === 0 || scanned === files.length) {
      emitProgress({ scanId, scanned, found: files.length, current: filePath })
    }
  })

  const removedOrMissing = markFolderVideosMissing(folderId, new Set(files))
  flushDatabase()

  const elapsed = Date.now() - start
  log.info(
    `[scan] done in ${elapsed}ms — added=${added} updated=${updated} missing=${removedOrMissing}`
  )
  return { added, updated, removedOrMissing }
}

// Scans every watched folder. Used by the UI's "Scan all" button and at app
// startup if we want fresh state.
export async function scanAll(
  folderIds: number[],
  emitProgress: ProgressEmitter
): Promise<ScanResult & { scanId: string; durationMs: number; error?: string }> {
  const start = Date.now()
  const scanId = randomUUID()
  let added = 0
  let updated = 0
  let removedOrMissing = 0
  let error: string | undefined
  try {
    for (const id of folderIds) {
      const r = await scanFolder(id, emitProgress)
      added += r.added
      updated += r.updated
      removedOrMissing += r.removedOrMissing
    }
  } catch (err) {
    error = (err as Error).message
    log.error('[scan] aborted', err)
  }
  return { scanId, added, updated, removedOrMissing, durationMs: Date.now() - start, error }
}

export function makeScanId(): string {
  return randomUUID()
}
