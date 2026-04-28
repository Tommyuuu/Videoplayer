// Schema is embedded as SQL string — we run it on first DB open.
// Note: we do not use FTS5 because sql.js's default WASM build is compiled
// without the FTS5 amalgamation. LIKE-based search is fast enough for the
// scale we're targeting (≤10k videos) and supports Unicode (CJK) correctly.
// If we later swap to better-sqlite3 or a custom WASM build, the schema can
// be extended with a videos_fts virtual table without breaking existing rows.
export const SCHEMA_VERSION = 1

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS watched_folders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  path        TEXT    NOT NULL UNIQUE,
  added_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS videos (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  watched_folder_id        INTEGER NOT NULL REFERENCES watched_folders(id) ON DELETE CASCADE,
  path                     TEXT    NOT NULL UNIQUE,
  filename                 TEXT    NOT NULL,
  category                 TEXT    NOT NULL,
  relative_dir             TEXT    NOT NULL,
  duration_seconds         REAL,
  width                    INTEGER,
  height                   INTEGER,
  size_bytes               INTEGER,
  container                TEXT,
  video_codec              TEXT,
  audio_codec              TEXT,
  thumbnail_path           TEXT,
  added_at                 INTEGER NOT NULL,
  last_played_at           INTEGER,
  play_count               INTEGER NOT NULL DEFAULT 0,
  resume_position_seconds  REAL    NOT NULL DEFAULT 0,
  finished                 INTEGER NOT NULL DEFAULT 0,
  missing                  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_videos_category    ON videos(category);
CREATE INDEX IF NOT EXISTS idx_videos_last_played ON videos(last_played_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_added_at    ON videos(added_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_folder      ON videos(watched_folder_id);
CREATE INDEX IF NOT EXISTS idx_videos_filename    ON videos(filename COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS play_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id      INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  started_at    INTEGER NOT NULL,
  ended_at      INTEGER,
  position_seconds REAL
);
CREATE INDEX IF NOT EXISTS idx_history_started ON play_history(started_at DESC);
`
