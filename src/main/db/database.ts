import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import log from 'electron-log/main'
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema'

let SQL: SqlJsStatic | null = null
let db: Database | null = null
let dbFilePath = ''
let dirty = false
let saveTimer: NodeJS.Timeout | null = null

const SAVE_DEBOUNCE_MS = 1500

function locateWasm(file: string): string {
  // sql.js's main entry resolves to <pkg>/dist/sql-wasm.js, so the WASM file
  // sits in the same dist/ directory. Works in dev (out-of-asar) and in
  // production (sql.js is asarUnpacked per electron-builder config).
  const sqlJsMain = require.resolve('sql.js')
  return join(dirname(sqlJsMain), file)
}

async function initSqlJsModule(): Promise<SqlJsStatic> {
  if (SQL) return SQL
  SQL = await initSqlJs({ locateFile: locateWasm })
  return SQL
}

function loadOrCreate(sql: SqlJsStatic): Database {
  const existing = existsSync(dbFilePath)
  if (existing) {
    try {
      const buf = readFileSync(dbFilePath)
      const opened = new sql.Database(new Uint8Array(buf))
      log.info(`[db] loaded existing library.db (${buf.byteLength} bytes)`)
      return opened
    } catch (err) {
      log.error('[db] failed to load existing library.db, creating fresh', err)
    }
  }
  const created = new sql.Database()
  log.info('[db] created new in-memory database')
  return created
}

function ensureSchema(database: Database): void {
  database.exec(SCHEMA_SQL)
  const row = database.exec('SELECT version FROM schema_version LIMIT 1')
  if (row.length === 0 || row[0].values.length === 0) {
    database.run('INSERT INTO schema_version (version) VALUES (?)', [SCHEMA_VERSION])
  }
  // Clear thumbnail paths produced by the old (non-letterboxed) generator so
  // they regenerate lazily into the new uniform 480×270 layout. Idempotent —
  // once all stale paths are NULL or already point at .v2.jpg, this no-ops.
  database.run(
    "UPDATE videos SET thumbnail_path = NULL " +
      "WHERE thumbnail_path IS NOT NULL AND thumbnail_path NOT LIKE '%.v2.jpg'"
  )
}

export async function openDatabase(): Promise<Database> {
  if (db) return db
  const userData = app.getPath('userData')
  mkdirSync(userData, { recursive: true })
  dbFilePath = join(userData, 'library.db')

  const sql = await initSqlJsModule()
  db = loadOrCreate(sql)
  ensureSchema(db)
  return db
}

export function getDatabase(): Database {
  if (!db) throw new Error('Database not initialized — call openDatabase() first')
  return db
}

// Atomic save: write to .tmp then rename. sql.js holds the entire DB in memory,
// so a single export + write is the price of every persistence flush.
function saveNow(): void {
  if (!db || !dirty) return
  try {
    const data = db.export()
    const tmp = `${dbFilePath}.tmp`
    writeFileSync(tmp, data)
    renameSync(tmp, dbFilePath)
    dirty = false
    log.debug(`[db] flushed ${data.byteLength} bytes`)
  } catch (err) {
    log.error('[db] save failed', err)
  }
}

// Mark DB as dirty and schedule a debounced flush. Callers that need durability
// guarantees (e.g. before app quit) should call flushDatabase() directly.
export function markDirty(): void {
  dirty = true
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    saveNow()
  }, SAVE_DEBOUNCE_MS)
}

export function flushDatabase(): void {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  saveNow()
}

export function closeDatabase(): void {
  flushDatabase()
  if (db) {
    db.close()
    db = null
  }
}

// Helper to convert a sql.js result row (array of values) to a plain object
// using the columns metadata. sql.js returns nulls as null and numbers as
// JS numbers, which is what we want.
export function toObjects<T>(result: ReturnType<Database['exec']>): T[] {
  if (result.length === 0) return []
  const { columns, values } = result[0]
  return values.map((row) => {
    const obj: Record<string, unknown> = {}
    columns.forEach((col, i) => {
      obj[col] = row[i]
    })
    return obj as T
  })
}
