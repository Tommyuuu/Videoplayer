import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type {
  AppApi,
  LibraryQuery,
  PlayOptions,
  QueueMode,
  ScanProgress,
  ScanComplete,
  PlayerState,
  ThumbnailReady,
  Video,
  LibraryListResult,
  CategoryCount,
  FolderTreeNode,
  WatchedFolder
} from '@shared/types'

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: AppApi = {
  app: {
    version: () => ipcRenderer.invoke(IPC.app.version),
    openExternal: (url) => ipcRenderer.invoke(IPC.app.openExternal, url)
  },
  folders: {
    add: (path) => ipcRenderer.invoke(IPC.folders.add, path) as Promise<WatchedFolder>,
    remove: (id) => ipcRenderer.invoke(IPC.folders.remove, id) as Promise<void>,
    list: () => ipcRenderer.invoke(IPC.folders.list) as Promise<WatchedFolder[]>,
    pick: () => ipcRenderer.invoke(IPC.folders.pick) as Promise<string | null>
  },
  library: {
    scan: (folderId) =>
      ipcRenderer.invoke(IPC.library.scan, folderId) as Promise<{ scanId: string }>,
    list: (query: LibraryQuery) =>
      ipcRenderer.invoke(IPC.library.list, query) as Promise<LibraryListResult>,
    categories: () => ipcRenderer.invoke(IPC.library.categories) as Promise<CategoryCount[]>,
    folderTree: () => ipcRenderer.invoke(IPC.library.folderTree) as Promise<FolderTreeNode[]>,
    get: (id) => ipcRenderer.invoke(IPC.library.get, id) as Promise<Video | null>
  },
  video: {
    play: (id, options?: PlayOptions) =>
      ipcRenderer.invoke(IPC.video.play, id, options) as Promise<void>,
    pause: () => ipcRenderer.invoke(IPC.video.pause) as Promise<void>,
    resume: () => ipcRenderer.invoke(IPC.video.resume) as Promise<void>,
    seek: (seconds) => ipcRenderer.invoke(IPC.video.seek, seconds) as Promise<void>,
    stop: () => ipcRenderer.invoke(IPC.video.stop) as Promise<void>,
    fullscreen: (enabled) => ipcRenderer.invoke(IPC.video.fullscreen, enabled) as Promise<void>,
    setQueue: (ids, mode: QueueMode) =>
      ipcRenderer.invoke(IPC.video.setQueue, ids, mode) as Promise<void>,
    setQueueMode: (mode: QueueMode) =>
      ipcRenderer.invoke(IPC.video.setQueueMode, mode) as Promise<void>,
    setAutoAdvance: (enabled: boolean) =>
      ipcRenderer.invoke(IPC.video.setAutoAdvance, enabled) as Promise<void>,
    next: () => ipcRenderer.invoke(IPC.video.next) as Promise<void>,
    previous: () => ipcRenderer.invoke(IPC.video.previous) as Promise<void>,
    delete: (id) => ipcRenderer.invoke(IPC.video.delete, id) as Promise<void>,
    rename: (id, newFilename) =>
      ipcRenderer.invoke(IPC.video.rename, id, newFilename) as Promise<Video>,
    revealInExplorer: (id) => ipcRenderer.invoke(IPC.video.revealInExplorer, id) as Promise<void>
  },
  history: {
    recent: (limit) => ipcRenderer.invoke(IPC.history.recent, limit) as Promise<Video[]>,
    clear: () => ipcRenderer.invoke(IPC.history.clear) as Promise<void>
  },
  thumbnail: {
    request: (id) => ipcRenderer.invoke(IPC.thumbnail.request, id) as Promise<void>,
    regenerate: (id) => ipcRenderer.invoke(IPC.thumbnail.regenerate, id) as Promise<void>
  },
  events: {
    onScanProgress: (cb) => on<ScanProgress>(IPC.events.scanProgress, cb),
    onScanComplete: (cb) => on<ScanComplete>(IPC.events.scanComplete, cb),
    onPlayerState: (cb) => on<PlayerState>(IPC.events.playerState, cb),
    onPlayerEnded: (cb) => on<{ videoId: number }>(IPC.events.playerEnded, cb),
    onPlayerError: (cb) => on<{ message: string }>(IPC.events.playerError, cb),
    onThumbnailReady: (cb) => on<ThumbnailReady>(IPC.events.thumbnailReady, cb)
  }
}

contextBridge.exposeInMainWorld('api', api)
