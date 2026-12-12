import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs'
import type { Flashcard, FsrsState, Lesson, ReviewPreview, ReviewRating, StudyItem } from '@shared/types'

const scheduler = fsrs(generatorParameters({ enable_fuzz: true, enable_short_term: true }))

export function toState(c: Card): FsrsState {
  return {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.last_review ? c.last_review.toISOString() : undefined
  }
}

export function fromState(s: FsrsState): Card {
  return {
    ...s,
    due: new Date(s.due),
    last_review: s.last_review ? new Date(s.last_review) : undefined
  } as Card
}

export function cardFromItem(lesson: Lesson, item: StudyItem, now = new Date()): Flashcard {
  const ex = item.examples.find((e) => e.clip) ?? item.examples[0]
  return {
    id: `${lesson.id}:${item.id}`,
    languageCode: lesson.languageCode,
    lessonId: lesson.id,
    itemId: item.id,
    kind: item.kind,
    term: item.term,
    reading: item.reading,
    meaning: item.meaning,
    notes: item.notes,
    example: ex ? { sentence: ex.sentence, reading: ex.reading, translation: ex.translation, clip: ex.clip } : undefined,
    termClip: item.clip,
    fsrs: toState(createEmptyCard(now)),
    createdAt: now.toISOString()
  }
}

/** Add cards for every vocabulary item and phrase that doesn't have one yet. */
export function addLessonCards(existing: Flashcard[], lesson: Lesson, now = new Date()): { cards: Flashcard[]; added: number } {
  const ids = new Set(existing.map((c) => c.id))
  const fresh = [...lesson.vocabulary, ...lesson.phrases]
    .map((item) => cardFromItem(lesson, item, now))
    .filter((c) => !ids.has(c.id))
  return { cards: [...existing, ...fresh], added: fresh.length }
}

function formatInterval(from: Date, to: Date): string {
  const mins = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60000))
  if (mins < 60) return `${mins}m`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 31) return `${days}d`
  const months = Math.round(days / 30)
  if (months < 12) return `${months}mo`
  return `${(days / 365).toFixed(1)}y`
}

export function preview(card: Flashcard, now = new Date()): ReviewPreview[] {
  const c = fromState(card.fsrs)
  return ([Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]).map((g) => ({
    rating: g as ReviewRating,
    interval: formatInterval(now, scheduler.next(c, now, g).card.due)
  }))
}

export function review(card: Flashcard, rating: ReviewRating, now = new Date()): Flashcard {
  const next = scheduler.next(fromState(card.fsrs), now, rating as Grade)
  return { ...card, fsrs: toState(next.card) }
}

/**
 * Cards to study now: every review that is due, plus new cards up to the daily limit
 * (new cards already introduced today count against the limit).
 */
export function dueQueue(cards: Flashcard[], dailyNewLimit: number, now = new Date()) {
  const startOfDay = new Date(now)
  startOfDay.setHours(0, 0, 0, 0)
  const active = cards.filter((c) => !c.suspended)
  const reviews = active
    .filter((c) => c.fsrs.state !== 0 && new Date(c.fsrs.due) <= now)
    .sort((a, b) => a.fsrs.due.localeCompare(b.fsrs.due))
  const introducedToday = active.filter(
    (c) => c.fsrs.state !== 0 && c.fsrs.reps > 0 && c.fsrs.last_review && new Date(c.fsrs.last_review) >= startOfDay && c.fsrs.reps === 1
  ).length
  const newCards = active
    .filter((c) => c.fsrs.state === 0)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, Math.max(0, dailyNewLimit - introducedToday))
  return { due: [...reviews, ...newCards], newCount: newCards.length, reviewCount: reviews.length, total: active.length }
}
