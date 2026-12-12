import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import type { Transcript, TranscriptSegment } from '@shared/types'
import { toWav16k } from '../ffmpeg'

interface WhisperCppJson {
  result?: { language?: string }
  transcription?: { offsets: { from: number; to: number }; text: string }[]
}

/** Parse whisper.cpp's `-oj` JSON output into transcript segments (offsets are in ms). */
export function parseWhisperCppJson(json: WhisperCppJson): { language?: string; segments: TranscriptSegment[] } {
  const segments: TranscriptSegment[] = []
  for (const t of json.transcription ?? []) {
    const text = t.text.trim()
    if (!text || /^\[.*\]$/.test(text)) continue // skip [BLANK_AUDIO], [Music]…
    segments.push({ id: segments.length, start: t.offsets.from / 1000, end: t.offsets.to / 1000, text })
  }
  return { language: json.result?.language, segments }
}

/**
 * Local, offline transcription with whisper.cpp (whisper-cli.exe + a ggml model).
 * The audio never leaves the computer.
 */
export async function transcribeWhisperCpp(opts: {
  audioFile: string
  workDir: string
  binaryPath: string
  modelPath: string
  language?: string
  prompt?: string
  onProgress: (msg: string) => void
}): Promise<Transcript> {
  if (!opts.binaryPath || !existsSync(opts.binaryPath)) {
    throw new Error('whisper.cpp is not set up. Open Settings and click "Download whisper.cpp", or choose whisper-cli.exe.')
  }
  if (!opts.modelPath || !existsSync(opts.modelPath)) {
    throw new Error('No Whisper model found. Open Settings and download a model (small or medium is recommended).')
  }
  const wav = join(opts.workDir, 'whisper-input.wav')
  const outBase = join(opts.workDir, 'whisper-output')
  opts.onProgress('Preparing audio for local transcription…')
  await toWav16k(opts.audioFile, wav)

  const args = [
    '-m', opts.modelPath,
    '-f', wav,
    '-l', opts.language || 'auto',
    '-t', String(Math.max(1, Math.min(8, cpus().length - 1))),
    '-oj',
    '-of', outBase,
    '-pp'
  ]
  if (opts.prompt) args.push('--prompt', opts.prompt)

  await new Promise<void>((resolvePromise, reject) => {
    const proc = spawn(opts.binaryPath, args, { windowsHide: true })
    let tail = ''
    const onData = (d: Buffer): void => {
      const s = d.toString()
      tail = (tail + s).slice(-4000)
      const m = s.match(/progress\s*=\s*(\d+)%/)
      if (m) opts.onProgress(`Transcribing locally… ${m[1]}%`)
    }
    proc.stdout.on('data', onData)
    proc.stderr.on('data', onData)
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) resolvePromise()
      else reject(new Error(`whisper.cpp exited with code ${code}: ${tail.slice(-1000)}`))
    })
  })

  const json = JSON.parse(readFileSync(outBase + '.json', 'utf8')) as WhisperCppJson
  rmSync(wav, { force: true })
  rmSync(outBase + '.json', { force: true })
  const parsed = parseWhisperCppJson(json)
  return { provider: 'whisper.cpp', ...parsed }
}
