import { app, ipcMain, shell } from 'electron'
import { IPC } from '@shared/ipc-channels'
import { registerFolderHandlers } from './folders'
import { registerHistoryHandlers } from './history'
import { registerLibraryHandlers } from './library'
import { registerPlayerHandlers } from './player'
import { registerThumbnailHandlers } from './thumbnails'

export function registerIpcHandlers(): void {
  ipcMain.handle(IPC.app.version, () => app.getVersion())
  ipcMain.handle(IPC.app.openExternal, async (_e, url: string) => {
    await shell.openExternal(url)
  })

  registerFolderHandlers()
  registerLibraryHandlers()
  registerThumbnailHandlers()
  registerPlayerHandlers()
  registerHistoryHandlers()
}
