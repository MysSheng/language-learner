import { spawn } from 'node:child_process'
import { sep } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'

/** Path to the bundled ffmpeg binary (works both in dev and in the packaged app). */
export function ffmpegPath(): string {
  const p = process.env.FFMPEG_PATH || (ffmpegStatic as unknown as string)
  if (!p) throw new Error('ffmpeg binary not found')
  // Binaries cannot be executed from inside app.asar; electron-builder unpacks them.
  return p.replace('app.asar' + sep, 'app.asar.unpacked' + sep)
}

export function runFfmpeg(args: string[]): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(ffmpegPath(), ['-hide_banner', '-y', ...args], { windowsHide: true })
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d.toString()
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000)
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) resolvePromise(stderr)
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-1500)}`))
    })
  })
}

/** Duration in seconds, read from ffmpeg's banner. */
export async function probeDuration(file: string): Promise<number> {
  let out = ''
  try {
    out = await runFfmpeg(['-i', file, '-f', 'null', '-t', '0', '-'])
  } catch (e) {
    out = String(e)
  }
  const m = out.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) throw new Error('Could not read audio duration')
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

/** Normalised lesson audio for playback: mono MP3. Works for video files too (audio track only). */
export function toPlaybackMp3(input: string, output: string): Promise<string> {
  return runFfmpeg(['-i', input, '-vn', '-ac', '1', '-ar', '44100', '-b:a', '96k', output])
}

/** 16 kHz mono WAV, the input format whisper.cpp expects. */
export function toWav16k(input: string, output: string): Promise<string> {
  return runFfmpeg(['-i', input, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', output])
}

/**
 * Small speech-quality MP3 chunk for cloud transcription (OpenAI's limit is 25 MB per file).
 * 20 minutes at 32 kbps is about 4.8 MB.
 */
export function toSpeechChunk(input: string, output: string, start: number, duration: number): Promise<string> {
  return runFfmpeg([
    '-ss', start.toFixed(3),
    '-t', duration.toFixed(3),
    '-i', input,
    '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k',
    output
  ])
}

/** Cut [start, end] out of the lesson audio into its own MP3 with short fades. */
export function cutClip(input: string, output: string, start: number, end: number): Promise<string> {
  const dur = Math.max(0.2, end - start)
  const fade = Math.min(0.05, dur / 4)
  return runFfmpeg([
    '-ss', start.toFixed(3),
    '-t', dur.toFixed(3),
    '-i', input,
    '-af', `afade=t=in:d=${fade.toFixed(3)},afade=t=out:st=${(dur - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
    '-ac', '1', '-b:a', '96k',
    output
  ])
}
