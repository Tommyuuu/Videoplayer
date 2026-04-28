import { BrowserWindow, ipcMain, net, protocol } from 'electron'
import { pathToFileURL } from 'node:url'
import log from 'electron-log/main'
import { IPC } from '@shared/ipc-channels'
import type { ThumbnailReady } from '@shared/types'
import { getVideoById } from '@main/db/repos/videos'
import { ensureThumbnail, regenerateThumbnail, thumbnailPathFor } from '@main/scanner/thumbnail'

function broadcastReady(payload: ThumbnailReady): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(IPC.events.thumbnailReady, payload)
  }
}

export function registerThumbnailHandlers(): void {
  ipcMain.handle(IPC.thumbnail.request, async (_e, id: number) => {
    if (typeof id !== 'number') return
    const video = getVideoById(id)
    if (!video) return
    const path = await ensureThumbnail(video)
    if (path) broadcastReady({ videoId: id, thumbnailPath: path })
  })

  ipcMain.handle(IPC.thumbnail.regenerate, async (_e, id: number) => {
    if (typeof id !== 'number') return
    const video = getVideoById(id)
    if (!video) return
    const path = await regenerateThumbnail(video)
    if (path) broadcastReady({ videoId: id, thumbnailPath: path })
  })
}

// Register the vp-thumb:// scheme as a privileged, secure scheme so the renderer
// can load thumbnails via <img src="vp-thumb://<videoId>?v=<n>"> with strict CSP
// in place. This must be called before app.whenReady().
export function registerThumbnailScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'vp-thumb',
      privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: false }
    }
  ])
}

// Wire the actual handler — must run after app.whenReady().
// URL form: vp-thumb://t/<videoId>?v=<n>  (host is constant 't', id in path)
export function bindThumbnailProtocol(): void {
  protocol.handle('vp-thumb', async (request) => {
    try {
      const url = new URL(request.url)
      const fromPath = url.pathname.replace(/^\/+/, '').split('/')[0]
      const idStr = fromPath || url.hostname
      const id = Number.parseInt(idStr, 10)
      if (!Number.isFinite(id)) {
        log.warn(`[vp-thumb] bad id in url ${request.url}`)
        return new Response('bad id', { status: 400 })
      }

      const video = getVideoById(id)
      if (!video) return new Response('not found', { status: 404 })

      const thumbPath = video.thumbnailPath ?? thumbnailPathFor(video.path)
      return net.fetch(pathToFileURL(thumbPath).toString())
    } catch (err) {
      log.error('[vp-thumb] handler error', err)
      return new Response('internal error', { status: 500 })
    }
  })
}
