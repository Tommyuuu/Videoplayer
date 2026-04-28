import { type ChildProcess, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { join, resolve } from 'node:path'
import { app } from 'electron'
import log from 'electron-log/main'
import type { PlayerState } from '@shared/types'
import { findMpv } from '@main/util/mpv-finder'

// We talk to mpv via its JSON IPC protocol over a Win32 named pipe. Each line
// of input/output is one JSON object terminated by \n. Commands have an
// optional request_id; replies carry the same id; events have no id.
//
// References:
//   https://mpv.io/manual/stable/#json-ipc
//   https://mpv.io/manual/stable/#properties

interface MpvCommandRequest {
  command: unknown[]
  request_id: number
  async?: boolean
}

interface MpvReply {
  request_id?: number
  error?: string
  data?: unknown
  event?: string
  reason?: string
  name?: string
  id?: number
  args?: unknown[]
}

const PROPERTY_OBSERVERS = ['time-pos', 'duration', 'pause', 'fullscreen', 'volume'] as const
type ObservedProperty = (typeof PROPERTY_OBSERVERS)[number]

const STATE_THROTTLE_MS = 500

export class MpvNotFoundError extends Error {
  constructor() {
    super(
      '找不到 mpv。請執行：winget install Hibbiki.mpv（或 scoop install mpv），裝完重啟 App。'
    )
    this.name = 'MpvNotFoundError'
  }
}

interface PendingRequest {
  resolve: (value: MpvReply) => void
  reject: (err: Error) => void
}

export class MpvPlayer extends EventEmitter {
  private process: ChildProcess | null = null
  private socket: Socket | null = null
  private buffer = ''
  private requestCounter = 1
  private pending = new Map<number, PendingRequest>()
  private currentVideoId: number | null = null

  private state: PlayerState = {
    videoId: null,
    position: 0,
    duration: 0,
    paused: false,
    fullscreen: false,
    volume: 100
  }
  private lastStateEmit = 0

  isRunning(): boolean {
    return this.process !== null && this.socket !== null
  }

  // Locate the bundled mpv-config dir (uosc + vp-navigate.lua live under
  // <config>/scripts/, fonts under <config>/fonts/). Path differs between dev
  // and packaged builds.
  private locateConfigDir(): string | null {
    const candidates = app.isPackaged
      ? [join(process.resourcesPath, 'mpv-config')]
      : [resolve(app.getAppPath(), 'resources', 'mpv-config')]
    for (const p of candidates) if (existsSync(p)) return p
    log.warn('[mpv] config dir not found, scripts will not load')
    return null
  }

  // Lazily start the mpv subprocess and connect to its IPC pipe.
  async ensureStarted(): Promise<void> {
    if (this.isRunning()) return
    const mpvPath = await findMpv()
    if (!mpvPath) throw new MpvNotFoundError()

    const pipeName = `vp-mpv-${process.pid}-${Date.now()}`
    const pipePath = `\\\\.\\pipe\\${pipeName}`

    const args = [
      '--idle=yes',
      `--input-ipc-server=${pipePath}`,
      // Don't pass --no-terminal: it silences ALL stdout/stderr including
      // print-text and Lua script errors, which makes diagnosing in-mpv UI
      // (uosc menus, our resume toast) impossible. --quiet suppresses the
      // routine status spam but keeps warnings + script prints flowing.
      '--quiet',
      '--keep-open=yes',
      // Disable mpv's built-in OSC; uosc (loaded from config-dir/scripts/)
      // replaces it with a modern Netflix-style overlay.
      '--osc=no',
      '--force-window=yes',
      '--ontop=no',
      '--save-position-on-quit=no',
      // Hardware decode: auto-safe falls back to software for codecs that
      // don't have a stable HW path. Big perf win on 4K/h265/av1.
      '--hwdec=auto-safe',
      // Smooth seekbar scrubbing: keyframe-only seeks while the user drags,
      // drop frames during seek to keep up, and prebuffer to make jumps cheap.
      '--hr-seek=no',
      '--hr-seek-framedrop=yes',
      '--cache=yes',
      '--cache-secs=20',
      '--demuxer-readahead-secs=20'
    ]
    const configDir = this.locateConfigDir()
    if (configDir) args.push(`--config-dir=${configDir}`)

    log.info(`[mpv] spawning ${mpvPath} (pipe ${pipePath})`)
    const child = spawn(mpvPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: false
    })

    // mpv stdout/stderr go to debug — usually quiet, but available if a Lua
    // script needs `mp.commandv("print-text", ...)` for diagnostics.
    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim()
      if (text) log.debug('[mpv:stdout]', text)
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim()
      if (text) log.debug('[mpv:stderr]', text)
    })
    child.on('exit', (code, signal) => {
      log.info(`[mpv] process exited code=${code} signal=${signal}`)
      // Capture the last observed state BEFORE cleanup() wipes it. Listeners
      // (e.g. resume-position persister) need the in-flight position so they
      // can save it before we forget.
      const lastState: PlayerState = { ...this.state }
      this.cleanup()
      this.emit('processExit', lastState)
    })
    child.on('error', (err) => {
      log.error('[mpv] spawn error', err)
      this.emit('error', err)
    })

    this.process = child

    // The pipe takes a moment to become available after spawn. Retry connect a
    // few times before giving up.
    await this.connectWithRetry(pipePath, 10)
    await this.observeProperties()
  }

  private connectWithRetry(pipePath: string, attempts: number): Promise<void> {
    return new Promise((resolve, reject) => {
      let remaining = attempts
      const tryConnect = (): void => {
        const sock = createConnection({ path: pipePath })
        sock.once('connect', () => {
          this.socket = sock
          this.attachSocket(sock)
          log.info('[mpv] ipc connected')
          resolve()
        })
        sock.once('error', (err) => {
          sock.destroy()
          remaining -= 1
          if (remaining <= 0) {
            reject(new Error(`mpv ipc connect failed: ${(err as Error).message}`))
            return
          }
          setTimeout(tryConnect, 150)
        })
      }
      tryConnect()
    })
  }

  private attachSocket(sock: Socket): void {
    sock.on('data', (chunk: Buffer) => this.onData(chunk))
    sock.on('close', () => {
      log.info('[mpv] ipc closed')
      this.cleanup()
    })
    sock.on('error', (err) => {
      log.warn('[mpv] ipc error', (err as Error).message)
    })
  }

  private onData(chunk: Buffer): void {
    this.buffer += chunk.toString('utf8')
    let nl: number
    while ((nl = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, nl).trim()
      this.buffer = this.buffer.slice(nl + 1)
      if (!line) continue
      try {
        const msg = JSON.parse(line) as MpvReply
        this.dispatch(msg)
      } catch (err) {
        log.warn('[mpv] non-json line', line)
      }
    }
  }

  private dispatch(msg: MpvReply): void {
    if (typeof msg.request_id === 'number') {
      const pending = this.pending.get(msg.request_id)
      if (pending) {
        this.pending.delete(msg.request_id)
        pending.resolve(msg)
      }
      return
    }

    if (msg.event === 'property-change' && typeof msg.name === 'string') {
      this.handlePropertyChange(msg.name as ObservedProperty, msg.data)
      return
    }

    if (msg.event === 'end-file') {
      const videoId = this.currentVideoId
      log.info(`[mpv] end-file reason=${msg.reason}`)
      if (videoId !== null) {
        this.emit('ended', { videoId, reason: msg.reason ?? 'unknown' })
      }
      return
    }

    if (msg.event === 'start-file' || msg.event === 'file-loaded') {
      this.emitStateNow()
      return
    }

    if (msg.event === 'client-message' && Array.isArray(msg.args)) {
      const first = msg.args[0]
      if (first === 'vp-prev') this.emit('navigate', 'prev')
      else if (first === 'vp-next') this.emit('navigate', 'next')
      return
    }
  }

  private handlePropertyChange(name: ObservedProperty, data: unknown): void {
    switch (name) {
      case 'time-pos':
        this.state.position = typeof data === 'number' ? data : 0
        break
      case 'duration':
        this.state.duration = typeof data === 'number' ? data : 0
        break
      case 'pause':
        this.state.paused = !!data
        break
      case 'fullscreen':
        this.state.fullscreen = !!data
        break
      case 'volume':
        this.state.volume = typeof data === 'number' ? data : this.state.volume
        break
    }
    this.maybeEmitState()
  }

  private maybeEmitState(): void {
    const now = Date.now()
    if (now - this.lastStateEmit < STATE_THROTTLE_MS) return
    this.emitStateNow()
  }

  private emitStateNow(): void {
    this.lastStateEmit = Date.now()
    this.emit('state', { ...this.state })
  }

  private async observeProperties(): Promise<void> {
    let id = 100
    for (const prop of PROPERTY_OBSERVERS) {
      await this.send(['observe_property', id++, prop])
    }
  }

  private send(command: unknown[]): Promise<MpvReply> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) {
        reject(new Error('mpv ipc not connected'))
        return
      }
      const requestId = this.requestCounter++
      const payload: MpvCommandRequest = { command, request_id: requestId }
      this.pending.set(requestId, { resolve, reject })
      this.socket.write(JSON.stringify(payload) + '\n', (err) => {
        if (err) {
          this.pending.delete(requestId)
          reject(err)
        }
      })
      // Hard timeout — if mpv hangs, don't leak the promise forever.
      setTimeout(() => {
        const stillPending = this.pending.get(requestId)
        if (stillPending) {
          this.pending.delete(requestId)
          stillPending.reject(new Error(`mpv command timed out: ${JSON.stringify(command)}`))
        }
      }, 5000)
    })
  }

  async play(filePath: string, videoId: number, startSeconds?: number): Promise<void> {
    await this.ensureStarted()
    this.currentVideoId = videoId
    this.state.videoId = videoId
    const args: unknown[] = ['loadfile', filePath, 'replace']
    if (typeof startSeconds === 'number' && startSeconds > 0) {
      args.push(0, { 'start': `+${startSeconds}` })
    }
    const reply = await this.send(args)
    if (reply.error && reply.error !== 'success') {
      throw new Error(`mpv loadfile failed: ${reply.error}`)
    }
    this.emitStateNow()
  }

  async pause(): Promise<void> {
    await this.send(['set_property', 'pause', true])
  }

  async resume(): Promise<void> {
    await this.send(['set_property', 'pause', false])
  }

  async seek(seconds: number): Promise<void> {
    await this.send(['set_property', 'time-pos', seconds])
  }

  async setFullscreen(enabled: boolean): Promise<void> {
    await this.send(['set_property', 'fullscreen', enabled])
  }

  async stop(): Promise<void> {
    if (!this.isRunning()) return
    try {
      await this.send(['stop'])
    } catch (err) {
      log.warn('[mpv] stop command failed, killing process', (err as Error).message)
    }
  }

  // Broadcasts a script-message to ALL loaded mpv Lua scripts. Each script
  // can register a handler with mp.register_script_message(<name>, fn) — only
  // scripts that registered for `name` will react. We use broadcast (not
  // script-message-to) because mpv's script-name resolution is finicky with
  // hyphenated filenames; broadcast just works.
  async sendScriptMessage(name: string, ...args: string[]): Promise<void> {
    if (!this.isRunning()) return
    try {
      await this.send(['script-message', name, ...args])
    } catch (err) {
      log.warn(`[mpv] script-message ${name} failed`, (err as Error).message)
    }
  }

  // Hard-kill the process and tear down the socket. Used at app quit.
  shutdown(): void {
    if (this.socket) {
      try {
        this.socket.end()
      } catch {
        /* ignore */
      }
    }
    if (this.process && !this.process.killed) {
      try {
        this.process.kill()
      } catch {
        /* ignore */
      }
    }
    this.cleanup()
  }

  private cleanup(): void {
    this.process = null
    this.socket = null
    this.buffer = ''
    for (const [, pending] of this.pending) {
      pending.reject(new Error('mpv connection closed'))
    }
    this.pending.clear()
    this.currentVideoId = null
    this.state = {
      videoId: null,
      position: 0,
      duration: 0,
      paused: false,
      fullscreen: false,
      volume: this.state.volume
    }
    this.emitStateNow()
  }

  getState(): PlayerState {
    return { ...this.state }
  }
}

let instance: MpvPlayer | null = null

export function getMpvPlayer(): MpvPlayer {
  if (!instance) instance = new MpvPlayer()
  return instance
}

export function shutdownMpv(): void {
  if (instance) {
    instance.shutdown()
    instance = null
  }
}
