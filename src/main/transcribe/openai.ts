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

/**
 * Cloud transcription with OpenAI Whisper (`whisper-1`, verbose_json), which returns
 * both segment and word timestamps. Long recordings are sent in 20-minute chunks and
 * the timestamps are shifted back onto the full recording.
 */
export async function transcribeOpenAI(opts: {
  audioFile: string
  durationSec: number
  workDir: string
  apiKey: string
  language?: string
  prompt?: string
  onProgress: (msg: string) => void
}): Promise<Transcript> {
  const { audioFile, durationSec, workDir, apiKey } = opts
  if (!apiKey) throw new Error('OpenAI API key is missing. Add it in Settings, or switch to local transcription.')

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
    form.append('model', 'whisper-1')
    form.append('response_format', 'verbose_json')
    form.append('timestamp_granularities[]', 'segment')
    form.append('timestamp_granularities[]', 'word')
    if (opts.language) form.append('language', opts.language)
    if (opts.prompt) form.append('prompt', opts.prompt)

    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form
    })
    rmSync(chunkFile, { force: true })
    if (!res.ok) {
      const body = await res.text()
      throw new Error(`OpenAI transcription failed (${res.status}): ${body.slice(0, 500)}`)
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

  return { provider: 'openai', language, segments, words }
}
