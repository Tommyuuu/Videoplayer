export const IPC = {
  app: {
    version: 'app:version',
    openExternal: 'app:open-external'
  },
  folders: {
    add: 'folders:add',
    remove: 'folders:remove',
    list: 'folders:list',
    pick: 'folders:pick'
  },
  library: {
    scan: 'library:scan',
    list: 'library:list',
    categories: 'library:categories',
    folderTree: 'library:folder-tree',
    get: 'library:get',
    counts: 'library:counts'
  },
  video: {
    play: 'video:play',
    pause: 'video:pause',
    resume: 'video:resume',
    seek: 'video:seek',
    stop: 'video:stop',
    fullscreen: 'video:fullscreen',
    setQueue: 'video:set-queue',
    setQueueMode: 'video:set-queue-mode',
    setAutoAdvance: 'video:set-auto-advance',
    next: 'video:next',
    previous: 'video:previous',
    delete: 'video:delete',
    rename: 'video:rename',
    revealInExplorer: 'video:reveal-in-explorer'
  },
  history: {
    recent: 'history:recent',
    clear: 'history:clear'
  },
  thumbnail: {
    request: 'thumbnail:request',
    regenerate: 'thumbnail:regenerate'
  },
  events: {
    scanProgress: 'event:scan-progress',
    scanComplete: 'event:scan-complete',
    playerState: 'event:player-state',
    playerEnded: 'event:player-ended',
    playerError: 'event:player-error',
    thumbnailReady: 'event:thumbnail-ready'
  }
} as const
