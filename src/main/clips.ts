import type { Transcript, TranscriptSegment, TranscriptWord } from '@shared/types'

export interface ClipRange {
  start: number
  end: number
}

const MAX_TERM_CLIP = 12
const MAX_EXAMPLE_CLIP = 30

function normalize(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '')
}

function clamp(r: ClipRange, padding: number, duration?: number): ClipRange {
  const start = Math.max(0, r.start - padding)
  const end = duration ? Math.min(duration, r.end + padding) : r.end + padding
  return { start, end: Math.max(end, start + 0.2) }
}

/**
 * Find the words that spell `term` inside a run of words. Works for spaced scripts
 * and for CJK, where Whisper's "words" are single characters or short chunks.
 */
export function findTermInWords(term: string, words: TranscriptWord[], allowStems = true): ClipRange | null {
  if (words.length === 0) return null
  let joined = ''
  const owner: number[] = []
  words.forEach((w, i) => {
    const n = normalize(w.word)
    joined += n
    for (let k = 0; k < n.length; k++) owner.push(i)
  })

  const candidates: string[] = []
  const full = normalize(term)
  if (full) candidates.push(full)
  // "el gato" → "gato", "to eat" style articles/particles at the front.
  const tokens = term.trim().split(/\s+/)
  if (allowStems && tokens.length > 1 && tokens[0].length <= 3) candidates.push(normalize(tokens.slice(1).join(' ')))
  // Inflected forms: try shorter stems (食べる → 食べ, comer → come).
  const chars = Array.from(full)
  const minLen = Math.max(2, Math.ceil(chars.length * 0.6))
  if (allowStems) for (let len = chars.length - 1; len >= minLen; len--) candidates.push(chars.slice(0, len).join(''))

  for (const c of candidates) {
    if (!c) continue
    const idx = joined.indexOf(c)
    if (idx < 0) continue
    const first = owner[idx]
    const last = owner[idx + c.length - 1]
    return { start: words[first].start, end: words[last].end }
  }
  return null
}

function segmentsById(t: Transcript, ids: number[]): TranscriptSegment[] {
  const byId = new Map(t.segments.map((s) => [s.id, s]))
  return ids.map((id) => byId.get(id)).filter((s): s is TranscriptSegment => Boolean(s))
}

/** Where to cut the pronunciation clip for a single word or phrase. */
export function planTermClip(
  term: string,
  segmentIds: number[],
  t: Transcript,
  padding: number,
  duration?: number
): ClipRange | null {
  const segs = segmentsById(t, segmentIds)
  if (segs.length === 0) return null

  if (t.words && t.words.length > 0) {
    for (const seg of segs) {
      const words = t.words.filter((w) => w.end > seg.start - 0.5 && w.start < seg.end + 0.5)
      const hit = findTermInWords(term, words)
      if (hit && hit.end - hit.start <= MAX_TERM_CLIP) return clamp(hit, padding, duration)
    }
  }
  // No word timings: fall back to the whole (best) segment, trimmed if very long.
  const seg = segs[0]
  return clamp({ start: seg.start, end: Math.min(seg.end, seg.start + MAX_TERM_CLIP) }, padding, duration)
}

/** Where to cut an example sentence (may span consecutive segments). */
export function planSentenceClip(
  sentence: string,
  segmentIds: number[],
  t: Transcript,
  padding: number,
  duration?: number
): ClipRange | null {
  const segs = segmentsById(t, segmentIds).sort((a, b) => a.start - b.start)
  if (segs.length === 0) return null
  let start = segs[0].start
  let end = segs[segs.length - 1].end
  // Only keep consecutive segments starting from the first, so one bad id can't make a 5-minute clip.
  if (end - start > MAX_EXAMPLE_CLIP) {
    end = segs[0].end
    for (const s of segs.slice(1)) {
      if (s.start - end > 2 || s.end - start > MAX_EXAMPLE_CLIP) break
      end = s.end
    }
  }
  // With word timings, tighten to the sentence itself when it is clearly found.
  if (t.words && t.words.length > 0) {
    const words = t.words.filter((w) => w.end > start - 0.5 && w.start < end + 0.5)
    const hit = findTermInWords(sentence, words, false)
    if (hit && hit.end - hit.start > 0.5) {
      start = hit.start
      end = hit.end
    }
  }
  return clamp({ start, end: Math.min(end, start + MAX_EXAMPLE_CLIP) }, padding, duration)
}
