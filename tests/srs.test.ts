import { describe, expect, it } from 'vitest'
import { addLessonCards, dueQueue, preview, review } from '../src/main/srs'
import type { Lesson } from '../src/shared/types'

const lesson: Lesson = {
  id: '20261212-abc',
  languageCode: 'ja',
  title: 't',
  createdAt: '2026-12-12T00:00:00Z',
  sourceFileName: 'original.mp3',
  status: 'ready',
  vocabulary: [
    { id: 'v1', kind: 'vocab', term: 'りんご', reading: 'りんご', partOfSpeech: 'noun', meaning: 'apple', notes: '', segmentIds: [1], clip: { file: 'clips/v1.mp3', start: 1, end: 2 }, examples: [] },
    { id: 'v2', kind: 'vocab', term: '食べる', reading: 'たべる', partOfSpeech: 'verb', meaning: 'to eat', notes: '', segmentIds: [], examples: [] }
  ],
  phrases: [{ id: 'p1', kind: 'phrase', term: 'いただきます', reading: '', partOfSpeech: '', meaning: 'said before eating', notes: '', segmentIds: [], examples: [] }],
  grammar: []
}

describe('flashcards', () => {
  it('creates one card per word and phrase, without duplicates', () => {
    const first = addLessonCards([], lesson)
    expect(first.added).toBe(3)
    expect(first.cards[0].termClip?.file).toBe('clips/v1.mp3')
    const again = addLessonCards(first.cards, lesson)
    expect(again.added).toBe(0)
  })

  it('schedules reviews with FSRS', () => {
    const now = new Date('2026-12-12T10:00:00Z')
    const [card] = addLessonCards([], lesson, now).cards
    const p = preview(card, now)
    expect(p.map((x) => x.rating)).toEqual([1, 2, 3, 4])
    const easy = review(card, 4, now)
    expect(new Date(easy.fsrs.due).getTime()).toBeGreaterThan(now.getTime() + 24 * 3600_000)
    expect(easy.fsrs.reps).toBe(1)
  })

  it('limits new cards per day and includes due reviews', () => {
    const now = new Date('2026-12-12T10:00:00Z')
    const cards = addLessonCards([], lesson, now).cards
    expect(dueQueue(cards, 2, now).due).toHaveLength(2)
    const reviewed = review(cards[0], 1, now) // Again: due again in minutes
    const later = new Date(now.getTime() + 60 * 60_000)
    const q = dueQueue([reviewed, cards[1], cards[2]], 1, later)
    expect(q.reviewCount).toBe(1)
    expect(q.newCount).toBe(0)
  })
})
