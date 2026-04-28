import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import { addFolder, listFolders, removeFolder } from '@main/db/repos/folders'
import { flushDatabase } from '@main/db/database'

export function registerFolderHandlers(): void {
  ipcMain.handle(IPC.folders.list, () => listFolders())

  ipcMain.handle(IPC.folders.add, (_e, path: string) => {
    if (typeof path !== 'string' || path.trim().length === 0) {
      throw new Error('Invalid folder path')
    }
    const folder = addFolder(path)
    flushDatabase()
    return folder
  })

  ipcMain.handle(IPC.folders.remove, (_e, id: number) => {
    if (typeof id !== 'number') throw new Error('Invalid folder id')
    removeFolder(id)
    flushDatabase()
  })

  ipcMain.handle(IPC.folders.pick, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: '選擇影片資料夾',
          properties: ['openDirectory']
        })
      : await dialog.showOpenDialog({
          title: '選擇影片資料夾',
          properties: ['openDirectory']
        })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })
}
