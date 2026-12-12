import { useCallback, useEffect, useState } from 'react'
import { getLanguage } from '@shared/languages'
import type { Flashcard, ReviewPreview, ReviewRating } from '@shared/types'
import { api } from '../api'
import { PlayButton, playUrl } from '../components/PlayButton'

const RATING_LABEL: Record<ReviewRating, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' }

/**
 * Spaced-repetition review (FSRS). The front shows the term and plays the tutor's
 * pronunciation from the lesson; the back shows meaning, notes and the example sentence.
 */
export default function Review({ lang, onChanged }: { lang: string; onChanged: () => void }) {
  const [queue, setQueue] = useState<Flashcard[]>([])
  const [stats, setStats] = useState({ newCount: 0, reviewCount: 0, total: 0 })
  const [revealed, setRevealed] = useState(false)
  const [previews, setPreviews] = useState<ReviewPreview[]>([])
  const [done, setDone] = useState(0)
  const profile = getLanguage(lang)
  const card = queue[0]

  const load = useCallback(async () => {
    const q = await api.listDueCards(lang)
    setQueue(q.due)
    setStats({ newCount: q.newCount, reviewCount: q.reviewCount, total: q.total })
  }, [lang])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setRevealed(false)
    if (!card) return
    api.previewReview(lang, card.id).then(setPreviews)
    if (card.termClip) playUrl(api.mediaUrl(lang, card.lessonId, card.termClip.file))
  }, [card?.id, lang])

  const rate = useCallback(
    async (rating: ReviewRating) => {
      if (!card) return
      const updated = await api.reviewCard(lang, card.id, rating)
      setDone((d) => d + 1)
      // Cards still in short-term learning come back in this session when due within 20 minutes.
      const soon = new Date(updated.fsrs.due).getTime() - Date.now() < 20 * 60_000
      setQueue((q) => (soon ? [...q.slice(1), updated] : q.slice(1)))
      onChanged()
    },
    [card, lang, onChanged]
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card) return
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        void rate(Number(e.key) as ReviewRating)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, revealed, rate])

  const textStyle = { fontFamily: profile.fontFamily, direction: profile.rtl ? ('rtl' as const) : undefined }

  if (!card) {
    return (
      <div className="page">
        <h1>Flashcards</h1>
        <div className="empty">
          <p>{done > 0 ? `Nice work. You reviewed ${done} cards.` : 'Nothing to review right now.'}</p>
          <p className="muted">
            {stats.total === 0
              ? 'Cards are created automatically from the words and phrases of each processed lesson.'
              : `${stats.total} cards in your ${profile.englishName} deck. New cards and due reviews appear here.`}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="page review-page">
      <header className="page-head">
        <h1>Flashcards</h1>
        <div className="muted">
          {queue.length} left · {stats.reviewCount} reviews, {stats.newCount} new today
        </div>
      </header>

      <div className="flashcard">
        <div className="fc-kind">{card.kind === 'vocab' ? 'Word' : 'Phrase'}</div>
        <div className="fc-term" style={textStyle}>
          {card.term}
        </div>
        <PlayButton url={card.termClip ? api.mediaUrl(lang, card.lessonId, card.termClip.file) : undefined} label="Tutor's pronunciation" />

        {revealed ? (
          <div className="fc-back">
            {card.reading ? <div className="reading big">{card.reading}</div> : null}
            <div className="fc-meaning">{card.meaning}</div>
            {card.notes ? <div className="notes">{card.notes}</div> : null}
            {card.example ? (
              <div className="fc-example">
                <div className="example-line">
                  <PlayButton small url={card.example.clip ? api.mediaUrl(lang, card.lessonId, card.example.clip.file) : undefined} />
                  <span className="target" style={textStyle}>
                    {card.example.sentence}
                  </span>
                </div>
                {card.example.reading ? <div className="reading">{card.example.reading}</div> : null}
                <div className="translation">{card.example.translation}</div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {revealed ? (
        <div className="ratings">
          {([1, 2, 3, 4] as ReviewRating[]).map((r) => (
            <button key={r} className={`rating r${r}`} onClick={() => rate(r)}>
              <span>{RATING_LABEL[r]}</span>
              <small>{previews.find((p) => p.rating === r)?.interval ?? ''}</small>
            </button>
          ))}
        </div>
      ) : (
        <div className="ratings">
          <button className="primary reveal" onClick={() => setRevealed(true)}>
            Show answer <small>(Space)</small>
          </button>
        </div>
      )}
      <p className="muted small center">Keys: Space to reveal, 1-4 to rate.</p>
    </div>
  )
}
