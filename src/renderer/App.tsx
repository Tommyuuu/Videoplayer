import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ChevronRight,
  Film,
  FolderPlus,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react'
import type {
  FolderTreeNode,
  PlayerState,
  ScanComplete,
  ScanProgress,
  SortDir,
  SortField,
  Video,
  WatchedFolder
} from '@shared/types'
import { FolderTree, type LibraryView } from './components/FolderTree'
import { NowPlayingBar } from './components/NowPlayingBar'
import { RenameDialog } from './components/RenameDialog'
import { SearchBar } from './components/SearchBar'
import { SortDropdown, defaultSort } from './components/SortDropdown'
import { VideoGrid } from './components/VideoGrid'
import { useDebounce } from './hooks/useDebounce'

const PAGE_LIMIT = 1000

export function App(): JSX.Element {
  const [version, setVersion] = useState<string>('—')
  const [folders, setFolders] = useState<WatchedFolder[]>([])
  const [tree, setTree] = useState<FolderTreeNode[]>([])

  const [view, setView] = useState<LibraryView>({ kind: 'all' })
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 250)
  const [sortField, setSortField] = useState<SortField>(defaultSort().field)
  const [sortDir, setSortDir] = useState<SortDir>(defaultSort().dir)

  const [videos, setVideos] = useState<Video[]>([])
  const [total, setTotal] = useState(0)
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [lastResult, setLastResult] = useState<ScanComplete | null>(null)
  const [thumbVersion, setThumbVersion] = useState<Record<number, number>>({})

  const [playerState, setPlayerState] = useState<PlayerState>({
    videoId: null,
    position: 0,
    duration: 0,
    paused: false,
    fullscreen: false,
    volume: 100
  })
  const [nowPlaying, setNowPlaying] = useState<Video | null>(null)
  const [playerError, setPlayerError] = useState<string | null>(null)
  const [renameTarget, setRenameTarget] = useState<Video | null>(null)
  const [rootsExpanded, setRootsExpanded] = useState(false)

  useEffect(() => {
    void window.api.app.version().then(setVersion)
    void refreshFolders()
    void refreshTree()

    const offProgress = window.api.events.onScanProgress((p) => {
      setProgress(p)
      setScanning(true)
    })
    const offComplete = window.api.events.onScanComplete((p) => {
      setLastResult(p)
      setScanning(false)
      setProgress(null)
      void refreshFolders()
      void refreshTree()
      void refreshLibrary({
        view,
        search: debouncedSearch,
        sort: sortField,
        dir: sortDir
      })
    })
    const offThumb = window.api.events.onThumbnailReady((p) => {
      setThumbVersion((prev) => ({ ...prev, [p.videoId]: (prev[p.videoId] ?? 0) + 1 }))
    })
    const offPlayerState = window.api.events.onPlayerState((s) => {
      setPlayerState(s)
      if (s.videoId === null) setNowPlaying(null)
    })
    const offPlayerEnded = window.api.events.onPlayerEnded(async ({ videoId }) => {
      // Pull the updated row so the watched-state / play_count badge in the
      // grid stays in sync without a full library refresh.
      const updated = await window.api.library.get(videoId)
      if (updated) {
        setVideos((prev) => prev.map((v) => (v.id === videoId ? updated : v)))
      }
      // Phase 8 will trigger the next item in the queue here.
    })
    const offPlayerError = window.api.events.onPlayerError((p) => {
      setPlayerError(p.message)
    })
    return () => {
      offProgress()
      offComplete()
      offThumb()
      offPlayerState()
      offPlayerEnded()
      offPlayerError()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void refreshLibrary({
      view,
      search: debouncedSearch,
      sort: sortField,
      dir: sortDir
    })
  }, [view, debouncedSearch, sortField, sortDir])

  // Keep `nowPlaying` synced when the player navigates internally (e.g. user
  // clicked left/right inside the mpv window). Fetch by id so we still know
  // the current video even if the user changed filters and it's no longer
  // in the visible list.
  useEffect(() => {
    if (playerState.videoId === null) {
      setNowPlaying(null)
      return
    }
    if (nowPlaying && nowPlaying.id === playerState.videoId) return
    void window.api.library.get(playerState.videoId).then((v) => {
      if (v) setNowPlaying(v)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerState.videoId])

  async function refreshFolders(): Promise<void> {
    setFolders(await window.api.folders.list())
  }

  async function refreshTree(): Promise<void> {
    setTree(await window.api.library.folderTree())
  }

  async function refreshLibrary(opts: {
    view: LibraryView
    search: string
    sort: SortField
    dir: SortDir
  }): Promise<void> {
    const pathPrefix = opts.view.kind === 'folder' ? opts.view.path : null
    const recentOnly = opts.view.kind === 'recent'
    const result = await window.api.library.list({
      pathPrefix,
      recentOnly,
      search: opts.search.trim() || null,
      sort: opts.sort,
      dir: opts.dir,
      limit: PAGE_LIMIT
    })
    setVideos(result.items)
    setTotal(result.total)
  }

  async function handleAddFolder(): Promise<void> {
    const picked = await window.api.folders.pick()
    if (!picked) return
    const folder = await window.api.folders.add(picked)
    await refreshFolders()
    setScanning(true)
    await window.api.library.scan(folder.id)
  }

  async function handleRescan(folderId?: number): Promise<void> {
    setScanning(true)
    setLastResult(null)
    await window.api.library.scan(folderId)
  }

  async function handleRemoveFolder(id: number): Promise<void> {
    if (!confirm('從資料庫移除此資料夾？檔案不會被刪除。')) return
    await window.api.folders.remove(id)
    await refreshFolders()
    await refreshTree()
    setView({ kind: 'all' })
  }

  function handleSortChange(field: SortField, dir: SortDir): void {
    setSortField(field)
    setSortDir(dir)
  }

  function shouldOfferResume(video: Video): boolean {
    // > 2s threshold instead of 5s so even a brief watch leaves a useful
    // resume point. The duration upper-bound still prevents prompts when the
    // user effectively finished the video.
    if (video.resumePositionSeconds <= 2) return false
    if (video.finished) return false
    if (
      video.durationSeconds !== null &&
      video.resumePositionSeconds >= video.durationSeconds - 10
    ) {
      return false
    }
    return true
  }

  async function handleActivateVideo(video: Video): Promise<void> {
    // Pull a fresh copy — card state may be stale after a prior play session.
    const fresh = (await window.api.library.get(video.id)) ?? video
    setNowPlaying(fresh)
    setPlayerError(null)
    void window.api.video.play(fresh.id, {
      queue: videos.map((v) => v.id),
      startSeconds: 0,
      // Triggers the in-mpv "從紀錄 X:XX 繼續？" Lua toast.
      offerResumeAt: shouldOfferResume(fresh) ? fresh.resumePositionSeconds : undefined
    })
  }

  async function handleReveal(video: Video): Promise<void> {
    await window.api.video.revealInExplorer(video.id)
  }

  function handleRename(video: Video): void {
    setRenameTarget(video)
  }

  async function performRename(video: Video, newFilename: string): Promise<void> {
    const updated = await window.api.video.rename(video.id, newFilename)
    setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)))
    if (nowPlaying?.id === updated.id) setNowPlaying(updated)
    void refreshTree()
  }

  async function handleDelete(video: Video): Promise<void> {
    const ok = confirm(`移到 Windows 資源回收筒？\n\n${video.filename}`)
    if (!ok) return
    try {
      await window.api.video.delete(video.id)
      setVideos((prev) => prev.filter((v) => v.id !== video.id))
      setTotal((t) => Math.max(0, t - 1))
      if (nowPlaying?.id === video.id) {
        setNowPlaying(null)
        void window.api.video.stop()
      }
      void refreshTree()
    } catch (err) {
      setPlayerError((err as Error).message)
    }
  }

  const totalAcrossAll = tree.reduce((sum, n) => sum + n.totalCount, 0)
  const headerLabel =
    view.kind === 'folder'
      ? view.path
      : view.kind === 'recent'
      ? '最近播放'
      : '全部影片'

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 border-b border-border px-6 py-3">
        <Film className="h-5 w-5 text-accent" />
        <h1 className="text-base font-semibold tracking-tight">VP Player</h1>
        <span className="text-xs text-muted">v{version}</span>
        <div className="ml-auto flex items-center gap-3">
          <SearchBar value={searchInput} onChange={setSearchInput} />
            <span className="text-xs text-muted tabular-nums">
            {total === totalAcrossAll && view.kind === 'all' && !debouncedSearch
              ? `${total} videos`
              : `${total} / ${totalAcrossAll}`}
          </span>
        </div>
      </header>

      <main className="flex flex-1 overflow-hidden">
        <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border p-3">
          <FolderTree
            tree={tree}
            totalAcrossAll={totalAcrossAll}
            view={view}
            onSelect={setView}
          />

          <div>
            <div className="mb-2 flex items-center justify-between gap-1 px-2">
              <button
                onClick={() => setRootsExpanded((v) => !v)}
                className="group flex flex-1 items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-wider text-muted hover:text-fg"
              >
                <ChevronRight
                  className={`h-3 w-3 shrink-0 transition-transform ${
                    rootsExpanded ? 'rotate-90' : ''
                  }`}
                />
                追蹤的根目錄
                <span className="ml-1 rounded bg-border/40 px-1 text-[10px] tabular-nums text-muted group-hover:text-fg">
                  {folders.length}
                </span>
              </button>
              <button
                onClick={handleAddFolder}
                disabled={scanning}
                className="flex items-center gap-1 rounded-md bg-accent/15 px-1.5 py-0.5 text-[11px] text-accent hover:bg-accent/25 disabled:opacity-40"
                title="新增資料夾"
              >
                <FolderPlus className="h-3 w-3" />
                新增
              </button>
            </div>

            {rootsExpanded && (
              <>
                {folders.length === 0 ? (
                  <p className="px-2 text-[11px] text-muted">
                    尚未加入資料夾。點「新增」開始。
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {folders.map((f) => (
                      <li key={f.id} className="rounded-md border border-border bg-card p-2">
                        <div
                          className="break-all text-[11px] leading-tight text-fg/90"
                          title={f.path}
                        >
                          {f.path}
                        </div>
                        <div className="mt-1.5 flex gap-1">
                          <button
                            onClick={() => handleRescan(f.id)}
                            disabled={scanning}
                            className="flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-muted hover:bg-border/40 hover:text-fg disabled:opacity-40"
                          >
                            <RefreshCw className="h-2.5 w-2.5" />
                            掃描
                          </button>
                          <button
                            onClick={() => handleRemoveFolder(f.id)}
                            className="flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-muted hover:bg-border/40 hover:text-red-400"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                            移除
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {folders.length > 1 && (
                  <button
                    onClick={() => handleRescan()}
                    disabled={scanning}
                    className="mt-2 w-full rounded-md bg-border/30 px-2 py-1 text-[11px] text-fg hover:bg-border/50 disabled:opacity-40"
                  >
                    <RefreshCw className="mr-1 inline h-2.5 w-2.5" />
                    全部重新掃描
                  </button>
                )}
              </>
            )}
          </div>
        </aside>

        <section className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-2">
            <div className="truncate text-sm text-fg/90" title={headerLabel}>
              {view.kind === 'folder' ? (
                <>
                  資料夾：<span className="font-medium">{view.path}</span>
                </>
              ) : view.kind === 'recent' ? (
                <>
                  <span className="font-medium">最近播放</span>
                  <span className="ml-2 text-xs text-muted">（依上次播放時間排序）</span>
                </>
              ) : (
                '全部影片'
              )}
            </div>
            <SortDropdown field={sortField} dir={sortDir} onChange={handleSortChange} />
          </div>

          {scanning && progress && (
            <div className="border-b border-accent/30 bg-accent/10 px-6 py-2 text-sm">
              <div className="flex items-center justify-between">
                <span>掃描中… {progress.scanned} / {progress.found}</span>
                {progress.current && (
                  <span className="ml-3 truncate text-xs text-muted" title={progress.current}>
                    {progress.current}
                  </span>
                )}
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-border/40">
                <div
                  className="h-full bg-accent transition-all"
                  style={{
                    width: progress.found > 0
                      ? `${(progress.scanned / progress.found) * 100}%`
                      : '0%'
                  }}
                />
              </div>
            </div>
          )}

          {!scanning && lastResult && (lastResult.added > 0 || lastResult.removedOrMissing > 0 || lastResult.error) && (
            <div className="border-b border-border bg-card/60 px-6 py-1.5 text-xs">
              掃描完成 · 新增 <b className="text-accent">{lastResult.added}</b> · 更新 <b>{lastResult.updated}</b> · 標記遺失 <b>{lastResult.removedOrMissing}</b> · 耗時 <b>{lastResult.durationMs}ms</b>
              {lastResult.error && <span className="ml-2 text-red-400">錯誤：{lastResult.error}</span>}
            </div>
          )}

          {playerError && (
            <div className="flex items-start gap-2 border-b border-red-500/30 bg-red-500/10 px-6 py-2 text-sm text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">{playerError}</div>
              <button
                onClick={() => setPlayerError(null)}
                className="rounded p-0.5 text-red-200/70 hover:bg-red-500/20 hover:text-red-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex-1 overflow-hidden">
            <VideoGrid
              videos={videos}
              thumbVersionMap={thumbVersion}
              onActivate={handleActivateVideo}
              onReveal={handleReveal}
              onRename={handleRename}
              onDelete={handleDelete}
            />
          </div>

          <NowPlayingBar state={playerState} video={nowPlaying} />
        </section>
      </main>

      <RenameDialog
        open={renameTarget !== null}
        video={renameTarget}
        onClose={() => setRenameTarget(null)}
        onSave={performRename}
      />
    </div>
  )
}
