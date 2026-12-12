import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Transcript, TranscriptSegment, TranscriptWord } from '@shared/types'
import { toSpeechChunk } from '../ffmpeg'

const CHUNK_SECONDS = 20 * 60

interface VerboseJson {
  language?: string
  segments?: { start: number; end: number; text: string }[]
  words?: { start: number; end: number; word: string }[]
}

export const CLOUD_PROVIDERS = {
  openai: { name: 'OpenAI', url: 'https://api.openai.com/v1/audio/transcriptions', model: 'whisper-1' },
  groq: { name: 'Groq', url: 'https://api.groq.com/openai/v1/audio/transcriptions', model: 'whisper-large-v3' }
} as const

/**
 * Cloud transcription with an OpenAI-compatible Whisper endpoint (OpenAI `whisper-1`
 * or Groq `whisper-large-v3`), using verbose_json for segment and word timestamps.
 * Long recordings are sent in 20-minute chunks and the timestamps are shifted back
 * onto the full recording.
 */
export async function transcribeOpenAI(opts: {
  provider?: keyof typeof CLOUD_PROVIDERS
  audioFile: string
  durationSec: number
  workDir: string
  apiKey: string
  language?: string
  prompt?: string
  onProgress: (msg: string) => void
}): Promise<Transcript> {
  const { audioFile, durationSec, workDir, apiKey } = opts
  const cloud = CLOUD_PROVIDERS[opts.provider ?? 'openai']
  if (!apiKey) throw new Error(`${cloud.name} API key is missing. Add it in Settings, or choose another transcription option.`)

  const segments: TranscriptSegment[] = []
  const words: TranscriptWord[] = []
  let language: string | undefined
  const chunks = Math.max(1, Math.ceil(durationSec / CHUNK_SECONDS))

  for (let i = 0; i < chunks; i++) {
    const offset = i * CHUNK_SECONDS
    const len = Math.min(CHUNK_SECONDS, durationSec - offset)
    opts.onProgress(`Transcribing part ${i + 1} of ${chunks}…`)
    const chunkFile = join(workDir, `chunk-${i}.mp3`)
    await toSpeechChunk(audioFile, chunkFile, offset, len)

    const form = new FormData()
    form.append('file', new Blob([readFileSync(chunkFile)], { type: 'audio/mpeg' }), `chunk-${i}.mp3`)
    form.append('model', cloud.model)
    form.append('response_format', 'verbose_json')
    form.append('timestamp_granularities[]', 'segment')
    form.append('timestamp_granularities[]', 'word')
    if (opts.language) form.append('language', opts.language)
    if (opts.prompt) form.append('prompt', opts.prompt)

    const res = await fetch(cloud.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form
    })
    rmSync(chunkFile, { force: true })
    if (!res.ok) {
      const body = await res.text()
      throw new Error(`${cloud.name} transcription failed (${res.status}): ${body.slice(0, 500)}`)
    }
    const json = (await res.json()) as VerboseJson
    language ??= json.language
    for (const s of json.segments ?? []) {
      const text = s.text.trim()
      if (!text) continue
      segments.push({ id: segments.length, start: s.start + offset, end: s.end + offset, text })
    }
    for (const w of json.words ?? []) {
      words.push({ start: w.start + offset, end: w.end + offset, word: w.word })
    }
  }

  return { provider: opts.provider ?? 'openai', language, segments, words }
}
