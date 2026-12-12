import { describe, expect, it } from 'vitest'
import { findTermInWords, planSentenceClip, planTermClip } from '../src/main/clips'
import type { Transcript } from '../src/shared/types'

const ja: Transcript = {
  provider: 'openai',
  segments: [
    { id: 0, start: 0, end: 4, text: 'Today we learn food words.' },
    { id: 1, start: 4, end: 8, text: 'りんごを食べました' },
    { id: 2, start: 8, end: 11, text: 'Apple is りんご.' }
  ],
  words: [
    { start: 4.0, end: 4.4, word: 'り' },
    { start: 4.4, end: 4.7, word: 'んご' },
    { start: 4.7, end: 4.9, word: 'を' },
    { start: 4.9, end: 5.3, word: '食べ' },
    { start: 5.3, end: 5.9, word: 'ました' }
  ]
}

describe('findTermInWords', () => {
  it('finds CJK terms split across word chunks', () => {
    expect(findTermInWords('りんご', ja.words!)).toEqual({ start: 4.0, end: 4.7 })
  })
  it('matches an inflected verb by its stem', () => {
    expect(findTermInWords('食べる', ja.words!)).toEqual({ start: 4.9, end: 5.3 })
  })
  it('ignores case, punctuation and a leading article', () => {
    const words = [
      { start: 1, end: 1.3, word: ' Me' },
      { start: 1.3, end: 1.6, word: ' gusta' },
      { start: 1.6, end: 2.1, word: ' Gato,' }
    ]
    expect(findTermInWords('el gato', words)).toEqual({ start: 1.6, end: 2.1 })
  })
  it('returns null when nothing matches', () => {
    expect(findTermInWords('バナナ', ja.words!)).toBeNull()
  })
})

describe('planTermClip', () => {
  it('uses word timings and adds padding', () => {
    expect(planTermClip('りんご', [1], ja, 0.25, 11)).toEqual({ start: 3.75, end: 4.95 })
  })
  it('falls back to the segment when there are no word timings', () => {
    const t = { ...ja, words: undefined }
    expect(planTermClip('りんご', [2, 1], t, 0.2, 11)).toEqual({ start: 7.8, end: 11 })
  })
  it('ignores unknown segment ids', () => {
    expect(planTermClip('x', [99], ja, 0.2)).toBeNull()
  })
})

describe('planSentenceClip', () => {
  it('spans consecutive segments', () => {
    const t = { ...ja, words: undefined }
    expect(planSentenceClip('…', [2, 1], t, 0, 11)).toEqual({ start: 4, end: 11 })
  })
  it('does not produce huge clips from scattered ids', () => {
    const t: Transcript = {
      provider: 'whisper.cpp',
      segments: [
        { id: 0, start: 10, end: 14, text: 'a' },
        { id: 1, start: 300, end: 304, text: 'b' }
      ]
    }
    expect(planSentenceClip('a', [0, 1], t, 0)).toEqual({ start: 10, end: 14 })
  })
})
