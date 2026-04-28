import { getDatabase, markDirty, toObjects } from '../database'
import type { WatchedFolder } from '@shared/types'

interface FolderRow {
  id: number
  path: string
  added_at: number
}

function fromRow(row: FolderRow): WatchedFolder {
  return { id: row.id, path: row.path, addedAt: row.added_at }
}

export function listFolders(): WatchedFolder[] {
  const db = getDatabase()
  const result = db.exec('SELECT id, path, added_at FROM watched_folders ORDER BY added_at ASC')
  return toObjects<FolderRow>(result).map(fromRow)
}

export function findFolderByPath(path: string): WatchedFolder | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT id, path, added_at FROM watched_folders WHERE path = ?')
  try {
    stmt.bind([path])
    if (!stmt.step()) return null
    return fromRow(stmt.getAsObject() as unknown as FolderRow)
  } finally {
    stmt.free()
  }
}

export function findFolderById(id: number): WatchedFolder | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT id, path, added_at FROM watched_folders WHERE id = ?')
  try {
    stmt.bind([id])
    if (!stmt.step()) return null
    return fromRow(stmt.getAsObject() as unknown as FolderRow)
  } finally {
    stmt.free()
  }
}

export function addFolder(path: string): WatchedFolder {
  const existing = findFolderByPath(path)
  if (existing) return existing
  const db = getDatabase()
  const now = Date.now()
  db.run('INSERT INTO watched_folders (path, added_at) VALUES (?, ?)', [path, now])
  markDirty()
  const created = findFolderByPath(path)
  if (!created) throw new Error(`Failed to create folder row for ${path}`)
  return created
}

export function removeFolder(id: number): void {
  const db = getDatabase()
  db.run('DELETE FROM watched_folders WHERE id = ?', [id])
  markDirty()
}
