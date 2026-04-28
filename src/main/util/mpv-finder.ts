import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { app } from 'electron'
import log from 'electron-log/main'

const execFileAsync = promisify(execFile)

// Search order (first hit wins):
//   1. Bundled in resources/mpv/mpv.exe (production extraResources path)
//   2. resources/mpv/mpv.exe relative to project root (dev mode)
//   3. `where mpv` on PATH
//   4. Common Windows install locations: winget / scoop / chocolatey
function candidatePaths(): string[] {
  const paths: string[] = []

  // Production: app.getAppPath() returns the .asar; extraResources are extracted
  // next to the executable in `resources/`.
  if (app.isPackaged) {
    paths.push(join(process.resourcesPath, 'mpv', 'mpv.exe'))
  } else {
    // Dev: relative to repo root.
    paths.push(resolve(app.getAppPath(), 'resources', 'mpv', 'mpv.exe'))
  }

  const home = homedir()
  paths.push(
    'C:\\Program Files\\mpv\\mpv.exe',
    'C:\\Program Files (x86)\\mpv\\mpv.exe',
    join(home, 'scoop', 'apps', 'mpv', 'current', 'mpv.exe'),
    join(home, 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', 'mpv.exe'),
    'C:\\ProgramData\\chocolatey\\bin\\mpv.exe'
  )
  return paths
}

async function whereMpv(): Promise<string | null> {
  if (process.platform !== 'win32') return null
  try {
    const { stdout } = await execFileAsync('where', ['mpv'], { windowsHide: true })
    const first = stdout.split(/\r?\n/).find((line) => line.trim().length > 0)
    return first ? first.trim() : null
  } catch {
    return null
  }
}

let cachedPath: string | null | undefined

export async function findMpv(): Promise<string | null> {
  if (cachedPath !== undefined) return cachedPath
  for (const candidate of candidatePaths()) {
    if (existsSync(candidate)) {
      log.info(`[mpv] using ${candidate}`)
      cachedPath = candidate
      return candidate
    }
  }
  const fromPath = await whereMpv()
  if (fromPath) {
    log.info(`[mpv] using ${fromPath} (from PATH)`)
    cachedPath = fromPath
    return fromPath
  }
  log.warn('[mpv] not found in any known location')
  cachedPath = null
  return null
}

export function clearMpvCache(): void {
  cachedPath = undefined
}
