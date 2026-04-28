#!/usr/bin/env node
// Downloads:
//   1. Latest mpv-x86_64 Windows build from shinchiro/mpv-winbuild-cmake
//      → resources/mpv/   (binary + dlls)
//   2. Latest uosc release (tomasklaen/uosc)
//      → resources/mpv-config/  (modern OSC replacement)
//
// Run once after `npm install`:  `npm run fetch-mpv`

import { execFile } from 'node:child_process'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import sevenBin from '7zip-bin'

const execFileAsync = promisify(execFile)

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MPV_DIR = join(ROOT, 'resources', 'mpv')
const MPV_CONFIG_DIR = join(ROOT, 'resources', 'mpv-config')
const TMP_DIR = join(ROOT, '.cache')

const MPV_RELEASES =
  'https://api.github.com/repos/shinchiro/mpv-winbuild-cmake/releases/latest'
const UOSC_RELEASES = 'https://api.github.com/repos/tomasklaen/uosc/releases/latest'
const MPV_ASSET_PATTERN = /^mpv-x86_64-\d{8}-git-[0-9a-f]+\.7z$/
const UOSC_ASSET_PATTERN = /^uosc.*\.zip$/

const HEADERS = { 'User-Agent': 'vp-fetch-mpv', Accept: 'application/vnd.github+json' }

async function fetchMpv() {
  if (existsSync(join(MPV_DIR, 'mpv.exe'))) {
    console.log('[fetch-mpv] mpv.exe already exists, skipping')
    return
  }
  const release = await ghLatestRelease(MPV_RELEASES)
  const asset = release.assets.find((a) => MPV_ASSET_PATTERN.test(a.name))
  if (!asset) throw new Error(`no matching mpv asset in ${release.tag_name}`)

  console.log(`[fetch-mpv] mpv: ${asset.name} (${formatSize(asset.size)})`)
  const archive = await ensureDownload(asset)

  console.log(`[fetch-mpv] extracting mpv → ${MPV_DIR}`)
  mkdirSync(MPV_DIR, { recursive: true })
  await runSevenZip(archive, MPV_DIR)
  if (!existsSync(join(MPV_DIR, 'mpv.exe'))) flattenSingleSubdir(MPV_DIR)
  if (!existsSync(join(MPV_DIR, 'mpv.exe'))) {
    throw new Error('mpv.exe not found after extraction')
  }
}

async function fetchUosc() {
  // uosc ≥5.x ships scripts/uosc/main.lua (mpv auto-loads subdir/main.lua
  // as a single script). Older releases used scripts/uosc.lua. Accept either.
  const expectedPaths = [
    join(MPV_CONFIG_DIR, 'scripts', 'uosc', 'main.lua'),
    join(MPV_CONFIG_DIR, 'scripts', 'uosc.lua')
  ]
  if (expectedPaths.some((p) => existsSync(p))) {
    console.log('[fetch-mpv] uosc already installed, skipping')
    return
  }
  const release = await ghLatestRelease(UOSC_RELEASES)
  const asset = release.assets.find((a) => UOSC_ASSET_PATTERN.test(a.name))
  if (!asset) throw new Error(`no matching uosc asset in ${release.tag_name}`)

  console.log(`[fetch-mpv] uosc: ${asset.name} (${formatSize(asset.size)})`)
  const archive = await ensureDownload(asset)

  console.log(`[fetch-mpv] extracting uosc → ${MPV_CONFIG_DIR}`)
  mkdirSync(MPV_CONFIG_DIR, { recursive: true })
  await runSevenZip(archive, MPV_CONFIG_DIR)
  if (!expectedPaths.some((p) => existsSync(p))) {
    throw new Error('uosc main script not found after extraction')
  }
}

async function ghLatestRelease(url) {
  const resp = await fetch(url, { headers: HEADERS })
  if (!resp.ok) {
    throw new Error(`GitHub API ${resp.status} ${resp.statusText}: ${await resp.text()}`)
  }
  return resp.json()
}

async function ensureDownload(asset) {
  mkdirSync(TMP_DIR, { recursive: true })
  const dest = join(TMP_DIR, asset.name)
  if (existsSync(dest) && statSync(dest).size === asset.size) {
    console.log('[fetch-mpv]   reusing cached download')
    return dest
  }
  console.log(`[fetch-mpv]   downloading ${asset.browser_download_url}`)
  const resp = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'vp-fetch-mpv' } })
  if (!resp.ok || !resp.body) throw new Error(`download failed: ${resp.status} ${resp.statusText}`)
  const out = createWriteStream(dest)
  let received = 0
  let lastPrint = Date.now()
  for await (const chunk of Readable.fromWeb(resp.body)) {
    out.write(chunk)
    received += chunk.length
    const now = Date.now()
    if (now - lastPrint > 500) {
      lastPrint = now
      const pct = asset.size ? ((received / asset.size) * 100).toFixed(1) : '?'
      process.stdout.write(`\r[fetch-mpv]   ${formatSize(received)} (${pct}%)`)
    }
  }
  await new Promise((res) => out.end(res))
  process.stdout.write('\n')
  return dest
}

async function runSevenZip(archive, target) {
  await execFileAsync(sevenBin.path7za, [
    'x', archive, `-o${target}`, '-y', '-bso0', '-bsp0'
  ])
}

function flattenSingleSubdir(dir) {
  const entries = readdirSync(dir, { withFileTypes: true })
  if (entries.length !== 1 || !entries[0].isDirectory()) return
  const inner = join(dir, entries[0].name)
  for (const child of readdirSync(inner)) {
    const src = join(inner, child)
    const dst = join(dir, child)
    rmSync(dst, { force: true, recursive: true })
    renameSync(src, dst)
  }
  rmSync(inner, { recursive: true, force: true })
}

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

async function main() {
  await fetchMpv()
  await fetchUosc()
  console.log('[fetch-mpv] done. you can now run `npm run dev`.')
}

main().catch((err) => {
  console.error('[fetch-mpv] error:', err.message)
  process.exit(1)
})
