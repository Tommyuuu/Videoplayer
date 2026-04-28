export type SortField = 'added_at' | 'last_played_at' | 'filename' | 'size_bytes' | 'duration_seconds'
export type SortDir = 'asc' | 'desc'
export type QueueMode = 'sequential' | 'random'

export interface WatchedFolder {
  id: number
  path: string
  addedAt: number
}

export interface Video {
  id: number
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
  thumbnailPath: string | null
  addedAt: number
  lastPlayedAt: number | null
  playCount: number
  resumePositionSeconds: number
  finished: boolean
  missing: boolean
}

export interface CategoryCount {
  category: string
  count: number
}

export interface LibraryQuery {
  category?: string | null
  pathPrefix?: string | null
  search?: string | null
  sort?: SortField
  dir?: SortDir
  limit?: number
  offset?: number
  includeMissing?: boolean
  // When true: only videos that have been played at least once, ordered by
  // last_played_at DESC. Other filters (category, search, pathPrefix) still
  // apply on top.
  recentOnly?: boolean
}

export interface FolderTreeNode {
  id: string
  name: string
  fullPath: string
  videoCount: number
  totalCount: number
  watchedFolderId: number
  isRoot: boolean
  children: FolderTreeNode[]
}

export interface LibraryListResult {
  items: Video[]
  total: number
}

export interface ScanProgress {
  scanId: string
  scanned: number
  found: number
  current: string | null
}

export interface ScanComplete {
  scanId: string
  added: number
  updated: number
  removedOrMissing: number
  durationMs: number
  error?: string
}

export interface PlayerState {
  videoId: number | null
  position: number
  duration: number
  paused: boolean
  fullscreen: boolean
  volume: number
}

export interface PlayOptions {
  fullscreen?: boolean
  startSeconds?: number
  // Optional: ordered list of video IDs to use as the playback queue. The
  // played video should be inside this list — its position becomes the
  // queue cursor for next/previous navigation.
  queue?: number[]
  // If set (>0), main asks the in-mpv resume-toast Lua script to display a
  // "從紀錄 N:NN 繼續？" prompt shortly after playback starts.
  offerResumeAt?: number
}

export interface ThumbnailReady {
  videoId: number
  thumbnailPath: string
}

export interface AppApi {
  app: {
    version: () => Promise<string>
    openExternal: (url: string) => Promise<void>
  }
  folders: {
    add: (path: string) => Promise<WatchedFolder>
    remove: (id: number) => Promise<void>
    list: () => Promise<WatchedFolder[]>
    pick: () => Promise<string | null>
  }
  library: {
    scan: (folderId?: number) => Promise<{ scanId: string }>
    list: (query: LibraryQuery) => Promise<LibraryListResult>
    categories: () => Promise<CategoryCount[]>
    folderTree: () => Promise<FolderTreeNode[]>
    get: (id: number) => Promise<Video | null>
  }
  video: {
    play: (id: number, options?: PlayOptions) => Promise<void>
    pause: () => Promise<void>
    resume: () => Promise<void>
    seek: (seconds: number) => Promise<void>
    stop: () => Promise<void>
    fullscreen: (enabled: boolean) => Promise<void>
    setQueue: (ids: number[], mode: QueueMode) => Promise<void>
    setQueueMode: (mode: QueueMode) => Promise<void>
    setAutoAdvance: (enabled: boolean) => Promise<void>
    next: () => Promise<void>
    previous: () => Promise<void>
    delete: (id: number) => Promise<void>
    rename: (id: number, newFilename: string) => Promise<Video>
    revealInExplorer: (id: number) => Promise<void>
  }
  history: {
    recent: (limit?: number) => Promise<Video[]>
    clear: () => Promise<void>
  }
  thumbnail: {
    request: (id: number) => Promise<void>
    regenerate: (id: number) => Promise<void>
  }
  events: {
    onScanProgress: (cb: (p: ScanProgress) => void) => () => void
    onScanComplete: (cb: (p: ScanComplete) => void) => () => void
    onPlayerState: (cb: (p: PlayerState) => void) => () => void
    onPlayerEnded: (cb: (p: { videoId: number }) => void) => () => void
    onPlayerError: (cb: (p: { message: string }) => void) => () => void
    onThumbnailReady: (cb: (p: ThumbnailReady) => void) => () => void
  }
}

declare global {
  interface Window {
    api: AppApi
  }
}
