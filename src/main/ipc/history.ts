import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import { listVideos } from '@main/db/repos/videos'
import { getDatabase, markDirty, flushDatabase } from '@main/db/database'

export function registerHistoryHandlers(): void {
  ipcMain.handle(IPC.history.recent, (_e, limit?: number) => {
    const lim = typeof limit === 'number' && limit > 0 ? Math.min(limit, 1000) : 100
    const result = listVideos({ recentOnly: true, limit: lim })
    return result.items
  })

  ipcMain.handle(IPC.history.clear, () => {
    const db = getDatabase()
    db.run(
      `UPDATE videos
         SET last_played_at = NULL,
             play_count = 0,
             resume_position_seconds = 0,
             finished = 0`
    )
    db.run('DELETE FROM play_history')
    markDirty()
    flushDatabase()
  })
}
