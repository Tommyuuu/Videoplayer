import { BrowserWindow, ipcMain } from 'electron'
import log from 'electron-log/main'
import { IPC } from '@shared/ipc-channels'
import type { LibraryQuery, ScanProgress, ScanComplete } from '@shared/types'
import {
  getFolderTree,
  getVideoById,
  listCategories,
  listVideos
} from '@main/db/repos/videos'
import { listFolders } from '@main/db/repos/folders'
import { scanAll, scanFolder, makeScanId } from '@main/scanner/scan'

let activeScan: Promise<unknown> | null = null

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, payload)
  }
}

function emitProgress(p: ScanProgress): void {
  broadcast(IPC.events.scanProgress, p)
}

function emitComplete(p: ScanComplete): void {
  broadcast(IPC.events.scanComplete, p)
}

export function registerLibraryHandlers(): void {
  ipcMain.handle(IPC.library.scan, async (_e, folderId?: number) => {
    if (activeScan) {
      log.warn('[library] scan already in progress; ignoring duplicate request')
      return { scanId: 'busy' }
    }
    const scanId = makeScanId()
    const targets = typeof folderId === 'number'
      ? [folderId]
      : listFolders().map((f) => f.id)

    if (targets.length === 0) {
      emitComplete({
        scanId,
        added: 0,
        updated: 0,
        removedOrMissing: 0,
        durationMs: 0
      })
      return { scanId }
    }

    activeScan = (async () => {
      const start = Date.now()
      let added = 0
      let updated = 0
      let removedOrMissing = 0
      let error: string | undefined
      try {
        if (targets.length === 1) {
          const r = await scanFolder(targets[0], emitProgress)
          added = r.added
          updated = r.updated
          removedOrMissing = r.removedOrMissing
        } else {
          const r = await scanAll(targets, emitProgress)
          added = r.added
          updated = r.updated
          removedOrMissing = r.removedOrMissing
          error = r.error
        }
      } catch (err) {
        error = (err as Error).message
        log.error('[library] scan error', err)
      } finally {
        activeScan = null
      }
      emitComplete({
        scanId,
        added,
        updated,
        removedOrMissing,
        durationMs: Date.now() - start,
        error
      })
    })()
    return { scanId }
  })

  ipcMain.handle(IPC.library.list, (_e, query: LibraryQuery) => listVideos(query ?? {}))
  ipcMain.handle(IPC.library.categories, () => listCategories())
  ipcMain.handle(IPC.library.folderTree, () => getFolderTree())
  ipcMain.handle(IPC.library.get, (_e, id: number) => getVideoById(id))
}
