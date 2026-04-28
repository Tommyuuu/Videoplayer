import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import ffprobeInstaller from '@ffprobe-installer/ffprobe'
import log from 'electron-log/main'

const execFileAsync = promisify(execFile)

export interface ProbedMetadata {
  durationSeconds: number | null
  width: number | null
  height: number | null
  videoCodec: string | null
  audioCodec: string | null
  container: string | null
}

interface FfprobeStream {
  codec_type?: string
  codec_name?: string
  width?: number
  height?: number
}

interface FfprobeFormat {
  duration?: string
  format_name?: string
}

interface FfprobeOutput {
  streams?: FfprobeStream[]
  format?: FfprobeFormat
}

const FFPROBE_PATH = ffprobeInstaller.path

export async function probeVideo(filePath: string): Promise<ProbedMetadata> {
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_PATH,
      [
        '-v', 'error',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filePath
      ],
      { maxBuffer: 4 * 1024 * 1024, windowsHide: true }
    )
    const parsed = JSON.parse(stdout) as FfprobeOutput
    const videoStream = parsed.streams?.find((s) => s.codec_type === 'video')
    const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio')
    const durationStr = parsed.format?.duration
    const duration = durationStr ? Number.parseFloat(durationStr) : NaN

    return {
      durationSeconds: Number.isFinite(duration) ? duration : null,
      width: videoStream?.width ?? null,
      height: videoStream?.height ?? null,
      videoCodec: videoStream?.codec_name ?? null,
      audioCodec: audioStream?.codec_name ?? null,
      container: parsed.format?.format_name?.split(',')[0] ?? null
    }
  } catch (err) {
    log.warn(`[probe] failed for ${filePath}`, (err as Error).message)
    return {
      durationSeconds: null,
      width: null,
      height: null,
      videoCodec: null,
      audioCodec: null,
      container: null
    }
  }
}
