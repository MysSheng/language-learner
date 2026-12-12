import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { DownloadProgress } from '@shared/types'
import { toolsDir } from './settings'

export const WHISPER_MODELS: Record<string, { file: string; sizeMb: number }> = {
  base: { file: 'ggml-base.bin', sizeMb: 148 },
  small: { file: 'ggml-small.bin', sizeMb: 488 },
  medium: { file: 'ggml-medium.bin', sizeMb: 1530 },
  'large-v3-turbo': { file: 'ggml-large-v3-turbo.bin', sizeMb: 1620 }
}

async function download(url: string, dest: string, id: string, onProgress: (p: DownloadProgress) => void): Promise<void> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}) for ${url}`)
  const total = Number(res.headers.get('content-length') || 0)
  let received = 0
  let lastEmit = 0
  const tmp = dest + '.part'
  const body = Readable.fromWeb(res.body as never)
  body.on('data', (chunk: Buffer) => {
    received += chunk.length
    const now = Date.now()
    if (now - lastEmit > 250) {
      lastEmit = now
      onProgress({ id, received, total })
    }
  })
  await pipeline(body, createWriteStream(tmp))
  renameSync(tmp, dest)
  onProgress({ id, received, total, done: true })
}

function findFile(dir: string, names: string[]): string | null {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      const hit = findFile(full, names)
      if (hit) return hit
    } else if (names.includes(entry.toLowerCase())) {
      return full
    }
  }
  return null
}

function unzip(zip: string, dest: string): Promise<void> {
  // Windows 10+ ships bsdtar, which extracts .zip files.
  const [cmd, args] = process.platform === 'win32' ? ['tar', ['-xf', zip, '-C', dest]] : ['unzip', ['-o', zip, '-d', dest]]
  return new Promise((resolvePromise, reject) => {
    const p = spawn(cmd, args as string[], { windowsHide: true })
    p.on('error', reject)
    p.on('close', (code) => (code === 0 ? resolvePromise() : reject(new Error(`Could not extract ${zip} (code ${code})`))))
  })
}

/** Download the latest prebuilt whisper.cpp for Windows x64 and return the path to whisper-cli.exe. */
export async function downloadWhisperBinary(onProgress: (p: DownloadProgress) => void): Promise<string> {
  const rel = await fetch('https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'lesson-learner' }
  })
  if (!rel.ok) throw new Error(`Could not look up the latest whisper.cpp release (${rel.status})`)
  const json = (await rel.json()) as { assets: { name: string; browser_download_url: string }[] }
  const asset =
    json.assets.find((a) => a.name === 'whisper-bin-x64.zip') ??
    json.assets.find((a) => /bin-x64.*\.zip$/i.test(a.name) && !/cublas|cuda|blas/i.test(a.name))
  if (!asset) throw new Error('No Windows x64 build found in the latest whisper.cpp release.')

  const dir = join(toolsDir(), 'whisper.cpp')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const zip = join(dir, asset.name)
  await download(asset.browser_download_url, zip, 'whisper-binary', onProgress)
  await unzip(zip, dir)
  rmSync(zip, { force: true })
  const exe = findFile(dir, ['whisper-cli.exe', 'whisper-cli', 'main.exe'])
  if (!exe) throw new Error('whisper-cli.exe was not found in the downloaded archive.')
  return exe
}

/** Download a ggml Whisper model from the official whisper.cpp model repository. */
export async function downloadWhisperModel(size: string, onProgress: (p: DownloadProgress) => void): Promise<string> {
  const model = WHISPER_MODELS[size]
  if (!model) throw new Error(`Unknown model size: ${size}`)
  const dir = join(toolsDir(), 'models')
  mkdirSync(dir, { recursive: true })
  const dest = join(dir, model.file)
  if (existsSync(dest)) return dest
  await download(`https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${model.file}`, dest, `model-${size}`, onProgress)
  return dest
}
