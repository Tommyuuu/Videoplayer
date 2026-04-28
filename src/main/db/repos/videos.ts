import { join, sep } from 'node:path'
import { getDatabase, markDirty, toObjects } from '../database'
import { listFolders } from './folders'
import type {
  CategoryCount,
  FolderTreeNode,
  LibraryListResult,
  LibraryQuery,
  SortDir,
  SortField,
  Video
} from '@shared/types'

interface VideoRow {
  id: number
  watched_folder_id: number
  path: string
  filename: string
  category: string
  relative_dir: string
  duration_seconds: number | null
  width: number | null
  height: number | null
  size_bytes: number | null
  container: string | null
  video_codec: string | null
  audio_codec: string | null
  thumbnail_path: string | null
  added_at: number
  last_played_at: number | null
  play_count: number
  resume_position_seconds: number
  finished: number
  missing: number
}

function fromRow(row: VideoRow): Video {
  return {
    id: row.id,
    watchedFolderId: row.watched_folder_id,
    path: row.path,
    filename: row.filename,
    category: row.category,
    relativeDir: row.relative_dir,
    durationSeconds: row.duration_seconds,
    width: row.width,
    height: row.height,
    sizeBytes: row.size_bytes,
    container: row.container,
    videoCodec: row.video_codec,
    audioCodec: row.audio_codec,
    thumbnailPath: row.thumbnail_path,
    addedAt: row.added_at,
    lastPlayedAt: row.last_played_at,
    playCount: row.play_count,
    resumePositionSeconds: row.resume_position_seconds,
    finished: row.finished === 1,
    missing: row.missing === 1
  }
}

export interface VideoInsert {
  watchedFolderId: number
  path: string
  filename: string
  category: string
  relativeDir: string
  durationSeconds: number | null
  width: number | null
  height: number | null
  sizeBytes: number | null
  container: string | null
  videoCodec: string | null
  audioCodec: string | null
}

export function findVideoByPath(path: string): Video | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT * FROM videos WHERE path = ?')
  try {
    stmt.bind([path])
    if (!stmt.step()) return null
    return fromRow(stmt.getAsObject() as unknown as VideoRow)
  } finally {
    stmt.free()
  }
}

export function getVideoById(id: number): Video | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT * FROM videos WHERE id = ?')
  try {
    stmt.bind([id])
    if (!stmt.step()) return null
    return fromRow(stmt.getAsObject() as unknown as VideoRow)
  } finally {
    stmt.free()
  }
}

export function insertVideo(input: VideoInsert): number {
  const db = getDatabase()
  const now = Date.now()
  db.run(
    `INSERT INTO videos (
      watched_folder_id, path, filename, category, relative_dir,
      duration_seconds, width, height, size_bytes,
      container, video_codec, audio_codec, added_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.watchedFolderId,
      input.path,
      input.filename,
      input.category,
      input.relativeDir,
      input.durationSeconds,
      input.width,
      input.height,
      input.sizeBytes,
      input.container,
      input.videoCodec,
      input.audioCodec,
      now
    ]
  )
  markDirty()
  const r = db.exec('SELECT last_insert_rowid() AS id')
  return r[0].values[0][0] as number
}

export function updateVideoMetadata(
  id: number,
  patch: Partial<{
    durationSeconds: number | null
    width: number | null
    height: number | null
    sizeBytes: number | null
    videoCodec: string | null
    audioCodec: string | null
    container: string | null
    missing: boolean
    thumbnailPath: string | null
  }>
): void {
  const db = getDatabase()
  const fields: string[] = []
  const values: (string | number | null)[] = []

  const map: Array<[keyof typeof patch, string, (v: unknown) => unknown]> = [
    ['durationSeconds', 'duration_seconds', (v) => v as number | null],
    ['width', 'width', (v) => v as number | null],
    ['height', 'height', (v) => v as number | null],
    ['sizeBytes', 'size_bytes', (v) => v as number | null],
    ['videoCodec', 'video_codec', (v) => v as string | null],
    ['audioCodec', 'audio_codec', (v) => v as string | null],
    ['container', 'container', (v) => v as string | null],
    ['thumbnailPath', 'thumbnail_path', (v) => v as string | null],
    ['missing', 'missing', (v) => (v ? 1 : 0)]
  ]
  for (const [key, col, conv] of map) {
    if (key in patch) {
      fields.push(`${col} = ?`)
      values.push(conv(patch[key]) as string | number | null)
    }
  }
  if (fields.length === 0) return
  values.push(id)
  db.run(`UPDATE videos SET ${fields.join(', ')} WHERE id = ?`, values)
  markDirty()
}

export function markFolderVideosMissing(folderId: number, knownPaths: Set<string>): number {
  const db = getDatabase()
  const stmt = db.prepare('SELECT id, path FROM videos WHERE watched_folder_id = ?')
  const toMark: number[] = []
  try {
    stmt.bind([folderId])
    while (stmt.step()) {
      const row = stmt.getAsObject() as unknown as { id: number; path: string }
      if (!knownPaths.has(row.path)) toMark.push(row.id)
    }
  } finally {
    stmt.free()
  }
  if (toMark.length === 0) return 0
  for (const id of toMark) {
    db.run('UPDATE videos SET missing = 1 WHERE id = ?', [id])
  }
  markDirty()
  return toMark.length
}

export function clearMissingFlag(id: number): void {
  const db = getDatabase()
  db.run('UPDATE videos SET missing = 0 WHERE id = ?', [id])
  markDirty()
}

export function deleteVideo(id: number): void {
  const db = getDatabase()
  db.run('DELETE FROM videos WHERE id = ?', [id])
  markDirty()
}

// Bumps last_played_at + play_count. Called when the user starts playback.
// Resume position is left alone (the next state-update tick will overwrite
// it as the user watches).
export function recordPlay(videoId: number): void {
  const db = getDatabase()
  db.run(
    `UPDATE videos
       SET last_played_at = ?, play_count = play_count + 1, finished = 0
       WHERE id = ?`,
    [Date.now(), videoId]
  )
  markDirty()
}

export function setResumePosition(videoId: number, seconds: number): void {
  const db = getDatabase()
  const v = Math.max(0, seconds)
  db.run('UPDATE videos SET resume_position_seconds = ? WHERE id = ?', [v, videoId])
  markDirty()
}

// Called when mpv emits end-file with reason='eof' — natural completion.
// We zero the resume position so the next play starts from the beginning,
// and flag the video as finished for the UI.
export function markVideoFinished(videoId: number): void {
  const db = getDatabase()
  db.run(
    'UPDATE videos SET finished = 1, resume_position_seconds = 0 WHERE id = ?',
    [videoId]
  )
  markDirty()
}

// Updates path + filename + relative_dir + category for a renamed file. The
// watched_folder_id is unchanged because rename is in-place. Caller MUST
// pass paths that are still under the same watched folder root.
export function updateVideoPath(
  id: number,
  newPath: string,
  newFilename: string,
  newRelativeDir: string,
  newCategory: string
): void {
  const db = getDatabase()
  db.run(
    `UPDATE videos
       SET path = ?, filename = ?, relative_dir = ?, category = ?
       WHERE id = ?`,
    [newPath, newFilename, newRelativeDir, newCategory, id]
  )
  markDirty()
}

const SORT_COLUMNS: Record<SortField, string> = {
  added_at: 'added_at',
  last_played_at: 'last_played_at',
  filename: 'filename',
  size_bytes: 'size_bytes',
  duration_seconds: 'duration_seconds'
}

function sortClause(field: SortField | undefined, dir: SortDir | undefined): string {
  const col = SORT_COLUMNS[field ?? 'added_at']
  const direction = dir === 'asc' ? 'ASC' : 'DESC'
  // NULLs always last, then tiebreak on id for stable ordering.
  return `${col} IS NULL, ${col} ${direction}, id ${direction}`
}

// Escape LIKE wildcards in user input. We choose `\` as the escape char and
// declare it via the SQL `ESCAPE '\\'` clause on each LIKE expression.
function escapeLike(token: string): string {
  return token.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

// Build a search predicate that matches videos whose filename, relative_dir,
// or category contain ALL whitespace-separated tokens (case-insensitive for
// ASCII via NOCASE; Unicode/CJK match via plain substring).
function buildSearchPredicate(search: string): { sql: string; params: string[] } {
  const tokens = search.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return { sql: '', params: [] }
  const clauses: string[] = []
  const params: string[] = []
  for (const raw of tokens) {
    const escaped = `%${escapeLike(raw)}%`
    clauses.push(
      `(v.filename LIKE ? ESCAPE '\\' COLLATE NOCASE
        OR v.relative_dir LIKE ? ESCAPE '\\' COLLATE NOCASE
        OR v.category LIKE ? ESCAPE '\\' COLLATE NOCASE)`
    )
    params.push(escaped, escaped, escaped)
  }
  return { sql: clauses.join(' AND '), params }
}

export function listVideos(query: LibraryQuery): LibraryListResult {
  const db = getDatabase()
  const where: string[] = []
  const params: (string | number)[] = []

  if (!query.includeMissing) where.push('v.missing = 0')

  if (query.recentOnly) {
    where.push('v.last_played_at IS NOT NULL')
  }

  if (query.category) {
    where.push('v.category = ?')
    params.push(query.category)
  }

  if (query.pathPrefix) {
    // Match videos whose absolute path starts with the prefix. The prefix is
    // a folder absolute path; we ensure the trailing separator so we don't
    // accidentally match siblings (e.g. C:\Foo matching C:\FooBar).
    const prefix = query.pathPrefix.endsWith(sep)
      ? query.pathPrefix
      : query.pathPrefix + sep
    where.push("(v.path = ? OR v.path LIKE ? ESCAPE '\\')")
    params.push(query.pathPrefix, escapeLike(prefix) + '%')
  }

  if (query.search && query.search.trim().length > 0) {
    const pred = buildSearchPredicate(query.search.trim())
    if (pred.sql) {
      where.push(pred.sql)
      params.push(...pred.params)
    }
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const totalSql = `SELECT COUNT(*) AS n FROM videos v ${whereSql}`
  const totalRes = db.exec(totalSql, params)
  const total = totalRes.length > 0 ? (totalRes[0].values[0][0] as number) : 0

  const limit = Math.min(Math.max(query.limit ?? 200, 1), 1000)
  const offset = Math.max(query.offset ?? 0, 0)

  // Recent view always orders by recency, regardless of the user's sort
  // selection — the section is fundamentally a "watched recently" list.
  const orderClause = query.recentOnly
    ? 'last_played_at DESC, id DESC'
    : sortClause(query.sort, query.dir)

  const listSql = `
    SELECT v.* FROM videos v
    ${whereSql}
    ORDER BY ${orderClause}
    LIMIT ? OFFSET ?
  `
  const listRes = db.exec(listSql, [...params, limit, offset])
  const items = toObjects<VideoRow>(listRes).map(fromRow)
  return { items, total }
}

export function listCategories(): CategoryCount[] {
  const db = getDatabase()
  const r = db.exec(
    `SELECT category, COUNT(*) AS n
       FROM videos WHERE missing = 0
       GROUP BY category
       ORDER BY category COLLATE NOCASE`
  )
  if (r.length === 0) return []
  return r[0].values.map((row) => ({ category: row[0] as string, count: row[1] as number }))
}

// Build a tree of watched folders + their video-bearing subdirectories.
// Each watched folder becomes a top-level node; children are nested by the
// segments of `relative_dir`. `videoCount` is files directly at that node;
// `totalCount` is files at this node + all descendants (computed post-order).
function lastSegment(absPath: string): string {
  const parts = absPath.split(sep).filter(Boolean)
  return parts[parts.length - 1] ?? absPath
}

export function getFolderTree(): FolderTreeNode[] {
  const watched = listFolders()
  if (watched.length === 0) return []

  const roots = new Map<number, FolderTreeNode>()
  for (const f of watched) {
    roots.set(f.id, {
      id: `f${f.id}`,
      name: lastSegment(f.path),
      fullPath: f.path,
      videoCount: 0,
      totalCount: 0,
      watchedFolderId: f.id,
      isRoot: true,
      children: []
    })
  }

  const db = getDatabase()
  const result = db.exec(
    `SELECT watched_folder_id AS folder_id, relative_dir
       FROM videos WHERE missing = 0`
  )
  if (result.length > 0) {
    for (const row of result[0].values) {
      const folderId = row[0] as number
      const relativeDir = row[1] as string
      const root = roots.get(folderId)
      if (!root) continue
      if (relativeDir === '(root)' || relativeDir === '') {
        root.videoCount++
        continue
      }
      const segments = relativeDir.split('/').filter(Boolean)
      let cursor = root
      for (const seg of segments) {
        let child = cursor.children.find((c) => c.name === seg)
        if (!child) {
          child = {
            id: `${cursor.id}/${seg}`,
            name: seg,
            fullPath: join(cursor.fullPath, seg),
            videoCount: 0,
            totalCount: 0,
            watchedFolderId: folderId,
            isRoot: false,
            children: []
          }
          cursor.children.push(child)
        }
        cursor = child
      }
      cursor.videoCount++
    }
  }

  // Post-order totals + sort children alphabetically (case-insensitive).
  function finalize(node: FolderTreeNode): number {
    node.children.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    let total = node.videoCount
    for (const child of node.children) total += finalize(child)
    node.totalCount = total
    return total
  }

  const list = Array.from(roots.values())
  list.forEach(finalize)
  list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  return list
}
